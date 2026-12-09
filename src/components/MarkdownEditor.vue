<script setup lang="ts">
import { inject, onBeforeUnmount, onMounted, nextTick, ref, useId, watch } from "vue";
import { basicSetup } from "codemirror";
import { redo, undo } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { Compartment, EditorSelection, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import WorkspaceModal from "./WorkspaceModal.vue";
import ValidatedForm from "./ValidatedForm.vue";
import type { SessionClient } from "../services/session";

const source = defineModel<string>({ required: true });
const props = defineProps<{ disabled: boolean }>();
const api = inject<SessionClient>("session");
const host = ref<HTMLElement>();
const modalTitles = {
  link: "Inserir link", image: "Inserir imagem", gallery: "Inserir galeria",
  video: "Inserir vídeo", include: "Incluir página", table: "Inserir tabela",
  color: "Cor do texto", colorBlock: "Bloco de cor",
};
type InsertMode = keyof typeof modalTitles;
const form = ref<InsertMode | null>(null);
const formId = useId();
const toolbar = ref<HTMLElement>();
const modalError = ref("");
const videoHeight = ref("");
const subsections = ref(true);
const tableColumns = ref(2);
const tableRows = ref(2);
const color = ref("#253951");
let galleryId = 0;
const newGalleryItem = () => ({ id: galleryId++, image: "", alt: "", caption: "", link: "" });
const gallery = ref<ReturnType<typeof newGalleryItem>[]>([]);
const alignmentOptions = [["left", "Esquerda"], ["center", "Centro"], ["right", "Direita"]];

const target = ref("");
const title = ref("");
const caption = ref("");
const align = ref("");
const width = ref("");
const clickTarget = ref("");
const section = ref("");
const introduction = ref(false);
const matches = ref<{ slug: string; title: string }[]>([]);
const state = new Compartment();
let view: EditorView | undefined;

function nextMarker(marker: string): string | undefined {
  if (/^[a-z]+$/.test(marker)) {
    const prefix = marker.replace(/z+$/, "");
    const carry = "a".repeat(marker.length - prefix.length);
    if (!prefix) return "a" + carry;
    return prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1) + carry;
  }
  const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  const index = roman.indexOf(marker);
  return index >= 0 ? roman[index + 1] : undefined;
}

function continueList(editor: EditorView): boolean {
  const cursor = editor.state.selection.main;
  if (editor.state.readOnly || !cursor.empty || editor.state.selection.ranges.length !== 1) return false;
  const line = editor.state.doc.lineAt(cursor.from);
  const match = /^( *)([a-z]+|[IVXLCDM]+)\.[ \t]+(.*)$/.exec(line.text);
  if (!match || cursor.from !== line.to) return false;
  const [, indent, marker, text] = match as unknown as [string, string, string, string];
  const next = nextMarker(marker);
  if (text.trim() && !next) return false;
  const from = text.trim() ? cursor.from : line.from;
  const insert = text.trim() ? `\n${indent}${next}. ` : indent;
  editor.dispatch({ changes: { from, to: cursor.to, insert }, selection: EditorSelection.cursor(from + insert.length), scrollIntoView: true });
  return true;
}

function editability() {
  return [EditorState.readOnly.of(props.disabled), EditorView.editable.of(!props.disabled)];
}

onMounted(() => {
  view = new EditorView({
    parent: host.value!,
    doc: source.value,
    extensions: [
      basicSetup,
      markdown(),
      state.of(editability()),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ "aria-label": "Código Markdown", spellcheck: "true" }),
      Prec.highest(keymap.of([{ key: "Enter", run: continueList }])),
      EditorView.updateListener.of(update => {
        if (update.docChanged) source.value = update.state.doc.toString();
      }),
    ],
  });
});
function dismissMenus(event: PointerEvent) {
  if (!toolbar.value?.contains(event.target as Node)) {
    toolbar.value?.querySelectorAll("details[open]").forEach(menu => menu.removeAttribute("open"));
  }
}
onMounted(() => document.addEventListener("pointerdown", dismissMenus));
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", dismissMenus);
  view?.destroy();
});
watch(() => props.disabled, () => view?.dispatch({ effects: state.reconfigure(editability()) }));
watch(source, value => {
  if (view && view.state.doc.toString() !== value) {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  }
});

function insert(make: (selection: string) => string, block = false, emptyCursorBack = 0) {
  if (!view || props.disabled) return;
  let { from, to } = view.state.selection.main;
  const value = view.state.sliceDoc(from, to);
  let text = make(value);
  if (block) {
    if (view.state.doc.lineAt(from).from !== from) text = "\n" + text;
    if (view.state.doc.lineAt(to).to !== to) text += "\n";
  }
  view.dispatch({ changes: { from, to, insert: text }, selection: EditorSelection.cursor(from + text.length - (value ? 0 : emptyCursorBack)), scrollIntoView: true });
  view.focus();
}

function list(marker: string) {
  if (!view) return;
  const line = view.state.doc.lineAt(view.state.selection.main.from);
  const parent = /^( *)(\d+)\. +\S/.exec(line.text);
  if ((marker === "a." || marker === "I.") && parent) {
    const indent = line.text.indexOf(".", parent[1]!.length) + 2;
    view.dispatch({ selection: EditorSelection.cursor(line.to) });
    insert(() => "\n" + " ".repeat(indent) + marker + " ");
    return;
  }
  insert(text => marker + " " + text, true);
}

function quote() {
  insert(text => (text || "Citação").split("\n").map(line => "> " + line).join("\n"), true);
}

function fencedCode(inline: boolean) {
  insert(text => {
    const length = Math.max(inline ? 1 : 3, ...Array.from(text.matchAll(/`+/g), match => match[0].length + 1));
    const fence = "`".repeat(length);
    const padding = text.startsWith("`") || text.endsWith("`") ? " " : "";
    return inline
      ? fence + padding + (text || "código") + padding + fence
      : `\n${fence}\n${text || "código"}\n${fence}\n`;
  }, !inline);
}

function layout(directive: string, fallback = "Texto") {
  insert(text => `\n:::${directive}\n${text || fallback}\n:::\n`, true);
}

const formatButtons = [
  { label: "Negrito", icon: "type-bold", run: () => insert(text => `**${text}**`, false, 2) },
  { label: "Itálico", icon: "type-italic", run: () => insert(text => `*${text}*`, false, 1) },
  { label: "Tachado", icon: "type-strikethrough", run: () => insert(text => `~~${text}~~`, false, 2) },
  { label: "Sublinhado", icon: "type-underline", run: () => inlineAttribute("sublinhado") },
  { label: "Código em linha", icon: "code", run: () => fencedCode(true) },
];
const insertButtons = [
  { label: "Link", icon: "link-45deg", run: () => open("link") },
  { label: "Imagem", icon: "image", run: () => open("image") },
  { label: "Tabela", icon: "table", run: () => open("table") },
];
const historyButtons = [
  { label: "Desfazer", icon: "arrow-counterclockwise", run: () => editHistory(undo) },
  { label: "Refazer", icon: "arrow-clockwise", run: () => editHistory(redo) },
];

function editHistory(command: (editor: EditorView) => boolean) {
  if (!view || props.disabled) return;
  command(view);
  view.focus();
}

const menuGroups = [
  { label: "Títulos", icon: "type-h2", items: Array.from({ length: 6 }, (_, index) => ({
    label: `Título ${index + 1}`, run: () => insert(text => "#".repeat(index + 1) + " " + text, true),
  })) },
  { label: "Listas", icon: "list-ul", items: [
    { label: "Marcadores", run: () => list("-") },
    { label: "Lista numerada", run: () => list("1.") },
    { label: "Lista alfabética", run: () => list("a.") },
    { label: "Lista romana", run: () => list("I.") },
    { label: "Tarefa pendente", run: () => list("- [ ]") },
    { label: "Tarefa concluída", run: () => list("- [x]") },
  ] },
  { label: "Inserir", icon: "plus-lg", items: [
    { label: "Galeria", run: () => open("gallery") },
    { label: "Vídeo do YouTube", run: () => open("video") },
    { label: "Incluir página", run: () => open("include") },
    { label: "Citação", run: quote },
    { label: "Bloco de código", run: () => fencedCode(false) },
    { label: "Linha horizontal", run: () => insert(() => "\n---\n", true) },
    { label: "Quebra em célula de tabela", run: () => insert(text => text + " {quebra} ") },
    { label: "Quebra de linha", run: () => insert(text => text + "\\\n") },
  ] },
  { label: "Layout", icon: "layout-text-window", items: [
    { label: "Alinhar à esquerda", run: () => layout("alinhamento{lado=esquerda}") },
    { label: "Centralizar", run: () => layout("alinhamento{lado=centro}") },
    { label: "Alinhar à direita", run: () => layout("alinhamento{lado=direita}") },
    ...[2, 3, 4, 5, 6].map(count => ({ label: `${count} colunas`, run: () => layout(`colunas{quantidade=${count}}`) })),
    { label: "Veja também", run: () => layout("veja-tambem") },
    { label: "Bloco de cor", run: () => open("colorBlock") },
  ] },
  { label: "Mais formatação", icon: "three-dots", items: [
    { label: "Sobrescrito", run: () => inlineAttribute("sup") },
    { label: "Subscrito", run: () => inlineAttribute("sub") },
    { label: "Cor do texto", run: () => open("color") },
  ] },
];

function inlineAttribute(attribute: string) {
  insert(text => `[${escapeLabel(text || "Texto")}]{${attribute}}`);
}

function closeMenu(event: Event, restoreFocus = false) {
  const menu = (event.currentTarget as HTMLElement).closest("details");
  if (!menu?.open) return;
  menu.open = false;
  if (restoreFocus) menu.querySelector("summary")?.focus();
}

function open(which: typeof form.value) {
  form.value = which;
  target.value = title.value = caption.value = align.value = width.value = clickTarget.value = section.value = "";
  introduction.value = false;
  subsections.value = true;
  videoHeight.value = "";
  tableColumns.value = tableRows.value = 2;
  color.value = "#253951";
  gallery.value = which === "gallery" ? [newGalleryItem()] : [];
  modalError.value = "";
  matches.value = [];
}

watch([target, form], ([value, mode], _, cleanup) => {
  matches.value = [];
  if (!api || !["link", "include", "image"].includes(mode ?? "") || value.trim().length < 2 || value.startsWith("/")) return;
  let current = true;
  const timer = setTimeout(async () => {
    try {
      const query = new URLSearchParams({ q: value.trim(), limit: "8" });
      const result = await api.request((mode === "image" ? "/image-suggestions?" : "/search?") + query);
      if (current) matches.value = result.items ?? [];
    } catch {
      // The typed target can still be inserted.
    }
  }, 250);
  cleanup(() => { current = false; clearTimeout(timer); });
});

function choose(item: { slug: string; title: string }) {
  target.value = "/" + item.slug;
  title.value ||= item.title;
}

function escapeLabel(value: string) {
  return value.replace(/\r?\n/g, " ").replace(/[\[\]\\]/g, "\\$&");
}

function address(value: string) {
  const path = value.trim();
  const href = /^(?:https?:\/\/|mailto:|[#/])/i.test(path) ? path : "/" + path.replace(/\s+/g, "-");
  return encodeURI(href).replace(/%25([a-f0-9]{2})/gi, "%$1").replace(/[()<>]/g, character => "%" + character.charCodeAt(0).toString(16));
}

function imageAddress(value: string) {
  return address(value).replace(/^\/(?!\/)(?:i\/)?/, "/i/");
}

function isYouTubeVideo(value: string) {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return false;
  let id: string | null | undefined;
  if (url.hostname === "youtu.be") id = url.pathname.slice(1);
  else if (["youtube.com", "www.youtube.com", "m.youtube.com", "www.youtube-nocookie.com"].includes(url.hostname)) {
    id = url.pathname === "/watch" ? url.searchParams.get("v") : /^\/(?:embed|shorts)\/([^/]+)$/.exec(url.pathname)?.[1];
  }
  return /^[\w-]{11}$/.test(id ?? "");
}

async function add() {
  const mode = form.value;
  if (!mode || props.disabled) return;
  modalError.value = "";
  const path = target.value.trim();
  if (["link", "image", "video", "include"].includes(mode) && !path) {
    modalError.value = "Informe o endereço.";
    return;
  }
  if (mode === "include" && /^(?:[a-z]+:|\/\/|#)/i.test(path)) {
    modalError.value = "Informe o nome ou endereço de uma página da MDAWiki.";
    return;
  }
  if (mode === "video" && !isYouTubeVideo(path)) {
    modalError.value = "Informe um endereço de vídeo do YouTube.";
    return;
  }
  if (mode === "gallery" && gallery.value.some(item => !item.image.trim())) {
    modalError.value = "Informe a imagem de cada item da galeria.";
    return;
  }
  let content: (selected: string) => string;
  let block = false;
  switch (mode) {
    case "link":
      content = text => `[${escapeLabel(title.value || text || path)}](${address(path)})`;
      break;
    case "image": {
      const attributes = [
        align.value && `{align=${align.value}}`,
        width.value && `{width=${width.value}}`,
        caption.value && `{caption=${encodeURIComponent(caption.value)}}`,
        clickTarget.value && `{link=${encodeURIComponent(clickTarget.value)}}`,
      ].filter(Boolean).join("");
      content = () => `![${escapeLabel(title.value || path.replace(/^\//, ""))}](${imageAddress(path)})${attributes}`;
      break;
    }
    case "gallery": {
      const items = gallery.value.map(item => {
        const image = `![${escapeLabel(item.alt || item.image)}](${imageAddress(item.image)})`;
        if (item.link.trim()) return `[${image}${escapeLabel(item.caption)}](${address(item.link)})`;
        return image + (item.caption ? `{caption=${encodeURIComponent(item.caption)}}` : "");
      });
      content = () => `\n:::galeria\n${items.join("\n")}\n:::\n`;
      block = true;
      break;
    }
    case "video": {
      const dimensions = [width.value && `width=${width.value}`, videoHeight.value && `height=${videoHeight.value}`].filter(Boolean).join(" ");
      content = () => `\n::video[${path}]${dimensions ? `{${dimensions}}` : ""}\n`;
      block = true;
      break;
    }
    case "include": {
      const fragment = section.value.trim() && !introduction.value ? "#" + encodeURIComponent(section.value.trim()) : "";
      const options = introduction.value ? "{parte=introducao}" : fragment && !subsections.value ? "{subsecoes=nao}" : "";
      content = () => `\n::incluir[${address(path)}${fragment}]${options}\n`;
      block = true;
      break;
    }
    case "table": {
      const row = (cell: (index: number) => string) => "| " + Array.from({ length: tableColumns.value }, (_, index) => cell(index)).join(" | ") + " |";
      const rows = [row(index => `Coluna ${index + 1}`), row(() => "---"), ...Array.from({ length: tableRows.value }, () => row(() => " "))];
      content = () => `\n${rows.join("\n")}\n`;
      block = true;
      break;
    }
    case "color":
      content = text => `[${escapeLabel(text || "Texto")}]{cor=${color.value}}`;
      break;
    case "colorBlock":
      content = text => `\n:::cor{valor=${color.value}}\n${text || "Texto"}\n:::\n`;
      block = true;
      break;
  }
  // Apply while the form values still exist, then deliver focus after the dialog closes.
  insert(content, block);
  open(null);
  await nextTick();
  view?.focus();
}
</script>

<template>
  <div class="markdown-editor">
    <div ref="toolbar" class="position-relative d-flex flex-wrap gap-2 p-2 border-bottom" role="group" aria-label="Formatação Markdown">
      <div v-for="(buttons, index) in [historyButtons, formatButtons, insertButtons]" :key="index"
        class="btn-group" role="group" :aria-label="['Histórico de edição', 'Formatação de texto', 'Inserção rápida'][index]">
        <button v-for="item in buttons" :key="item.label" type="button" class="btn btn-sm btn-light"
          :aria-label="item.label" :title="item.label" :disabled="disabled" @click="item.run">
          <i :class="'bi bi-' + item.icon" aria-hidden="true"></i>
        </button>
      </div>
      <details v-for="group in menuGroups" :key="group.label" class="position-relative markdown-menu"
        @keydown.esc.stop.prevent="closeMenu($event, true)"
        @focusout="event => { if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node)) closeMenu(event) }">
        <summary class="btn btn-sm btn-light dropdown-toggle" :title="group.label" :aria-label="group.label"
          :aria-disabled="disabled || undefined" @click="event => { if (disabled) event.preventDefault() }">
          <i :class="'bi bi-' + group.icon" aria-hidden="true"></i>
          <span class="d-none d-sm-inline ms-1">{{ group.label }}</span>
        </summary>
        <ul class="dropdown-menu show">
          <li v-for="item in group.items" :key="item.label">
            <button type="button" class="dropdown-item" :disabled="disabled" @click="closeMenu($event, true); item.run()">{{ item.label }}</button>
          </li>
        </ul>
      </details>
    </div>
    <Teleport to="body">
      <WorkspaceModal v-if="form" :title="modalTitles[form]" class="markdown-insert-modal" @close="open(null)">
        <p v-if="modalError" class="alert alert-danger" role="alert">{{ modalError }}</p>
        <ValidatedForm :id="formId" class="d-grid gap-3" @submit="add">
          <template v-if="['link', 'image', 'video', 'include'].includes(form)">
            <label class="d-block">
              {{ form === "image" ? "Nome da imagem" : form === "video" ? "URL do YouTube" : "Página ou endereço" }}
              <input v-model="target" class="form-control" required autofocus>
            </label>
            <ul v-if="matches.length" class="list-unstyled mb-0">
              <li v-for="item in matches" :key="item.slug">
                <button type="button" class="btn btn-sm btn-link" @click="choose(item)">{{ item.title }}</button>
              </li>
            </ul>
            <label v-if="form === 'link' || form === 'image'" class="d-block">
              {{ form === "image" ? "Texto alternativo" : "Texto do link" }}
              <input v-model="title" class="form-control">
            </label>
          </template>
          <div v-if="form === 'image'" class="row g-3">
            <label class="col-sm-6">Legenda<input v-model="caption" class="form-control"></label>
            <label class="col-sm-6">Destino do clique<input v-model="clickTarget" placeholder="/Página" class="form-control"></label>
            <label class="col-sm-6">Alinhamento<select v-model="align" class="form-select">
              <option value="">Padrão</option>
              <option v-for="[value, label] in alignmentOptions" :key="value" :value="value">{{ label }}</option>
            </select></label>
            <label class="col-sm-6">Largura (px)<input v-model="width" type="number" min="1" max="9999" class="form-control"></label>
          </div>
          <div v-if="form === 'video'" class="row g-3">
            <label class="col-sm-6">Largura (px)<input v-model="width" type="number" min="1" max="9999" placeholder="560" class="form-control"></label>
            <label class="col-sm-6">Altura (px)<input v-model="videoHeight" type="number" min="1" max="9999" placeholder="315" class="form-control"></label>
          </div>
          <template v-if="form === 'include'">
            <label class="d-block">Seção<input v-model="section" :disabled="introduction" class="form-control"></label>
            <label class="d-block"><input v-model="introduction" type="checkbox" class="form-check-input"> Somente a introdução</label>
            <label class="d-block"><input v-model="subsections" :disabled="introduction || !section.trim()" type="checkbox" class="form-check-input"> Incluir subseções</label>
          </template>
          <template v-if="form === 'gallery'">
            <fieldset v-for="(item, index) in gallery" :key="item.id" class="border p-3">
              <legend class="float-none w-auto px-2 fs-6">Imagem {{ index + 1 }}</legend>
              <div class="row g-3">
                <label class="col-sm-6">Nome da imagem<input v-model="item.image" class="form-control" required :autofocus="index === 0"></label>
                <label class="col-sm-6">Texto alternativo<input v-model="item.alt" class="form-control"></label>
                <label class="col-sm-6">Legenda<input v-model="item.caption" class="form-control"></label>
                <label class="col-sm-6">Destino do clique<input v-model="item.link" class="form-control" placeholder="/Página"></label>
              </div>
              <button v-if="gallery.length > 1" type="button" class="btn btn-sm btn-outline-danger mt-2" @click="gallery.splice(index, 1)">Remover imagem {{ index + 1 }}</button>
            </fieldset>
            <div><button type="button" class="btn btn-sm btn-outline-primary" @click="gallery.push(newGalleryItem())">
              <i class="bi bi-plus-lg" aria-hidden="true"></i> Adicionar imagem
            </button></div>
          </template>
          <div v-if="form === 'table'" class="row g-3">
            <label class="col-sm-6">Colunas<input v-model.number="tableColumns" type="number" autofocus min="1" max="12" required class="form-control"></label>
            <label class="col-sm-6">Linhas de dados<input v-model.number="tableRows" type="number" min="1" max="30" required class="form-control"></label>
          </div>
          <label v-if="form === 'color' || form === 'colorBlock'" class="d-block">
            Cor<input v-model="color" type="color" autofocus class="form-control form-control-color">
          </label>
        </ValidatedForm>
        <template #footer>
          <button type="button" class="btn btn-outline-secondary" @click="open(null)">Cancelar</button>
          <button type="submit" :form="formId" class="btn btn-primary" :disabled="disabled">Inserir</button>
        </template>
      </WorkspaceModal>
    </Teleport>
    <div ref="host" />
  </div>
</template>

<style scoped>
.markdown-editor { border: 1px solid var(--bs-border-color); border-radius: var(--bs-border-radius); }
.markdown-menu > summary { list-style: none; }
.markdown-menu > summary::-webkit-details-marker { display: none; }
.markdown-menu > .dropdown-menu { max-height: min(60vh, 24rem); overflow-y: auto; }
@media (max-width: 575px) {
  .markdown-menu { position: static !important; }
  .markdown-menu > .dropdown-menu { inset: 100% 0.5rem auto; }
}
.markdown-insert-modal { --bs-modal-width: 42rem; }
.markdown-editor :deep(.cm-editor) { min-height: 20rem; }
.markdown-editor :deep(.cm-scroller) { max-height: 65vh; }
</style>

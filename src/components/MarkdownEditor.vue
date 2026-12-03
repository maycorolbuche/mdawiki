<script setup lang="ts">
import { inject, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { basicSetup } from "codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { Compartment, EditorSelection, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import type { SessionClient } from "../services/session";

const source = defineModel<string>({ required: true });
const props = defineProps<{ disabled: boolean }>();
const api = inject<SessionClient>("session");
const host = ref<HTMLElement>();
const form = ref<"link" | "image" | "video" | "include" | null>(null);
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
onBeforeUnmount(() => view?.destroy());
watch(() => props.disabled, () => view?.dispatch({ effects: state.reconfigure(editability()) }));
watch(source, value => {
  if (view && view.state.doc.toString() !== value) {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  }
});

function insert(make: (selection: string) => string, block = false) {
  if (!view || props.disabled) return;
  let { from, to } = view.state.selection.main;
  const value = view.state.sliceDoc(from, to);
  let text = make(value);
  if (block) {
    if (view.state.doc.lineAt(from).from !== from) text = "\n" + text;
    if (view.state.doc.lineAt(to).to !== to) text += "\n";
  }
  view.dispatch({ changes: { from, to, insert: text }, selection: EditorSelection.cursor(from + text.length), scrollIntoView: true });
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

function open(which: typeof form.value) {
  form.value = which;
  target.value = title.value = caption.value = align.value = width.value = clickTarget.value = section.value = "";
  introduction.value = false;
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

function add() {
  const path = target.value.trim();
  if (!path || /[\r\n\]]/.test(path)) return;
  const href = /^(?:https?:\/\/|[#/])/i.test(path) ? path : "/" + path.trim().replace(/\s+/g, "-");
  const encode = (value: string) => encodeURI(value).replace(/[()<>]/g, character => "%" + character.charCodeAt(0).toString(16));
  const escapeLabel = (value: string) => value.replace(/[\[\]\\]/g, "\\$&");
  switch (form.value) {
    case "link":
      insert(value => `[${escapeLabel(title.value || value || path)}](${encode(href)})`);
      break;
    case "image": {
      const image = href.replace(/^\/(?:i\/)?/, "/i/");
      const attributes = [
        align.value && `{align=${align.value}}`,
        width.value && `{width=${width.value}}`,
        caption.value && `{caption=${encodeURIComponent(caption.value)}}`,
        clickTarget.value && `{link=${encodeURIComponent(clickTarget.value)}}`,
      ].filter(Boolean).join("");
      insert(() => `![${escapeLabel(title.value || path.replace(/^\//, ""))}](${encode(image)})${attributes}`);
      break;
    }
    case "video":
      insert(() => `\n::video[${path}]\n`, true);
      break;
    case "include":
      insert(() => `\n::incluir[${encode(href)}${section.value && !introduction.value ? "#" + encodeURIComponent(section.value) : ""}]${introduction.value ? "{parte=introducao}" : ""}\n`, true);
      break;
  }
  open(null);
}
</script>

<template>
  <div class="markdown-editor">
    <div class="d-flex flex-wrap gap-1 p-2 border-bottom" role="group" aria-label="Formatação Markdown">
      <button type="button" class="btn btn-sm btn-light" :disabled="disabled" @click="insert(text => '## ' + text, true)">Título</button>
      <button type="button" class="btn btn-sm btn-light fw-bold" :disabled="disabled" @click="insert(text => '**' + text + '**')">Negrito</button>
      <button type="button" class="btn btn-sm btn-light fst-italic" :disabled="disabled" @click="insert(text => '*' + text + '*')">Itálico</button>
      <button type="button" class="btn btn-sm btn-light" :disabled="disabled" @click="list('-')">Marcadores</button>
      <button type="button" class="btn btn-sm btn-light" :disabled="disabled" @click="list('1.')">Lista numerada</button>
      <button type="button" class="btn btn-sm btn-light" :disabled="disabled" @click="list('a.')">Lista alfabética</button>
      <button type="button" class="btn btn-sm btn-light" :disabled="disabled" @click="list('I.')">Lista romana</button>
      <button type="button" class="btn btn-sm btn-light" :disabled="disabled" @click="insert(() => '\n| Coluna 1 | Coluna 2 |\n| --- | --- |\n|  |  |\n', true)">Tabela</button>
      <button type="button" class="btn btn-sm btn-light" :disabled="disabled" @click="open('link')">Link</button>
      <button type="button" class="btn btn-sm btn-light" :disabled="disabled" @click="open('image')">Imagem</button>
      <button type="button" class="btn btn-sm btn-light" :disabled="disabled" @click="insert(text => '\n:::galeria\n' + text + '\n:::\n', true)">Galeria</button>
      <button type="button" class="btn btn-sm btn-light" :disabled="disabled" @click="open('video')">Vídeo</button>
      <button type="button" class="btn btn-sm btn-light" :disabled="disabled" @click="open('include')">Incluir página</button>
    </div>
    <fieldset v-if="form" :disabled="disabled" class="p-2 border-bottom">
      <label class="d-block">
        {{ form === "image" ? "Nome da imagem" : form === "video" ? "URL do YouTube" : "Página ou endereço" }}
        <input v-model="target" class="form-control form-control-sm" @keydown.enter.prevent="add">
      </label>
      <ul v-if="matches.length" class="list-unstyled mb-1">
        <li v-for="item in matches" :key="item.slug">
          <button type="button" class="btn btn-sm btn-link" @click="choose(item)">{{ item.title }}</button>
        </li>
      </ul>
      <label v-if="form === 'link' || form === 'image'" class="d-block">
        {{ form === "image" ? "Texto alternativo" : "Texto do link" }}
        <input v-model="title" class="form-control form-control-sm">
      </label>
      <div v-if="form === 'image'" class="row g-2">
        <label class="col-sm-6">Legenda<input v-model="caption" class="form-control form-control-sm"></label>
        <label class="col-sm-6">Destino do clique<input v-model="clickTarget" placeholder="/Página" class="form-control form-control-sm"></label>
        <label class="col-sm-6">Alinhamento<select v-model="align" class="form-select form-select-sm">
          <option value="">Padrão</option><option value="left">Esquerda</option><option value="center">Centro</option><option value="right">Direita</option>
        </select></label>
        <label class="col-sm-6">Largura (px)<input v-model="width" type="number" min="1" max="9999" class="form-control form-control-sm"></label>
      </div>
      <template v-if="form === 'include'">
        <label class="d-block">Seção<input v-model="section" :disabled="introduction" class="form-control form-control-sm"></label>
        <label class="d-block"><input v-model="introduction" type="checkbox" class="form-check-input"> Somente a introdução</label>
      </template>
      <div class="d-flex gap-2 mt-2">
        <button type="button" class="btn btn-primary btn-sm" :disabled="!target.trim()" @click="add">Inserir</button>
        <button type="button" class="btn btn-outline-secondary btn-sm" @click="open(null)">Cancelar</button>
      </div>
    </fieldset>
    <div ref="host" />
  </div>
</template>

<style scoped>
.markdown-editor { border: 1px solid var(--bs-border-color); border-radius: var(--bs-border-radius); }
.markdown-editor :deep(.cm-editor) { min-height: 20rem; }
.markdown-editor :deep(.cm-scroller) { max-height: 65vh; }
</style>

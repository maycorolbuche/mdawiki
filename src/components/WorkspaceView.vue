<script setup lang="ts">
import ValidatedForm from "./ValidatedForm.vue";
import PlusBadge from "./PlusBadge.vue";
import { formatRevisionDate } from "../services/revision-date";
import {
  computed,
  defineAsyncComponent,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { useRoute, useRouter, onBeforeRouteLeave } from "vue-router";
import { diffLines } from "diff";
const MarkdownEditor = defineAsyncComponent(
  () => import("./MarkdownEditor.vue"),
);
import {
  RequestError,
  userRole,
  type SessionClient,
} from "../services/session";
import CategoryEditor from "./CategoryEditor.vue";
import AuthorAvatar from "./AuthorAvatar.vue";
import PageTemplateEditor from "./PageTemplateEditor.vue";
import PageRedirectEditor from "./PageRedirectEditor.vue";
import {
  describeTemplate,
  templateLabels,
  type PageTemplate,
} from "../services/page-templates";
import RevisionComparison from "./RevisionComparison.vue";
import RevisionMetadata from "./RevisionMetadata.vue";
import WorkspaceModal from "./WorkspaceModal.vue";
import { cleanArticle } from "../services/content";
const route = useRoute(),
  router = useRouter(),
  api = inject<SessionClient>("session")!;
const slug = computed(() => String(route.params.slug)),
  historyMode = computed(() => route.meta.action === "history");
type RevisionCategory = { key: string; title: string };

const title = ref(""),
  source = ref(""),
  original = ref(""),
  version = ref(""),
  media = ref(false),
  busy = ref(false),
  loading = ref(true),
  error = ref(""),
  loginRequired = ref(false),
  revisions = ref<any[]>([]),
  before = ref<number | null>(null),
  older = ref<number | null>(null),
  newer = ref<number | null>(null),
  compare = ref(false),
  selected = ref<any>(null);
const originalTitle = ref(""),
  saveNotice = ref(""),
  pageExists = ref(false);
const modal = ref<"preview" | "revision" | "compare" | "delete" | "ai" | null>(null);
const previewHtml = ref(""),
  previewError = ref(""),
  previewBusy = ref(false);
let previewGeneration = 0;
let aiGeneration = 0;
const aiUserId = ref<number>(),
  aiPrompt = ref(""),
  aiSearch = ref(false),
  aiBusy = ref(false),
  aiError = ref(""),
  aiSuggestion = ref<{ source: string; sources: { url: string; title: string }[] } | null>(null);
const aiAvailable = computed(() => aiUserId.value !== undefined && api.state.user?.ID === aiUserId.value);
const aiChanges = computed(() => aiSuggestion.value
  ? diffLines(source.value, aiSuggestion.value.source, { timeout: 1000 }) ?? []
  : []);

function closeModal() {
  modal.value = null;
  compare.value = false;
  selected.value = null;
  previewGeneration++;
  previewBusy.value = false;
  aiGeneration++;
  aiBusy.value = false;
}
function openAi() {
  closeModal();
  aiPrompt.value = "";
  aiSearch.value = false;
  aiError.value = "";
  aiSuggestion.value = null;
  modal.value = "ai";
}
async function suggestWithAi() {
  if (aiBusy.value || !aiPrompt.value.trim()) return;
  const generation = ++aiGeneration;
  aiSuggestion.value = null;
  aiError.value = "";
  aiBusy.value = true;
  try {
    const result = await api.request("/ai/page-suggestion", "POST", {
      slug: slug.value,
      title: title.value,
      source: source.value,
      prompt: aiPrompt.value.trim(),
      search: aiSearch.value,
    }, 75000);
    if (generation !== aiGeneration) return;
    if (typeof result?.source !== "string" || !Array.isArray(result.sources)) {
      throw new Error("A API retornou uma sugestão inválida.");
    }
    aiSuggestion.value = result;
  } catch (e) {
    if (generation !== aiGeneration) return;
    aiError.value = e instanceof RequestError
      ? e.message
      : "Não foi possível gerar a sugestão. Tente novamente.";
    if (e instanceof RequestError && [401, 403, 503].includes(e.status)
      && e.code !== "ai_quota" && e.code !== "csrf_failed") aiUserId.value = undefined;
  } finally {
    if (generation === aiGeneration) aiBusy.value = false;
  }
}
function applyAiSuggestion() {
  if (!aiAvailable.value || !aiSuggestion.value) return;
  source.value = aiSuggestion.value.source;
  closeModal();
}
async function preview() {
  closeModal();
  modal.value = "preview";
  previewHtml.value = "";
  previewError.value = "";
  if (media.value) return;
  const generation = ++previewGeneration;
  previewBusy.value = true;
  try {
    const result = await api.request(endpoint.value + "/preview", "POST", {
      source: source.value,
      ...(!media.value ? { format: "markdown" } : {}),
      ...(templates.value === null ? {} : { templates: templates.value }),
    });
    if (generation !== previewGeneration) return;
    if (typeof result?.html !== "string")
      throw new Error("A API retornou uma prévia inválida.");
    previewHtml.value = cleanArticle(result.html);
  } catch (e) {
    if (generation === previewGeneration)
      previewError.value = (e as Error).message;
  } finally {
    if (generation === previewGeneration) previewBusy.value = false;
  }
}
async function showRevision(revision: any) {
  closeModal();
  selected.value = revision;
  modal.value = "revision";
  previewHtml.value = "";
  previewError.value = "";
  if (media.value || revision.id == null) return;
  const generation = ++previewGeneration;
  previewBusy.value = true;
  try {
    const data = await api.request(
      endpoint.value + "/history?revision=" + encodeURIComponent(revision.id),
    );
    if (generation === previewGeneration && typeof data?.html === "string")
      previewHtml.value = cleanArticle(data.html);
  } catch {
    if (generation === previewGeneration)
      previewError.value =
        "Não foi possível carregar a visualização da revisão.";
  } finally {
    if (generation === previewGeneration) previewBusy.value = false;
  }
}
function showComparison() {
  closeModal();
  compare.value = true;
  modal.value = "compare";
}
const imageInput = ref<HTMLInputElement>();
const mediaPreview = computed(() =>
  /^(?:https?:\/\/|data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,)/i.test(
    source.value,
  )
    ? source.value
    : "",
);
type Category = { slug?: string; title: string };
const categories = ref<Category[]>([]);
const categoryOptions = ref<Category[] | null>(null);
const templates = ref<PageTemplate[] | null>(null);
const hasHonorTemplate = computed(() =>
  templates.value?.some(
    ({ template }) =>
      template === "pathfinder_honor" || template === "adventurer_honor",
  ),
);
const redirectSlug = ref<string | null>(null);
const originalRedirect = ref<string | null>(null);
const supportsRedirect = ref(false);
const originalTemplates = ref("null");
const originalCategories = ref<Category[]>(categories.value);
const categoryEditor = ref<InstanceType<typeof CategoryEditor>>();
const draftContentChanged = computed(
  () =>
    source.value !== original.value ||
    categories.value !== originalCategories.value ||
    JSON.stringify(templates.value) !== originalTemplates.value ||
    redirectSlug.value !== originalRedirect.value,
);
const dirty = computed(() => title.value !== originalTitle.value || draftContentChanged.value);
const historyCategories = computed(() =>
  revisions.value.map((revision, index) => {
    const current: RevisionCategory[] | undefined = revision.categories;
    const previous: RevisionCategory[] | undefined =
      revisions.value[index + 1]?.categories;
    const previousKeys = new Set(previous?.map((category) => category.key));
    const currentKeys = new Set(current?.map((category) => category.key));

    return {
      revision,
      current: current?.map((category) => ({
        ...category,
        added: previous !== undefined && !previousKeys.has(category.key),
      })),
      removed:
        current === undefined
          ? []
          : (previous ?? []).filter(
              (category) => !currentKeys.has(category.key),
            ),
    };
  }),
);
const loaded = ref(false);
const showEditorSidebar = computed(
  () =>
    loaded.value &&
    !loading.value &&
    !loginRequired.value &&
    !historyMode.value &&
    !media.value &&
    (categoryOptions.value !== null || templates.value !== null),
);
const changes = computed(() => {
  const a =
      revisions.value.find((r) => Number(r.id) === Number(older.value))
        ?.source || "",
    b =
      revisions.value.find((r) => Number(r.id) === Number(newer.value))
        ?.source || "";
  return compare.value
    ? diffLines(a.replace(/\r\n?/g, "\n"), b.replace(/\r\n?/g, "\n"), {
        timeout: 1000,
      }) || []
    : [];
});
const olderRevision = computed(() =>
  revisions.value.find((r) => Number(r.id) === Number(older.value)),
);
const newerRevision = computed(() =>
  revisions.value.find((r) => Number(r.id) === Number(newer.value)),
);
const endpoint = computed(() => "/pages/" + encodeURIComponent(slug.value));
type EditorDraft = {
  title: string;
  source: string;
  categories: Category[];
  templates: PageTemplate[] | null;
  redirect: string | null;
};
let destination: { path: string; data: any; draft: EditorDraft | null } | undefined;
let titleCheck: { path: string; title: string; result: Promise<boolean> } | undefined;

function checkTitleAddress(): Promise<boolean> {
  if (pageExists.value || media.value || title.value === originalTitle.value) {
    return Promise.resolve(true);
  }
  const path = route.fullPath;
  const editedTitle = title.value;
  if (titleCheck?.path === path && titleCheck.title === editedTitle) return titleCheck.result;
  const result = resolveTitleAddress(path, editedTitle).finally(() => {
    if (titleCheck?.result === result) titleCheck = undefined;
  });
  titleCheck = { path, title: editedTitle, result };
  return result;
}

async function resolveTitleAddress(path: string, editedTitle: string): Promise<boolean> {
  const stillEditing = () => route.fullPath === path && title.value === editedTitle;
  error.value = "";
  try {
    const { slug: target } = await api.request(
      endpoint.value + "/editor?" + new URLSearchParams({ title: editedTitle }),
    );
    if (!stillEditing()) return false;
    if (target === null) return true;
    if (typeof target !== "string" || !target) throw new Error("Não foi possível validar o endereço da página.");
    const encoded = encodeURIComponent(target);
    const data = await api.request("/pages/" + encoded + "/editor");
    if (!stillEditing()) return false;
    categoryEditor.value?.commit();
    const exists = data.exists !== false;
    if (exists && draftContentChanged.value && !window.confirm(
      "Já existe uma página com esse título. Abrir a página existente e descartar o rascunho?",
    )) return false;

    const next = {
      path: "/" + encodeURIComponent(data.slug || target) + "/editar",
      data,
      draft: exists ? null : {
        title: editedTitle,
        source: source.value,
        categories: categories.value,
        templates: templates.value,
        redirect: redirectSlug.value,
      },
    };
    destination = next;
    try {
      await router.replace(next.path);
    } finally {
      if (destination === next) destination = undefined;
    }
  } catch (e) {
    if (stillEditing()) error.value = (e as Error).message;
  }
  return false;
}

async function load() {
  closeModal();
  saveNotice.value = "";
  loading.value = true;
  loginRequired.value = false;
  error.value = "";
  compare.value = false;
  revisions.value = [];
  selected.value = null;
  loaded.value = false;
  aiUserId.value = undefined;
  document.title = `${historyMode.value ? "Histórico" : "Editar"} — ${slug.value.replaceAll("_", " ")} — MDAWiki`;
  document
    .querySelector('meta[name="robots"]')
    ?.setAttribute("content", "noindex,follow");
  const next = destination?.path === route.path ? destination : undefined;
  if (next) destination = undefined;
  try {
    await api.initialize();
    const data = next?.data ?? await api.request(
      endpoint.value + (historyMode.value ? "/history" : "/editor"),
    );
    title.value = data.title;
    version.value = data.base_version;
    pageExists.value = data.exists !== false;
    originalTitle.value = data.title;
    if (historyMode.value) {
      revisions.value = data.revisions;
      before.value = data.next_cursor;
      older.value = data.revisions[1]?.id;
      newer.value = data.revisions[0]?.id;
    } else {
      categories.value = originalCategories.value = data.categories ?? [];
      categoryOptions.value = data.category_options ?? null;
      templates.value = data.templates ?? null;
      supportsRedirect.value = Object.hasOwn(data, "redirect_slug");
      redirectSlug.value = originalRedirect.value = data.redirect_slug ?? null;
      originalTemplates.value = JSON.stringify(templates.value);
      source.value = data.source;
      original.value = data.source;
      media.value = data.media;
      if (next?.draft) {
        title.value = next.draft.title;
        source.value = next.draft.source;
        if (next.draft.categories.length) categories.value = next.draft.categories;
        templates.value = next.draft.templates;
        redirectSlug.value = next.draft.redirect;
      }
      aiUserId.value = data.ai_available === true && userRole(api.state.user) === "admin"
        ? api.state.user?.ID : undefined;
    }
    loaded.value = true;
  } catch (e) {
    error.value = (e as Error).message;
    loginRequired.value = e instanceof RequestError && e.status === 401;
  } finally {
    loading.value = false;
  }
}
onMounted(load);
watch(() => route.fullPath, load);
onBeforeRouteLeave(
  () =>
    !dirty.value ||
    historyMode.value ||
    window.confirm("Descartar as alterações não salvas?"),
);
function unload(e: BeforeUnloadEvent) {
  if (dirty.value && !historyMode.value) {
    e.preventDefault();
    e.returnValue = "";
  }
}
onMounted(() => window.addEventListener("beforeunload", unload));
onBeforeUnmount(() => {
  closeModal();
  window.removeEventListener("beforeunload", unload);
});
async function save() {
  if (busy.value || !(await checkTitleAddress()) || busy.value) return;
  categoryEditor.value?.commit();
  await persist(source.value);
}
async function persist(
  nextSource: string,
  nextTemplates = templates.value,
  nextRedirect = redirectSlug.value,
  nextTitle = title.value,
): Promise<boolean> {
  busy.value = true;
  error.value = "";
  saveNotice.value = "";
  try {
    const result = await api.request(endpoint.value, "PUT", {
      title: nextTitle,
      source: nextSource,
      ...(!media.value ? { format: "markdown" } : {}),
      ...(!media.value && categoryOptions.value !== null
        ? {
            categories: categories.value.map(
              (category) => category.slug || category.title,
            ),
          }
        : {}),
      ...(supportsRedirect.value &&
      (nextRedirect !== originalRedirect.value ||
        !/\{\{\{Redirecionar:/i.test(nextSource))
        ? { redirect_slug: nextRedirect }
        : {}),
      ...(nextTemplates === null ? {} : { templates: nextTemplates }),
      base_version: version.value,
    });
    source.value = nextSource;
    original.value = nextSource;
    title.value = originalTitle.value = nextTitle;
    originalCategories.value = categories.value;
    templates.value = nextTemplates;
    originalTemplates.value = JSON.stringify(nextTemplates);
    redirectSlug.value = originalRedirect.value = nextRedirect;
    if (result.unchanged === true) {
      version.value = result.base_version;
      saveNotice.value =
        "Não foram detectadas alterações na página. Nenhuma revisão foi criada.";
      return true;
    }
    await router.push(
      "/" + encodeURIComponent(result.slug || slug.value) + "/",
    );
    return true;
  } catch (e) {
    error.value = (e as Error).message;
    return false;
  } finally {
    busy.value = false;
  }
}
function confirmDelete() {
  closeModal();
  error.value = "";
  modal.value = "delete";
}
async function deletePage() {
  if (busy.value) return;
  if (await persist("", templates.value === null ? null : [], null, originalTitle.value))
    closeModal();
}
async function more() {
  busy.value = true;
  try {
    const data = await api.request(
      endpoint.value + "/history?before=" + before.value,
    );
    revisions.value.push(...data.revisions);
    before.value = data.next_cursor;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
async function restore(id: number) {
  if (!window.confirm("Restaurar esta revisão como uma nova edição?")) return;
  busy.value = true;
  error.value = "";
  try {
    const result = await api.request(endpoint.value + "/restore", "POST", {
      revision: id,
      base_version: version.value,
    });
    await router.push(
      "/" + encodeURIComponent(result.slug || slug.value) + "/",
    );
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  error.value = "";
  if (file.size > 5000000) {
    error.value = "Envie uma imagem de até 5 MB.";
    input.value = "";
    return;
  }
  busy.value = true;
  try {
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Falha ao ler a imagem."));
      reader.readAsDataURL(file);
    });
    source.value = data;
    await save();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
    input.value = "";
  }
}
async function removeImage() {
  source.value = "";
  await save();
}
</script>
<template>
  <div class="article-layout" :class="{ 'has-relations': showEditorSidebar }">
    <section class="card article-card" :class="{ 'edit-page': !historyMode }">
      <nav class="article-toolbar" aria-label="Ações da página">
        <RouterLink class="article-action" :to="`/${encodeURIComponent(slug)}/`"
          ><i class="bi bi-arrow-left" aria-hidden="true"></i>
          Voltar</RouterLink
        >
        <button
          v-if="!historyMode"
          type="button"
          class="article-action"
          :disabled="!loaded || loading || busy"
          @click="preview"
        >
          <i class="bi bi-eye" aria-hidden="true"></i> Visualizar página
        </button>
        <button
          v-if="!historyMode && loaded && pageExists"
          type="button"
          class="article-action text-danger"
          :disabled="loading || busy"
          @click="confirmDelete"
        >
          <i class="bi bi-trash" aria-hidden="true"></i> Excluir página
        </button>
      </nav>
      <div class="article-body">
        <h1 v-if="historyMode">
          Histórico de Edições
          <small>{{ title || slug.replaceAll("_", " ") }}</small>
        </h1>
        <h1 v-else class="legacy-edit-title">
          {{ media ? "Imagem: " : "" }}{{ title || slug.replaceAll("_", " ") }}
          <span class="legacy-edit-badge"
            >{{ loaded && !pageExists ? "Criar" : "Editar" }}
            {{ media ? "Imagem" : "Página" }}</span
          >
        </h1>
        <p v-if="saveNotice" class="alert alert-info" role="status">
          {{ saveNotice }}
        </p>
        <p v-if="loading" role="status">Carregando…</p>
        <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>
        <RouterLink
          v-if="loginRequired"
          :to="{ path: '/p/login', query: { redirect: route.fullPath } }"
          >Fazer login para continuar</RouterLink
        >
        <template v-if="loaded && !loading && !loginRequired">
          <ValidatedForm v-if="!historyMode" id="frm_edit" @submit="save">
            <label v-if="!media" class="form-label d-block mb-3">
              Título da página
              <input
                v-model="title"
                @change="checkTitleAddress"
                name="nome"
                class="form-control"
                :disabled="busy"
                maxlength="250"
                required
              />
            </label>
            <input v-else type="hidden" name="nome" :value="title" /><input
              type="hidden"
              name="nome_url"
              :value="slug"
            />
            <p v-if="hasHonorTemplate" class="alert alert-warning">
              <b>Nota:</b> Não colocar respostas nas especialidades. O foco
              desta página é somente as perguntas conforme o manual.
            </p>
            <template v-if="media">
              <div class="legacy-image-editor">
                <button
                  type="button"
                  class="legacy-image-picker"
                  :aria-label="
                    mediaPreview ? 'Trocar Imagem' : 'Adicionar imagem'
                  "
                  :disabled="busy"
                  @click="imageInput?.click()"
                >
                  <img v-if="mediaPreview" :src="mediaPreview" :alt="title" />
                  <span v-else class="legacy-image-placeholder"
                    >adicionar imagem</span
                  >
                </button>
                <input
                  ref="imageInput"
                  type="file"
                  class="visually-hidden"
                  aria-label="Enviar imagem"
                  accept=".jpg,.jpeg,.png,.svg"
                  :disabled="busy"
                  @change="upload"
                />
              </div>
              <div v-if="mediaPreview" class="form-actions mt-2">
                <button
                  type="button"
                  class="btn btn-danger"
                  :disabled="busy"
                  @click="removeImage"
                >
                  Remover Imagem
                </button>
                <button
                  type="button"
                  class="btn btn-primary"
                  :disabled="busy"
                  @click="imageInput?.click()"
                >
                  Trocar Imagem
                </button>
              </div>
              <p v-if="busy" role="status">Aguarde…</p>
            </template>
            <template v-else>
              <MarkdownEditor
                v-model="source"
                :key="slug"
                :disabled="busy"
              />
              <div class="form-actions editor-form-actions mt-2">
                <button
                  v-if="aiAvailable && api.state.user && !redirectSlug"
                  type="button"
                  class="btn btn-outline-primary"
                  :disabled="busy"
                  @click="openAi"
                >
                  Sugerir com IA
                </button>
                <button
                  type="button"
                  class="btn btn-warning"
                  :disabled="!loaded || loading || busy"
                  @click="preview"
                >
                  <i class="bi bi-eye" aria-hidden="true"></i> Visualizar
                </button>
                <button class="btn btn-primary" :disabled="busy">
                  {{ busy ? "Aguarde…" : "Salvar" }}
                </button>
              </div>
            </template>
          </ValidatedForm>
          <template v-else>
            <p v-if="!revisions.length">Ainda não há revisões registradas.</p>
            <div class="table-responsive">
              <table v-if="revisions.length" class="table align-middle">
                <thead>
                  <tr>
                    <th>Comparar</th>
                    <th>Revisão</th>
                    <th>Autor</th>
                    <th>Categorias</th>
                    <th class="text-end">Caracteres</th>
                    <th>Data</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="{
                      revision: r,
                      current,
                      removed,
                    } in historyCategories"
                    :key="r.id"
                  >
                    <td>
                      <input
                        v-model="older"
                        type="radio"
                        :value="r.id"
                        name="older"
                        :aria-label="`Versão anterior ${r.id}`"
                      />
                      <input
                        v-model="newer"
                        type="radio"
                        :value="r.id"
                        name="newer"
                        :aria-label="`Versão nova ${r.id}`"
                      />
                    </td>
                    <td>{{ r.id }}</td>
                    <td>
                      <span class="history-author d-inline-flex align-items-center text-nowrap">
                        <AuthorAvatar :photo="r.author_photo" />
                        <RouterLink
                          v-if="r.author_profile_id"
                          :to="'/u/' + r.author_profile_id"
                          ><PlusBadge v-if="r.author_plus_active" />{{ r.author || "Usuário" }}</RouterLink
                        >
                        <span v-else><PlusBadge v-if="r.author_plus_active" />{{ r.author || "Usuário" }}</span>
                      </span>
                    </td>
                    <td class="history-categories">
                      <template v-if="current">
                        <ul
                          v-if="current.length || removed.length"
                          class="list-unstyled d-flex flex-wrap gap-1 mb-0"
                        >
                          <li
                            v-for="category in current"
                            :key="category.key"
                            class="history-category"
                            :class="{
                              'history-category-added': category.added,
                            }"
                          >
                            <template v-if="category.added"
                              ><span aria-hidden="true">+ </span
                              ><span class="visually-hidden"
                                >Adicionada:
                              </span></template
                            >{{ category.title }}
                          </li>
                          <li
                            v-for="category in removed"
                            :key="category.key"
                            class="history-category history-category-removed"
                          >
                            <span aria-hidden="true">− </span
                            ><span class="visually-hidden">Removida: </span
                            >{{ category.title }}
                          </li>
                        </ul>
                        <span v-else class="text-muted">Nenhuma</span>
                      </template>
                      <span v-else class="text-muted">Indisponíveis</span>
                    </td>
                    <td class="history-character-count text-end">
                      {{
                        Array.from(r.source || "").length.toLocaleString(
                          "pt-BR",
                        )
                      }}
                    </td>
                    <td>{{ formatRevisionDate(r.created_at) }}</td>
                    <td>
                      <div class="history-actions d-inline-flex">
                        <button
                          type="button"
                          class="btn btn-sm btn-primary history-action"
                          aria-label="Visualizar"
                          title="Visualizar"
                          @click="showRevision(r)"
                        >
                          <i class="bi bi-search" aria-hidden="true"></i>
                        </button>
                        <button
                          v-if="userRole(api.state.user) !== 'reader'"
                          type="button"
                          class="btn btn-sm btn-secondary history-action"
                          aria-label="Restaurar"
                          title="Restaurar"
                          :disabled="busy"
                          @click="restore(r.id)"
                        >
                          <i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <button
              v-if="before"
              class="btn btn-outline-primary me-2"
              :disabled="busy"
              @click="more"
            >
              Mais revisões</button
            ><button
              v-if="revisions.length > 1"
              class="btn btn-primary"
              @click="showComparison"
            >
              Comparar versões
            </button>
          </template>
        </template>
        <div v-if="error && !loginRequired" class="mt-3">
          <button
            v-if="media && dirty"
            class="btn btn-info me-2"
            :disabled="busy"
            @click="save"
          >
            Salvar novamente</button
          ><button class="btn btn-outline-secondary" @click="load">
            Recarregar
          </button>
          <p v-if="dirty">
            Copie o conteúdo antes de recarregar para preservar suas alterações.
          </p>
        </div>
      </div>
    </section>
    <aside
      v-if="showEditorSidebar"
      class="page-relations"
      aria-label="Opções de edição"
    >
      <CategoryEditor
        v-if="categoryOptions"
        ref="categoryEditor"
        v-model="categories"
        :options="categoryOptions"
        :disabled="busy"
      />
      <PageRedirectEditor
        v-if="supportsRedirect"
        v-model="redirectSlug"
        :source-slug="slug"
        :disabled="busy"
      />
      <PageTemplateEditor
        v-if="templates"
        v-model="templates"
        :disabled="busy"
      />
    </aside>
  </div>
  <WorkspaceModal
    v-if="modal"
    :busy="modal === 'delete' && busy"
    :title="
      modal === 'ai' ? 'Sugerir com IA'
        : modal === 'delete' ? 'Excluir página'
        : modal === 'preview' ? 'Visualizar página'
        : modal === 'compare' ? 'Comparar versões'
        : `Revisão ${selected?.id}`
    "
    @close="closeModal"
  >
    <template v-if="modal === 'ai'">
      <ValidatedForm class="d-grid gap-3" @submit="suggestWithAi">
        <div>
          <label class="form-label" for="ai-prompt">O que a IA deve fazer?</label>
          <textarea
            id="ai-prompt"
            v-model="aiPrompt"
            class="form-control"
            rows="3"
            maxlength="2000"
            placeholder="Ex.: Complete a seção História com informações de fontes oficiais."
            :disabled="aiBusy"
            required
          ></textarea>
        </div>
        <div class="form-check">
          <input id="ai-search" v-model="aiSearch" type="checkbox" class="form-check-input" :disabled="aiBusy" />
          <label class="form-check-label" for="ai-search">Pesquisar fontes na web</label>
        </div>
        <div class="form-actions">
          <button class="btn btn-primary" :disabled="aiBusy || !aiAvailable || !aiPrompt.trim()">Gerar sugestão</button>
        </div>
      </ValidatedForm>
      <p v-if="aiBusy" class="mt-3" role="status">Gerando sugestão…</p>
      <p v-if="aiError" class="alert alert-danger mt-3" role="alert">{{ aiError }}</p>
      <template v-if="aiSuggestion">
        <h3 class="h6 mt-3">Alterações propostas</h3>
        <p v-if="aiSuggestion.source === source">A sugestão manteve o conteúdo atual.</p>
        <pre v-else class="ai-diff border rounded p-3"><template v-if="aiChanges.length"><span
          v-for="(part, index) in aiChanges"
          :key="index"
          :class="{ 'text-bg-success': part.added, 'text-bg-danger': part.removed }"
        >{{ part.value }}</span></template>{{ aiChanges.length ? "" : aiSuggestion.source }}</pre>
        <div v-if="aiSuggestion.sources.length">
          <h3 class="h6">Fontes citadas</h3>
          <ul>
            <li v-for="item in aiSuggestion.sources" :key="item.url">
              <a :href="item.url" target="_blank" rel="noopener noreferrer">{{ item.title }}</a>
            </li>
          </ul>
        </div>
        <button
          v-if="aiSuggestion.source !== source"
          type="button"
          class="btn btn-primary"
          :disabled="!aiAvailable || !api.state.user"
          @click="applyAiSuggestion"
        >Aplicar ao editor</button>
      </template>
    </template>
    <template v-else-if="modal === 'delete'">
      <p>
        Deseja excluir o conteúdo de <strong>{{ title }}</strong
        >?
      </p>
      <p v-if="dirty">
        As alterações ainda não salvas serão descartadas ao confirmar.
      </p>
      <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>
    </template>
    <template v-else-if="modal === 'preview'">
      <p class="text-muted">Prévia das alterações ainda não salvas.</p>
      <p v-if="previewBusy" role="status">Carregando prévia…</p>
      <div v-else-if="previewError" class="alert alert-danger" role="alert">
        {{ previewError }}
        <button type="button" class="btn btn-link" @click="preview">
          Tentar novamente
        </button>
      </div>
      <template v-else
        ><h2>{{ title }}</h2>
        <img
          v-if="media && mediaPreview"
          class="workspace-image-preview"
          :src="mediaPreview"
          :alt="title" />
        <p v-else-if="media">Nenhuma imagem selecionada.</p>
        <div
          v-else
          class="wiki-content"
          @click="
            ($event.target as Element).closest('a') && $event.preventDefault()
          "
          v-html="previewHtml"
      /></template>
    </template>
    <template v-else-if="modal === 'compare'">
      <RevisionComparison
        :changes="changes"
        :older="older"
        :newer="newer"
        :older-revision="olderRevision"
        :newer-revision="newerRevision"
      />
    </template>
    <template v-else-if="selected"
      ><RevisionMetadata :revision="selected" />
      <p v-if="selected.title"><strong>Título da página:</strong> {{ selected.title }}</p>
      <p v-if="selected.redirect_slug">
        <strong>Redirecionar para:</strong> {{ selected.redirect_slug }}
      </p>
      <template v-if="selected.categories">
        <h3 class="h6">Categorias</h3>
        <ul v-if="selected.categories.length">
          <li v-for="category in selected.categories" :key="category.key">
            {{ category.title }}
          </li>
        </ul>
        <p v-else>Nenhuma categoria</p>
      </template>
      <template v-if="selected.templates?.length">
        <h3 class="h6">Templates</h3>
        <section
          v-for="item in selected.templates as PageTemplate[]"
          :key="item.template"
        >
          <strong>{{ templateLabels[item.template] }}</strong>
          <p class="template-summary">{{ describeTemplate(item) }}</p>
        </section>
      </template>
      <p v-if="previewBusy" role="status">Carregando revisão…</p>
      <p v-else-if="previewError" class="alert alert-danger" role="alert">{{ previewError }}</p>
      <div v-if="previewHtml" class="wiki-content" v-html="previewHtml" />
      <details v-if="previewHtml">
        <summary>Código-fonte</summary>
        <pre class="revision-source">{{ selected.source }}</pre>
      </details>
      <pre v-else class="revision-source">{{ selected.source }}</pre>
    </template>
    <template v-if="modal === 'delete'" #footer>
      <button
        type="button"
        class="btn btn-secondary"
        :disabled="busy"
        @click="closeModal"
      >
        Cancelar
      </button>
      <button
        type="button"
        class="btn btn-danger"
        :disabled="busy"
        @click="deletePage"
      >
        {{ busy ? "Excluindo…" : "Excluir página" }}
      </button>
    </template>
  </WorkspaceModal>
</template>

<style scoped>
.editor-form-actions {
  position: sticky;
  bottom: 0;
  z-index: 2;
  background: rgba(255, 255, 255, .7);
  backdrop-filter: blur(1px);
}

.template-summary {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
.workspace-image-preview {
  max-width: 100%;
  height: auto;
}
.history-categories {
  min-width: 10rem;
}
.history-category {
  padding: 2px 6px;
  border-radius: 3px;
  background: #f1f1f1;
  overflow-wrap: anywhere;
}
.history-category-added {
  background: #d3f9d8;
}
.history-category-removed {
  background: #ffe3e3;
}
.history-actions {
  gap: 0.375rem;
}
.history-action {
  display: inline-grid;
  width: 2.25rem;
  height: 2.25rem;
  place-items: center;
  padding: 0;
  font-size: 1rem;
}
.history-author {
  gap: 12px;
}
</style>

<style scoped>
.ai-diff {
  max-height: 22rem;
  white-space: pre-wrap;
}
</style>

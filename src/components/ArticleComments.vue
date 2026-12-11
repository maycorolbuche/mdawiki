<script setup lang="ts">
import { inject, nextTick, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import type { SessionClient } from "../services/session";
import { commentLinks } from "../services/comment-links";
import { formatLocalDateTime } from "../services/revision-date";
import AuthorAvatar from "./AuthorAvatar.vue";
import PlusBadge from "./PlusBadge.vue";

type Comment = {
  id: string;
  author: string | null;
  photo: string | null;
  profile_id: string | null;
  plus: boolean;
  body: string | null;
  reply_to: string | null;
  deleted: boolean;
  edited: boolean;
  created_at: string;
  can_edit: boolean;
  can_delete: boolean;
};
type Thread = Comment & { replies: Comment[] };

const props = defineProps<{ slug: string }>();
const api = inject<SessionClient>("session")!;
const route = useRoute();
const hostname = typeof window === "undefined" ? "" : window.location.hostname;
const endpoint = "/pages/" + encodeURIComponent(props.slug) + "/comments";
const threads = ref<Thread[]>([]);
const next = ref<string | null>(null);
const draft = ref("");
const target = ref<{ action: "update" | "new"; comment: Comment }>();
const responseText = ref("");
const deleting = ref<Comment>();
const loading = ref(false);
const saving = ref(false);
const error = ref("");
let loadVersion = 0;

async function load(before?: string) {
  const version = ++loadVersion;
  loading.value = true;
  error.value = "";
  const query = new URLSearchParams();
  if (before) query.set("before", before);
  const focus = route.query.comment;
  if (!before && typeof focus === "string" && /^[1-9][0-9]{0,18}$/.test(focus))
    query.set("comment", focus);
  try {
    const result: { items: Thread[]; next: string | null } = await api.request(
      endpoint + "?" + query,
    );
    if (version !== loadVersion) return;
    const existing = before ? threads.value : [];
    const seen = new Set(existing.map((comment) => comment.id));
    threads.value = [
      ...existing,
      ...result.items.filter((comment) => !seen.has(comment.id)),
    ];
    next.value = result.next;
    if (query.has("comment")) {
      await nextTick();
      document.getElementById("comentario-" + focus)?.scrollIntoView();
    }
  } catch (cause) {
    if (version === loadVersion) error.value = (cause as Error).message;
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}

onMounted(() => {
  void load();
  watch(
    () => api.state.user?.ID,
    () => {
      void load();
    },
  );
});

function openEditor(action: "new" | "update", comment: Comment) {
  deleting.value = undefined;
  target.value = { action, comment };
  responseText.value = action === "update" ? (comment.body ?? "") : "";
}

async function save(
  action: "new" | "update" | "delete",
  body = "",
  comment?: Comment,
) {
  if (saving.value || (action !== "delete" && !body.trim())) return;
  saving.value = true;
  error.value = "";
  try {
    await api.request(endpoint, "POST", {
      action,
      body,
      ...(action === "new" && comment ? { parent_id: comment.id } : {}),
      ...(action !== "new" && comment ? { id: comment.id } : {}),
    });
    if (!comment) draft.value = "";
    target.value = undefined;
    deleting.value = undefined;
    await load();
  } catch (cause) {
    error.value = (cause as Error).message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section
    id="comentarios"
    class="comments"
    aria-labelledby="comentarios-titulo"
    :aria-busy="loading"
  >
    <h2 id="comentarios-titulo" class="h4">Comentários</h2>
    <p v-if="error" class="alert alert-danger" role="alert">
      {{ error }}
      <button type="button" class="btn btn-link p-0 ms-2" @click="load()">
        Atualizar comentários
      </button>
    </p>
    <form
      v-if="api.state.user"
      class="mb-4"
      novalidate
      @submit.prevent="save('new', draft)"
    >
      <label for="novo-comentario" class="form-label"
        >Escreva um comentário</label
      >
      <textarea
        id="novo-comentario"
        v-model="draft"
        class="form-control mb-2"
        rows="3"
        maxlength="4000"
      ></textarea>
      <div class="d-flex justify-content-end">
        <button class="btn btn-primary" :disabled="saving || !draft.trim()">
          Publicar comentário
        </button>
      </div>
    </form>
    <p v-else-if="api.state.confirmed">
      <RouterLink
        :to="{
          path: '/p/login',
          query: {
            redirect:
              route.path +
              route.fullPath.slice(route.path.length).split('#')[0] +
              '#comentarios',
          },
        }"
        >Entre para comentar</RouterLink
      >
    </p>

    <p v-if="loading && !threads.length" role="status">
      Carregando comentários…
    </p>
    <p v-else-if="!threads.length && !error" class="text-body-secondary">
      Ainda não há comentários.
    </p>
    <div v-for="thread in threads" :key="thread.id" class="border rounded mb-3">
      <article
        v-for="comment in [thread, ...thread.replies]"
        :id="'comentario-' + comment.id"
        :key="comment.id"
        class="p-3"
        :class="{ 'border-top ms-3 ms-md-4': comment.id !== thread.id }"
      >
        <p v-if="comment.deleted" class="mb-0 fst-italic text-body-secondary">
          Comentário excluído
        </p>
        <template v-else>
          <header class="d-flex align-items-center gap-2 mb-2">
            <AuthorAvatar :photo="comment.photo" />
            <div>
              <RouterLink
                v-if="comment.profile_id"
                :to="'/u/' + comment.profile_id"
                class="fw-semibold"
              >
                <PlusBadge v-if="comment.plus" />{{ comment.author }}
              </RouterLink>
              <span v-else class="fw-semibold"
                ><PlusBadge v-if="comment.plus" />{{ comment.author }}</span
              >
              <small class="d-block text-body-secondary">
                <time :datetime="comment.created_at">{{
                  formatLocalDateTime(comment.created_at)
                }}</time>
                <span v-if="comment.edited"> · Editado</span>
              </small>
            </div>
          </header>
          <p v-if="comment.reply_to" class="mb-1 small text-body-secondary">
            Em resposta a {{ comment.reply_to }}
          </p>
          <p class="comment-text mb-2"><template v-for="(part, index) in commentLinks(comment.body ?? '', hostname)" :key="index"><a
              v-if="part.href"
              :href="part.href"
              :target="part.external ? '_blank' : undefined"
              :rel="part.external ? 'noopener noreferrer' : undefined"
            >{{ part.text }}</a><template v-else>{{ part.text }}</template></template></p>
          <div v-if="api.state.user" class="d-flex flex-wrap gap-3">
            <button
              type="button"
              class="btn btn-link btn-sm p-0"
              @click="openEditor('new', comment)"
            >
              Responder
            </button>
            <button
              v-if="comment.can_edit"
              type="button"
              class="btn btn-link btn-sm p-0"
              @click="openEditor('update', comment)"
            >
              Editar
            </button>
            <button
              v-if="comment.can_delete"
              type="button"
              class="btn btn-link btn-sm text-danger p-0"
              @click="
                target = undefined;
                deleting = comment;
              "
            >
              Excluir
            </button>
          </div>
          <form
            v-if="target?.comment.id === comment.id"
            class="mt-3"
            novalidate
            @submit.prevent="save(target.action, responseText, comment)"
          >
            <label :for="'texto-' + comment.id" class="form-label">{{
              target.action === "update"
                ? "Editar comentário"
                : "Escreva sua resposta"
            }}</label>
            <textarea
              :id="'texto-' + comment.id"
              v-model="responseText"
              class="form-control mb-2"
              rows="3"
              maxlength="4000"
            ></textarea>
            <div class="d-flex justify-content-end gap-2">
              <button
                type="button"
                class="btn btn-outline-secondary"
                :disabled="saving"
                @click="target = undefined"
              >
                Cancelar
              </button>
              <button
                class="btn btn-primary"
                :disabled="saving || !responseText.trim()"
              >
                {{
                  target.action === "update"
                    ? "Salvar edição"
                    : "Publicar resposta"
                }}
              </button>
            </div>
          </form>
          <div
            v-if="deleting?.id === comment.id"
            class="alert alert-warning mt-3 mb-0"
          >
            <p>Excluir este comentário?</p>
            <div class="d-flex justify-content-end gap-2">
              <button
                type="button"
                class="btn btn-outline-secondary"
                :disabled="saving"
                @click="deleting = undefined"
              >
                Cancelar
              </button>
              <button
                type="button"
                class="btn btn-danger"
                :disabled="saving"
                @click="save('delete', '', comment)"
              >
                Confirmar exclusão
              </button>
            </div>
          </div>
        </template>
      </article>
    </div>
    <button
      v-if="next"
      type="button"
      class="btn btn-outline-secondary"
      :disabled="loading"
      @click="load(next)"
    >
      Carregar mais comentários
    </button>
  </section>
</template>

<style scoped>
.comment-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
article {
  scroll-margin-top: 5rem;
}
@media print {
  section {
    display: none;
  }
}
</style>

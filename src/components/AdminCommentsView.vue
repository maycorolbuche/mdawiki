<script setup lang="ts">
import { inject, onMounted, ref } from 'vue'
import type { SessionClient } from '../services/session'
import { formatBrasiliaDateTime } from '../services/revision-date'

type Comment = {
  id: string
  slug: string | null
  title: string
  author: string
  body: string
  created_at: string
  deleted_at: string | null
  history: { comment: string; datetime: string }[]
}

const api = inject<SessionClient>('session')!
const items = ref<Comment[]>([])
const next = ref<string | null>(null)
const loading = ref(false)
const error = ref('')

async function load(before?: string) {
  loading.value = true
  error.value = ''
  try {
    const result: { items: Comment[]; next: string | null } = await api.request('/admin/comments' + (before ? '?before=' + before : ''))
    items.value = before ? [...items.value, ...result.items] : result.items
    next.value = result.next
  } catch (cause) {
    error.value = (cause as Error).message
  } finally {
    loading.value = false
  }
}

onMounted(() => { void load() })
</script>

<template>
  <p><RouterLink to="/a">Voltar à administração</RouterLink></p>
  <p v-if="error" class="alert alert-danger" role="alert">
    {{ error }}
    <button type="button" class="btn btn-link p-0 ms-2" @click="load()">Tentar novamente</button>
  </p>
  <p v-if="loading" role="status">Carregando comentários…</p>
  <p v-else-if="!items.length && !error">Nenhum comentário registrado.</p>
  <article v-for="comment in items" :key="comment.id" class="border rounded p-3 mb-3">
    <h2 class="h6">
      <RouterLink
        v-if="comment.slug && !comment.deleted_at"
        :to="{ path: '/' + encodeURIComponent(comment.slug) + '/', query: { comment: comment.id }, hash: '#comentario-' + comment.id }"
      >{{ comment.title }}</RouterLink>
      <span v-else>{{ comment.title }}</span>
      <span v-if="comment.deleted_at" class="badge text-bg-secondary ms-2">Excluído</span>
    </h2>
    <p class="small text-body-secondary mb-2">#{{ comment.id }} · {{ comment.author }} · {{ formatBrasiliaDateTime(comment.created_at) }}</p>
    <p class="comment-text mb-2">{{ comment.body }}</p>
    <p v-if="comment.deleted_at" class="small text-body-secondary mb-2">Excluído em {{ formatBrasiliaDateTime(comment.deleted_at) }}</p>
    <details v-if="comment.history.length">
      <summary>Versões anteriores ({{ comment.history.length }})</summary>
      <ol class="mt-2 mb-0">
        <li v-for="(revision, index) in comment.history" :key="index">
          <time class="small text-body-secondary" :datetime="revision.datetime">{{ formatBrasiliaDateTime(revision.datetime) }}</time>
          <p class="comment-text">{{ revision.comment }}</p>
        </li>
      </ol>
    </details>
  </article>
  <button v-if="next" class="btn btn-outline-secondary" type="button" :disabled="loading" @click="load(next)">Carregar mais</button>
</template>

<style scoped>
.comment-text { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>

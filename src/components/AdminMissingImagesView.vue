<script setup lang="ts">
import { inject, onMounted, ref } from 'vue'
import type { SessionClient } from '../services/session'

type MissingImage = { id: number | string; slug: string; title: string; revisions: number | string }
type Result = { items: MissingImage[]; next_offset: number | null }

const api = inject<SessionClient>('session')!
const endpoint = '/admin/non-existent-images'
const rows = ref<MissingImage[]>([])
const next = ref<number | null>(null)
const busy = ref(false), error = ref(''), success = ref('')

async function load() {
  busy.value = true
  error.value = ''
  try {
    const result: Result = await api.request(endpoint + '?offset=' + (next.value ?? 0))
    rows.value.push(...result.items)
    next.value = result.next_offset
  } catch (failure) {
    error.value = (failure as Error).message
  } finally {
    busy.value = false
  }
}

async function remove(image: MissingImage) {
  if (!window.confirm(`Remover definitivamente o cadastro de “${image.title}”, suas revisões e os registros de arquivo sem outros vínculos?`)) return
  busy.value = true
  error.value = ''
  success.value = ''
  try {
    await api.request(endpoint, 'POST', { id: image.id })
    rows.value = rows.value.filter(row => row.id !== image.id)
    if (next.value !== null) next.value--
    success.value = `Imagem “${image.title}” removida.`
  } catch (failure) {
    error.value = (failure as Error).message
  } finally {
    busy.value = false
  }
}

onMounted(load)
</script>

<template>
  <p><RouterLink to="/a">Voltar à administração</RouterLink></p>
  <p v-if="busy" role="status">Processando…</p>
  <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>
  <p v-if="success" class="alert alert-success" role="status">{{ success }}</p>
  <p v-if="!busy && !error && !rows.length">Nenhuma imagem inexistente encontrada.</p>
  <div v-if="rows.length" class="table-responsive">
    <table class="table align-middle">
      <thead><tr><th scope="col">Imagem</th><th scope="col">Revisões</th><th scope="col">Ações</th></tr></thead>
      <tbody>
        <tr v-for="image in rows" :key="image.id">
          <td><RouterLink class="text-danger" :to="'/i/' + encodeURIComponent(image.slug)">{{ image.title }}</RouterLink></td>
          <td>{{ image.revisions }}</td>
          <td><button type="button" class="btn btn-sm btn-outline-danger"
            :disabled="busy" @click="remove(image)">Remover</button></td>
        </tr>
      </tbody>
    </table>
  </div>
  <button v-if="next !== null" type="button" class="btn btn-outline-primary" :disabled="busy" @click="load">Carregar mais</button>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import type { SessionClient } from '../services/session'

type MissingPage = { id: string; slug: string; title: string; reference_count: number | string }
type Result = { items: MissingPage[]; total: number; page: number; page_size: number }

const api = inject<SessionClient>('session')!
const result = ref<Result>()
const search = ref('')
const appliedSearch = ref('')
type Sort = { field: 'title' | 'references'; order: 'asc' | 'desc' }
const sort = ref<Sort>({ field: 'references', order: 'desc' })
const busy = ref(false)
const error = ref('')
const pages = computed(() => result.value ? Math.max(1, Math.ceil(result.value.total / result.value.page_size)) : 1)
const number = new Intl.NumberFormat('pt-BR')

async function load(page = 1, nextSort = sort.value) {
  busy.value = true
  error.value = ''
  try {
    const query = new URLSearchParams({ q: appliedSearch.value, sort: nextSort.field, order: nextSort.order, page: String(page) })
    result.value = await api.request('/admin/non-existent-pages?' + query)
    sort.value = nextSort
  } catch (failure) {
    error.value = (failure as Error).message
  } finally {
    busy.value = false
  }
}

function sortBy(field: Sort['field']) {
  const order = sort.value.field === field
    ? (sort.value.order === 'asc' ? 'desc' : 'asc')
    : (field === 'title' ? 'asc' : 'desc')
  void load(1, { field, order })
}

function ariaSort(field: Sort['field']) {
  if (sort.value.field !== field) return undefined
  return sort.value.order === 'asc' ? 'ascending' : 'descending'
}

function applySearch() {
  appliedSearch.value = search.value
  void load()
}

onMounted(() => { void load() })
</script>

<template>
  <RouterLink to="/a">Voltar à administração</RouterLink>
  <form class="my-3" @submit.prevent="applySearch">
    <label for="admin-missing-page-search" class="form-label">Buscar pelo nome da página</label>
    <div class="input-group">
      <input id="admin-missing-page-search" v-model="search" class="form-control" type="search" maxlength="250">
      <button type="submit" class="btn btn-outline-primary" :disabled="busy">Buscar</button>
    </div>
  </form>
  <p v-if="busy" role="status">Carregando…</p>
  <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>
  <template v-if="result">
    <p v-if="!result.items.length">Nenhuma página inexistente encontrada.</p>
    <div v-else class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th scope="col" :aria-sort="ariaSort('title')">
              <button type="button" class="btn btn-link text-reset text-decoration-none fw-bold p-0"
                :aria-label="ariaSort('title') === 'ascending' ? 'Ordenar nomes de Z a A' : 'Ordenar nomes de A a Z'"
                :disabled="busy" @click="sortBy('title')">
                Nome <i v-if="ariaSort('title')" class="bi" :class="sort.order === 'asc' ? 'bi-arrow-up' : 'bi-arrow-down'" aria-hidden="true" />
              </button>
            </th>
            <th scope="col">Endereço</th>
            <th scope="col" class="text-end" :aria-sort="ariaSort('references')">
              <button type="button" class="btn btn-link text-reset text-decoration-none fw-bold p-0"
                :aria-label="ariaSort('references') === 'ascending' ? 'Ordenar referências da maior para a menor' : 'Ordenar referências da menor para a maior'"
                :disabled="busy" @click="sortBy('references')">
                Referências <i v-if="ariaSort('references')" class="bi" :class="sort.order === 'asc' ? 'bi-arrow-up' : 'bi-arrow-down'" aria-hidden="true" />
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in result.items" :key="item.id">
            <td class="text-break">
              <RouterLink :to="'/' + encodeURIComponent(item.slug) + '/'" target="_blank" rel="noopener" class="text-danger">
                {{ item.title }} <i class="bi bi-box-arrow-up-right" aria-hidden="true" />
              </RouterLink>
            </td>
            <td class="text-break">/{{ item.slug }}/</td>
            <td class="text-end">{{ number.format(Number(item.reference_count)) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="pages > 1" class="d-flex align-items-center gap-2">
      <button type="button" class="btn btn-outline-secondary" :disabled="busy || result.page <= 1" @click="load(result.page - 1)">Anterior</button>
      <span>{{ result.page }} de {{ pages }}</span>
      <button type="button" class="btn btn-outline-secondary" :disabled="busy || result.page >= pages" @click="load(result.page + 1)">Próxima</button>
    </div>
  </template>
</template>

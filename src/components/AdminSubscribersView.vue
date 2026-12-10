<script setup lang="ts">
import { inject, onMounted, ref } from 'vue'
import type { SessionClient } from '../services/session'

type Subscriber = {
  id: number
  public_id: string
  name: string
  email: string
  is_active: boolean
  lifetime: boolean
  order_id: string | null
  starts_at: string | null
  ends_at: string | null
  editable: boolean
}
const api = inject<SessionClient>('session')!
const status = ref<'active' | 'former'>('active')
const items = ref<Subscriber[]>([])
const next = ref<number | null>(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const success = ref('')
const selected = ref<Subscriber>()
const start = ref('')
const end = ref('')
const timezone = 'America/Sao_Paulo'
const displayFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: timezone })
const inputFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})
const display = (date: string | null) => date ? displayFormat.format(new Date(date)) : '—'
const inputDate = (date: string | null) => date ? inputFormat.format(new Date(date)).replace(' ', 'T') : ''
const withSeconds = (date: string) => date.length === 16 ? date + ':00' : date

async function load(after?: number) {
  loading.value = true
  error.value = ''
  try {
    const result: { items: Subscriber[]; next: number | null } = await api.request(
      '/admin/subscribers?' + new URLSearchParams({ status: status.value, after: String(after ?? 0) }),
    )
    items.value = after ? [...items.value, ...result.items] : result.items
    next.value = result.next
  } catch (cause) {
    error.value = (cause as Error).message
  } finally {
    loading.value = false
  }
}

function show(list: 'active' | 'former') {
  if (status.value === list) return
  status.value = list
  selected.value = undefined
  success.value = ''
  items.value = []
  next.value = null
  void load()
}

function edit(item: Subscriber) {
  selected.value = item
  start.value = inputDate(item.starts_at)
  end.value = inputDate(item.ends_at)
  error.value = ''
  success.value = ''
}

async function save() {
  const item = selected.value
  if (!item || saving.value || loading.value) return
  if (!start.value || !end.value || withSeconds(end.value) <= withSeconds(start.value)) {
    error.value = 'Informe o início e um término posterior.'
    return
  }
  saving.value = true
  error.value = ''
  try {
    await api.request('/admin/subscribers', 'POST', {
      user_id: item.id, order_id: item.order_id,
      starts_at: withSeconds(start.value), ends_at: withSeconds(end.value),
      original_starts_at: item.starts_at, original_ends_at: item.ends_at,
    })
    selected.value = undefined
    success.value = 'Vigência atualizada.'
    await load()
  } catch (cause) {
    error.value = (cause as Error).message
  } finally {
    saving.value = false
  }
}

onMounted(() => { void load() })
</script>

<template>
  <p><RouterLink to="/a">Voltar à administração</RouterLink></p>
  <div class="btn-group mb-3" role="group" aria-label="Lista de assinantes">
    <button type="button" class="btn btn-outline-primary" :class="{ active: status === 'active' }"
      :aria-pressed="status === 'active'" :disabled="loading || saving" @click="show('active')">Assinantes ativos</button>
    <button type="button" class="btn btn-outline-primary" :class="{ active: status === 'former' }"
      :aria-pressed="status === 'former'" :disabled="loading || saving" @click="show('former')">Ex-assinantes</button>
  </div>
  <p v-if="success" class="alert alert-success" role="status">{{ success }}</p>
  <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>
  <form v-if="selected" class="border rounded p-3 mb-3" novalidate @submit.prevent="save">
    <h2 class="h6">Editar vigência de {{ selected.name }}</h2>
    <p class="small text-body-secondary">Horário de Brasília</p>
    <div class="row g-3">
      <div class="col-md-6">
        <label for="subscriber-start" class="form-label">Início da vigência</label>
        <input id="subscriber-start" v-model="start" class="form-control" type="datetime-local" step="1" required>
      </div>
      <div class="col-md-6">
        <label for="subscriber-end" class="form-label">Término da vigência</label>
        <input id="subscriber-end" v-model="end" class="form-control" type="datetime-local" step="1" required>
      </div>
    </div>
    <div class="d-flex gap-2 justify-content-end mt-3">
      <button type="button" class="btn btn-outline-secondary" :disabled="saving" @click="selected = undefined">Cancelar</button>
      <button class="btn btn-primary" :disabled="saving || loading">Salvar vigência</button>
    </div>
  </form>
  <p v-if="loading" role="status">Carregando assinantes…</p>
  <p v-else-if="!items.length && !error">{{ status === 'active' ? 'Nenhum assinante ativo.' : 'Nenhum ex-assinante.' }}</p>
  <div v-if="items.length" class="table-responsive">
    <table class="table align-middle">
      <thead><tr><th scope="col">Usuário</th><th scope="col">Início</th><th scope="col">Término</th><th scope="col">Ações</th></tr></thead>
      <tbody>
        <tr v-for="item in items" :key="item.id">
          <td>
            <RouterLink v-if="item.is_active" :to="'/u/' + item.public_id">{{ item.name }}</RouterLink>
            <span v-else>{{ item.name }}</span>
            <small class="d-block text-body-secondary">{{ item.email }}</small>
          </td>
          <td>{{ display(item.starts_at) }}</td>
          <td><span v-if="item.lifetime" class="badge text-bg-primary">Vitalício</span><template v-else>{{ display(item.ends_at) }}</template></td>
          <td>
            <button v-if="item.editable" type="button" class="btn btn-sm btn-outline-secondary"
              :disabled="saving || loading" @click="edit(item)">Editar vigência</button>
            <span v-else-if="item.lifetime" class="small text-body-secondary">Administrador</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <button v-if="next" type="button" class="btn btn-outline-secondary" :disabled="loading || saving" @click="load(next)">Carregar mais</button>
  <button v-if="error && !selected" type="button" class="btn btn-outline-secondary" :disabled="loading" @click="load()">Atualizar lista</button>
</template>

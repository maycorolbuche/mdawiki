<script setup lang="ts">
import ValidatedForm from "./ValidatedForm.vue";
import { inject, onMounted, ref } from 'vue'
import type { SessionClient } from '../services/session'

type Group = { id: number | string; name: string; slug: string; terms: string[] }

const api = inject<SessionClient>('session')!
const endpoint = '/admin/disambiguations'
const groups = ref<Group[]>([])
const id = ref<Group['id'] | null>(null)
const name = ref('')
const terms = ref('')
const busy = ref(false)
const error = ref('')
const success = ref('')
const selected = ref<Group>()

function edit(group?: Group) {
  id.value = group?.id ?? null
  name.value = group?.name ?? ''
  terms.value = group?.terms.join('\n') ?? ''
  success.value = ''
}

async function load() {
  busy.value = true
  error.value = ''
  try {
    groups.value = await api.request(endpoint)
  } catch (failure) {
    error.value = (failure as Error).message
  } finally {
    busy.value = false
  }
}

async function save() {
  busy.value = true
  error.value = ''
  success.value = ''
  try {
    const group: Group = await api.request(endpoint, 'POST', {
      id: id.value,
      name: name.value,
      terms: terms.value.split(/\r?\n/).map(term => term.trim()).filter(Boolean),
    })
    groups.value = [...groups.value.filter(item => String(item.id) !== String(group.id)), group]
      .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
    edit()
    success.value = 'Desambiguação salva.'
  } catch (failure) {
    error.value = (failure as Error).message
  } finally {
    busy.value = false
  }
}

async function remove() {
  const group = selected.value
  if (!group || busy.value) return
  busy.value = true
  error.value = ''
  success.value = ''
  try {
    await api.request(endpoint, 'POST', { action: 'delete', id: group.id })
    groups.value = groups.value.filter(item => String(item.id) !== String(group.id))
    if (String(id.value) === String(group.id)) edit()
    selected.value = undefined
    success.value = 'Desambiguação excluída.'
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
  <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>
  <p v-if="success" class="alert alert-success" role="status">{{ success }}</p>
  <ValidatedForm class="mb-4" @submit="save">
    <h2>{{ id === null ? 'Nova desambiguação' : 'Editar desambiguação' }}</h2>
    <fieldset :disabled="busy">
      <div class="mb-3">
        <label for="disambiguation-name" class="form-label">Nome</label>
        <input id="disambiguation-name" v-model="name" class="form-control" required maxlength="250">
      </div>
      <div class="mb-3">
        <label for="disambiguation-terms" class="form-label">Termos</label>
        <textarea id="disambiguation-terms" v-model="terms" class="form-control" rows="4"
          aria-describedby="disambiguation-terms-help" required />
        <div id="disambiguation-terms-help" class="form-text">
          Um termo por linha. O artigo entra no grupo quando o título contém qualquer um dos termos como palavra ou expressão completa.
        </div>
      </div>
      <div class="form-actions">
        <button v-if="id !== null" class="btn btn-outline-secondary" type="button" @click="edit()">Cancelar</button>
        <button class="btn btn-primary" type="submit">Salvar</button>
      </div>
    </fieldset>
  </ValidatedForm>
  <p v-if="busy" role="status">Processando…</p>
  <p v-else-if="!groups.length && !error">Nenhuma desambiguação cadastrada.</p>
  <div v-if="selected" class="alert alert-warning" role="region" aria-label="Confirmar exclusão">
    <p>Excluir a desambiguação <strong>{{ selected.name }}</strong>? Os artigos vinculados serão preservados.</p>
    <button type="button" class="btn btn-danger me-2" :disabled="busy" @click="remove">Confirmar exclusão</button>
    <button type="button" class="btn btn-outline-secondary" :disabled="busy" @click="selected = undefined">Cancelar</button>
  </div>
  <div v-if="groups.length" class="table-responsive">
    <table class="table align-middle">
      <thead><tr><th scope="col">Nome</th><th scope="col">Termos</th><th scope="col">Ações</th></tr></thead>
      <tbody>
        <tr v-for="group in groups" :key="group.id">
          <td><RouterLink :to="'/d/' + encodeURIComponent(group.slug)">{{ group.name }}</RouterLink></td>
          <td>{{ group.terms.join(', ') }}</td>
          <td>
            <button class="btn btn-sm btn-outline-primary me-2" type="button" :disabled="busy" @click="edit(group)">Editar</button>
            <button class="btn btn-sm btn-outline-danger" type="button" :disabled="busy" @click="selected = group">Excluir</button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

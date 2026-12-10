<script setup lang="ts">
import { inject, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import type { Snapshot } from '../types/page'
import type { SessionClient } from '../services/session'

type Format = 'json' | 'xml'
const route = useRoute()
const snapshot = inject<Snapshot>('snapshot')!
const session = inject<SessionClient>('session')!
const formats: Format[] = ['json', 'xml']
const busy = ref<Format>()
const error = ref('')
const access = ref<'login' | 'plus'>()

onMounted(() => {
  document.title = 'Materiais para Desenvolvedores — MDAWiki'
})

async function download(format: Format) {
  if (busy.value) return
  busy.value = format
  error.value = ''
  access.value = undefined
  try {
    const url = snapshot.apiBaseUrl.replace(/\/$/, '') + '/v1/developer-materials/especialidades?format=' + format
    const response = await fetch(url, {
      credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(30000),
    })
    if (response.status === 401) {
      access.value = 'login'
      error.value = 'Este download é exclusivo para assinantes Plus. Faça login para continuar.'
      return
    }
    if (response.status === 403) {
      const payload = await response.json()
      if (payload.error?.code === 'plus_required') {
        access.value = 'plus'
        error.value = 'Você precisa de uma assinatura Plus ativa para baixar este material.'
        return
      }
    }
    const contentType = response.headers.get('Content-Type')?.split(';', 1)[0]?.trim()
    if (!response.ok || contentType !== 'application/' + format) throw new Error('Falha ao baixar material.')
    const file = URL.createObjectURL(await response.blob())
    const link = document.createElement('a')
    link.href = file
    link.download = 'mdawiki-especialidades.' + format
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(file), 1000)
  } catch {
    error.value = 'Não foi possível baixar o material. Tente novamente.'
  } finally {
    busy.value = undefined
  }
}
</script>

<template>
  <article class="card article-card">
    <div class="article-body">
      <h1>Materiais para Desenvolvedores</h1>
      <div class="alert alert-info d-flex flex-wrap align-items-center justify-content-between gap-2">
        <span>
          <span class="badge text-bg-primary me-1">Plus</span>
          Os downloads desta página são exclusivos para assinantes Plus.
        </span>
        <RouterLink v-if="session.state.confirmed && !session.state.plus?.active"
          class="btn btn-sm btn-primary" to="/p/plus">Contratar Plus</RouterLink>
      </div>
      <div v-if="error" class="alert alert-danger" role="alert">
        {{ error }}
        <RouterLink v-if="access === 'login'" class="ms-1"
          :to="{ path: '/p/login', query: { redirect: route.fullPath } }">Fazer login</RouterLink>
        <RouterLink v-else-if="access === 'plus'" class="ms-1" to="/p/plus">Conheça o Plus</RouterLink>
      </div>
      <section class="card" aria-labelledby="developer-specialties">
        <div class="card-body">
          <h2 id="developer-specialties" class="h5">Especialidades</h2>
          <p>Páginas públicas da categoria Especialidades, com título, endereço e conteúdo em Markdown.</p>
          <div class="d-flex flex-wrap gap-2">
            <button v-for="format in formats" :key="format" type="button" class="btn btn-outline-primary"
              :disabled="Boolean(busy)" @click="download(format)">
              <i class="bi bi-download me-1" aria-hidden="true"></i>
              {{ busy === format ? 'Preparando ' + format.toUpperCase() + '…' : 'Baixar ' + format.toUpperCase() }}
            </button>
          </div>
        </div>
      </section>
    </div>
  </article>
</template>

<script setup lang="ts">
import SearchHighlight from './SearchHighlight.vue'
import ImageGalleryDetails from './ImageGalleryDetails.vue'
import publicLists from '../../config/public-lists.json'
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { RequestError, type SessionClient } from '../services/session'
const route = useRoute(), router = useRouter(), api = inject<SessionClient>('session')!
const mode = computed(() => String(route.meta.action)), rows = ref<any[]>([]), stats = ref<Record<string, number>>({}), busy = ref(false), error = ref(''), loginRequired = ref(false), next = ref<number | null>(null), term = ref(''), selected = ref<any>(null)
const types = [['paginas','Páginas'],['categorias','Categorias'],['imagens','Imagens'],['videos','Vídeos'],['documentacao','Documentação'],['listas','Listas'],['links_inexistentes','Páginas inexistentes'],['paginas_sem_categoria','Páginas sem categoria'],['redirecionamentos','Redirecionamentos'],['imagens_sem_pagina','Imagens sem página'],['imagens_inexistentes','Imagens inexistentes']]
const type = computed(() => String(route.meta.catalogType || route.query.type || 'paginas'))
const searchTerm = computed(() => String(route.query.q || route.params.term || '').replace(/^buscar:/i, ''))
const title = computed(() => (route.meta.title || ({ 'list-index': 'Listas', search: 'Localizar na MDAWiki', catalog: types.find(([key]) => key === type.value)?.[1] || 'Listas', statistics: 'Estatísticas', users: 'Usuários', rebuild: 'Atualizar páginas', donate: 'Faça uma Doação', create: 'Nova página' }[mode.value] || 'MDAWiki')) as string)
const missingLinks = computed(() => ['imagens_inexistentes', 'links_inexistentes'].includes(type.value))
const failedThumbnails = ref(new Set<string>())
const filters = ref<Record<string, string>>({})
const userFields = [['NOME','Nome'],['APELIDO','Apelido'],['EMAIL','E-mail'],['CIDADE','Cidade'],['ESTADO','Estado'],['CLUBE','Clube'],['ASSOCIACAO','Associação'],['TIPO_CLUBE','Tipo de clube'],['ATIVO','Ativo'],['HAS_PHOTO','Tem foto']] as const
let generation = 0
async function load(append = false) {
  const current = ++generation; busy.value = true; error.value = ''; loginRequired.value = false
  if (!append) { rows.value = []; next.value = null; selected.value = null; failedThumbnails.value.clear() }
  document.title = `${title.value} — MDAWiki`
  document.querySelector('meta[name="robots"]')?.setAttribute('content', 'noindex,follow')
  try {
    let endpoint = ''
    const params = new URLSearchParams({ limit: '50', offset: String(append ? next.value : 0) })
    if (['donate','create','list-index'].includes(mode.value)) return
    if (mode.value === 'search') { if (!append) term.value = searchTerm.value; params.set('q', searchTerm.value); endpoint = '/search' }
    if (['catalog','public-list'].includes(mode.value) || mode.value === 'rebuild') { endpoint = '/catalog'; params.set('type', mode.value === 'rebuild' ? 'atualizar' : type.value) }
    if (mode.value === 'users') { endpoint = '/users'; for (const [key, value] of Object.entries(filters.value)) if (value) params.set(key, value) }
    if (['users','rebuild'].includes(mode.value)) await api.initialize()
    if (mode.value === 'statistics') { stats.value = await api.request('/statistics'); return }
    const result = await api.request(endpoint + '?' + params)
    if (current !== generation) return
    rows.value = append ? [...rows.value, ...result.items] : result.items; next.value = result.next_offset
  } catch (e) { if (current === generation) { error.value = (e as Error).message; loginRequired.value = e instanceof RequestError && e.status === 401 } }
  finally { if (current === generation) busy.value = false }
}
onMounted(() => load()); watch(() => route.fullPath, () => load())
function search() { void router.push({ path: '/p/busca', query: { q: term.value } }) }
function createPage() { const slug = term.value.trim().replaceAll(' ', '_'); if (!slug || /[/\\?#\x00-\x1f]/.test(slug) || slug.length > 250) { error.value = 'Informe um título válido, sem barras, ? ou #.'; return }; void router.push('/' + encodeURIComponent(slug) + '/editar') }
function rowPath(row: { slug: string }) {
  if (['imagens', 'imagens_inexistentes'].includes(type.value) && mode.value === 'public-list') {
    return '/i/' + encodeURIComponent(row.slug.replace(/^imagem@/i, ''))
  }
  return '/' + encodeURIComponent(row.slug) + '/'
}
function videoUrl(value: string) {
  return /^https?:\/\//i.test(value) ? value : null
}
function videoThumbnail(value: string) {
  if (!videoUrl(value)) return null
  let url: URL
  try { url = new URL(value) } catch { return null }
  const [, action, pathId] = url.pathname.split('/')
  const id = url.hostname === 'youtu.be' ? action
    : /^(?:(?:www|m)\.)?youtube(?:-nocookie)?\.com$/.test(url.hostname)
      ? action === 'watch' ? url.searchParams.get('v') : ['embed', 'shorts'].includes(action) ? pathId : null
      : null
  return id && /^[\w-]{11}$/.test(id) ? 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' : null
}
function changeType(e: Event) { void router.push({ path: '/p/listas', query: { type: (e.target as HTMLSelectElement).value } }) }
async function details(user: any) { busy.value = true; try { selected.value = await api.request('/users/' + user.ID) } catch (e) { error.value = (e as Error).message } finally { busy.value = false } }
async function rebuild(row: any) { busy.value = true; error.value = ''; try { await api.request('/pages/' + encodeURIComponent(row.slug) + '/rebuild', 'POST', {}); rows.value = rows.value.filter(item => item.id !== row.id) } catch (e) { error.value = (e as Error).message } finally { busy.value = false } }
const labels: Record<string, string> = { pages: 'Páginas', images: 'Imagens', categories: 'Categorias', redirects: 'Redirecionamentos', uncategorized: 'Sem categoria', unused_images: 'Imagens sem uso', missing_images: 'Imagens inexistentes', videos: 'Vídeos', documentation: 'Documentação', missing_links: 'Páginas inexistentes', views: 'Acessos' }
</script>
<template>
  <section class="card article-card"><div class="article-body">
    <h1>{{ title }}</h1><p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p><p v-if="busy" role="status">Carregando…</p>
    <RouterLink v-if="loginRequired" :to="{ path: '/p/login', query: { redirect: route.fullPath } }">Fazer login para continuar</RouterLink>
    <form v-if="mode === 'search'" class="input-group mb-4" @submit.prevent="search"><input v-model="term" class="form-control" type="search" aria-label="Termo da busca" maxlength="100" required><button class="btn btn-primary">Pesquisar</button></form>
    <form v-if="mode === 'create'" class="account-fields" @submit.prevent="createPage"><label>Título da nova página<input v-model="term" class="form-control" maxlength="250" required></label><button class="btn btn-primary">Abrir editor</button></form>
    <ul v-if="mode === 'list-index'" class="article-list">
      <li v-for="list in publicLists" :key="list.slug"><RouterLink :to="`/l/${list.slug}`">{{ list.title }}</RouterLink></li>
    </ul>
    <template v-if="mode === 'public-list'">
      <p><RouterLink to="/l">Voltar às listas</RouterLink></p>
      <div v-if="type === 'imagens' || type === 'videos'" class="row row-cols-1 row-cols-sm-2 row-cols-lg-3 row-cols-xxl-4 g-3 mb-3">
        <div v-for="row in rows" :key="row.id" class="col">
          <article class="card h-100 overflow-hidden">
            <RouterLink v-if="type === 'imagens'" :to="rowPath(row)" class="image-tile bg-light" :aria-label="row.title">
              <img v-if="row.image && !failedThumbnails.has(String(row.id))" :src="row.image" :alt="row.title"
                loading="lazy" decoding="async" @error="failedThumbnails.add(String(row.id))">
              <span v-else class="text-body-secondary">{{ row.image ? 'Arquivo indisponível' : 'Sem arquivo' }}</span>
            </RouterLink>
            <a v-else-if="videoUrl(row.url)" :href="videoUrl(row.url)!" class="image-tile bg-light"
              target="_blank" rel="noopener noreferrer" :aria-label="'Abrir vídeo de ' + row.title + ' em nova aba'">
              <img v-if="videoThumbnail(row.url) && !failedThumbnails.has(String(row.id))" :src="videoThumbnail(row.url)!"
                alt="" loading="lazy" decoding="async" @error="failedThumbnails.add(String(row.id))">
              <i v-else class="bi bi-play-circle fs-2" aria-hidden="true" />
            </a>
            <div v-else class="image-tile bg-light text-body-secondary">Vídeo indisponível</div>
            <div class="card-body">
              <h2 class="h6 text-break">
                <RouterLink v-if="type === 'videos'" :to="rowPath(row)">{{ row.title }}</RouterLink>
                <template v-else>{{ row.title }}</template>
              </h2>
              <ImageGalleryDetails v-if="type === 'imagens'" :size-bytes="row.size_bytes" :width="row.width" :height="row.height"
                :extension="row.extension" />
            </div>
          </article>
        </div>
      </div>
      <ul v-else class="article-list">
        <li v-for="row in rows" :key="row.id">
          <template v-if="type === 'redirecionamentos'">
            <RouterLink :to="{ path: rowPath(row), query: { redirect: 'no' } }">{{ row.title }}</RouterLink>
            para
            <RouterLink :to="rowPath({ slug: row.destination })">{{ row.destination_title || row.destination }}</RouterLink>
          </template>
          <RouterLink v-else :to="rowPath(row)" :class="{ 'text-danger': missingLinks }">{{ row.title }}</RouterLink>
        </li>
      </ul>
    </template>
    <select v-if="mode === 'catalog'" class="form-select mb-4" :value="type" aria-label="Lista de páginas" @change="changeType"><option v-for="[key, label] in types" :key="key" :value="key">{{ label }}</option></select>
    <dl v-if="mode === 'statistics'" class="statistics-list"><template v-for="(count, key) in stats" :key="key"><dt>{{ labels[key] || key }}</dt><dd>{{ count }}</dd></template></dl>
    <template v-if="mode === 'users' && !loginRequired">
      <form class="user-filters" @submit.prevent="load()"><label v-for="[key, label] in userFields" :key="key">{{ label }}<select v-if="['TIPO_CLUBE','ATIVO','HAS_PHOTO'].includes(key)" v-model="filters[key]" class="form-select"><option value="">Todos</option><template v-if="key === 'TIPO_CLUBE'"><option>Desbravadores</option><option>Aventureiros</option></template><template v-else><option value="S">Sim</option><option value="N">Não</option></template></select><input v-else v-model="filters[key]" class="form-control" maxlength="150"></label><button class="btn btn-primary" :disabled="busy">Filtrar</button><button type="button" class="btn btn-outline-secondary" @click="filters = {}; load()">Limpar</button></form>
      <div class="table-responsive"><table class="table"><thead><tr><th>Nome</th><th>E-mail</th><th>Cidade</th><th>Clube</th></tr></thead><tbody><tr v-for="user in rows" :key="user.ID"><td><button class="btn btn-link" @click="details(user)">{{ user.NOME }}</button></td><td>{{ user.EMAIL }}</td><td>{{ user.CIDADE }} / {{ user.ESTADO }}</td><td>{{ user.CLUBE }}</td></tr></tbody></table></div>
    </template>
    <ul v-else-if="mode === 'search'" class="directory-list">
      <li v-for="row in rows" :key="row.id" class="d-flex align-items-start gap-3">
        <img v-if="row.image && !failedThumbnails.has(String(row.id))" :src="row.image" alt="" width="80" height="80"
          class="search-result-image" loading="lazy" decoding="async" @error="failedThumbnails.add(String(row.id))">
        <div class="text-break">
          <RouterLink :to="rowPath({ slug: row.redirect_slug || row.slug })">
            <SearchHighlight :text="row.redirect_title || row.title" :term="searchTerm" />
          </RouterLink>
          <small v-if="row.redirect_slug" class="redirect-search-origin">
            (<RouterLink :to="{ path: rowPath(row), query: { redirect: 'no' } }"><SearchHighlight
              :text="row.title" :term="searchTerm" /></RouterLink>)
          </small>
          <p v-if="row.description"><SearchHighlight :text="row.description" :term="searchTerm" /></p>
        </div>
      </li>
    </ul>
    <ul v-else-if="['catalog','rebuild'].includes(mode)" class="directory-list"><li v-for="row in rows" :key="row.id + row.slug"><RouterLink :to="`/${encodeURIComponent(row.slug)}/`">{{ row.title }}</RouterLink><span v-if="row.count" class="badge text-bg-secondary ms-2">{{ row.count }}</span><p v-if="row.description">{{ row.description }}</p><span v-if="row.destination"> → {{ row.destination }}</span><button v-if="mode === 'rebuild'" class="btn btn-sm btn-outline-primary ms-3" :disabled="busy" @click="rebuild(row)">Reprocessar</button></li></ul>
    <p v-if="!busy && !error && !rows.length && ['search','catalog','public-list','rebuild','users'].includes(mode)">Nenhum resultado encontrado.</p>
    <button v-if="next !== null" class="btn btn-outline-primary" :disabled="busy" @click="load(true)">Carregar mais</button>
    <template v-if="mode === 'donate'"><h2>Por que doar?</h2><p>A MDAWiki foi desenvolvida por voluntário, sem remuneração. O projeto tem custos de hospedagem e domínio. Sua contribuição ajuda a manter os materiais disponíveis para desbravadores e aventureiros.</p><form action="https://www.paypal.com/donate" method="post" target="_blank" rel="noopener"><input type="hidden" name="business" value="UA3MMHHS898G2"><input type="hidden" name="currency_code" value="BRL"><button class="btn btn-primary">Doar pelo PayPal</button></form></template>
    <div v-if="selected" class="modal d-block" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="user-detail-title" @keydown.esc="selected = null"><div class="modal-dialog modal-lg"><div class="modal-content"><div class="modal-header"><h2 id="user-detail-title" class="modal-title fs-5">{{ selected.NOME }}</h2><button class="btn-close" aria-label="Fechar" @click="selected = null" /></div><div class="modal-body"><img v-if="selected.photo" :src="selected.photo" class="profile-photo" alt="Foto do usuário"><dl><template v-for="(value, key) in selected" :key="key"><template v-if="key !== 'photo'"><dt>{{ key }}</dt><dd>{{ value }}</dd></template></template></dl></div><div class="modal-footer"><button class="btn btn-secondary" @click="selected = null">Fechar</button></div></div></div></div><div v-if="selected" class="modal-backdrop show" />
  </div></section>
</template>

<style scoped>
.redirect-search-origin a {
  font-size: inherit;
}
</style>

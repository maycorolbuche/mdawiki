<script setup lang="ts">
import { computed } from 'vue'
import type { Page } from '../types/page'
const props = defineProps<{ page: Partial<Page>; showPlusInvite: boolean }>()
const panels = computed(() => [
  { key: 'categories', title: 'Categorias', links: props.page.categories || [], color: 'blue', tags: true },
  { key: 'mentions', title: 'Menções a esta página', links: props.page.mentions || [], color: 'cyan', tags: false },
  { key: 'related', title: 'Páginas Relacionadas', links: props.page.related_pages || [], color: 'green', tags: false },
  { key: 'image-usage', title: 'Páginas que utilizam esta imagem', links: props.page.image_usage || [], color: 'blue', tags: false },
  { key: 'missing', title: 'Links inexistentes', links: props.page.missing_links || [], color: 'red', tags: false },
].filter(panel => panel.links.length))
function path(slug: string) {
  const [name, ...hash] = slug.split('#')
  return '/' + encodeURIComponent(name!) + '/' + (hash.length ? '#' + encodeURIComponent(hash.join('#')) : '')
}
</script>

<template>
  <aside v-if="showPlusInvite || panels.length" class="page-relations" aria-label="Informações relacionadas ao artigo">
    <RouterLink v-if="showPlusInvite" to="/p/plus" class="plus-invite relation-panel d-flex align-items-center gap-2">
      <i class="bi bi-stars flex-shrink-0" aria-hidden="true"></i>
      <span><strong>Seja Plus.</strong> Navegue sem anúncios</span>
      <i class="bi bi-chevron-right ms-auto flex-shrink-0" aria-hidden="true"></i>
    </RouterLink>
    <section v-for="panel in panels" :key="panel.key" class="relation-panel" :class="`relation-${panel.color}`">
      <h2>{{ panel.title }} <span class="relation-count">{{ panel.links.length }}</span></h2>
      <ul :class="{ 'category-tags': panel.tags }"><li v-for="link in panel.links" :key="link.id + link.slug"><RouterLink :to="path(link.slug)" :class="{ 'text-danger': panel.key === 'missing' }">{{ link.title }}</RouterLink></li></ul>
    </section>
  </aside>
</template>

<style scoped>
.plus-invite {
  grid-column: 1 / -1;
  padding: .75rem .875rem;
  border-color: #e9dfc8;
  border-radius: .375rem;
  background-color: #fcfaf5;
  color: #493a24;
  font-size: .875rem;
  text-decoration: none;
}

.plus-invite:hover,
.plus-invite:focus-visible {
  background-color: #f6efdf;
  color: #382a15;
  text-decoration: none;
}

.plus-invite .bi {
  color: #8a621b;
}
</style>

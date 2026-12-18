<script setup lang="ts">
import type { DisambiguationGroup } from "../types/page";

defineProps<{ group: DisambiguationGroup }>();
const icon = import.meta.env.BASE_URL + "assets/disambiguation.png";
</script>

<template>
  <aside class="alert alert-info d-flex align-items-center gap-1 fst-italic">
    <img :src="icon" class="flex-shrink-0" alt="" width="60" height="48" />
    <div>
      <p class="mb-0">
        Esta é uma página de desambiguação, a qual lista artigos
        associados a um mesmo título.
      </p>
      <p class="small mb-0">
        Verifique se o que você procura está listado abaixo.
      </p>
    </div>
  </aside>
  <p v-if="!group.pages.length">
    Nenhum artigo encontrado para este grupo.
  </p>
  <template v-else>
    <p class="disambiguation-intro">
      <strong>{{ group.name }}</strong> pode se referir a:
    </p>
    <ul class="disambiguation-list">
      <li v-for="page in group.pages" :key="page.slug">
        <RouterLink :to="'/' + encodeURIComponent(page.slug)">{{
          page.title
        }}</RouterLink>
      </li>
    </ul>
  </template>
</template>

<style scoped>
.disambiguation-intro {
  margin: 0;
}

.disambiguation-list {
  padding-inline-start: 2.5rem;
}
</style>

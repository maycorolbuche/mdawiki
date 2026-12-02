<script setup lang="ts">
import { inject, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { RequestError, type SessionClient } from "../services/session";

type Group = {
  name: string;
  slug: string;
  pages: { slug: string; title: string }[];
};

const icon = import.meta.env.BASE_URL + "assets/disambiguation.png";
const api = inject<SessionClient>("session")!;
const route = useRoute();
const router = useRouter();
const group = ref<Group>();
const error = ref("");
let stop: (() => void) | undefined;

onMounted(() => {
  stop = watch(
    () => String(route.params.slug ?? ""),
    async (slug, _, onCleanup) => {
      let stale = false;
      onCleanup(() => {
        stale = true;
      });
      group.value = undefined;
      error.value = "";
      try {
        const result: Group = await api.request(
          "/disambiguations/" + encodeURIComponent(slug),
        );
        if (stale) return;
        group.value = result;
        if (result.slug !== slug)
          await router.replace("/d/" + encodeURIComponent(result.slug));
      } catch (failure) {
        if (!stale)
          error.value =
            failure instanceof RequestError && failure.status === 404
              ? "Desambiguação não encontrada."
              : "Não foi possível carregar a desambiguação.";
      }
    },
    { immediate: true },
  );
});
onUnmounted(() => stop?.());
</script>

<template>
  <section class="card article-card">
    <div class="article-body">
      <h1>{{ group ? group.name + " (desambiguação)" : "Desambiguação" }}</h1>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else-if="!group" role="status">Carregando…</p>
      <template v-else>
        <aside class="disambiguation-notice">
          <img :src="icon" alt="" width="60" height="48" />
          <div>
            <p>
              Esta é uma página de desambiguação, a qual lista artigos
              associados a um mesmo título.
            </p>
            <p class="disambiguation-hint">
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
    </div>
  </section>
</template>

<style scoped>
.disambiguation-notice {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  border-block: 1px solid #ccc;
  margin-bottom: 0.95rem;
  color: #666;
  font-style: italic;
  padding: 7px 0;
}

.disambiguation-notice img {
  flex: none;
}

.disambiguation-notice p,
.disambiguation-intro {
  margin: 0;
}

.disambiguation-hint {
  font-size: 0.875em;
}

.disambiguation-list {
  padding-inline-start: 2.5rem;
}
</style>

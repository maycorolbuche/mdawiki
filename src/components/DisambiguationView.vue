<script setup lang="ts">
import { inject, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { RequestError, type SessionClient } from "../services/session";

import type { DisambiguationGroup } from "../types/page";
import DisambiguationContent from "./DisambiguationContent.vue";

const api = inject<SessionClient>("session")!;
const route = useRoute();
const router = useRouter();
const group = ref<DisambiguationGroup>();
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
        const result: DisambiguationGroup = await api.request(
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
      <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>
      <p v-else-if="!group" role="status">Carregando…</p>
      <template v-else>
        <DisambiguationContent :group="group" />
      </template>
    </div>
  </section>
</template>

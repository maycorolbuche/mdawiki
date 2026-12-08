<script setup lang="ts">
import { inject, onMounted, ref } from "vue";
import type { SessionClient } from "../services/session";

const api = inject<SessionClient>("session")!;
const statistics = ref<Record<string, number>>();
const error = ref("");
const labels: Record<string, string> = {
  pages: "Páginas",
  images: "Imagens",
  views: "Acessos",
};
onMounted(async () => {
  try {
    statistics.value = await api.request("/admin/statistics");
  } catch (failure) {
    error.value = (failure as Error).message;
  }
});
</script>

<template>
  <p><RouterLink to="/a">Voltar à administração</RouterLink></p>
  <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>
  <dl v-else-if="statistics" class="statistics-list">
    <template v-for="(count, key) in statistics" :key="key">
      <dt>{{ labels[key] || key }}</dt>
      <dd>{{ count }}</dd>
    </template>
  </dl>
  <p v-else role="status">Carregando…</p>
</template>

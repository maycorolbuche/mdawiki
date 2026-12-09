<script setup lang="ts">
import { inject, ref, watch } from "vue";
import type { SessionClient } from "../services/session";

const model = defineModel<string | null>({ required: true });
const props = defineProps<{ disabled: boolean; sourceSlug: string }>();
const api = inject<SessionClient>("session")!;
const term = ref("");
const suggestions = ref<{ slug: string; title: string }[]>([]);
const error = ref("");
const searching = ref(false);

watch(term, (value, _, onCleanup) => {
  suggestions.value = [];
  error.value = "";
  const query = value.trim();
  searching.value = query.length >= 2;
  if (!searching.value) return;
  let stale = false;
  const timer = setTimeout(async () => {
    try {
      const result = await api.request(
        "/search?" + new URLSearchParams({ q: query, limit: "8" }),
      );
      if (!stale)
        suggestions.value = result.items.filter(
          (item: { slug: string }) => item.slug !== props.sourceSlug,
        );
    } catch {
      if (!stale) error.value = "Não foi possível buscar as páginas.";
    } finally {
      if (!stale) searching.value = false;
    }
  }, 250);
  onCleanup(() => {
    stale = true;
    clearTimeout(timer);
  });
});

function select(slug: string) {
  model.value = slug;
  term.value = "";
}
</script>

<template>
  <section
    class="relation-panel relation-green mb-3"
    aria-labelledby="redirect-editor-heading"
  >
    <h2 id="redirect-editor-heading">Opções</h2>
    <div class="p-3">
      <div v-if="model" class="d-flex flex-wrap align-items-center gap-2 mb-2">
        <RouterLink :to="'/' + encodeURIComponent(model) + '/'">{{
          model.replaceAll("-", " ")
        }}</RouterLink>
        <button
          type="button"
          class="btn btn-outline-secondary btn-sm"
          :disabled="disabled"
          @click="model = null"
        >
          Remover
        </button>
      </div>
      <label for="redirect-search" class="form-label">Redirecionar para</label>
      <input
        id="redirect-search"
        v-model="term"
        class="form-control"
        type="search"
        :disabled="disabled"
        maxlength="100"
        autocomplete="off"
        placeholder="Buscar página de destino"
      />
      <p v-if="searching" class="mt-2 mb-0" role="status">Buscando…</p>
      <p v-else-if="error" class="alert alert-danger mt-2 mb-0" role="alert">{{ error }}</p>
      <p
        v-else-if="term.trim().length >= 2 && !suggestions.length"
        class="mt-2 mb-0"
      >
        Nenhuma página encontrada.
      </p>
      <ul v-if="suggestions.length" class="mt-2 mb-0">
        <li v-for="item in suggestions" :key="item.slug">
          <button
            type="button"
            class="btn btn-link text-start px-0"
            :disabled="disabled"
            @click="select(item.slug)"
          >
            {{ item.title }}
          </button>
        </li>
      </ul>
    </div>
  </section>
</template>

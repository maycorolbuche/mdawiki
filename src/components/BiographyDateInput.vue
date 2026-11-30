<script setup lang="ts">
import { ref, useId, watch } from "vue";

defineProps<{ label: string }>();
const value = defineModel<string>({ required: true });
const inputId = useId();
const formats = { number: "Ano", month: "Mês/Ano", date: "Data" } as const;
type DateFormat = keyof typeof formats;
const mode = ref<DateFormat>("number");

watch(value, date => {
  if (date) mode.value = date.length > 7 ? "date" : date.length > 4 ? "month" : "number";
}, { immediate: true });

function changeFormat(format: DateFormat) {
  mode.value = format;
  const length = mode.value === "number" ? 4 : mode.value === "month" ? 7 : 10;
  value.value = value.value.length >= length ? value.value.slice(0, length) : "";
}
</script>

<template>
  <div class="mb-2">
    <div class="d-flex flex-wrap align-items-baseline justify-content-between column-gap-2">
      <label :for="inputId" class="form-label mb-0">{{ label }}</label>
      <div class="d-inline-flex gap-1" role="group" :aria-label="'Formato de ' + label">
        <button v-for="(text, format) in formats" :key="format" type="button"
          class="btn btn-link p-0 date-format" :class="{ 'fw-semibold': mode === format }"
          :aria-pressed="mode === format" @click="changeFormat(format)">{{ text }}</button>
      </div>
    </div>
    <input :id="inputId" :value="value" :type="mode"
      @input="value = ($event.target as HTMLInputElement).value" class="form-control form-control-sm"
      :min="mode === 'number' ? 1 : undefined" :max="mode === 'number' ? 9999 : undefined"
      :step="mode === 'number' ? 1 : undefined" />
  </div>
</template>

<style scoped>
.date-format {
  font-size: 0.6875rem;
  text-decoration: none;
}
.date-format:hover,
.date-format:focus-visible {
  text-decoration: underline;
}
</style>

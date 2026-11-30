<script setup lang="ts">
import { ref, watch } from "vue";

defineProps<{ label: string }>();
const value = defineModel<string>({ required: true });
const mode = ref<"number" | "month" | "date">("number");

watch(value, date => {
  if (date) mode.value = date.length > 7 ? "date" : date.length > 4 ? "month" : "number";
}, { immediate: true });

function changeFormat(event: Event) {
  mode.value = (event.target as HTMLSelectElement).value as typeof mode.value;
  const length = mode.value === "number" ? 4 : mode.value === "month" ? 7 : 10;
  value.value = value.value.length >= length ? value.value.slice(0, length) : "";
}
</script>

<template>
  <div class="mb-2">
    <select :value="mode" :aria-label="'Formato de ' + label" class="form-select form-select-sm mb-1" @change="changeFormat">
      <option value="number">Ano</option>
      <option value="month">Mês e ano</option>
      <option value="date">Dia, mês e ano</option>
    </select>
    <label class="form-label d-block">
      {{ label }}
      <input :value="value" :type="mode" @input="value = ($event.target as HTMLInputElement).value" class="form-control form-control-sm"
        :min="mode === 'number' ? 1 : undefined" :max="mode === 'number' ? 9999 : undefined"
        :step="mode === 'number' ? 1 : undefined" />
    </label>
  </div>
</template>

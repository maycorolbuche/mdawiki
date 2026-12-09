<script setup lang="ts">
import { ref } from 'vue'

defineOptions({ inheritAttrs: false })
defineProps<{ id: string; visibilityLabel?: string }>()
const value = defineModel<string>()
const visible = ref(false)
</script>

<template>
  <div class="input-group">
    <input v-bind="$attrs" :id="id" v-model="value" :type="visible ? 'text' : 'password'" class="form-control">
    <button
      type="button"
      class="btn password-toggle"
      :aria-label="`${visible ? 'Ocultar' : 'Mostrar'} ${visibilityLabel ?? 'senha'}`"
      :aria-controls="id"
      @click="visible = !visible"
    >
      <i :class="visible ? 'bi bi-eye-slash' : 'bi bi-eye'" aria-hidden="true"></i>
    </button>
  </div>
</template>

<style scoped>
.password-toggle {
  --bs-btn-color: #514665;
  --bs-btn-bg: #f8f5fb;
  --bs-btn-border-color: var(--bs-border-color);
  --bs-btn-hover-color: #33224c;
  --bs-btn-hover-bg: #ede5f5;
  --bs-btn-hover-border-color: #a69ab3;
  min-width: 3rem;
  padding-block: 0;
  display: grid;
  place-items: center;
}
</style>

<script setup lang="ts">
defineProps<{
  sizeBytes?: number | string | null
  width?: number | null
  height?: number | null
  extension?: string | null
}>()

const size = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, style: 'unit', unit: 'kilobyte' })
</script>

<template>
  <dl class="small mb-2">
    <div><dt class="d-inline">Tamanho</dt><dd class="d-inline ms-2">{{ sizeBytes == null ? '—' : size.format(Number(sizeBytes) / 1024) }}</dd></div>
    <div><dt class="d-inline">Dimensões</dt><dd class="d-inline ms-2">{{ width && height ? width + ' × ' + height + ' px' : '—' }}</dd></div>
    <div><dt class="d-inline">Formato</dt><dd class="d-inline ms-2">{{ extension?.toUpperCase() || '—' }}</dd></div>
    <slot />
  </dl>
</template>

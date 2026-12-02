<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ text: string; term: string }>()
const parts = computed(() => matchingParts(props.text, props.term))

function fold(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function matchingParts(text: string, term: string) {
  const query = fold(term.trim())
  const parts: { text: string; match: boolean }[] = []
  if (!query) return [{ text, match: false }]

  let foldedText = ''
  const starts: number[] = [], ends: number[] = []
  for (const group of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const foldedGroup = fold(group[0])
    for (let i = 0; i < foldedGroup.length; i++) {
      starts.push(group.index)
      ends.push(group.index + group[0].length)
    }
    foldedText += foldedGroup
  }

  let cursor = 0
  for (let index = foldedText.indexOf(query); index !== -1; index = foldedText.indexOf(query, index + query.length)) {
    const start = starts[index], end = ends[index + query.length - 1]
    if (start > cursor) parts.push({ text: text.slice(cursor, start), match: false })
    parts.push({ text: text.slice(start, end), match: true })
    cursor = end
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false })
  return parts
}
</script>

<template>
  <span><template v-for="(part, index) in parts" :key="index"><strong v-if="part.match">{{ part.text }}</strong><template v-else>{{ part.text }}</template></template></span>
</template>

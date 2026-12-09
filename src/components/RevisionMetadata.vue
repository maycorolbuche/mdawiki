<script setup lang="ts">
import PlusBadge from "./PlusBadge.vue";
import { formatRevisionDate } from "../services/revision-date";
import AuthorAvatar from './AuthorAvatar.vue'
defineProps<{ revision?: { author?: string | null; author_plus_active?: boolean; author_photo?: string | null; created_at?: string | null } | null }>()
</script>
<template>
  <div class="revision-metadata d-flex flex-wrap align-items-center fw-normal">
    <span class="revision-metadata-author d-inline-flex align-items-center"><AuthorAvatar :photo="revision?.author_photo" /><span><PlusBadge v-if="revision?.author_plus_active" />{{ revision?.author || 'Usuário' }}</span></span>
    <span class="revision-metadata-date"><i class="bi bi-clock" aria-hidden="true"></i> {{ formatRevisionDate(revision?.created_at) || 'Data não informada' }}</span>
  </div>
</template>
<style scoped>
.revision-metadata { gap: 8px 18px; margin: 10px 0 14px; font-size: 13px; }
.revision-metadata-author { gap: 12px; min-width: 0; overflow-wrap: anywhere; }
.revision-metadata-date { overflow-wrap: anywhere; }
</style>

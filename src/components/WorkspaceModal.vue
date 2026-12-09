<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
defineProps<{ title: string; busy?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
let overflow = "",
  focus: HTMLElement | null = null;
onMounted(() => {
  focus = document.activeElement as HTMLElement | null;
  overflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  dialog.value!.showModal();
});
onBeforeUnmount(() => {
  dialog.value?.close();
  document.body.style.overflow = overflow;
  if (focus?.isConnected) focus.focus();
});
</script>
<template>
  <dialog
    ref="dialog"
    class="native-dialog"
    aria-labelledby="workspace-modal-title"
    @cancel.prevent="!busy && emit('close')"
  >
    <div class="modal-content">
      <header class="modal-header">
        <h2 id="workspace-modal-title" class="modal-title fs-5 m-0">{{ title }}</h2>
        <button
          type="button"
          class="btn-close"
          aria-label="Fechar"
          :disabled="busy"
          @click="emit('close')"
        />
      </header>
      <div class="modal-body"><slot /></div>
      <footer class="modal-footer gap-2">
        <slot name="footer"
          ><button
            type="button"
            class="btn btn-secondary"
            @click="emit('close')"
          >
            Fechar
          </button></slot
        >
      </footer>
    </div>
  </dialog>
</template>
<style scoped>
.modal-body {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>

<script setup lang="ts">
import { nextTick, ref, useId } from 'vue'

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
const emit = defineEmits<{ submit: [] }>()
const alertId = useId()
const message = ref('')
let invalidField: Field | null = null
let previousInvalid: string | null = null

function clearValidation(event?: Event) {
  if (!invalidField || (event?.type === 'input' && event.target !== invalidField)) return
  const descriptions = (invalidField.getAttribute('aria-describedby') ?? '')
    .split(/\s+/).filter(id => id && id !== alertId)
  if (descriptions.length) invalidField.setAttribute('aria-describedby', descriptions.join(' '))
  else invalidField.removeAttribute('aria-describedby')
  if (previousInvalid === null) invalidField.removeAttribute('aria-invalid')
  else invalidField.setAttribute('aria-invalid', previousInvalid)
  invalidField = null
  message.value = ''
}

function validationMessage(field: Field): string {
  const validity = field.validity
  const label = field.getAttribute('aria-label') || field.labels?.[0]?.textContent?.trim()
  if (validity.valueMissing) return label ? `Preencha o campo “${label}”.` : 'Preencha este campo.'
  if (validity.badInput) return 'Informe um valor válido.'
  if (validity.typeMismatch) {
    return field.type === 'email' ? 'Informe um e-mail válido.' : 'Informe um endereço válido.'
  }
  if (validity.patternMismatch && field.dataset.validationMessage) return field.dataset.validationMessage
  return field.validationMessage
}

async function submit(event: SubmitEvent) {
  clearValidation()
  const form = event.currentTarget as HTMLFormElement
  const field = form.querySelector<Field>('input:invalid, select:invalid, textarea:invalid')
  if (!field) {
    emit('submit')
    return
  }
  invalidField = field
  previousInvalid = field.getAttribute('aria-invalid')
  field.setAttribute('aria-invalid', 'true')
  const descriptions = field.getAttribute('aria-describedby')
  field.setAttribute('aria-describedby', descriptions ? `${descriptions} ${alertId}` : alertId)
  message.value = validationMessage(field)
  await nextTick()
  if (invalidField === field) field.focus()
}
</script>

<template>
  <form novalidate @submit.prevent="submit" @input="clearValidation" @reset="clearValidation">
    <p v-if="message" :id="alertId" class="alert alert-warning" role="alert">{{ message }}</p>
    <slot />
  </form>
</template>

<script setup lang="ts">
defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const viewport = useDialogViewport(dialog)
const titleId = useId()

onMounted(() => {
  viewport.start()
  dialog.value?.showModal()
})
onBeforeUnmount(() => dialog.value?.close())

function trap(event: KeyboardEvent) {
  if (event.key !== 'Tab' || event.defaultPrevented) return
  const stops = [...dialog.value!.querySelectorAll<HTMLElement>('button, a[href], [tabindex]')]
    .filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length)
  const edge = event.shiftKey ? stops[0] : stops.at(-1)
  if (document.activeElement !== edge) return
  event.preventDefault()
  const next = event.shiftKey ? stops.at(-1) : stops[0]
  next?.focus()
}
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="reader-dialog" data-reader-modal :aria-labelledby="titleId"
      @cancel.prevent="emit('close')" @keydown="trap">
      <div class="reader-dialog-inner">
        <header class="reader-dialog-header">
          <h2 :id="titleId">{{ title }}</h2>
          <button type="button" class="reader-control" aria-label="关闭查看器" autofocus @click="emit('close')">关闭</button>
        </header>
        <slot />
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.reader-dialog {
  position: fixed;
  inset: calc(var(--visible-top, 0px) + 0.75rem) 0 auto;
  width: min(calc(100% - 1.5rem), 78rem);
  height: calc(var(--visible-height, 100dvh) - 1.5rem);
  max-height: none;
  max-width: none;
  margin: 0 auto;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-dialog);
  background: var(--panel);
  color: var(--text);
}
.reader-dialog::backdrop { background: var(--dialog-mask); }
.reader-dialog-inner { height: 100%; display: flex; flex-direction: column; min-height: 0; }
.reader-dialog-header {
  display: flex;
  flex: none;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  padding: var(--space-2) var(--space-4);
  border-bottom: 1px solid var(--line);
}
.reader-dialog-header h2 {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 1rem;
  margin: 0;
}
</style>

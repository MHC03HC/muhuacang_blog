import type { Ref } from 'vue'

export function useDialogViewport(dialog: Ref<HTMLDialogElement | null>) {
  function resize() {
    const viewport = window.visualViewport
    if (!viewport || !dialog.value) return
    dialog.value.style.setProperty('--visible-height', `${viewport.height}px`)
    dialog.value.style.setProperty('--visible-top', `${viewport.offsetTop}px`)
  }
  function stop() {
    window.visualViewport?.removeEventListener('resize', resize)
    window.visualViewport?.removeEventListener('scroll', resize)
  }
  function start() {
    resize()
    window.visualViewport?.addEventListener('resize', resize)
    window.visualViewport?.addEventListener('scroll', resize)
  }
  onBeforeUnmount(stop)
  return { start, stop }
}

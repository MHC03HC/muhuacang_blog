export function useReaderDisclosure() {
  const owner = useId()
  const active = useState<string | null>('reader-modal-owner', () => null)
  const router = useRouter()
  const isOpen = computed(() => active.value === owner)
  let opener: { element: HTMLElement, left: number, top: number } | undefined

  function open(trigger: HTMLElement) {
    if (active.value || document.querySelector('dialog[open], [aria-modal="true"]:not(dialog):not([hidden]), :popover-open')) return
    opener = { element: trigger, left: window.scrollX, top: window.scrollY }
    active.value = owner
  }

  function close(restore = true) {
    if (!isOpen.value) return
    active.value = null
    const target = opener
    opener = undefined
    if (restore) void nextTick(() => {
      if (active.value || !target?.element.isConnected) return
      target.element.focus({ preventScroll: true })
      if (target.left !== window.scrollX || target.top !== window.scrollY) {
        window.scrollTo({ left: target.left, top: target.top, behavior: 'instant' })
      }
    })
  }

  watch(() => router.currentRoute.value.fullPath, () => close(false), { flush: 'sync' })
  onBeforeUnmount(() => close(false))
  return { isOpen, open, close }
}

export function useReaderClipboard(label: string) {
  const feedback = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined
  let request = 0
  async function copy(text: string) {
    const current = ++request
    clearTimeout(timer)
    let message: string
    try {
      await navigator.clipboard.writeText(text)
      message = '已复制'
    } catch {
      message = '复制失败，请手动选择'
    }
    if (current !== request) return
    feedback.value = message
    timer = setTimeout(() => { feedback.value = '' }, 2200)
  }
  onBeforeUnmount(() => { request++; clearTimeout(timer) })
  return { copy, feedback, label }
}

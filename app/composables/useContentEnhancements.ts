import type { Ref } from 'vue'

import { readingProgress, showBackToTop } from '~/utils/readingProgress'
import { collectTocItems, type ContentTocItem } from '~/utils/contentToc'

export const useContentEnhancements = (
  contentRef: Ref<HTMLElement | null>,
  contentKey: () => unknown,
  bodySource: () => unknown
) => {
  const tocItems = ref<ContentTocItem[]>(collectTocItems(bodySource()))
  const activeHeadingId = ref(tocItems.value[0]?.id || '')
  const shouldShowToc = computed(() => tocItems.value.length >= 2)
  const router = useRouter()
  const progress = ref(0)
  const showTop = ref(false)
  const headerHeight = ref(0)
  let headingCleanup: (() => void) | null = null
  let scrollFrame = 0
  let disposed = false

  function disconnectHeadings() {
    headingCleanup?.()
    headingCleanup = null
    if (scrollFrame) cancelAnimationFrame(scrollFrame)
    scrollFrame = 0
  }

  function trackHeadings() {
    disconnectHeadings()
    const body = contentRef.value
    if (!body) return
    const header = document.querySelector('.site-header')
    const headingIds = new Set(tocItems.value.map(item => item.id))
    const headings = [...body.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]')]
      .filter(heading => headingIds.has(heading.id))
    let visibleHeadings: HTMLElement[] = []
    function checkVisibility() {
      visibleHeadings = headings.filter(heading => !heading.closest('[hidden], details:not([open])'))
    }
    checkVisibility()
    function update() {
      scrollFrame = 0
      const headerBottom = header?.getBoundingClientRect().bottom || 0
      const offset = headerBottom + 24
      const rect = body!.getBoundingClientRect()
      const viewport = window.innerHeight
      progress.value = readingProgress(rect.top, rect.height, viewport, headerBottom)
      showTop.value = showBackToTop(window.scrollY, rect.height, viewport)
      headerHeight.value = headerBottom

      // Headings are in document order. Only sample the current search interval.
      let low = 0
      let high = visibleHeadings.length
      while (low < high) {
        const mid = Math.floor((low + high) / 2)
        if (visibleHeadings[mid]!.getBoundingClientRect().top <= offset + 1) low = mid + 1
        else high = mid
      }
      activeHeadingId.value = visibleHeadings[Math.max(0, low - 1)]?.id || ''
    }
    function schedule() {
      if (!scrollFrame) scrollFrame = requestAnimationFrame(update)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(body)
    if (header) observer.observe(header)
    if (body.parentElement) observer.observe(body.parentElement)
    const visibilityObserver = new MutationObserver(() => {
      checkVisibility()
      // A hidden heading must lose aria-current before the next scroll measurement.
      if (!visibleHeadings.some(heading => heading.id === activeHeadingId.value)) activeHeadingId.value = ''
      schedule()
    })
    if (body.querySelector('details, [data-reading-panel]')) {
      visibilityObserver.observe(body, { attributes: true, subtree: true, attributeFilter: ['open', 'hidden'] })
    }
    body.addEventListener('click', followArticleLink)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    update()
    headingCleanup = () => {
      observer.disconnect()
      visibilityObserver.disconnect()
      body.removeEventListener('click', followArticleLink)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }

  function findTarget(hash: string) {
    if (!hash.startsWith('#') || hash.length < 2) return
    const id = hash.slice(1)
    let target = document.getElementById(id)
    if (!target) {
      try { target = document.getElementById(decodeURIComponent(id)) } catch { return }
    }
    return target && contentRef.value?.contains(target) ? target : undefined
  }

  async function revealTarget(hash: string, scroll = true) {
    const target = findTarget(hash)
    if (!target) return
    const ancestors: HTMLElement[] = []
    for (let node: HTMLElement | null = target; node && node !== contentRef.value; node = node.parentElement) {
      if (node.matches('[data-reading-panel], .article-details, details:not([open])')) ancestors.unshift(node)
    }
    for (const ancestor of ancestors) {
      if (ancestor instanceof HTMLDetailsElement) ancestor.open = true
      ancestor.dispatchEvent(new Event('reading-reveal'))
    }
    await nextTick()
    if (disposed || !target.isConnected || findTarget(router.currentRoute.value.hash) !== target) return
    if (!target.hasAttribute('tabindex') && !target.matches('a[href], button, summary')) target.tabIndex = -1
    target.focus({ preventScroll: true })
    if (scroll) target.scrollIntoView({ block: 'start' })
  }

  function scrollToHeading(id: string) {
    if (!import.meta.client) return
    const hash = `#${id}`
    if (router.currentRoute.value.hash === hash) void revealTarget(hash)
    else void router.push({ hash })
  }

  function followArticleLink(event: MouseEvent) {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const anchor = (event.target as Element)?.closest('a[href^="#"]:not([target]):not([download])')
    const hash = anchor?.getAttribute('href')
    const target = hash && findTarget(hash)
    if (!target) return
    event.preventDefault()
    scrollToHeading(target.id)
  }

  function backToTop() {
    const title = contentRef.value?.closest('article')?.querySelector<HTMLElement>('.article-header h1')
    title?.setAttribute('tabindex', '-1')
    title?.focus({ preventScroll: true })
    if (router.currentRoute.value.hash) void router.replace({ hash: '' })
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }

  async function enhanceContent() {
    tocItems.value = collectTocItems(bodySource())
    activeHeadingId.value = tocItems.value[0]?.id || ''
    await nextTick()
    if (disposed) return
    trackHeadings()
    contentRef.value?.querySelectorAll<HTMLElement>('table, .katex-display').forEach((element) => {
      element.tabIndex = 0
      element.setAttribute('aria-label', element.tagName === 'TABLE' ? '数据表格，可横向滚动' : '数学公式，可横向滚动')
    })
    if (router.currentRoute.value.hash) void revealTarget(router.currentRoute.value.hash)
  }

  onMounted(enhanceContent)
  watch(contentKey, enhanceContent, { flush: 'post' })
  watch(() => router.currentRoute.value.hash, hash => {
    // Nuxt scrolls to the new hash after the panel is revealed and focus is set.
    if (import.meta.client && hash) void revealTarget(hash, false)
  }, { flush: 'post' })
  onBeforeUnmount(() => {
    disposed = true
    disconnectHeadings()
  })

  return { tocItems, activeHeadingId, shouldShowToc, scrollToHeading, progress, showTop, headerHeight, backToTop }
}

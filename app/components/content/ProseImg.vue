<script setup lang="ts">
import MdcImage from '@nuxtjs/mdc/runtime/components/prose/ProseImg.vue'
import { readerUrl } from '~/utils/readerUrl'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ src?: string, alt?: string, title?: string, width?: string | number, height?: string | number }>()
const attrs = useAttrs()
const linked = inject('reader-linked-image', false)
const baseURL = useRuntimeConfig().app.baseURL
const safeSrc = computed(() => readerUrl(props.src))
const keyboardImage = computed(() => safeSrc.value === '/images/wiki/cpp/keyboard.png')
const imageHost = useTemplateRef('host')
const failed = ref(false)
const useWebp = ref(true)
const media = shallowRef<{ src: string, original: string }>()
const disclosure = useReaderDisclosure()
const title = computed(() => [props.alt, props.title].find(value => typeof value === 'string' && value.trim()) || '文章图片')

function imageAttrs() {
  const allowed = Object.fromEntries(Object.entries(attrs).filter(([key]) =>
    /^(?:id|class|style|loading|decoding|fetchpriority|referrerpolicy|crossorigin|draggable|sizes|role|aria-[\w-]+|data-[\w-]+)$/i.test(key)))
  if (typeof attrs.srcset === 'string') {
    const candidates = attrs.srcset.split(',').map(candidate => candidate.trim())
    if (candidates.every(candidate => readerUrl(candidate.split(/\s+/)[0]))) allowed.srcset = attrs.srcset
  }
  return allowed
}

function handleError() {
  if (keyboardImage.value && useWebp.value) {
    useWebp.value = false
    return
  }
  failed.value = true
}

// A cached or prerendered image can fail before Vue attaches its error listener.
onMounted(() => {
  const image = imageHost.value?.querySelector('img')
  if (image?.currentSrc && image.complete && image.naturalWidth === 0) handleError()
})

function openImage(event: MouseEvent) {
  const image = imageHost.value?.querySelector('img')
  const trigger = imageHost.value?.querySelector('button')
  if (!trigger || !image || !safeSrc.value || failed.value) return
  if (event.target !== image && !trigger.contains(event.target as Node)) return
  const original = readerUrl(image.src)
  const src = readerUrl(image.currentSrc) || original
  if (!src || !original) return
  media.value = { src, original }
  disclosure.open(trigger)
}

watch(safeSrc, () => { failed.value = false; useWebp.value = true })
watch(disclosure.isOpen, open => { if (!open) media.value = undefined })
</script>

<template>
  <span ref="host" class="article-image" :class="{ 'is-zoomable': !linked && !failed && safeSrc }" @click="openImage">
    <picture>
      <source v-if="keyboardImage && useWebp" :srcset="`${baseURL}images/wiki/cpp/keyboard.webp`" type="image/webp">
      <MdcImage v-if="safeSrc" :src="safeSrc" :alt="alt" :title="props.title" :width="width ?? (keyboardImage ? 1496 : undefined)"
        :height="height ?? (keyboardImage ? 934 : undefined)" loading="lazy" decoding="async"
        v-bind="imageAttrs()" @error="handleError" />
    </picture>
    <span v-if="failed || !safeSrc" class="article-image-error" role="status">{{ alt || '图片' }} · 图片无法加载</span>
    <button v-if="!linked && !failed && safeSrc" type="button" class="reader-control article-image-open reader-js"
      aria-haspopup="dialog" :aria-label="`放大图片：${title}`" title="放大图片">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <circle cx="10" cy="10" r="6" />
        <path d="m15 15 5 5m-10-13v6m-3-3h6" />
      </svg>
    </button>
    <LazyArticleMediaViewer v-if="disclosure.isOpen.value && media" :title="title" v-bind="media" @close="disclosure.close()" />
  </span>
</template>

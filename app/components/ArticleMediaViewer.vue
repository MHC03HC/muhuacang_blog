<script setup lang="ts">
const props = defineProps<{
  src?: string
  title: string
  original?: string
  download?: string
  source?: string
}>()
const emit = defineEmits<{ close: [] }>()
const stage = useTemplateRef('stage')
const image = useTemplateRef('image')
const { copy, feedback } = useReaderClipboard('复制 Mermaid 源码')
const sourceView = ref(!props.src)
const failed = ref(false)
const natural = ref({ width: 0, height: 0 })
const area = ref({ width: 0, height: 0 })
const scale = ref(1)
const offset = ref({ x: 0, y: 0 })
const fitMode = ref(true)
const pointers = new Map<number, { x: number, y: number }>()
const fit = computed(() => natural.value.width && area.value.width
  ? Math.min(1, area.value.width / natural.value.width, area.value.height / natural.value.height) : 1)
const minimum = computed(() => Math.min(fit.value, 0.25))
const percentage = computed(() => `${Math.max(1, Math.round(scale.value * 100))}%`)
const transform = computed(() => ({
  width: `${natural.value.width}px`,
  height: `${natural.value.height}px`,
  transform: `translate(-50%, -50%) translate(${offset.value.x}px, ${offset.value.y}px) scale(${scale.value})`
}))

function move(x: number, y: number) {
  const maxX = Math.max(0, (natural.value.width * scale.value - area.value.width) / 2)
  const maxY = Math.max(0, (natural.value.height * scale.value - area.value.height) / 2)
  offset.value = {
    x: Math.min(maxX, Math.max(-maxX, x)),
    y: Math.min(maxY, Math.max(-maxY, y))
  }
}
function reset(toFit: boolean) {
  fitMode.value = toFit
  scale.value = toFit ? fit.value : 1
  move(0, 0)
}
function zoom(next: number, x = 0, y = 0, dx = 0, dy = 0) {
  if (!Number.isFinite(next) || next <= 0) return
  fitMode.value = false
  const previous = scale.value
  scale.value = Math.min(5, Math.max(minimum.value, next))
  const ratio = scale.value / previous
  move(x - (x - offset.value.x) * ratio + dx, y - (y - offset.value.y) * ratio + dy)
}
function measure() {
  if (!stage.value) return
  area.value = { width: stage.value.clientWidth, height: stage.value.clientHeight }
  if (fitMode.value) reset(true)
  else move(offset.value.x, offset.value.y)
}
function loaded() {
  if (!image.value?.naturalWidth) return
  natural.value = { width: image.value.naturalWidth, height: image.value.naturalHeight }
  measure()
}
watch(stage, (element, _, cleanup) => {
  if (!element) return
  const observer = new ResizeObserver(measure)
  observer.observe(element)
  loaded()
  cleanup(() => { observer.disconnect(); pointers.clear() })
})
watch(() => props.src, () => {
  failed.value = false
  pointers.clear()
})
function point(x: number, y: number) {
  const rect = stage.value!.getBoundingClientRect()
  return { x: x - rect.left - rect.width / 2, y: y - rect.top - rect.height / 2 }
}
function wheel(event: WheelEvent) {
  const focus = point(event.clientX, event.clientY)
  const distance = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? area.value.height : 1)
  zoom(scale.value * Math.exp(Math.max(-1, Math.min(1, -distance / 360))), focus.x, focus.y)
}
function pointerDown(event: PointerEvent) {
  if (event.button !== 0 || pointers.size >= 2) return
  stage.value!.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, point(event.clientX, event.clientY))
}
function pointerMove(event: PointerEvent) {
  const previous = pointers.get(event.pointerId)
  if (!previous) return
  const next = point(event.clientX, event.clientY)
  pointers.set(event.pointerId, next)
  const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1]
  if (!other) {
    move(offset.value.x + next.x - previous.x, offset.value.y + next.y - previous.y)
    return
  }
  const distance = Math.hypot(previous.x - other.x, previous.y - other.y)
  if (distance < 1) return
  zoom(scale.value * Math.hypot(next.x - other.x, next.y - other.y) / distance,
    (previous.x + other.x) / 2, (previous.y + other.y) / 2, (next.x - previous.x) / 2, (next.y - previous.y) / 2)
}
function end(event: PointerEvent) {
  pointers.delete(event.pointerId)
}
function keyboard(event: KeyboardEvent) {
  if (event.key === '+' || event.key === '=') zoom(scale.value * 1.25)
  else if (event.key === '-') zoom(scale.value / 1.25)
  else {
    const dx = event.key === 'ArrowLeft' ? 48 : event.key === 'ArrowRight' ? -48 : 0
    const dy = event.key === 'ArrowUp' ? 48 : event.key === 'ArrowDown' ? -48 : 0
    if (!dx && !dy) return
    move(offset.value.x + dx, offset.value.y + dy)
  }
  event.preventDefault()
}
</script>

<template>
  <ReaderDialog :title="title" @close="emit('close')">
    <div class="media-tools">
      <template v-if="src && !sourceView && !failed">
        <button type="button" class="reader-control" aria-label="缩小" :disabled="scale <= minimum" @click="zoom(scale / 1.25)">−</button>
        <output aria-label="缩放比例">{{ percentage }}</output>
        <button type="button" class="reader-control" aria-label="放大" :disabled="scale >= 5" @click="zoom(scale * 1.25)">+</button>
        <button type="button" class="reader-control" @click="reset(true)">适应窗口</button>
        <button type="button" class="reader-control" @click="reset(false)">原始比例</button>
      </template>
      <a v-if="download && src" class="reader-control" :href="src" :download="download">导出 SVG</a>
      <a v-else-if="original" class="reader-control" :href="original" target="_blank" rel="noopener noreferrer">打开原图</a>
      <button v-if="src && source != null" type="button" class="reader-control" @click="sourceView = !sourceView">
        {{ sourceView ? '查看图表' : '查看源码' }}
      </button>
      <button v-if="sourceView && source != null" type="button" class="reader-control"
        @click="copy(source)">复制 Mermaid 源码</button>
      <span class="reader-copy-status" role="status">{{ feedback }}</span>
    </div>
    <pre v-if="sourceView" class="media-source" tabindex="0" aria-label="Mermaid 源码"><code>{{ source }}</code></pre>
    <div v-else-if="src" ref="stage" class="media-stage" tabindex="0" aria-label="媒体预览，可用方向键平移和加减键缩放"
      @wheel.prevent="wheel" @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="end"
      @pointercancel="end" @lostpointercapture="end" @keydown="keyboard">
      <img v-if="!failed" ref="image" :src="src" :alt="title" :style="transform" draggable="false"
        @load="loaded" @error="failed = true">
      <p v-else role="status">无法加载预览。</p>
    </div>
  </ReaderDialog>
</template>

<style scoped>
.media-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  flex: none;
  max-height: 40%;
  overflow: auto;
  padding: 0.4rem 0.65rem;
  border-bottom: 1px solid var(--line);
}
.media-tools output { min-width: 3.25rem; text-align: center; font-variant-numeric: tabular-nums; font-size: var(--font-caption); }
.media-stage {
  position: relative;
  display: grid;
  place-items: center;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  touch-action: none;
  background: var(--media-bg);
}
.media-stage:focus-visible { outline-offset: -3px; }
.media-stage img {
  position: absolute;
  inset: 50% auto auto 50%;
  max-width: none;
  max-height: none;
  transform-origin: center;
  pointer-events: none;
  user-select: none;
}
.media-stage { cursor: grab; }
.media-stage:active { cursor: grabbing; }
.media-source { margin: 0; flex: 1; padding: 1rem; overflow: auto; background: var(--code-bg); color: var(--code-text); }
</style>

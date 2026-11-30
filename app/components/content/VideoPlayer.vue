<script setup lang="ts">
import { videoRatio, videoSource, videoText, videoTracks, videoUrl } from '~/utils/videoMedia'

defineOptions({ inheritAttrs: false })
const props = defineProps<{
  src?: string, type?: string, poster?: string, title?: string, caption?: string, number?: string | number,
  ratio?: string, source?: string, sourceUrl?: string, tracks?: unknown, provider?: string, id?: string
}>()

const media = computed(() => videoSource(props))
const title = computed(() => videoText(props.title, 160))
const caption = computed(() => videoText(props.caption, 600))
const number = computed(() => videoText(typeof props.number === 'number' && Number.isFinite(props.number)
  ? String(props.number) : props.number, 24))
const source = computed(() => videoText(props.source, 120))
const sourceUrl = computed(() => videoUrl(props.sourceUrl))
const poster = computed(() => videoUrl(props.poster))
const tracks = computed(() => videoTracks(props.tracks))
const ratio = computed(() => videoRatio(props.ratio))
const figure = useTemplateRef('figure')
const player = useTemplateRef('player')
const cover = useTemplateRef('cover')
const playerFrame = useTemplateRef('playerFrame')
const returnButton = useTemplateRef('returnButton')
const id = useId()
const label = computed(() => title.value || '文章视频')
const status = ref<'cover' | 'loading' | 'ready' | 'error'>('cover')
const active = computed(() => status.value === 'loading' || status.value === 'ready')
const posterFailed = ref(false)
const posterImage = useTemplateRef('posterImage')
onMounted(() => {
  const image = posterImage.value
  if (image?.currentSrc && image.complete && !image.naturalWidth) posterFailed.value = true
})
const subtitlesFailed = ref(false)
const crossOrigin = ref<'anonymous'>()

watch(poster, () => { posterFailed.value = false })
watch(media, () => { reset() }, { flush: 'sync' })

function release() {
  const video = player.value
  if (video) {
    video.pause()
    video.removeAttribute('src')
    video.querySelectorAll('source, track').forEach(node => node.removeAttribute('src'))
    video.load()
  }
  playerFrame.value?.removeAttribute('src')
}

function reset() {
  release()
  status.value = 'cover'
}

async function showCover() {
  reset()
  await nextTick()
  cover.value?.focus({ preventScroll: true })
}

function hidden() {
  return figure.value?.closest('[hidden], details:not([open])') != null
}

async function start(event: MouseEvent) {
  if (!media.value || active.value || hidden()) return
  const moveFocus = document.activeElement === event.currentTarget
  crossOrigin.value = tracks.value.some(track => new URL(track.src, location.href).origin !== location.origin)
    ? 'anonymous' : undefined
  subtitlesFailed.value = false
  status.value = 'loading'
  await nextTick()
  if (!active.value) return
  if (hidden()) { reset(); return }
  const video = player.value
  if (moveFocus) (video || returnButton.value)?.focus({ preventScroll: true })
  if (video) {
    try {
      await video.play()
    } catch (error) {
      if (video !== player.value || !active.value) return
      if (error instanceof DOMException && error.name === 'NotAllowedError') ready()
      else if (!(error instanceof DOMException && error.name === 'AbortError')) void fail()
    }
  }
}

function ready() {
  if (status.value === 'loading') status.value = 'ready'
}

async function fail() {
  if (!active.value) return
  const moveFocus = figure.value?.contains(document.activeElement)
  status.value = 'error'
  release()
  await nextTick()
  if (moveFocus && document.activeElement === document.body) cover.value?.focus({ preventScroll: true })
}

function pauseOthers(event: Event) {
  for (const video of document.querySelectorAll<HTMLVideoElement>('video[data-article-video]')) {
    if (video !== event.currentTarget) video.pause()
  }
}

watch(active, (playing, _, cleanup) => {
  if (!playing) return
  const observer = new MutationObserver(() => { if (hidden()) reset() })
  for (let node = figure.value?.parentElement; node; node = node.parentElement) {
    observer.observe(node, { attributes: true, attributeFilter: ['hidden', 'open'] })
    if (node.classList.contains('article-body')) break
  }
  window.addEventListener('pagehide', reset)
  cleanup(() => {
    observer.disconnect()
    window.removeEventListener('pagehide', reset)
  })
}, { flush: 'post' })

onBeforeUnmount(release)
</script>

<template>
  <figure ref="figure" class="article-figure article-video" :aria-labelledby="title ? id + '-title' : undefined">
    <div class="video-stage" :class="{ 'video-stage--embed': media?.kind === 'embed' }" :style="{ '--video-ratio': ratio }">
      <video v-if="active && media?.kind === 'native'" ref="player" data-article-video controls playsinline
        :aria-label="label" :aria-describedby="caption ? id + '-caption' : undefined" tabindex="0"
        :crossorigin="crossOrigin" :src="media.type ? undefined : media.url"
        @loadeddata="ready" @waiting="status = 'loading'" @playing="ready" @pause="ready"
        @play="pauseOthers" @error="fail">
        <source v-if="media.type" :src="media.url" :type="media.type" @error="fail">
        <track v-for="track in tracks" :key="track.key" :kind="track.kind" :src="track.src"
          :srclang="track.lang" :label="track.label" :default="track.default" @error="subtitlesFailed = true">
      </video>
      <iframe v-else-if="active && media?.kind === 'embed'" ref="playerFrame" :src="media.url" :title="label"
        sandbox="allow-scripts allow-same-origin allow-presentation" allowfullscreen
        referrerpolicy="strict-origin-when-cross-origin" @load="ready" @error="fail" />
      <template v-else>
        <img v-if="poster && !posterFailed" ref="posterImage" :src="poster" alt="" loading="lazy" decoding="async"
          referrerpolicy="no-referrer" @error="posterFailed = true">
        <div v-if="media" class="video-cover">
          <button ref="cover" type="button" class="video-play reader-js" :aria-label="(status === 'error' ? '重试播放：' : '播放：') + label" @click="start">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><path d="m8 5 12 7-12 7z" /></svg>
            {{ status === 'error' ? '重试播放' : '播放视频' }}
          </button>
        </div>
        <span v-else class="video-cover">视频地址或提供方配置无效。</span>
      </template>
      <span v-if="status === 'loading'" class="video-loading" role="status">正在加载视频…</span>
    </div>
    <figcaption>
      <strong v-if="number">视频 {{ number }}</strong>
      <strong v-if="title" :id="id + '-title'">{{ title }}</strong>
      <span v-if="caption" :id="id + '-caption'" class="figure-source">{{ caption }}</span>
      <span v-if="source || sourceUrl" class="figure-source">
        来源
        <a v-if="sourceUrl" :href="sourceUrl" target="_blank" rel="noopener noreferrer">{{ source || '来源页面' }}</a>
        <template v-else>{{ source }}</template>
      </span>
      <span v-if="status === 'error'" role="status" class="figure-source">无法加载视频，可以重试或打开原始视频。</span>
      <span v-if="active && subtitlesFailed" role="status" class="figure-source">部分字幕无法加载。</span>
      <span v-if="active && media?.kind === 'embed'" class="figure-source">如果平台播放器无法播放，请打开原始视频。</span>
      <div v-if="media" class="video-actions">
        <a :href="media.original" target="_blank" rel="noopener noreferrer">打开原始视频</a>
        <button v-if="status !== 'cover'" ref="returnButton" type="button" class="video-return" @click="showCover">返回封面</button>
      </div>
    </figcaption>
  </figure>
</template>

<style scoped>
.article-video { min-width: 0; }
.video-stage {
  position: relative;
  width: min(100%, calc(32rem * var(--video-ratio)));
  aspect-ratio: var(--video-ratio, var(--media-ratio));
  display: grid;
  place-items: center;
  border-radius: var(--radius-media);
  background: var(--media-bg);
  isolation: isolate;
}
.video-stage :is(video, iframe, img) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  margin: 0;
  border: 0;
  border-radius: inherit;
  object-fit: contain;
}
.video-stage--embed { min-height: 200px; }
.video-stage video { background: var(--media-bg); }
.video-cover { position: relative; padding: 0.5rem; text-align: center; }
.video-stage img + .video-cover { place-self: end; }
.video-play, .video-return {
  min-height: 44px;
  padding-inline: 0.75rem;
  border: 1px solid var(--accent);
  border-radius: var(--radius-media);
  color: var(--text);
  background: var(--panel);
  font: inherit;
  cursor: pointer;
}
.video-play { display: inline-flex; align-items: center; gap: 0.4rem; font-weight: 650; }
.video-loading {
  position: absolute;
  inset: 0 auto auto 0;
  padding: 0.3rem 0.6rem;
  border-radius: var(--radius-media);
  background: var(--panel);
  color: var(--text);
  font-size: var(--font-caption);
  pointer-events: none;
}
.video-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 0.25rem 0.75rem; }
.article-video figcaption { overflow-wrap: anywhere; }
</style>

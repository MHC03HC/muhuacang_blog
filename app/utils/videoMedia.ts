import { readerUrl } from './readerUrl.ts'

export function videoText(value: unknown, limit: number) {
  return typeof value === 'string' ? Array.from(value.trim().slice(0, limit * 2)).slice(0, limit).join('') : ''
}

export function videoUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u001f\u007f\\]|%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(value)) return
  const raw = value.trim()
  if (!raw || /^(?:\/\/|[?#])/.test(raw)) return
  const href = readerUrl(raw)
  if (!href) return
  if (!/^[^/?#]*:/.test(raw)) return href
  if (!/^https:\/\/[^/?#]+/i.test(raw)) return
  const url = new URL(href)
  if (!url.username && !url.password && !/^https:\/\/[^/?#]*@/i.test(raw)) return href
}

export function videoRatio(value: unknown) {
  const parts = typeof value === 'string' && /^\d{1,4}\s*[:/]\s*\d{1,4}$/.test(value.trim())
    ? value.trim().split(/[:/]/).map(Number) : []
  const [width, height] = parts
  const ratio = width && height ? width / height : 0
  return ratio >= 1 / 3 && ratio <= 4 ? ratio : 16 / 9
}

const formats = ['video/mp4', 'video/webm', 'video/ogg']

export function videoSource(props: { provider?: unknown, id?: unknown, src?: unknown, type?: unknown }) {
  const { provider, id, type } = props
  if (provider === 'youtube' && typeof id === 'string' && /^[\w-]{11}$/.test(id)) {
    return { kind: 'embed' as const, url: 'https://www.youtube-nocookie.com/embed/' + id + '?playsinline=1&autoplay=0',
      original: 'https://www.youtube.com/watch?v=' + id }
  }
  if (provider === 'bilibili' && typeof id === 'string' && /^BV[1-9A-HJ-NP-Za-km-z]{10}$/.test(id)) {
    return { kind: 'embed' as const, url: 'https://player.bilibili.com/player.html?bvid=' + id + '&autoplay=0',
      original: 'https://www.bilibili.com/video/' + id }
  }
  if (provider !== undefined && provider !== 'native') return
  const url = videoUrl(props.src)
  if (!url || (type !== undefined && (typeof type !== 'string' || !formats.includes(type)))) return
  return { kind: 'native' as const, url, original: url, type }
}

export function videoTracks(value: unknown) {
  if (!Array.isArray(value)) return []
  let hasDefault = false
  const keys = new Set<string>()
  return value.slice(0, 12).flatMap((track) => {
    if (!track || typeof track !== 'object') return []
    const src = videoUrl(track.src)
    const lang = track.srclang
    const label = videoText(track.label, 60)
    const kind = track.kind === undefined ? 'subtitles' : track.kind
    if (!src || !label || typeof lang !== 'string' || !/^[a-z]{2,8}(?:-[a-z0-9]{1,8}){0,6}$/i.test(lang)
      || (kind !== 'captions' && kind !== 'subtitles')) return []
    const key = kind + ':' + lang.toLowerCase() + ':' + label
    if (keys.has(key)) return []
    keys.add(key)
    const isDefault = track.default === true && !hasDefault
    hasDefault ||= isDefault
    return [{ key, src, lang, label, kind, default: isDefault }]
  })
}

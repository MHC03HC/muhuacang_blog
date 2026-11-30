import { videoUrl } from '../app/utils/videoMedia.ts'

export function authorMediaUrl(value) {
  const url = videoUrl(value)
  if (!url || url.startsWith('https://')) return url
  const [path] = url.split(/[?#]/, 1)
  try {
    const segments = path.split('/').map(decodeURIComponent)
    if (segments.some((part, index) => part === '.' || part === '..' ||
        /[\/\\\u0000-\u001f\u007f]|%[0-9a-f]{2}/i.test(part) ||
        (!part && index > 0 && index < segments.length - 1))) return
    return segments.map(encodeURIComponent).join('/') + url.slice(path.length)
  } catch {
    return undefined
  }
}

export async function checkMediaReferences(markdown, files) {
  if (!/::+video-player(?:[\s{]|$)/.test(markdown)) return []
  // Reuse Nuxt Content's MDC parser so fenced examples and nested components have normal site semantics.
  const { parseMarkdown } = await import('@nuxtjs/mdc/runtime')
  const { body } = await parseMarkdown(markdown)
  const failures = []
  function check(value, kind) {
    if (typeof value !== 'string') return
    const url = authorMediaUrl(value)
    if (!url && /^\/videos(?:\/|$)/i.test(value.trim())) {
      failures.push(`站内媒体路径无效：${value}`)
      return
    }
    if (!url?.startsWith('/')) return
    const path = decodeURIComponent(url.split(/[?#]/, 1)[0])
    if (!/^\/videos(?:\/|$)/i.test(path)) return
    if (files.get(path)?.kind !== kind) failures.push(`静态产物缺少匹配的 ${kind}：${path}`)
  }
  function visit(node) {
    if (node.tag === 'video-player') {
      const props = node.props ?? {}
      check(props.src, 'video')
      check(props.poster, 'cover')
      let tracks = props.tracks
      if (!tracks && typeof props[':tracks'] === 'string') {
        try { tracks = JSON.parse(props[':tracks']) } catch { /* Only literal MDC bindings are checked. */ }
      }
      if (Array.isArray(tracks)) for (const track of tracks) check(track?.src, 'subtitle')
    }
    for (const child of node.children ?? []) visit(child)
  }
  visit(body)
  return failures
}

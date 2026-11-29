export function readerUrl(value: unknown, externalOnly = false) {
  if (typeof value !== 'string') return undefined
  const url = value.trim()
  if (!url || /[\u0000-\u001f\u007f\\]/u.test(url)) return undefined
  if (/^https?:\/\//i.test(url)) {
    try { return new URL(url).href } catch { return undefined }
  }
  if (/^\/\//.test(url)) {
    try { new URL(`https:${url}`); return url } catch { return undefined }
  }
  if (externalOnly || /^[^/?#]*:/.test(url)) return undefined
  return url
}

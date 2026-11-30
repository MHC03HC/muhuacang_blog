import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { videoUrl } from '../app/utils/videoMedia.ts'

const limit = 1024
const privateNetworks = new BlockList()
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]
]) privateNetworks.addSubnet(address, bits)
const globalIPv6 = new BlockList()
globalIPv6.addSubnet('2000::', 3, 'ipv6')
for (const [address, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  privateNetworks.addSubnet(address, bits, 'ipv6')
}

function publicAddress({ address, family }) {
  return family === 4 ? !privateNetworks.check(address) : family === 6 &&
    globalIPv6.check(address, 'ipv6') && !privateNetworks.check(address, 'ipv6')
}

function httpsUrl(value) {
  const safe = videoUrl(value)
  if (!safe || !safe.startsWith('https://')) throw new Error('只接受无凭据的 HTTPS 地址')
  const url = new URL(safe)
  url.hash = ''
  return url
}

function publicHostname(url) {
  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!isIP(hostname) && (!hostname.includes('.') || /\.(?:localhost|local|internal|home\.arpa)$/i.test(hostname))) {
    throw new Error('仅可检测公开网络地址')
  }
  return hostname
}

function abortableLookup(resolveAddress, hostname, signal) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    Promise.resolve().then(() => resolveAddress(hostname, { all: true })).then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort))
  })
}

function sample(transport, url, { method, signal, origin, address }) {
  return new Promise((resolve, reject) => {
    const headers = { 'Accept-Encoding': 'identity' }
    if (origin) headers.Origin = origin
    if (method === 'GET') headers.Range = `bytes=0-${limit - 1}`
    const req = transport(url, {
      method, headers, signal, agent: false, autoSelectFamily: false,
      lookup: (_host, _options, callback) => callback(null, address.address, address.family)
    }, res => {
      const result = { status: res.statusCode, headers: res.headers, bytes: 0, truncated: false }
      res.on('error', reject)
      if (method === 'HEAD' || result.status < 200 || result.status >= 300) {
        resolve(result)
        res.destroy()
        return
      }
      res.on('data', chunk => {
        const remaining = limit - result.bytes
        result.bytes += Math.min(chunk.length, remaining)
        if (chunk.length > remaining || result.bytes === limit && result.status !== 206) {
          result.truncated = true
          resolve(result)
          res.destroy()
        }
      })
      res.on('end', () => resolve(result))
    })
    req.on('error', reject)
    req.end()
  })
}

async function follow(initial, method, options) {
  let url = initial
  const redirects = []
  for (;;) {
    const hostname = publicHostname(url)
    const family = isIP(hostname)
    const addresses = family ? [{ address: hostname, family }] : await abortableLookup(options.resolve, hostname, options.signal)
    if (!addresses.length || !addresses.every(publicAddress)) throw new Error('目标解析到私有或保留网络，已拒绝')
    const response = await sample(options.transport, url, { ...options, method, address: addresses[0] })
    if (![301, 302, 303, 307, 308].includes(response.status)) return { response, url, redirects }
    if (!response.headers.location || redirects.length >= 3) throw new Error('重定向缺少有效地址或超过 3 次')
    let target
    try {
      if (/[\u0000-\u001f\u007f\\]/.test(response.headers.location)) throw new Error()
      target = httpsUrl(new URL(response.headers.location, url).href)
    } catch { throw new Error('重定向地址无效或不安全') }
    if (target.href === url.href) throw new Error('检测到重定向循环')
    redirects.push({ status: response.status, origin: target.origin })
    url = target
  }
}

function length(value) {
  const size = /^\d+$/.test(value ?? '') ? Number(value) : null
  return Number.isSafeInteger(size) ? size : null
}

function summarize({ response, url, redirects }) {
  const h = response.headers
  return {
    origin: url.origin, redirects, status: response.status,
    type: h['content-type']?.split(';')[0].trim().toLowerCase() ?? null,
    length: length(h['content-length']), contentRange: h['content-range'] ?? null,
    acceptRanges: h['accept-ranges'] ?? null, encoding: h['content-encoding'] ?? 'identity',
    cacheControl: h['cache-control'] ?? null, age: h.age ?? null, vary: h.vary ?? null,
    cors: h['access-control-allow-origin'] === '*' || /^https:\/\/[^/?#@]+$/i.test(h['access-control-allow-origin'] ?? '')
      ? h['access-control-allow-origin'] : null,
    corsExposeHeaders: h['access-control-expose-headers'] ?? null,
    bytes: response.bytes, truncated: response.truncated
  }
}

export async function verifyMediaUrl(value, { type, origin, timeout = 8000, resolve = lookup, transport = request } = {}) {
  const url = httpsUrl(value)
  const options = { resolve, transport, origin, signal: AbortSignal.timeout(timeout) }
  let head, get
  try {
    head = summarize(await follow(url, 'HEAD', options))
    get = summarize(await follow(url, 'GET', options))
  } catch (error) {
    // Transport and URL errors may include a signed URL or response bytes.
    if (options.signal.aborted) throw new Error('媒体请求超时')
    if (error.code === 'ECONNRESET' || error.code === 'ERR_STREAM_PREMATURE_CLOSE') throw new Error('连接提前断开，媒体响应不完整')
    if (/^(仅可检测|目标解析|重定向|检测到重定向)/.test(error.message)) throw error
    throw new Error('媒体请求失败，请检查 DNS、TLS 或网络连接')
  }
  const match = /^bytes 0-(\d+)\/(\d+)$/i.exec(get.contentRange ?? '')
  const total = match ? length(match[2]) : null
  const expected = Math.min(total ?? 0, limit)
  const range = get.status === 206 && expected > 0 && Number(match[1]) === expected - 1 &&
    get.bytes === expected && (get.length === null || get.length === expected) &&
    get.encoding === 'identity' && !get.truncated
  const issues = []
  const expectedType = type ?? head.type ?? get.type
  if (![200, 206].includes(get.status)) issues.push(`GET 返回 HTTP ${get.status}`)
  if (!expectedType || !/^(?:video\/|image\/|text\/vtt$)/.test(expectedType) || get.type !== expectedType) issues.push('GET 媒体类型不符')
  if (expectedType?.startsWith('video/') && !range) issues.push('视频未返回有效且完整的字节范围')
  if (get.status === 206 && !range && !issues.some(issue => issue.includes('字节范围'))) issues.push('字节范围不完整')
  if (!get.bytes) issues.push('GET 未返回可用正文')
  if (head.status === 200 && range && head.length !== null && head.length !== total) issues.push('HEAD 长度与 Content-Range 总长度不一致')
  if (origin && origin !== get.origin && get.cors !== origin && get.cors !== '*') issues.push('GET 未允许指定的跨域来源')
  return { ok: issues.length === 0, head, get, range, issues }
}

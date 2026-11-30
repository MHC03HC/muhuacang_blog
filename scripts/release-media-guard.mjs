import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, open, readdir } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { mp4Layout } from './media-files.mjs'

export const mediaLimits = Object.freeze({
  fileWarning: 20_000_000, fileMaximum: 25_000_000,
  totalWarning: 100_000_000, migrationWarning: 200_000_000
})
const types = { '.mp4': 'video', '.jpg': 'cover', '.jpeg': 'cover', '.webp': 'cover', '.vtt': 'subtitle' }

export function safeMediaName(name) {
  return /^[\p{L}\p{N}](?:[\p{L}\p{N}\p{M} ._-]*[\p{L}\p{N}\p{M}])?$/u.test(name) &&
    !/(?:^|[._-])(?:tmp|temp|part|partial|incomplete)(?:[._-]|$)/i.test(name) &&
    !/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?: *\.|$)/i.test(name)
}

export const mediaNameKey = name => name.normalize('NFC').toLowerCase()

export function mediaSizeWarning(bytes, name) {
  if (bytes > mediaLimits.fileMaximum) {
    throw new Error(`${name} 为 ${bytes} B，超过单文件上限 ${mediaLimits.fileMaximum} B。请评估 compact 预设、分辨率或外部托管。`)
  }
  if (bytes >= mediaLimits.fileWarning) return `${name} 为 ${bytes} B，已达到单文件预警阈值。`
}

export function mediaTotalWarning(bytes) {
  if (bytes >= mediaLimits.migrationWarning) return `发布媒体共 ${bytes} B，建议评估独立对象存储。`
  if (bytes >= mediaLimits.totalWarning) return `发布媒体共 ${bytes} B，请留意项目体积增长。`
}

export async function assertMediaFile(file, name) {
  const info = await lstat(file)
  const extension = extname(name).toLowerCase()
  const kind = types[extension]
  if (!info.isFile() || info.isSymbolicLink()) throw new Error(`${name} 必须是普通文件，禁止使用符号链接。`)
  if (!kind) throw new Error(`${name} 类型不受支持。正式媒体仅支持 MP4、JPEG、WebP 和 WebVTT。`)
  if (!info.size) throw new Error(`${name} 是空文件。`)
  const warning = mediaSizeWarning(info.size, name)
  const handle = await open(file, 'r')
  let valid
  try {
    const header = Buffer.alloc(Math.min(info.size, 32))
    await handle.read(header, 0, header.length, 0)
    if (kind === 'video') {
      const layout = await mp4Layout(file, info.size)
      valid = header.length >= 16 && header.readUInt32BE(0) >= 16 &&
        header.toString('ascii', 4, 8) === 'ftyp' && layout?.fastStart && !layout.fragmented
    } else if (kind === 'subtitle') {
      valid = /^(?:\ufeff)?WEBVTT(?:[ \t\r\n]|$)/.test(header.toString('utf8'))
    } else if (extension === '.webp') {
      valid = header.length >= 12 && header.toString('ascii', 0, 4) === 'RIFF' &&
        header.toString('ascii', 8, 12) === 'WEBP' && header.readUInt32LE(4) + 8 === info.size
    } else if (header.length >= 4) {
      const end = Buffer.alloc(2)
      await handle.read(end, 0, 2, info.size - 2)
      valid = header[0] === 0xff && header[1] === 0xd8 && end[0] === 0xff && end[1] === 0xd9
    }
  } finally {
    await handle.close()
  }
  if (!valid) throw new Error(`${name} 格式不匹配或文件不完整。MP4 必须具有 Fast Start 布局。`)
  return { kind, bytes: info.size, warning }
}

async function directories(path) {
  const entry = await lstat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  if (!entry) return []
  if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error(`${path} 必须是普通目录，禁止使用符号链接。`)
  return readdir(path, { withFileTypes: true })
}

export async function assertNoPrivateMedia(publicDir, { warn = console.warn } = {}) {
  await directories(publicDir)
  const directory = join(publicDir, 'videos')
  if ((await directories(directory)).some(entry => entry.name !== 'published')) {
    throw new Error('正式构建仅允许 public/videos/published 下的发布媒体。请在干净的 Git 检出中构建，保留原件。')
  }
  const files = new Map()
  const stats = { videos: 0, videoBytes: 0, coverBytes: 0, subtitleBytes: 0, totalBytes: 0 }
  async function visit(relative) {
    const path = join(directory, relative)
    const lowerNames = new Set()
    for (const entry of await directories(path)) {
      const name = mediaNameKey(entry.name)
      const child = `${relative}/${entry.name}`
      if (!safeMediaName(entry.name) || lowerNames.has(name) || entry.isSymbolicLink()) {
        throw new Error(`public/videos/${child} 含不安全或重复的名称、临时路径或符号链接。`)
      }
      lowerNames.add(name)
      if (entry.isDirectory()) await visit(child)
      else {
        const file = join(directory, child)
        const { kind, bytes, warning } = await assertMediaFile(file, `public/videos/${child}`)
        if (warning) warn(warning)
        files.set(`/videos/${child}`, { path: file, bytes, kind })
        if (kind === 'video') stats.videos++
        stats[`${kind}Bytes`] += bytes
        stats.totalBytes += bytes
      }
    }
  }
  await visit('published')
  const warning = mediaTotalWarning(stats.totalBytes)
  if (warning) warn(warning)
  return { stats, files }
}

async function sha256(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

export async function checkPublishedMedia(sourceDir, outputDir) {
  const { files: source } = await assertNoPrivateMedia(sourceDir, { warn() {} })
  const result = await assertNoPrivateMedia(outputDir)
  for (const [url, file] of source) {
    const output = result.files.get(url)
    if (!output) throw new Error(`静态产物缺少 ${url}`)
    if (output.bytes !== file.bytes || await sha256(file.path) !== await sha256(output.path)) {
      throw new Error(`静态产物的大小或 SHA-256 与源文件不一致：${url}`)
    }
  }
  for (const url of result.files.keys()) {
    if (!source.has(url)) throw new Error(`静态产物包含未授权的媒体：${url}`)
  }
  return result
}

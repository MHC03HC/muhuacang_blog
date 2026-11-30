import { readFile, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { videoRatio, videoSource, videoText, videoTracks } from '../app/utils/videoMedia.ts'
import { cover, inspect, prepare, presets, processMediaInputs } from './media-files.mjs'
import { publishMedia } from './media-publish.mjs'
import { verifyMediaUrl } from './media-url.mjs'
import { authorMediaUrl } from './static-video-references.mjs'

const help = `本地视频发布工具（Node.js 22，媒体处理需 FFmpeg / FFprobe）

  inspect <视频或目录> [--json] [--ffprobe <路径>]
  prepare <视频或目录> --output <目录> [--name <文件.mp4>]
          [--preset quality|balanced|compact] [--crf 0-51] [--force] [--dry-run]
          [--ffmpeg <路径>] [--ffprobe <路径>]
  publish <视频> --poster <封面> --title <标题> --category <分类路径>
          [--name <版本名>] [--preset quality|balanced|compact] [--dry-run]
          [--ffmpeg <路径>] [--ffprobe <路径>]
  cover <视频> --at <秒> --output <文件.jpg|.jpeg|.webp> [--ffmpeg <路径>] [--ffprobe <路径>]
  subtitles <字幕.vtt> [--duration <秒>]
  markdown --src <地址> [--poster <地址>] [--title <标题>] [--caption <题注>]
           [--number <编号>] [--ratio <16:9>] [--type <MIME>]
           [--source <来源>] [--source-url <地址>] [--media <视频>] [--ffprobe <路径>]
           [--track '<JSON 对象，可重复>'] [--output <新文件>]
  verify-url <HTTPS 地址> [--type <MIME>] [--origin <站点 HTTPS Origin>] [--timeout <毫秒>]

  目录仅扫描直接包含的视频文件。prepare 按需处理，目录输出名为 <原文件名>-publish.mp4。
  --name 仅用于单个文件。批次继续处理其余文件，有任何失败则返回退出码 1。
  prepare 会复用已达标的文件，其他输出不会覆盖已有文件。
  publish 仅准备明确指定的视频与封面，写入 public/videos/published。
  已达标的静态媒体也可手动放入该目录并在 Markdown 引用，无需运行 publish。
  发布目录会随正式构建公开。请先用 --dry-run 核对，不会改动文章。
  预设 CRF 分别为 21、23、27。--force 可重新编码已达标的视频。
  工具路径顺序：命令行参数、BLOG_MEDIA_FFMPEG_DIR（两个工具的目录）、PATH。
  --track 示例：{"src":"https://media.example.com/demo.zh-CN.vtt","srclang":"zh-CN","label":"简体中文","default":true}
  verify-url 仅访问公网 HTTPS、最多跟随 3 次重定向、最多读取 1024 B 正文。
  verify-url 输出只显示地址的 Origin。结果不合格时返回退出码 1。
`

const string = { type: 'string' }
const flag = { type: 'boolean' }
const mediaTools = { ffmpeg: string, ffprobe: string }
const options = {
  inspect: { ffprobe: string, json: flag },
  prepare: { ...mediaTools, output: string, name: string, preset: string, crf: string, force: flag, 'dry-run': flag },
  publish: { ...mediaTools, poster: string, title: string, category: string, name: string, preset: string, 'dry-run': flag },
  cover: { ...mediaTools, output: string, at: string },
  subtitles: { duration: string },
  markdown: { src: string, poster: string, title: string, caption: string, number: string, ratio: string, type: string,
    source: string, 'source-url': string, media: string, ffprobe: string, track: { ...string, multiple: true }, output: string },
  'verify-url': { type: string, origin: string, timeout: string }
}

function required(value, name) {
  if (!value?.trim()) throw new Error(`必填：${name}`)
  return value
}

function numeric(value, name, min, max, integer = false) {
  const number = Number(required(value, name))
  if (!Number.isFinite(number) || number < min || number > max || integer && !Number.isInteger(number)) {
    throw new Error(`${name} 超出有效范围`)
  }
  return number
}

function print(result) {
  if (Array.isArray(result) && result.some(item => item.error)) process.exitCode = 1
  console.log(JSON.stringify(result, null, 2))
}

function describe(media) {
  if (media.error) {
    console.error(`${media.input}：${media.error}`)
    process.exitCode = 1
    return
  }
  console.log(`${media.file} (${media.bytes} B) | ${media.video.codec} ${media.video.profile ?? ''} | ${media.video.width}×${media.video.height} (${media.video.ratio}) | ${media.video.fps?.toFixed(2) ?? '?'} fps | ${media.duration ?? '?'} s`)
  console.log(`容器 ${media.container} | 像素格式 ${media.video.pixelFormat} | 视频码率 ${media.video.bitrate ?? '?'} b/s | Fast Start ${media.layout?.fastStart ?? '未知'}`)
  console.log(`音轨 ${media.audio.map(a => `${a.codec} ${a.profile ?? ''} ${a.bitrate ?? '?'} b/s`).join(', ') || '无'} | 字幕 ${media.subtitles.map(s => s.codec).join(', ') || '无'}`)
  console.log({ copy: '建议复用，仍需验证目标浏览器', remux: '建议无损重新封装', transcode: '建议转换为通用 MP4' }[media.action])
  for (const note of media.notes) console.log(note)
}

function ratio(value) {
  const match = /^(\d{1,4})\s*[:/]\s*(\d{1,4})$/.exec(value)
  if (!match) throw new Error('比例应写成 16:9 等形式')
  const a = Number(match[1]), b = Number(match[2])
  if (!b || a / b < 1 / 3 || a / b > 4 || videoRatio(value) !== a / b) throw new Error('该比例超出播放器支持范围')
  return `${a}:${b}`
}

function address(value, name) {
  const url = authorMediaUrl(value)
  if (!url) throw new Error(`${name} 必须符合播放器地址规则`)
  return url
}

function parseTrack(value) {
  let track
  try { track = JSON.parse(value) } catch { throw new Error('--track 必须是 JSON 对象') }
  if (!track || Array.isArray(track) || typeof track !== 'object' ||
      Object.keys(track).some(key => !['src', 'srclang', 'label', 'kind', 'default'].includes(key)) ||
      track.default !== undefined && typeof track.default !== 'boolean') throw new Error('--track 参数无效')
  return { ...track, src: address(track.src, '--track src') }
}

function encodingCrf({ preset = 'balanced', crf }) {
  if (!Object.hasOwn(presets, preset)) throw new Error('未知编码预设')
  return crf === undefined ? presets[preset] : numeric(crf, '--crf', 0, 51, true)
}

function quoted(value) {
  return JSON.stringify(value).replace(/[\u007f-\u009f\u2028\u2029]/g, char =>
    '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'))
}

function markdown(values, media) {
  const src = address(required(values.src, '--src'), '--src')
  const type = values.type ?? media?.mime ?? {
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.ogg': 'video/ogg', '.ogv': 'video/ogg'
  }[extname(src.split(/[?#]/, 1)[0]).toLowerCase()]
  if (!videoSource({ src, type })) throw new Error('视频 MIME 类型不受播放器支持')
  const fields = { src }
  if (values.poster !== undefined) fields.poster = address(values.poster, '--poster')
  for (const [field, max] of [['title', 160], ['caption', 600], ['number', 24], ['source', 120]]) {
    if (values[field] === undefined) continue
    if (!videoText(values[field], max) || Array.from(values[field].trim()).length > max) throw new Error(`--${field} 长度无效`)
    fields[field] = values[field].trim()
  }
  if (values['source-url'] !== undefined) fields.sourceUrl = address(values['source-url'], '--source-url')
  if (values.ratio || media?.video.ratio) fields.ratio = ratio(values.ratio ?? media.video.ratio)
  if (type) fields.type = type
  const lines = Object.entries(fields).map(([key, value]) => `${key}: ${quoted(value)}`)
  if (values.track?.length) {
    const tracks = videoTracks(values.track.map(parseTrack))
    if (tracks.length !== values.track.length) throw new Error('字幕项无效、重复或超过 12 项')
    lines.push('tracks:')
    for (const { src, lang, label, kind, default: primary } of tracks) {
      lines.push(`  - src: ${quoted(src)}`, `    srclang: ${quoted(lang)}`, `    label: ${quoted(label)}`,
        `    kind: ${quoted(kind)}`, `    default: ${primary}`)
    }
  }
  return ['::video-player', '---', ...lines, '---', '::', ''].join('\n')
}

function timestamp(value) {
  const match = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(value)
  if (!match) throw new Error('WebVTT 时间戳无效')
  return Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000
}

async function subtitles(file, duration) {
  const data = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(file)).replace(/\r\n?/g, '\n')
  const [header, ...blocks] = data.trimEnd().split(/\n(?:[\t ]*\n)+/)
  if (!/^WEBVTT(?:[\t ][^\n]*)?(?:\n|$)/.test(header) || header.includes('-->') || data.includes('\0')) {
    throw new Error('需要有效的 UTF-8 WebVTT 标头及空行')
  }
  let cues = 0, lastEnd = 0, lastStart = 0
  for (const block of blocks) {
    if (/^NOTE(?:[\t ]|\n|$)/.test(block)) continue
    if (!cues && /^(STYLE|REGION)(?:\n|$)/.test(block)) continue
    const lines = block.split('\n')
    const index = lines[0].includes('-->') ? 0 : 1
    const match = /^(\S+)[\t ]+-->[\t ]+(\S+)(?:[\t ]|$)/.exec(lines[index] ?? '')
    if (!match || !lines.slice(index + 1).join('').trim()) throw new Error(`第 ${cues + 1} 条字幕缺少有效时间行或正文`)
    const start = timestamp(match[1]), end = timestamp(match[2])
    if (!Number.isFinite(end) || start < lastStart || end <= start || end > duration) throw new Error(`第 ${cues + 1} 条字幕时间超出范围或顺序无效`)
    cues++
    lastStart = start
    lastEnd = Math.max(lastEnd, end)
  }
  if (!cues) throw new Error('未找到字幕 cue')
  return { cues, lastEnd, encoding: 'UTF-8' }
}

function siteOrigin(value) {
  if (value === undefined) return
  const url = new URL(address(value, '--origin'))
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash) throw new Error('--origin 应为 HTTPS 站点 Origin')
  return url.origin
}

async function main([command, ...args]) {
  if (!command || command === '--help') { console.log(help); return }
  if (!Object.hasOwn(options, command)) throw new Error('未知命令，请使用 --help')
  const { values, positionals } = parseArgs({ args, options: { ...options[command], help: flag }, allowPositionals: true })
  if (values.help) { console.log(help); return }
  if (positionals.length !== (command === 'markdown' ? 0 : 1)) throw new Error('文件或地址参数数量错误，请使用 --help')
  const [input] = positionals
  switch (command) {
    case 'inspect': {
      const result = await processMediaInputs(input, file => inspect(file, values))
      if (values.json) print(result)
      else if (Array.isArray(result)) result.forEach(describe)
      else describe(result)
      break
    }
    case 'prepare': {
      const directory = required(values.output, '--output')
      if (values.name !== undefined &&
          (/[<>:"/\\|?*\u0000-\u001f]/.test(values.name) || extname(values.name).toLowerCase() !== '.mp4')) {
        throw new Error('--name 应为单个 MP4 文件名')
      }
      const crf = encodingCrf(values)
      const result = await processMediaInputs(input, (file, batch) => {
        const stem = batch ? basename(file) : basename(input, extname(input))
        const name = values.name ?? stem + '-publish.mp4'
        return prepare(file, join(directory, name), { ...values, crf, dryRun: values['dry-run'] })
      }, { singleOnly: values.name !== undefined })
      print(result)
      break
    }
    case 'publish': {
      const title = required(values.title, '--title')
      const result = await publishMedia(input, fileURLToPath(new URL('../public', import.meta.url)), {
        ...values, crf: encodingCrf(values), dryRun: values['dry-run'],
        poster: required(values.poster, '--poster'), category: required(values.category, '--category'),
        render: (src, poster, media) => markdown({ src, poster, title, type: 'video/mp4' }, media)
      })
      if (values['dry-run']) {
        print(result)
        if (result.conflicts.length || result.blocked.length) process.exitCode = 1
      } else {
        for (const warning of result.warnings) console.warn(warning)
        process.stdout.write(result.markdown)
      }
      break
    }
    case 'cover': {
      const output = required(values.output, '--output')
      if (!['.jpg', '.jpeg', '.webp'].includes(extname(output).toLowerCase())) throw new Error('封面输出必须为 JPG 或 WebP')
      print(await cover(input, output, numeric(values.at, '--at', 0, Number.MAX_SAFE_INTEGER), values))
      break
    }
    case 'subtitles': {
      const duration = values.duration === undefined ? Infinity : numeric(values.duration, '--duration', 0, Number.MAX_SAFE_INTEGER)
      print(await subtitles(input, duration))
      break
    }
    case 'markdown': {
      const text = markdown(values, values.media ? await inspect(values.media, values) : null)
      if (values.output !== undefined) await writeFile(required(values.output, '--output'), text, { flag: 'wx' })
      else process.stdout.write(text)
      break
    }
    case 'verify-url': {
      const timeout = values.timeout === undefined ? undefined : numeric(values.timeout, '--timeout', 1, 30000, true)
      const result = await verifyMediaUrl(input, { type: values.type, origin: siteOrigin(values.origin), timeout })
      print(result)
      if (!result.ok) process.exitCode = 1
      break
    }
  }
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.code === 'ERR_INVALID_URL' ? '地址无效' : error.message)
  process.exitCode = 1
})

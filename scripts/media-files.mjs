import { execFile } from 'node:child_process'
import { link, lstat, mkdir, mkdtemp, open, readdir, realpath, rm, stat } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { promisify } from 'node:util'

const runFile = promisify(execFile)
const inputOptions = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm,ogg']
const videoExtensions = new Set(['.mp4', '.m4v', '.mov', '.3gp', '.3g2', '.mkv', '.webm', '.ogv', '.ogg'])
export const presets = { quality: 21, balanced: 23, compact: 27 }

function binaryPath(tool, explicitPath) {
  if (explicitPath !== undefined) return explicitPath
  const directory = process.env.BLOG_MEDIA_FFMPEG_DIR
  return directory ? resolve(directory, tool + (process.platform === 'win32' ? '.exe' : '')) : tool
}

async function run(tool, path, args) {
  try {
    return await runFile(path, args, { windowsHide: true, maxBuffer: 4 * 1024 * 1024 })
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`找不到 ${tool}（${path}），请配置 BLOG_MEDIA_FFMPEG_DIR、PATH 或 --${tool}`)
    }
    throw new Error(`${tool} 执行失败：${error.stderr?.trim().slice(-1500) || error.message}`)
  }
}

async function localFile(path) {
  const file = await realpath(path)
  const info = await stat(file)
  if (!info.isFile()) throw new Error('输入必须是本地文件')
  return { file, bytes: info.size }
}

export async function processMediaInputs(path, handle, { singleOnly = false } = {}) {
  const absolute = await realpath(path)
  if (!(await stat(absolute)).isDirectory()) return handle(absolute, false)
  if (singleOnly) throw new Error('目录批处理不支持 --name，请为批次指定输出目录')
  const entries = await readdir(absolute, { withFileTypes: true })
  const names = entries.filter(entry => entry.isFile() && videoExtensions.has(extname(entry.name).toLowerCase()))
    .map(entry => entry.name).sort()
  if (!names.length) throw new Error('此目录没有可处理的视频文件')
  const results = []
  for (const name of names) {
    const input = join(absolute, name)
    try {
      results.push({ input, ...await handle(input, true) })
    } catch (error) {
      results.push({ input, error: error.message })
    }
  }
  return results
}

export async function mp4Layout(file, bytes) {
  const handle = await open(file, 'r')
  try {
    let moov, mdat, fragmented = false, offset = 0
    const header = Buffer.alloc(16)
    while (offset + 8 <= bytes) {
      if ((await handle.read(header, 0, 8, offset)).bytesRead !== 8) return null
      const name = header.toString('ascii', 4, 8)
      let size = header.readUInt32BE(0)
      let headerSize = 8
      if (size === 1) {
        if ((await handle.read(header, 8, 8, offset + 8)).bytesRead !== 8) return null
        size = Number(header.readBigUInt64BE(8))
        headerSize = 16
      } else if (size === 0) size = bytes - offset
      if (size < headerSize || size > bytes - offset) return null
      if (name === 'moov') moov ??= offset
      if (name === 'mdat') mdat ??= offset
      if (name === 'moof') fragmented = true
      offset += size
    }
    return offset !== bytes || moov === undefined || mdat === undefined ? null : { fastStart: moov < mdat, fragmented }
  } finally {
    await handle.close()
  }
}

function fraction(value) {
  const [a, b] = String(value).split(/[:/]/).map(Number)
  return a > 0 && b > 0 ? [a, b] : null
}

function displayRatio(stream, rotated) {
  const [a, b] = fraction(stream.display_aspect_ratio) || [stream.width, stream.height]
  const gcd = (x, y) => y ? gcd(y, x % y) : x
  const unit = gcd(a, b)
  return (rotated ? [b, a] : [a, b]).map(value => value / unit).join(':')
}

export async function inspect(path, { ffprobe, execute = run } = {}) {
  const { file, bytes } = await localFile(path)
  const { stdout } = await execute('ffprobe', binaryPath('ffprobe', ffprobe),
    ['-v', 'error', ...inputOptions, '-show_format', '-show_streams', '-of', 'json', file])
  const { format, streams } = JSON.parse(stdout)
  const stream = streams.find(item => item.codec_type === 'video' && item.disposition?.attached_pic !== 1)
  if (!stream?.width || !stream.height) throw new Error('未找到有效视频轨')
  const rotation = Number(stream.side_data_list?.find(item => item.rotation !== undefined)?.rotation || 0)
  const rotated = Math.abs(rotation % 180) === 90
  const audio = streams.filter(item => item.codec_type === 'audio').map(item => ({
    index: item.index, codec: item.codec_name, profile: item.profile ?? null, channels: item.channels,
    sampleRate: Number(item.sample_rate) || null, bitrate: Number(item.bit_rate) || null,
    language: item.tags?.language ?? null
  }))
  const subtitles = streams.filter(item => item.codec_type === 'subtitle').map(item => ({
    index: item.index, codec: item.codec_name, language: item.tags?.language ?? null
  }))
  const container = format.format_name.split(',')
  const brand = format.tags?.major_brand?.trim()
  const mp4 = container.includes('mp4') && Boolean(brand && brand !== 'qt')
  const layout = mp4 ? await mp4Layout(file, bytes) : null
  const rate = fraction(stream.avg_frame_rate) ?? fraction(stream.r_frame_rate)
  const fps = rate ? rate[0] / rate[1] : null
  const large = Math.max(stream.width, stream.height) > 1920 || Math.min(stream.width, stream.height) > 1080
  const h264 = stream.codec_name === 'h264' && stream.pix_fmt === 'yuv420p' && !large && !(fps > 60)
  const audioCompatible = audio.every(item => item.codec === 'aac' && item.profile === 'LC')
  const action = h264 && audioCompatible ? (layout?.fastStart && !layout.fragmented ? 'copy' : 'remux') : 'transcode'
  const notes = []
  if (stream.codec_name === 'hevc') notes.push('HEVC 的网页解码取决于浏览器和系统，通用版建议用 H.264')
  if (['vp9', 'av1'].includes(stream.codec_name)) notes.push('此编码可用于部分浏览器，仍需验证目标设备')
  if (stream.pix_fmt !== 'yuv420p') notes.push('像素格式与通用发布预设不同')
  if (!audioCompatible) notes.push('发布副本会将音轨统一为 AAC-LC')
  if (large || fps > 60) notes.push('尺寸或帧率超出默认发布预设')
  if (Number(stream.bit_rate) > 8_000_000) notes.push('视频码率超过 8 Mb/s，需按实际画质和流量预算评估')
  if (subtitles.length) notes.push('发布输出仅保留主视频及音轨，请另行审核 WebVTT 字幕')
  const video = {
    index: stream.index, codec: stream.codec_name, profile: stream.profile ?? null, codecTag: stream.codec_tag_string,
    pixelFormat: stream.pix_fmt, width: stream.width, height: stream.height, rotation,
    ratio: displayRatio(stream, rotated), fps, bitrate: Number(stream.bit_rate) || null
  }
  const mime = mp4 ? 'video/mp4' : container.includes('ogg') ? 'video/ogg' :
    extname(file).toLowerCase() === '.webm' && container.includes('webm') ? 'video/webm' : null
  return { file, bytes, container: format.format_name, mime, duration: Number(format.duration) || null,
    bitrate: Number(format.bit_rate) || null, video, audio, subtitles, layout, action, notes }
}

export function encodingArgs(media, { crf, force = false } = {}) {
  const encodeVideo = force || media.action === 'transcode' &&
    (media.video.codec !== 'h264' || media.video.pixelFormat !== 'yuv420p' ||
      Math.max(media.video.width, media.video.height) > 1920 || Math.min(media.video.width, media.video.height) > 1080 ||
      media.video.fps > 60)
  const args = ['-map', `0:${media.video.index}`, '-map', '0:a?', '-map_metadata', '-1', '-map_chapters', '-1']
  if (encodeVideo) {
    const size = 'scale=w=min(iw\\,if(gte(iw\\,ih)\\,1920\\,1080)):h=min(ih\\,if(gte(iw\\,ih)\\,1080\\,1920)):force_original_aspect_ratio=decrease:force_divisible_by=2'
    args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p',
      '-vf', media.video.fps > 60 ? `${size},fps=60` : size, '-fps_mode', 'passthrough', '-enc_time_base', '1:90000')
  } else args.push('-c:v', 'copy')
  return args.concat(media.audio.every(item => item.codec === 'aac' && item.profile === 'LC')
    ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '128k'], '-movflags', '+faststart')
}

async function newOutput(path, produce) {
  try {
    await lstat(path)
    throw new Error(`输出已存在：${path}`)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  await mkdir(dirname(path), { recursive: true })
  const temporary = await mkdtemp(join(dirname(path), '.media-'))
  const pending = join(temporary, basename(path))
  try {
    await produce(pending)
    if (!(await stat(pending)).size) throw new Error('未生成有效输出')
    await link(pending, path)
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`输出已存在：${path}`)
    throw error
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

export async function prepare(input, output, { ffmpeg, dryRun, crf = presets.balanced, force, ...tools } = {}) {
  const media = await inspect(input, tools)
  const action = force ? 'transcode' : media.action
  if (action === 'copy') return { ...media, action: 'reuse' }
  const path = resolve(output)
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', ...inputOptions, '-i', media.file,
    ...encodingArgs(media, { crf, force })]
  if (dryRun) return { action, input: media.file, output: path, args: [...args, path] }
  let result
  await newOutput(path, async pending => {
    await (tools.execute ?? run)('ffmpeg', binaryPath('ffmpeg', ffmpeg), [...args, pending])
    result = await inspect(pending, tools)
    if (result.action !== 'copy') throw new Error('输出未达到 MP4 / H.264 / AAC / Fast Start 发布标准')
  })
  return { ...result, action, file: path, input: media.file, inputCodec: media.video.codec }
}

export async function cover(input, output, at, { ffmpeg, ...tools } = {}) {
  const media = await inspect(input, tools)
  if (media.duration !== null && at >= media.duration) throw new Error('截图时间必须早于视频结尾')
  const path = resolve(output)
  const codec = extname(path).toLowerCase() === '.webp' ? ['-c:v', 'libwebp', '-quality', '85'] : ['-c:v', 'mjpeg', '-q:v', '2']
  await newOutput(path, pending => (tools.execute ?? run)('ffmpeg', binaryPath('ffmpeg', ffmpeg), ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
    '-ss', String(at), ...inputOptions, '-i', media.file, '-map', `0:${media.video.index}`,
    '-frames:v', '1', ...codec, pending]))
  return { file: path, bytes: (await stat(path)).size }
}

import { constants } from 'node:fs'
import { copyFile, link, lstat, mkdir, mkdtemp, readdir, rm, unlink } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { inspect, prepare } from './media-files.mjs'
import { assertMediaFile, mediaLimits, mediaNameKey, mediaSizeWarning, safeMediaName } from './release-media-guard.mjs'

async function entryAt(path) {
  return lstat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
}

async function ordinaryDirectory(path, create = false) {
  let entry = await entryAt(path)
  if (!entry && create) {
    await mkdir(path).catch(error => { if (error.code !== 'EEXIST') throw error })
    entry = await lstat(path)
  }
  if (entry && (!entry.isDirectory() || entry.isSymbolicLink())) throw new Error(`不能在非普通目录中发布：${path}`)
  return Boolean(entry)
}

async function destinationDirectory(publicDir, segments, create = false) {
  let directory = publicDir
  for (const segment of [null, 'videos', 'published', ...segments]) {
    if (segment) {
      if (await ordinaryDirectory(directory)) {
        const clash = (await readdir(directory)).find(name => name !== segment && mediaNameKey(name) === mediaNameKey(segment))
        if (clash) throw new Error(`发布目录大小写与现有目录冲突：${clash}`)
      }
      directory = join(directory, segment)
    }
    await ordinaryDirectory(directory, create)
  }
  return directory
}

async function conflictsAt(directory, names) {
  if (!await ordinaryDirectory(directory)) return []
  const existing = new Set((await readdir(directory)).map(mediaNameKey))
  return names.filter(name => existing.has(mediaNameKey(name))).map(name => join(directory, name))
}

export async function publishMedia(input, publicDir, { poster, category, name, dryRun, render, ...tools }) {
  const segments = category.split('/')
  if (!segments.every(safeMediaName)) throw new Error('--category 必须是安全的分类路径，例如 research/robot')
  const stem = name?.replace(/\.mp4$/i, '') ?? basename(input, extname(input)).toLowerCase()
  if (!safeMediaName(stem)) throw new Error('请用 --name 指定安全的文件名，例如 robot-demo-v1')
  const coverExtension = extname(poster).toLowerCase()
  if (!['.jpg', '.jpeg', '.webp'].includes(coverExtension)) throw new Error('--poster 必须是 JPEG 或 WebP 封面')
  const names = [stem + '.mp4', stem + coverExtension]
  const directory = await destinationDirectory(publicDir, segments)
  const destinations = names.map(file => join(directory, file))
  const base = '/videos/published/' + segments.map(encodeURIComponent).join('/')
  const [src, coverUrl] = names.map(file => `${base}/${encodeURIComponent(file)}`)
  const media = await inspect(input, tools)
  const cover = await assertMediaFile(poster, poster)
  const warnings = [cover.warning].filter(Boolean)
  const blocked = []
  if (media.action === 'copy') {
    if (media.bytes > mediaLimits.fileMaximum) blocked.push(`视频超过 ${mediaLimits.fileMaximum} B。请先在仓库外生成更紧凑的副本。`)
    else {
      const warning = mediaSizeWarning(media.bytes, names[0])
      if (warning) warnings.push(warning)
    }
  } else {
    warnings.push('输出体积取决于处理结果，写入发布目录前会检查成品。')
    if (media.bytes >= mediaLimits.fileWarning) warnings.push(`源视频 ${media.bytes} B，接近或超过单文件阈值。`)
  }
  const conflicts = await conflictsAt(directory, names)
  const plan = { action: media.action === 'copy' ? 'reuse' : media.action, input: media.file, inputBytes: media.bytes,
    codec: media.video.codec, ratio: media.video.ratio,
    video: destinations[0], poster: destinations[1], src, posterUrl: coverUrl, conflicts, warnings, blocked }
  const markdown = render(src, coverUrl, media)
  if (dryRun) return plan
  if (conflicts.length) throw new Error(`发布目标已存在：${conflicts.join('、')}。请更换版本名。`)
  if (blocked.length) throw new Error(blocked.join(' '))

  const staging = join(dirname(publicDir), '.data')
  await ordinaryDirectory(staging, true)
  const temporary = await mkdtemp(join(staging, 'media-publish-'))
  const staged = names.map(file => join(temporary, file))
  const installed = []
  try {
    let prepared = media
    if (media.action === 'copy') await copyFile(media.file, staged[0], constants.COPYFILE_EXCL)
    else prepared = await prepare(media.file, staged[0], tools)
    await copyFile(resolve(poster), staged[1], constants.COPYFILE_EXCL)
    const video = await assertMediaFile(staged[0], names[0])
    const image = await assertMediaFile(staged[1], names[1])
    const result = prepared === media ? markdown : render(src, coverUrl, prepared)
    await destinationDirectory(publicDir, segments, true)
    // Make the cover available first and reserve both names without replacing existing files.
    for (const index of [1, 0]) {
      await link(staged[index], destinations[index])
      installed.push(destinations[index])
    }
    return { markdown: result, warnings: [video.warning, image.warning].filter(Boolean) }
  } catch (error) {
    await Promise.all(installed.map(file => unlink(file)))
    if (error.code === 'EEXIST') throw new Error('发布期间发现目标冲突，请更换版本名。')
    throw error
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

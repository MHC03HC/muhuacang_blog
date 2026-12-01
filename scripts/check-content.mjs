import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from 'yaml'
import { createParseProcessor } from '@nuxtjs/mdc/runtime'
import remarkMath from 'remark-math'
import { postSchema, wikiSchema, projectSchema } from '../project-schema.ts'
import { isCalendarDate } from '../app/utils/projects.ts'
import { videoSource, videoTracks } from '../app/utils/videoMedia.ts'
import { readerUrl } from '../app/utils/readerUrl.ts'
import { validateProjectSources } from './content-sources.mjs'
import { authorMediaUrl } from './static-video-references.mjs'

const schemas = { posts: postSchema, wiki: wikiSchema, projects: projectSchema }
const components = new Set('callout tabs code-tabs steps step details figure file-tree equation references reference video-player'.split(' '))
const processor = await createParseProcessor({ remark: { plugins: { math: { instance: remarkMath } } } })

export async function checkBody(source, root, lineOffset = 0) {
  const errors = [], warnings = []
  let level = 0
  const publicDir = await realpath(join(root, 'public'))
  const lines = source.split(/\r?\n/)
  const tree = processor.parse(source)
  const definitions = new Map()
  function collect(node) {
    if (node.type === 'definition') definitions.set(node.identifier, node.url)
    node.children?.forEach(collect)
  }
  collect(tree)
  async function asset(value, media = false) {
    if (value === undefined) return
    if (typeof value !== 'string') { errors.push('资源路径必须是字符串'); return }
    const externalImage = !media && /^(?:https?:)?\/\//i.test(value) && readerUrl(value)
    if (externalImage) return
    const url = authorMediaUrl(value)
    if (!url) { errors.push('无效资源路径或协议：' + value.split(/[?#]/)[0]); return }
    if (url.startsWith('https://')) return
    if (!url.startsWith('/')) { warnings.push('请确认相对路径，推荐使用站点根路径：' + url); return }
    const name = decodeURIComponent(url.split(/[?#]/)[0])
    if (media && name.startsWith('/videos/') && !name.startsWith('/videos/published/')) errors.push('正式媒体应放入 published：' + name)
    try {
      const path = await realpath(resolve(publicDir, '.' + name))
      if (!path.startsWith(publicDir + sep) || !(await stat(path)).isFile()) throw Error()
    } catch { errors.push('站内资源不存在或越界：' + name) }
  }
  async function visit(node) {
    if (node.type === 'heading') {
      if (level && node.depth > level + 1) warnings.push('标题跳级，第 ' + (lineOffset + node.position.start.line) + ' 行')
      level = node.depth
    }
    if (node.type === 'image' || node.type === 'imageReference') {
      await asset(node.url ?? definitions.get(node.identifier))
      if (!node.alt) warnings.push('图片缺少替代文字')
    }
    if (node.type === 'html' && /<\s*(iframe|video|object|embed|script)\b/i.test(node.value)) errors.push('请移除原始嵌入，视频使用 video-player')
    if (['link', 'definition'].includes(node.type) && /^\s*(?:javascript|data|vbscript):/i.test(node.url)) errors.push('链接协议不安全')
    if (node.type === 'code') {
      const first = lines[node.position.start.line - 1].slice(node.position.start.column - 1)
      const marker = first.match(/^(\x60{3,}|~{3,})/)?.[1]
      if (marker && (node.position.start.line === node.position.end.line || !new RegExp(marker[0] + '{' + marker.length + ',}\\s*$').test(lines[node.position.end.line - 1]))) warnings.push('请核对代码围栏结尾，第 ' + (lineOffset + node.position.start.line) + ' 行')
    }
    if (['containerComponent', 'leafComponent', 'textComponent'].includes(node.type)) {
      if (node.type === 'containerComponent') {
        const start = node.position.start
        const end = node.position.end
        const marker = lines[start.line - 1].slice(start.column - 1).match(/^:{2,}/)?.[0]
        if (marker && !lines[end.line - 1].slice(0, end.column - 1).trimEnd().endsWith(marker)) {
          warnings.push('请核对 MDC 容器结尾，第 ' + (lineOffset + start.line) + ' 行')
        }
        if (['tabs', 'code-tabs'].includes(node.name) && !node.children.some(child => child.type === 'componentContainerSection' && child.name !== 'default')) {
          errors.push(node.name + ' 缺少命名面板')
        }
      }
      const yaml = node.rawData?.replace(/\r?\n---[ \t]*$/, '')
      const p = { ...node.attributes, ...(yaml ? parse(yaml, { maxAliasCount: 0 }) : {}) }
      if (p[':tracks'] && !p.tracks) p.tracks = JSON.parse(p[':tracks'])
      if (node.type === 'containerComponent' && !components.has(node.name)) warnings.push('未列入本站作者组件：' + node.name)
      if (node.name === 'figure') {
        if (!p.src) errors.push('figure 缺少 src')
        await asset(p.src)
      }
      if (node.name === 'video-player') {
        if (!videoSource(p)) errors.push('video-player 缺少有效 src 或 provider/id')
        await asset(p.src, true)
        await asset(p.poster, true)
        if (p.tracks !== undefined) {
          if (!Array.isArray(p.tracks) || videoTracks(p.tracks).length !== p.tracks.length) errors.push('字幕参数无效或重复')
          else for (const track of p.tracks) await asset(track.src, true)
        }
      }
    }
    for (const child of node.children ?? []) await visit(child)
  }
  await visit(tree)
  return { errors, warnings }
}

export async function checkContent(root, target) {
  const errors = [], warnings = []
  let matched = !target
  for (const [collection, schema] of Object.entries(schemas)) {
    const dir = join(root, 'content', collection)
    const seen = new Map()
    for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue
      const path = join(entry.parentPath, entry.name)
      const name = relative(root, path)
      const selected = !target || resolve(root, target) === path
      if (selected) matched = true
      try {
        const source = await readFile(path, 'utf8')
        const header = source.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)
        if (!header) throw Error('缺少 YAML Frontmatter')
        const data = parse(header[1], { maxAliasCount: 0 })
        if (typeof data?.slug === 'string') {
          if (seen.has(data.slug)) errors.push(name + ' 与 ' + seen.get(data.slug) + ' 重复 slug ' + data.slug)
          seen.set(data.slug, name)
        }
        if (!selected) continue
        const parsed = schema.safeParse(data)
        if (!parsed.success) throw Error(parsed.error.issues.map(i => i.path.join('.') + ' ' + i.message).join('，'))
        for (const key of ['draft', 'project', 'repository', 'source', 'cover', 'featured', 'order']) {
          if (Object.hasOwn(data, key) && !Object.hasOwn(schema.shape, key)) warnings.push(name + ' 本集合未定义作者字段 ' + key)
        }
        if (!/^[a-zA-Z0-9_-]+$/.test(data.slug)) errors.push(name + ' slug 不符合正式静态路由要求')
        for (const key of ['date', 'updated', 'startDate']) if (data[key] && !isCalendarDate(data[key])) errors.push(name + ' 日期无效：' + key)
        const result = await checkBody(source.slice(header[0].length), root, header[0].split('\n').length - 1)
        for (const e of result.errors) errors.push(name + ' ' + e)
        for (const w of result.warnings) warnings.push(name + ' ' + w)
      } catch (e) { if (selected) errors.push(name + ' ' + e.message) }
    }
  }
  if (!matched) errors.push('未找到指定集合内的 Markdown 文件')
  try { await validateProjectSources(root) } catch (e) { errors.push(e.message) }
  return { errors, warnings }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { errors, warnings } = await checkContent(process.cwd(), process.argv[2])
  for (const item of warnings) console.warn('提醒', item)
  for (const item of errors) console.error('错误', item)
  console.log('错误 %d 项，提醒 %d 项', errors.length, warnings.length)
  process.exitCode = errors.length ? 1 : 0
}

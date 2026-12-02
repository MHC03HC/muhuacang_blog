import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from 'yaml'
import { parseFragment } from 'parse5'
import { siteOrigin } from '../app/utils/seo.ts'
import { createParseProcessor, parseMarkdown } from '@nuxtjs/mdc/runtime'
import remarkMath from 'remark-math'
import { wikiFileIdentity } from './wiki-file.mjs'
import { postSchema, wikiSchema, projectSchema } from '../project-schema.ts'
import { isCalendarDate } from '../app/utils/projects.ts'
import { videoSource, videoTracks } from '../app/utils/videoMedia.ts'
import { readerUrl } from '../app/utils/readerUrl.ts'
import { validateProjectSources } from './content-sources.mjs'
import { authorMediaUrl } from './static-video-references.mjs'

const schemas = { posts: postSchema, wiki: wikiSchema, projects: projectSchema }
const components = new Set('callout tabs code-tabs steps step details figure file-tree equation references reference video-player'.split(' '))
const processor = await createParseProcessor({ remark: { plugins: { math: { instance: remarkMath } } } })

export async function checkBody(source, root, lineOffset = 0, context = {}) {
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
    let local = value
    if (/^(?:https?:)?\/\//i.test(value) && readerUrl(value)) {
      const remote = new URL(value, siteOrigin)
      if (media && !authorMediaUrl(value)) { errors.push('媒体地址必须是有效的 HTTPS URL'); return }
      if (remote.origin !== siteOrigin) return
      local = remote.pathname
    } else if (context.route && readerUrl(value) && !/^(?:[a-z][\w+.-]*:|\/)/i.test(value)) {
      local = new URL(value, siteOrigin + context.route).pathname
    }
    const url = authorMediaUrl(local)
    if (!url) { errors.push('无效资源路径或协议：' + value.split(/[?#]/)[0]); return }
    if (url.startsWith('https://')) return
    if (!url.startsWith('/')) { warnings.push('请确认相对路径，推荐使用站点根路径：' + url); return }
    const name = decodeURIComponent(url.split(/[?#]/)[0])
    if (/^\/videos\/(?!published\/)/i.test(name)) errors.push('正式媒体应放入 published：' + name)
    try {
      const path = await realpath(resolve(publicDir, '.' + name))
      if (!path.startsWith(publicDir + sep) || !(await stat(path)).isFile()) throw Error()
    } catch { errors.push('站内资源不存在或越界：' + name) }
  }
  function link(href, line) {
    if (!readerUrl(href) && !/^mailto:[^\s@]+@[^\s@]+$/i.test(href ?? '')) errors.push('链接协议不安全或地址无效，请使用有效 HTTPS 或站内链接')
    else if (context.links && !/^mailto:/i.test(href)) {
      const url = new URL(href, siteOrigin + context.route)
      if (url.origin === siteOrigin) context.links.push({ url, line })
    }
  }
  async function visit(node) {
    const firstError = errors.length, firstWarning = warnings.length
    const line = lineOffset + (node.position?.start.line ?? 1)
    if (node.type === 'heading') {
      if (level && node.depth > level + 1) warnings.push('标题跳级，第 ' + (lineOffset + node.position.start.line) + ' 行')
      level = node.depth
    }
    if (node.type === 'image' || node.type === 'imageReference') {
      await asset(node.url ?? definitions.get(node.identifier))
      if (!node.alt) warnings.push('图片缺少替代文字')
    }
    if (node.type === 'html') {
      async function inspectHtml(element) {
        if (['iframe', 'video', 'object', 'embed', 'script'].includes(element.tagName)) errors.push('请移除原始嵌入，视频使用 video-player')
        for (const attr of element.attrs ?? []) {
          if (/^on/i.test(attr.name) || attr.name === 'srcdoc') errors.push('请移除可执行 HTML 属性')
          if (attr.name === 'href') link(attr.value, line)
          if (attr.name === 'src') await asset(attr.value)
        }
        for (const child of element.childNodes ?? []) await inspectHtml(child)
      }
      await inspectHtml(parseFragment(node.value))
    }
    if (node.type === 'definition' && !readerUrl(node.url) && !/^mailto:/i.test(node.url)) errors.push('引用定义的链接协议不安全，请检查 URL')
    if (node.type === 'link' || node.type === 'linkReference') {
      const href = node.url ?? definitions.get(node.identifier)
      link(href, line)
    }
    if (node.type === 'math' && (node.position.start.line === node.position.end.line || !/^\s*\$\$+\s*$/.test(lines[node.position.end.line - 1]))) warnings.push('块级公式可能未闭合，请核对结束分隔符')
    if (node.type === 'code' && node.lang === 'mermaid') {
      const { default: mermaid } = await import('mermaid')
      try { await mermaid.parse(node.value) }
      catch (error) {
        // Some diagram labels require a browser DOM even during parsing.
        if (/parse error|syntax error|no diagram type|lexical error/i.test(error.message)) {
          warnings.push('Mermaid 声明或语法异常，图表可能无法渲染，请预览并核对源码')
        }
      }
    }
    if (node.type === 'code') {
      const first = lines[node.position.start.line - 1].slice(node.position.start.column - 1)
      const marker = first.match(/^(\x60{3,}|~{3,})/)?.[1]
      if (marker && (node.position.start.line === node.position.end.line || !new RegExp('^\\s*(?:>\\s*)*' + marker[0] + '{' + marker.length + ',}\\s*$').test(lines[node.position.end.line - 1]))) warnings.push('请核对代码围栏结尾，第 ' + (lineOffset + node.position.start.line) + ' 行')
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
      if (node.name === 'reference' && p.url && !readerUrl(p.url, true)) errors.push('文献链接无效，请填写有效的外部 URL')
      if (['details', 'callout'].includes(node.name) && !node.children?.length) warnings.push('组件正文为空，请核对展示内容')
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
    for (let i = firstError; i < errors.length; i++) errors[i] = '第 ' + line + ' 行 ' + errors[i]
    for (let i = firstWarning; i < warnings.length; i++) if (!warnings[i].includes('第 ')) warnings[i] = '第 ' + line + ' 行 ' + warnings[i]
    for (const child of node.children ?? []) await visit(child)
  }
  await visit(tree)
  return { errors, warnings }
}

export async function checkContent(root, target) {
  const errors = [], warnings = []
  const pages = new Map()
  const pending = []
  const indexes = new Set(['/', '/about', '/blog', '/wiki', '/projects', '/search'])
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
        if (!header) throw Error('第 1 行 缺少 YAML Frontmatter')
        const data = parse(header[1], { maxAliasCount: 0 })
        if (collection === 'wiki' && data && typeof data === 'object') {
          Object.assign(data, wikiFileIdentity(relative(dir, path), data.slug))
          for (const key of ['navId', 'navParent']) {
            if (data[key] !== undefined && typeof data[key] !== 'string') {
              warnings.push(name + ' ' + key + ' 应为字符串，已忽略此导航字段')
              delete data[key]
            }
          }
        }
        const headerLines = header[1].split(/\r?\n/)
        const fieldLine = key => Math.max(1, headerLines.findIndex(line => line.startsWith(key + ':')) + 2)
        if (typeof data?.slug === 'string') {
          if (seen.has(data.slug)) errors.push(name + ' 第 ' + fieldLine('slug') + ' 行 与 ' + seen.get(data.slug) + ' 重复 slug ' + data.slug)
          seen.set(data.slug, name)
        }
        const route = '/' + (collection === 'posts' ? 'blog' : collection) + '/' + data?.slug
        const body = source.slice(header[0].length)
        pages.set(route, { body })
        if (!selected) continue
        const parsed = schema.safeParse(data)
        if (!parsed.success) throw Error(parsed.error.issues.map(i => '第 ' + fieldLine(i.path[0]) + ' 行 ' + i.path.join('.') + ' ' + i.message).join('，'))
        for (const key of Object.keys(data)) {
          if (key === 'draft' && data[key] === true) errors.push(name + ' 第 ' + fieldLine(key) + ' 行 draft 无法隐藏正式集合中的文章，请移动至集合外')
          else if (key !== 'seo' && !Object.hasOwn(schema.shape, key)) warnings.push(name + ' 第 ' + fieldLine(key) + ' 行 本集合未定义作者字段 ' + key + '，请核对字段名')
        }
        for (const key of ['title', 'description']) if (!(collection === 'wiki' && key === 'description' && data[key] === undefined) && !data[key].trim()) errors.push(name + ' 第 ' + fieldLine(key) + ' 行 ' + key + ' 不能为空白')
        if (parsed.data.tags?.some(tag => !tag.trim()) || new Set(parsed.data.tags).size !== (parsed.data.tags?.length ?? 0)) warnings.push(name + ' 第 ' + fieldLine('tags') + ' 行 标签为空或重复，请核对标签')
        if (!/^[a-zA-Z0-9_-]+$/.test(data.slug)) errors.push(name + ' 第 ' + fieldLine('slug') + ' 行 slug 不符合正式静态路由要求')
        for (const key of ['date', 'updated', 'startDate']) if (data[key] && !isCalendarDate(data[key])) errors.push(name + ' 第 ' + fieldLine(key) + ' 行 日期无效：' + key)
        const links = []
        const result = await checkBody(body, root, header[0].split('\n').length - 1, { route, links })
        for (const link of links) pending.push({ ...link, name })
        if (collection === 'wiki') for (const slug of parsed.data.related) {
          pending.push({ name, line: fieldLine('related'), url: new URL('/wiki/' + encodeURIComponent(slug), siteOrigin) })
        }
        for (const e of result.errors) errors.push(name + ' ' + e)
        for (const w of result.warnings) warnings.push(name + ' ' + w)
      } catch (e) { if (selected) errors.push(name + ' ' + e.message) }
    }
  }
  for (const { url, name, line } of pending) {
    const path = url.pathname.replace(/\/$/, '') || '/'
    const page = pages.get(path)
    const location = name + ' 第 ' + line + ' 行 '
    if (indexes.has(path)) continue
    if (!page) {
      try {
        const publicDir = await realpath(join(root, 'public'))
        const file = await realpath(resolve(publicDir, '.' + decodeURIComponent(path)))
        if (!file.startsWith(publicDir + sep) || !(await stat(file)).isFile() || /^\/videos\/(?!published\/)/i.test(decodeURIComponent(path))) throw Error()
      } catch { errors.push(location + '站内链接目标不存在或不可发布：' + path + '，请核对路由或资源路径') }
    } else if (url.hash) {
      if (!page.ids) {
        page.ids = new Set()
        const { body } = await parseMarkdown(page.body)
        function collect(node) {
          if (node.props?.id) page.ids.add(node.props.id)
          if (node.tag === 'equation' && node.props?.label) page.ids.add('eq-' + node.props.label)
          node.children?.forEach(collect)
        }
        collect(body)
      }
      try {
        if (!page.ids.has(decodeURIComponent(url.hash.slice(1)))) throw Error()
      } catch { warnings.push(location + '目标锚点待核对：' + url.hash + '，请检查静态页面中的 id') }
    }
  }
  if (!matched) errors.push('未找到指定集合内的 Markdown 文件')
  try { await validateProjectSources(root) } catch (e) { errors.push(e.message) }
  return { errors, warnings }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { errors, warnings } = await checkContent(process.cwd(), process.argv[2])
  for (const item of warnings) console.warn(item.includes('目标锚点') || item.includes('围栏结尾') ? 'P1 提醒' : 'P2 提醒', item)
  for (const item of errors) console.error('P0 发布阻断', item)
  console.log('错误 %d 项，提醒 %d 项', errors.length, warnings.length)
  process.exitCode = errors.length ? 1 : 0
}

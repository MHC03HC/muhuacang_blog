// Nuxt Content still supplies the fence filename and highlight syntax and runs Shiki.
// Keep the pre-Shiki source for clipboard operations and bound native range expansion.
export function preserveCodeSource() {
  const visit = node => {
    if (node.type === 'code') {
      const hasBlankLine = node.position && node.position.end.line - node.position.start.line > 1
      const source = node.value || hasBlankLine ? node.value + '\n' : ''
      const count = source ? source.split('\n').length - 1 : 0
      const info = [node.lang, node.meta].filter(Boolean).join(' ')
      const filename = info.match(/\[(.*)\]/)?.[0]
      const ranges = info.replace(filename ?? '\0', '').match(/\{([^}]*)\}/)
      if (filename && /[{}]/.test(filename)) {
        const position = node.lang?.includes(filename) ? 'lang' : 'meta'
        node[position] = node[position]?.replace(filename, filename.replace(/[{}]/g, ''))
      }
      if (ranges) {
        const lines = new Set()
        for (const token of ranges[1].split(',')) {
          const range = token.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
          if (!range) continue
          const start = Number(range[1])
          const end = Math.min(count, Number(range[2] ?? range[1]))
          if (start < 1) continue
          for (let line = start; line <= end; line++) lines.add(line)
          if (lines.size === count) break
        }
        let bounded = lines.size ? `{${[...lines].join(',')}}` : ''
        for (const key of ['lang', 'meta']) {
          if (!node[key]) continue
          node[key] = node[key].replace(/\{[^}]*\}/g, () => {
            const replacement = bounded
            bounded = ''
            return replacement
          }).trim()
        }
      }
      node.data ??= {}
      node.data.hProperties = { ...node.data.hProperties, dataReaderSource: source }
      if (filename && /[{}]/.test(filename)) {
        node.data.hProperties.dataReaderFilename = filename.slice(1, -1).replace(/\\([[\]{}().*+?^$|])/g, '$1')
      }
    }
    if (node.type === 'containerComponent' && ['details', 'figure'].includes(node.name)) {
      node.name = `reader-${node.name}`
    }
    node.children?.forEach(visit)
  }
  return visit
}

function isElement(node, tag) {
  return Array.isArray(node) && typeof node[0] === 'string' && (!tag || node[0] === tag)
}

const rawMediaTags = new Set(['video', 'iframe', 'frame', 'frameset', 'object', 'embed'])
const isRawMedia = node => isElement(node) && rawMediaTags.has(node[0].toLowerCase())

function lineNode(text, className) {
  return ['span', { className, emptyLinePlaceholder: true }, text]
}

function enhanceCode(pre) {
  const props = pre[1]
  const code = pre.find(node => isElement(node, 'code'))
  if (!code || typeof code[1]?.dataReaderSource !== 'string') return
  const source = code[1].dataReaderSource
  delete code[1].dataReaderSource
  if (typeof code[1].dataReaderFilename === 'string') {
    props.filename = code[1].dataReaderFilename
    delete code[1].dataReaderFilename
  }
  props.code = source
  if (props.language === 'mermaid' || !source) return

  const lines = source.slice(0, -1).split('\n')
  const shiki = code.slice(2).filter(node => isElement(node, 'span') && String(node[1]?.className ?? node[1]?.class).split(/[\s,]+/).includes('line'))
  const highlights = new Set(props.highlights)
  const isDiff = props.language === 'diff'
  let inHunk = false
  const rendered = lines.map((text, index) => {
    let diffClass = ''
    if (isDiff) {
      if (/^diff --git\s/.test(text)) inHunk = false
      if (/^@@/.test(text)) inHunk = true
      const fileHeader = !inHunk && (/^---\s/.test(text) && /^\+\+\+\s/.test(lines[index + 1] || '')
        || /^\+\+\+\s/.test(text) && /^---\s/.test(lines[index - 1] || ''))
      if (!fileHeader) diffClass = text.startsWith('+') ? ' diff-added' : text.startsWith('-') ? ' diff-removed' : ''
    }
    const highlight = highlights.has(index + 1) ? ' highlight' : ''
    return isDiff || !shiki[index] ? lineNode(text + '\n', 'line' + highlight + diffClass) : shiki[index]
  })
  code.length = 2
  for (const line of rendered) code.push(line)
}

export function enhanceReadingAst(body, readingSlots) {
  if (body?.type !== 'minimark') return
  // Route authored video through the validated MDC component.
  body.value = body.value.filter(node => !isRawMedia(node))
  const ids = new Set()
  const collect = node => {
    if (!isElement(node)) return
    if (typeof node[1]?.id === 'string') ids.add(node[1].id)
    node.slice(2).forEach(collect)
  }
  body.value.forEach(collect)
  let sequence = 0
  function assign(node) {
    if (!isElement(node)) return
    for (let index = node.length - 1; index >= 2; index--) {
      if (isRawMedia(node[index])) node.splice(index, 1)
    }
    const [tag, props, ...children] = node
    if (tag === 'pre') enhanceCode(node)
    if (tag === 'reader-details' || tag === 'tabs' || tag === 'code-tabs') {
      delete props[':readerAnchor']
      delete props[':reader-anchor']
      delete props['reader-anchor']
      const panels = tag === 'reader-details' ? [] : readingSlots(children)
      let anchor
      do { anchor = `reading-section-${++sequence}` }
      while (ids.has(anchor) || panels.some((_, index) => ids.has(`${anchor}-${index + 1}`)))
      props.readerAnchor = anchor
      ids.add(anchor)
      panels.forEach((_, index) => ids.add(`${anchor}-${index + 1}`))
    }
    if (tag === 'file-tree') children.forEach(decorateFileTree)
    children.forEach(assign)
  }
  body.value.forEach(assign)
}

function decorateFileTree(node) {
  if (!isElement(node)) return
  const children = node.slice(2)
  if (node[0] === 'li') {
    const name = nodeText(node).trim()
    const extension = name.split('.').at(-1)?.toLowerCase()
    const type = children.some(child => isElement(child, 'ul') || isElement(child, 'ol')) || name.endsWith('/')
      ? 'folder' : ['js', 'ts', 'tsx', 'jsx', 'vue', 'py', 'cpp', 'c', 'rs', 'sh'].includes(extension) ? 'code'
        : ['png', 'jpg', 'webp', 'svg', 'gif'].includes(extension) ? 'image' : 'file'
    node[1]['data-file-kind'] = type
  }
  children.forEach(decorateFileTree)
}

function nodeText(node) {
  if (typeof node === 'string') return node
  if (!isElement(node) || node[0] === 'ul' || node[0] === 'ol') return ''
  return node.slice(2).map(nodeText).join('')
}

import { readingSlots } from '../../app/utils/readingSlots'
import type { SearchSection } from '../../app/utils/fullTextSearch'
import { videoText } from '../../app/utils/videoMedia'

type Node = [tag: string, props: Record<string, unknown>, ...children: (Node | string)[]]
export const disclosureTags = ['reader-details', 'tabs', 'code-tabs']
const metadata: Readonly<Record<string, string[]>> = {
  step: ['title'],
  callout: ['title'],
  'reader-figure': ['caption', 'source'],
  reference: ['title', 'authors', 'year', 'venue', 'doi', 'citation', 'bibtex']
}
const inline = new Set(['a', 'code', 'em', 'strong', 'span', 'sup', 'sub', 'del', 'img', 'mark'])
const isNode = (value: unknown): value is Node => Array.isArray(value) && typeof value[0] === 'string'
const text = (node: Node | string): string => typeof node === 'string' ? node : node.slice(2).map(child => isNode(child) || typeof child === 'string' ? text(child) : '').join('')
const headingPattern = /^h[1-6]$/

export function indexReadingSections(body: unknown, sections: SearchSection[]) {
  if (!body || typeof body !== 'object' || !('value' in body) || !Array.isArray(body.value)) return
  const byAnchor = new Map(sections.map(section => [section.anchor, section]))

  function append(section: SearchSection, value: string) {
    if (value.trim()) section.content = [section.content, value.trim()].filter(Boolean).join(' ')
  }

  function properties(node: Node) {
    const tag = node[0]
    if (tag === 'video-player') {
      return [videoText(node[1]?.title, 160), videoText(node[1]?.caption, 600), videoText(node[1]?.source, 120)].join(' ')
    }
    if (!Object.hasOwn(metadata, tag)) return ''
    return metadata[tag]!.map(key => node[1]?.[key]).filter(value => typeof value === 'string' || typeof value === 'number').join(' ')
  }

  function sectionAt(anchor: string, heading: string) {
    const section: SearchSection = { anchor, heading, content: '', reveal: true }
    sections.push(section)
    return section
  }

  function nested(nodes: (Node | string)[], first: SearchSection) {
    let current = first
    function visit(children: (Node | string)[]) {
      let phrase = ''
      function flush() { append(current, phrase); phrase = '' }
      for (const child of children) {
        if (typeof child === 'string') {
          phrase += child
          continue
        }
        if (!isNode(child)) continue
        const [tag, props, ...descendants] = child
        if (inline.has(tag)) { phrase += text(child); continue }
        flush()
        if (tag === 'style' || tag === 'script') continue
        if (headingPattern.test(tag) && typeof props?.id === 'string') {
          current = sectionAt(props.id, text(child).trim())
        } else if (!disclosure(child)) {
          append(current, properties(child))
          visit(descendants)
        }
      }
      flush()
    }
    visit(nodes)
  }

  function disclosure(node: Node) {
    const [tag, props, ...children] = node
    if (!disclosureTags.includes(tag)) return false
    const anchor = typeof props?.readerAnchor === 'string' ? props.readerAnchor : ''
    if (!anchor) return false
    if (tag === 'reader-details') {
      nested(children, sectionAt(anchor, typeof props.title === 'string' ? props.title : ''))
    } else {
      const labels = typeof props.labels === 'object' && props.labels
        ? props.labels as Record<string, unknown> : undefined
      const slots = readingSlots(children)
      slots.forEach(([key, panel], index) => {
        const label = labels && Object.hasOwn(labels, key) ? labels[key] : key
        nested(panel, sectionAt(`${anchor}-${index + 1}`, typeof label === 'string' ? label : key))
      })
      nested(children.filter(child => !isNode(child) || child[0] !== 'template'), sectionAt(anchor, ''))
    }
    return true
  }

  let current = byAnchor.get('')
  function top(node: Node | string) {
    if (!isNode(node) || disclosure(node)) return
    if (current) append(current, properties(node))
    node.slice(2).forEach(child => { if (isNode(child)) top(child) })
  }
  for (const node of body.value) {
    if (isNode(node) && headingPattern.test(node[0]) && typeof node[1]?.id === 'string') {
      current = byAnchor.get(node[1].id) ?? current
    } else top(node)
  }
}

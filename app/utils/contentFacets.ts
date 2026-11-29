export const cleanLabel = (value: unknown) =>
  typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/gu, ' ') : ''

export const facetKey = (value: unknown) => cleanLabel(value).toLowerCase()

export function cleanTags(value: unknown): string[] {
  const labels = new Map<string, string>()
  for (const raw of Array.isArray(value) ? value : [value]) {
    const label = cleanLabel(raw)
    const key = facetKey(label)
    if (key && !labels.has(key)) labels.set(key, label)
  }
  return [...labels.values()]
}

export type Classified = { category: string, tags: string[] }

export function countFacets(items: Classified[], field: keyof Classified) {
  const counts = new Map<string, { key: string, label: string, count: number }>()
  for (const item of items) {
    const labels = field === 'category' ? [item.category || '未分类'] : item.tags
    for (const label of labels) {
      const key = facetKey(label)
      const entry = counts.get(key)
      if (entry) entry.count++
      else counts.set(key, { key, label, count: 1 })
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-CN'))
}

export const matchesFacets = (item: Classified, category: string, tag: string) =>
  (!category || facetKey(item.category || '未分类') === facetKey(category))
  && (!tag || item.tags.some(label => facetKey(label) === facetKey(tag)))

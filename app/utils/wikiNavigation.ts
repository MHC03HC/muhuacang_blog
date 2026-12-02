type WikiDocument = {
  slug: string
  title: string
  topic: string
  navId?: string | null
  navParent?: string | null
}

type WikiTopicDocument = {
  topic: string
  topicIndex?: boolean
}

// Keep one stable entry per topic. A marked index document wins regardless of
// the collection's date order, while a one-document topic needs no extra data.
export function wikiTopics<T extends WikiTopicDocument>(entries: T[]) {
  const topics = new Map<string, T>()
  for (const entry of entries) {
    const current = topics.get(entry.topic)
    if (!current || (entry.topicIndex && !current.topicIndex)) topics.set(entry.topic, entry)
  }
  return [...topics.values()]
}

// Input follows the Wiki index order. Ambiguous references and cycle members become roots.
export function wikiNavigation<T extends WikiDocument>(entries: T[], topic: string) {
  const docs = entries.filter(doc => doc.topic === topic)
  const ids = new Map<string, T | null>()
  for (const doc of docs) {
    if (doc.navId) ids.set(doc.navId, ids.has(doc.navId) ? null : doc)
  }
  const parents = new Map(docs.map(doc => [doc, ids.get(doc.navParent || '') || null]))
  const checked = new Set<T>()
  for (const doc of docs) {
    const path = new Set<T>()
    let next: T | null = doc
    while (next && !checked.has(next)) {
      if (path.has(next)) {
        let cycle = false
        for (const member of path) {
          cycle ||= member === next
          if (cycle) parents.set(member, null)
        }
        break
      }
      path.add(next)
      next = parents.get(next) || null
    }
    for (const member of path) checked.add(member)
  }
  const children = new Map<T | null, T[]>()
  for (const doc of docs) {
    const parent = parents.get(doc) || null
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent)!.push(doc)
  }
  const rows: { doc: T, depth: number }[] = []
  const stack = (children.get(null) || []).map(doc => ({ doc, depth: 0 })).reverse()
  while (stack.length) {
    const row = stack.pop()!
    rows.push(row)
    for (const child of [...(children.get(row.doc) || [])].reverse()) {
      stack.push({ doc: child, depth: row.depth + 1 })
    }
  }
  return rows
}

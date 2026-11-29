const storageKey = 'amumu-recent-searches'
const queryText = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 200) : ''

function compact(values: unknown): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of Array.isArray(values) ? values : []) {
    const text = queryText(raw)
    const key = text.toLowerCase()
    if (!key || seen.has(key)) continue
    result.push(text)
    seen.add(key)
    if (result.length === 8) break
  }
  return result
}

export function useRecentSearches() {
  const recent = useState<string[]>('recent-searches', () => [])
  onMounted(() => {
    try {
      recent.value = compact(JSON.parse(localStorage.getItem(storageKey) || '[]'))
    } catch { /* Keep the in-memory history when storage is unavailable. */ }
  })
  function save(values: string[]) {
    recent.value = compact(values)
    try { localStorage.setItem(storageKey, JSON.stringify(recent.value)) } catch { /* Session-only fallback. */ }
  }
  return {
    recent,
    remember: (text: string) => { if (queryText(text)) save([text, ...recent.value]) },
    remove: (text: string) => save(recent.value.filter(value => value !== text)),
    clear: () => save([])
  }
}

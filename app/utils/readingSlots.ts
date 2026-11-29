type SlotNode<T> = [tag: string, props: Record<string, unknown>, ...children: T[]]

export function readingSlots<T>(children: T[]): [string, T[]][] {
  const slots: Record<string, T[]> = Object.create(null)
  for (const child of children) {
    if (!Array.isArray(child) || child[0] !== 'template' || child.length <= 2) continue
    const [, props, ...content] = child as SlotNode<T>
    const key = Object.keys(props || {}).find(key => key.startsWith('#') || key.startsWith('v-slot:'))
    const name = key?.split(/[:#]/, 2)[1]
    if (!name || name === 'default') continue
    slots[name] ??= []
    for (const node of content) slots[name].push(node)
  }
  return Object.entries(slots)
}

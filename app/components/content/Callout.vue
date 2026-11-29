<script setup lang="ts">
const props = defineProps<{ type?: string, title?: string }>()
const kinds = {
  note: { label: '说明', icon: 'ⓘ' },
  tip: { label: '技巧', icon: '✦' },
  warning: { label: '警告', icon: '⚠' },
  important: { label: '重要', icon: '◆' },
  danger: { label: '危险', icon: '⛔' },
  example: { label: '示例', icon: '◇' },
  definition: { label: '定义', icon: '≡' },
  conclusion: { label: '结论', icon: '✓' }
} as const
const kind = computed(() => {
  const key = typeof props.type === 'string' ? props.type.toLowerCase() : 'note'
  return Object.hasOwn(kinds, key) ? key as keyof typeof kinds : 'note'
})
</script>

<template>
  <aside class="article-callout" :data-kind="kind" role="note" :aria-label="title || kinds[kind].label">
    <strong><span aria-hidden="true">{{ kinds[kind].icon }}</span> {{ title || kinds[kind].label }}</strong>
    <slot />
  </aside>
</template>

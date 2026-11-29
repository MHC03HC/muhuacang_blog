<script setup lang="ts">
import { languageLabel } from '~/utils/codeLanguage'

defineOptions({ inheritAttrs: false })
const props = defineProps<{
  code?: string
  language?: string
  filename?: string
  highlights?: number[]
  meta?: string
}>()

const pre = useTemplateRef('pre')
const { copy, feedback, label } = useReaderClipboard('复制代码')
const expanded = ref(false)
const preId = useId()
const visibleLines = 20
const source = computed(() => typeof props.code === 'string' ? props.code : undefined)
const lineCount = computed(() => {
  const code = source.value
  return code ? code.split('\n').length - Number(code.endsWith('\n')) : 0
})
const options = computed(() => new Set(typeof props.meta === 'string' ? props.meta.split(/\s+/) : []))
const startAt = computed(() => {
  const match = typeof props.meta === 'string' && props.meta.match(/(?:^|\s)start=(\d{1,7})(?=\s|$)/)
  return match ? Math.max(1, Number(match[1])) : 1
})
const numbers = computed(() => !options.value.has('no-line-numbers') && (lineCount.value > 1 || startAt.value !== 1))
const gutter = computed(() => ({
  '--code-start': startAt.value - 1,
  '--code-digits': `${String(startAt.value + Math.max(0, lineCount.value - 1)).length}ch`
}))
const collapsible = computed(() => lineCount.value > 30 && !options.value.has('no-fold'))

function copyCode() {
  void copy(source.value ?? pre.value?.textContent ?? '')
}
async function toggle(event: MouseEvent) {
  const button = event.currentTarget as HTMLButtonElement
  expanded.value = !expanded.value
  if (!expanded.value) {
    await nextTick()
    button.scrollIntoView({ block: 'nearest' })
  }
}
</script>

<template>
  <LazyArticleDiagram v-if="language === 'mermaid' && source != null" :key="source" :source="source" :filename="filename" />
  <div v-else class="code-block-shell">
    <div class="code-toolbar">
      <span v-if="filename" class="code-filename" :title="filename">{{ filename }}</span>
      <span class="code-language">{{ languageLabel(language) || '文本' }}</span>
      <span class="code-total">{{ lineCount }} 行</span>
      <button type="button" class="code-copy-button reader-js" :class="{ 'is-copied': feedback === '已复制' }"
        aria-label="复制当前代码块" @click="copyCode">{{ label }}</button>
      <span class="reader-copy-status" role="status">{{ feedback }}</span>
    </div>
    <pre :id="preId" ref="pre" v-bind="$attrs" :class="{ 'code-numbered': numbers, 'code-collapsed': collapsible && !expanded }"
      :style="gutter" tabindex="0" aria-label="代码块，可横向滚动"><slot /></pre>
    <button v-if="collapsible" type="button" class="reader-control code-fold reader-js" :aria-controls="preId"
      :aria-expanded="expanded" @click="toggle">
      {{ expanded ? `折叠代码（共 ${lineCount} 行）` : `展开全部（另有 ${lineCount - visibleLines} 行）` }}
    </button>
  </div>
</template>

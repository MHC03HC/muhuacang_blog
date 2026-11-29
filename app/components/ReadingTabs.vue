<script setup lang="ts">
import { languageLabel } from '~/utils/codeLanguage'

const props = defineProps<{ labels?: Record<string, string>, languageTabs?: boolean, readerAnchor?: string }>()
const slots = useSlots()
const names = computed(() => Object.keys(slots).filter(name => name !== 'default'))
const selected = ref(0)
const group = useId()
const panelId = (index: number) => props.readerAnchor ? `${props.readerAnchor}-${index + 1}` : `${group}-panel-${index}`
const label = (name: string) => Object.hasOwn(props.labels || {}, name) && typeof props.labels?.[name] === 'string'
  ? props.labels[name] : props.languageTabs ? languageLabel(name) : name

function navigate(event: KeyboardEvent, index: number) {
  const count = names.value.length
  let next: number
  switch (event.key) {
    case 'ArrowRight': next = (index + 1) % count; break
    case 'ArrowLeft': next = (index + count - 1) % count; break
    case 'Home': next = 0; break
    case 'End': next = count - 1; break
    default: return
  }
  event.preventDefault()
  selected.value = next
  document.getElementById(`${group}-tab-${next}`)?.focus()
}
</script>

<template>
  <div :id="readerAnchor" class="code-tabs">
    <div v-if="names.length" class="code-tab-list reader-js" role="tablist" :aria-label="languageTabs ? '代码语言' : '内容选项卡'">
      <button v-for="(name, i) in names" :id="`${group}-tab-${i}`" :key="name" type="button"
        role="tab" :aria-controls="panelId(i)" :aria-selected="i === selected"
        :tabindex="i === selected ? 0 : -1" @click="selected = i" @keydown="navigate($event, i)">
        {{ label(name) }}
      </button>
    </div>
    <div v-for="(name, i) in names" :id="panelId(i)" :key="name" data-reading-panel
      role="tabpanel" :aria-labelledby="`${group}-tab-${i}`" :hidden="i !== selected" tabindex="0"
      @reading-reveal="selected = i">
      <strong class="tab-static-label">{{ label(name) }}</strong>
      <slot :name="name" />
    </div>
    <slot />
  </div>
</template>

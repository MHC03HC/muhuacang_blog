<script setup lang="ts">
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()
const router = useRouter()
const dialog = useTemplateRef('dialog')
const input = useTemplateRef('input')
const options = useTemplateRef('options')
const text = ref('')
const query = ref('')
const active = ref(0)
const composing = ref(false)
const { recent, remember, remove, clear } = useRecentSearches()
const { results, error, status, execute } = useDocumentSearch(query)
const pendingQuery = computed(() => text.value.trim() !== query.value)
const visible = computed(() => pendingQuery.value ? [] : results.value.slice(0, 8))
const labels = { blog: 'Blog', wiki: 'Wiki', project: 'Project' }

watch(text, (value, _, cleanup) => {
  const term = value.trim()
  if (!term) { query.value = ''; return }
  const timer = setTimeout(() => { query.value = term }, 140)
  cleanup(() => clearTimeout(timer))
})
watch(visible, () => {
  active.value = 0
  if (options.value) options.value.scrollTop = 0
})

function resize() {
  const viewport = window.visualViewport
  if (viewport && dialog.value) {
    dialog.value.style.setProperty('--visible-height', viewport.height + 'px')
    dialog.value.style.setProperty('--visible-top', viewport.offsetTop + 'px')
  }
}
function syncDialog() {
  const el = dialog.value
  if (!el) return
  if (props.open) {
    resize()
    window.visualViewport?.addEventListener('resize', resize)
    window.visualViewport?.addEventListener('scroll', resize)
    el.showModal()
    input.value?.focus({ preventScroll: true })
  } else {
    el.close()
    window.visualViewport?.removeEventListener('resize', resize)
    window.visualViewport?.removeEventListener('scroll', resize)
    text.value = ''
    query.value = ''
    composing.value = false
  }
}
onMounted(syncDialog)
watch(() => props.open, syncDialog, { flush: 'post' })
onBeforeUnmount(() => {
  window.visualViewport?.removeEventListener('resize', resize)
  window.visualViewport?.removeEventListener('scroll', resize)
  dialog.value?.close()
})

function choose(path: string) {
  remember(query.value)
  emit('close')
  void router.push(path)
}
function edit(value: string) {
  text.value = value
  input.value?.focus()
}
function backdropClick(event: MouseEvent) {
  const bounds = dialog.value?.getBoundingClientRect()
  if (bounds && (event.clientX < bounds.left || event.clientX > bounds.right
    || event.clientY < bounds.top || event.clientY > bounds.bottom)) emit('close')
}
function keydown(event: KeyboardEvent) {
  if (composing.value || event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
    return
  }
  if (event.key === 'Tab') {
    const targets = dialog.value?.querySelectorAll<HTMLElement>('input, button:not([disabled]), a[href]')
    if (!targets?.length) return
    const first = targets[0]!
    const last = targets[targets.length - 1]!
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    return
  }
  if (event.target !== input.value || !visible.value.length) return
  if (event.key === 'Enter') {
    event.preventDefault()
    choose(visible.value[active.value]!.document.path)
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const count = visible.value.length
    active.value = (active.value + (event.key === 'ArrowDown' ? 1 : -1) + count) % count
    options.value?.children[active.value]?.scrollIntoView({ block: 'nearest' })
  }
}
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="command-palette" aria-label="快捷搜索" aria-modal="true"
      @keydown="keydown" @cancel.prevent="!composing && emit('close')"
      @click.self="backdropClick">
      <div class="palette-bar">
        <input ref="input" v-model="text" type="search" role="combobox" class="site-search-input"
          aria-label="快捷搜索关键词" placeholder="搜索 Blog、Wiki 和项目" maxlength="200" autocomplete="off"
          aria-autocomplete="list" :aria-expanded="!!visible.length" aria-controls="palette-results"
          :aria-activedescendant="visible.length ? 'palette-option-' + active : undefined"
          @compositionstart="composing = true" @compositionend="composing = false">
        <button v-if="text" type="button" @click="edit('')">清空</button>
        <button type="button" aria-label="关闭搜索" @click="emit('close')">关闭</button>
      </div>

      <div v-if="!text.trim()" class="palette-history">
        <template v-if="recent.length">
          <div class="history-heading"><strong>最近搜索</strong><button type="button" @click="clear(); input?.focus()">清空记录</button></div>
          <div v-for="term in recent" :key="term" class="history-item">
            <button type="button" @click="remember(term); edit(term)">{{ term }}</button>
            <button type="button" :aria-label="'删除记录 ' + term" @click="remove(term); input?.focus()">删除</button>
          </div>
        </template>
        <p v-else>输入关键词搜索，使用 ↑ ↓ 选择结果，按 Enter 打开。</p>
      </div>
      <p v-else-if="pendingQuery || status === 'pending'" role="status">正在搜索…</p>
      <div v-else-if="error" role="alert">搜索索引加载失败。<button type="button" @click="execute()">重新加载</button></div>
      <p v-else-if="!visible.length" role="status">没有找到相关内容，可以缩短或更换关键词。</p>
      <ul v-show="visible.length" id="palette-results" ref="options" role="listbox" aria-label="快捷搜索结果">
        <li v-for="(item, index) in visible" :id="'palette-option-' + index" :key="item.document.path"
          role="option" :aria-selected="active === index" @click="choose(item.document.path)">
          <span class="palette-kind">{{ labels[item.document.kind] }}</span>
          <strong><SearchHighlight :text="item.document.title" :query="query" /></strong>
          <span v-if="item.hits[0]?.snippet || item.summary" class="palette-summary">
            <SearchHighlight :text="item.hits[0]?.snippet || item.summary" :query="query" />
          </span>
        </li>
      </ul>
      <footer>
        <span>Esc 关闭</span>
        <NuxtLink :to="{ path: '/search', query: text.trim() ? { q: text.trim() } : {} }" :prefetch="false"
          @click="remember(text); emit('close')">{{ text.trim() ? '查看全部搜索结果' : '打开完整搜索页' }}</NuxtLink>
      </footer>
    </dialog>
  </Teleport>
</template>

<style scoped>
:global(html:has(.command-palette[open])) { overflow: hidden; }
.command-palette {
  position: fixed;
  inset: calc(var(--visible-top, 0px) + min(9vh, 4rem)) 0 auto;
  margin: 0 auto;
  width: min(39rem, calc(100% - 1.5rem));
  max-height: calc(min(var(--visible-height, 100dvh), 100dvh) - min(9vh, 4rem) - 1rem);
  padding: var(--space-4);
  background: var(--panel);
  color: var(--text);
  border: var(--border);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow);
  overscroll-behavior: contain;
}
.command-palette[open] { display: flex; flex-direction: column; gap: var(--space-3); }
.command-palette::backdrop { background: rgb(8 16 29 / 54%); }
.palette-bar, .history-heading, .history-item, footer { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
button, footer a { flex: none; color: var(--link); }
button { background: transparent; border: 0; cursor: pointer; min-height: 2.75rem; padding: 0 .4rem; }
.palette-history, ul { overflow: auto; overscroll-behavior: contain; }
.palette-history p, .command-palette > p { margin: var(--space-2) 0; }
.history-item button:first-child { flex: 1; min-width: 0; text-align: start; overflow-wrap: anywhere; }
.history-item + .history-item { border-top: var(--border); }
ul { list-style: none; margin: 0; padding: 0; }
li { padding: .65rem .8rem; border-inline-start: 3px solid transparent; cursor: pointer; border-radius: var(--radius-control); }
li[aria-selected="true"] { background: var(--panel-soft); border-color: var(--accent); }
li:hover { background: var(--panel-soft); }
.palette-kind { display: block; color: var(--link); font-size: var(--font-small); }
.palette-summary { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; color: var(--text-soft); font-size: var(--font-small); }
:deep(mark) { background: var(--panel-soft-strong); color: var(--text); font-weight: 700; }
footer { border-top: var(--border); padding-top: .5rem; color: var(--text-soft); font-size: var(--font-small); }
footer a { display: inline-flex; align-items: center; min-height: 2.75rem; }
@media (max-width: 760px) { .command-palette { padding: var(--space-3); } }
</style>

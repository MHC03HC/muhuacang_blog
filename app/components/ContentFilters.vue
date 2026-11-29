<script setup lang="ts" generic="T extends Classified">
import { cleanLabel, countFacets, facetKey, matchesFacets, type Classified } from '~/utils/contentFacets'
import { matchesContentSearch } from '~/utils/contentSearch'

const props = defineProps<{
  items: T[]
  collection: 'Blog' | 'Wiki'
  searchFields?: (item: T) => unknown[]
}>()
const route = useRoute()
const router = useRouter()
const mounted = ref(false)
onMounted(() => { mounted.value = true })
const queryLabel = (name: string) => mounted.value ? cleanLabel(route.query[name]) : ''
const category = computed(() => queryLabel('category'))
const tag = computed(() => queryLabel('tag'))
const keyword = computed(() => props.searchFields ? queryLabel('q') : '')
const categories = computed(() => countFacets(props.items, 'category'))
const tags = computed(() => countFacets(props.items, 'tags'))
const results = computed(() => props.items.filter(item => matchesFacets(item, category.value, tag.value)
  && (!keyword.value || matchesContentSearch(keyword.value, props.searchFields!(item)))))
const selected = computed(() => [category.value, tag.value, keyword.value].filter(Boolean).join(' · '))
const tagsExpanded = ref(false)

function change(filters: { category?: string, tag?: string, q?: string }) {
  const query = { ...route.query }
  for (const [key, value] of Object.entries(filters)) {
    if (value) query[key] = value
    else delete query[key]
  }
  return router.push({ path: route.path, query, hash: route.hash })
}
function clear() {
  return change(props.searchFields ? { category: '', tag: '', q: '' } : { category: '', tag: '' })
}
</script>

<template>
  <section class="content-filters" :aria-label="collection + ' 筛选'">
    <div class="facet-row" role="group" :aria-label="collection === 'Wiki' ? '知识领域' : '文章分类'">
      <strong>{{ collection === 'Wiki' ? '知识领域' : '文章分类' }}</strong>
      <div class="facet-options">
        <button type="button" :aria-pressed="!selected" @click="clear">
          全部 {{ collection }} <small>{{ items.length }}</small>
        </button>
        <button v-for="entry in categories" :key="entry.key" type="button"
          :aria-pressed="facetKey(category) === entry.key" @click="change({ category: facetKey(category) === entry.key ? '' : entry.label })">
          {{ entry.label }} <small>{{ entry.count }}</small>
        </button>
      </div>
    </div>
    <div v-if="tags.length" class="facet-row facet-tags" role="group" aria-label="标签">
      <strong>标签</strong>
      <button class="tag-disclosure" type="button" :aria-expanded="tagsExpanded" aria-controls="filter-tags"
        @click="tagsExpanded = !tagsExpanded">{{ tagsExpanded ? '收起标签' : '展开标签' }} ({{ tags.length }})</button>
      <div id="filter-tags" class="facet-options" :class="{ expanded: tagsExpanded }">
        <button v-for="entry in tags" :key="entry.key" type="button" :aria-pressed="facetKey(tag) === entry.key"
          @click="change({ tag: facetKey(tag) === entry.key ? '' : entry.label })">
          {{ entry.label }} <small>{{ entry.count }}</small>
        </button>
      </div>
    </div>
    <div class="filter-status">
      <span role="status">{{ selected || '全部内容' }} · {{ results.length }} 篇</span>
      <button v-if="selected" class="filter-reset" type="button" @click="clear">清除筛选</button>
    </div>
  </section>
  <slot :results="results" />
</template>

<style scoped>
.content-filters {
  padding: var(--space-4);
  margin-bottom: var(--space-5);
  border: var(--border);
  border-radius: var(--radius-card);
  background: var(--panel);
  font-size: var(--font-small);
}
.facet-row { display: flex; align-items: baseline; gap: var(--space-3); }
.facet-row + .facet-row { margin-top: var(--space-3); }
.facet-row strong { flex: 0 0 4em; }
.facet-options, .filter-status { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); }
.content-filters button {
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--panel);
  color: var(--text);
  /* Keep chip widths stable while the site's variable font loads. */
  font-family: system-ui, sans-serif;
  padding: .25rem .65rem;
  cursor: pointer;
}
.facet-options button:hover, .content-filters .filter-reset:hover { border-color: var(--accent); }
.facet-options button[aria-pressed="true"] { background: var(--accent); color: var(--accent-contrast); }
.facet-options small { font-variant-numeric: tabular-nums; margin-inline-start: .25em; }
.filter-status { margin-top: var(--space-3); border-top: var(--border); min-height: 2.75rem; padding-top: var(--space-2); color: var(--text-soft); }
.content-filters .filter-reset { border-color: transparent; color: var(--link); text-decoration: underline; }
.tag-disclosure { display: none; }
@media (max-width: 760px) {
  .facet-row { display: grid; gap: var(--space-2); }
  .facet-tags strong, .facet-tags .facet-options:not(.expanded) { display: none; }
  .tag-disclosure { display: block; justify-self: start; }
  .content-filters button { min-height: 2.5rem; }
  .filter-status { min-height: 3.125rem; }
}
</style>

<script setup lang="ts">
import { wikiNavigation } from '~/utils/wikiNavigation'
import { seoConfig } from '~/utils/seo'
import { formatChineseDate } from '~/utils/date'

const route = useRoute()
const slug = computed(() => String(route.params.slug || ''))

const { data: entry } = await useAsyncData(
  () => `wiki-${slug.value}`,
  async () => {
    return await queryCollection('wiki')
      .where('slug', '=', slug.value)
      .first()
  }
)

const { data: allWikiEntries } = await useWikiSummaries()

if (!entry.value) {
  throw createError({
    statusCode: 404,
    statusMessage: 'Wiki 条目不存在',
    fatal: true
  })
}

const navigation = computed(() => wikiNavigation(allWikiEntries.value || [], entry.value?.topic || ''))
const documentsOpen = ref(false)
watch(slug, () => { documentsOpen.value = false })

const entryDescription = computed(() => entry.value?.description || seoConfig.defaultDescription)
const entryKeywords = computed(() => {
  const values = [entry.value?.title, entry.value?.category, ...(entry.value?.tags || [])]
  return values.filter(Boolean) as string[]
})
usePageSeo(() => ({
  title: entry.value?.title || 'Wiki',
  description: entryDescription.value,
  keywords: entryKeywords.value.length ? entryKeywords.value : seoConfig.defaultKeywords,
  path: `/wiki/${entry.value?.slug || slug.value}`,
  type: 'article',
  schema: 'TechArticle',
  robots: typeof entry.value?.seo?.robots === 'string' ? entry.value.seo.robots : undefined,
  modified: entry.value?.updated
}))

const relatedEntries = computed(() => {
  const relatedSlugs = entry.value?.related || []
  if (!relatedSlugs.length) return []

  const relatedSet = new Set(relatedSlugs)
  return (allWikiEntries.value || []).filter((item) => relatedSet.has(item.slug))
})
</script>

<template>
  <article v-if="entry" class="site-container article-shell wiki-reader">
    <NuxtLink to="/wiki" class="back-link">返回 Wiki</NuxtLink>

    <header class="article-header">
      <p class="section-kicker">Wiki</p>
      <h1>{{ entry.title }}</h1>
      <div v-if="entry.updated" class="article-meta">
        <time :datetime="entry.updated">{{ formatChineseDate(entry.updated) }}</time>
      </div>
      <p v-if="entry.description" class="article-description">{{ entry.description }}</p>
    </header>

    <ArticleContent :key="entry.slug" :value="entry" wiki>
      <aside class="wiki-documents">
        <strong>专题文档</strong>
        <button type="button" :aria-expanded="documentsOpen" aria-controls="wiki-document-list"
          @click="documentsOpen = !documentsOpen">专题文档 · {{ navigation.length }} 篇 {{ documentsOpen ? '收起' : '展开' }}</button>
        <nav id="wiki-document-list" aria-label="专题文档" :class="{ open: documentsOpen }">
          <NuxtLink v-for="{ doc, depth } in navigation" :key="doc.slug" :to="`/wiki/${doc.slug}`"
            :style="{ paddingInlineStart: `${depth * 2}ch` }"
            :aria-current="doc.slug === entry.slug ? 'page' : undefined">{{ doc.title }}</NuxtLink>
        </nav>
      </aside>
    </ArticleContent>

    <section v-if="relatedEntries.length" class="home-section">
      <div class="section-head">
        <div>
          <h2>相关条目</h2>
        </div>
      </div>

      <div class="post-grid">
        <WikiCard v-for="item in relatedEntries" :key="item.slug" :item="item" />
      </div>
    </section>

    <NuxtLink to="/wiki" class="back-link">返回 Wiki 首页</NuxtLink>
  </article>
</template>

<style scoped>
.wiki-reader { width: min(96%, 90rem); max-width: 90rem; }
.wiki-documents { min-width: 0; }
.wiki-documents nav { display: grid; gap: .25rem; margin-top: .75rem; }
.wiki-documents a { padding-block: .45rem; overflow-wrap: anywhere; }
.wiki-documents a[aria-current="page"] { color: var(--accent); font-weight: 700; text-decoration: underline; }
.wiki-documents button { display: none; }
@media (min-width: 901px) {
  .wiki-reader :deep(.article-layout) { grid-template-columns: minmax(8rem, 1fr) minmax(0, 4fr) minmax(9rem, 1fr); }
  .wiki-reader :deep(.article-body) { grid-column: 2; grid-row: 1; width: 100%; }
  .wiki-reader :deep(.article-toc) { grid-column: 3; grid-row: 1; }
  .wiki-documents { position: sticky; top: calc(var(--reader-header, 77px) + 1rem); max-height: calc(100dvh - var(--reader-header, 77px) - 2rem); overflow: auto; }
}
@media (max-width: 900px) {
  .wiki-documents strong, .wiki-documents nav:not(.open) { display: none; }
  .wiki-documents button { display: block; width: 100%; padding: .75rem; text-align: start; color: inherit; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius-media); }
}
</style>

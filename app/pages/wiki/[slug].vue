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
const documentsNav = ref<HTMLElement>()

const keepCurrentDocumentVisible = async () => {
  await nextTick()
  const list = documentsNav.value
  const active = list?.querySelector<HTMLElement>('[aria-current="page"]')
  if (!list || !active || !list.clientHeight) return
  const bounds = list.getBoundingClientRect()
  const link = active.getBoundingClientRect()
  if (link.bottom > bounds.bottom) list.scrollTop += link.bottom - bounds.bottom
  else if (link.top < bounds.top) list.scrollTop += link.top - bounds.top
}

onMounted(keepCurrentDocumentVisible)
watch(slug, () => {
  documentsOpen.value = false
})
watch(() => entry.value?.slug, () => {
  void keepCurrentDocumentVisible()
}, { flush: 'post' })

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
    <ArticleContent :key="entry.slug" :value="entry" wiki>
      <template #header>
        <header class="article-header wiki-document-header">
          <NuxtLink to="/wiki" class="wiki-breadcrumb">Wiki 知识库</NuxtLink>
          <h1>{{ entry.title }}</h1>
          <div v-if="entry.updated" class="article-meta">
            <time :datetime="entry.updated">{{ formatChineseDate(entry.updated) }}</time>
          </div>
          <p v-if="entry.description" class="article-description">{{ entry.description }}</p>
        </header>
      </template>
      <template #default>
        <aside class="wiki-documents">
          <p class="wiki-nav-title">专题文档</p>
          <button type="button" :aria-expanded="documentsOpen" aria-controls="wiki-document-list"
            @click="documentsOpen = !documentsOpen">专题文档 · {{ navigation.length }} 篇 {{ documentsOpen ? '收起' : '展开' }}</button>
          <nav ref="documentsNav" id="wiki-document-list" aria-label="专题文档" :class="{ open: documentsOpen }">
            <NuxtLink v-for="{ doc, depth } in navigation" :key="doc.slug" :to="`/wiki/${doc.slug}`"
              :style="{ '--wiki-depth': `${depth}` }"
              :aria-current="doc.slug === entry.slug ? 'page' : undefined">{{ doc.title }}</NuxtLink>
          </nav>
        </aside>
      </template>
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
.wiki-reader {
  width: min(90rem, calc(100% - 2 * var(--site-gutter)));
  max-width: 90rem;
  padding-top: clamp(1rem, 2vw, 1.75rem);
}
.wiki-document-header {
  gap: .45rem;
  padding: 0 1.625rem 1.25rem;
  border: 0;
  border-radius: 0;
  background: transparent;
}
.wiki-document-header h1 {
  font-size: clamp(2rem, 2.4vw, 2.25rem);
  letter-spacing: -.02em;
}
.wiki-document-header .article-description {
  max-width: 46rem;
  margin: .2rem 0 0;
  font-size: 1rem;
  line-height: 1.65;
}
.wiki-breadcrumb {
  justify-self: start;
  color: var(--link);
  font-size: var(--font-small);
  font-weight: var(--weight-medium);
  text-decoration: none;
}
.wiki-breadcrumb:hover { text-decoration: underline; text-underline-offset: .2em; }
.wiki-documents { min-width: 0; }
.wiki-nav-title {
  margin: 0 0 .75rem;
  padding-inline: .65rem;
  color: var(--text);
  font-size: .96rem;
  font-weight: 700;
}
.wiki-documents nav {
  display: grid;
  gap: .1rem;
  max-height: calc(100dvh - var(--reader-header, 77px) - 5rem);
  overflow-y: auto;
  scrollbar-width: thin;
  overscroll-behavior: contain;
}
.wiki-documents a {
  display: block;
  min-width: 0;
  padding: .45rem .55rem .45rem calc(.65rem + var(--wiki-depth, 0) * 2ch);
  border-radius: var(--radius-control);
  color: var(--text-soft);
  font-size: .875rem;
  line-height: 1.5;
  text-decoration: none;
  overflow-wrap: anywhere;
  transition: background-color var(--motion), color var(--motion);
}
.wiki-documents a:hover { background: var(--panel-soft); color: var(--text); }
.wiki-documents a[aria-current="page"] {
  box-shadow: inset 2px 0 var(--accent);
  background: var(--panel-soft-strong);
  color: var(--accent);
  font-weight: 700;
}
.wiki-documents button { display: none; }
.wiki-reader :deep(.article-body) {
  width: 100%;
  padding: 1.5rem 1.625rem;
  border: 0;
  border-top: 1px solid var(--line);
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  font-size: clamp(1rem, .98rem + .1vw, 1.0625rem);
  line-height: 1.78;
}
.wiki-reader :deep(.article-body h1) { margin-top: 2.15rem; }
.wiki-reader :deep(.article-body > :first-child),
.wiki-reader :deep(.article-body > div > :first-child) { margin-top: 0; }
.wiki-reader :deep(.article-toc-card) { padding: 0; }
.wiki-reader :deep(.article-toc-title) { margin-bottom: .75rem; }
.wiki-reader :deep(.article-toc nav) { gap: .1rem; }
.wiki-reader :deep(.article-toc-link) { padding-block: .42rem; }
.wiki-reader :deep(.article-toc-branch),
.wiki-reader :deep(.article-toc-spacer) { width: 22px; min-height: 34px; }
.wiki-reader :deep(.article-toc-row) { grid-template-columns: 22px minmax(0, 1fr); }
@media (min-width: 1180px) {
  .wiki-reader :deep(.article-layout) {
    grid-template-columns: clamp(11.5rem, 16vw, 13.75rem) minmax(0, 51rem) clamp(11.5rem, 16vw, 14rem);
    column-gap: clamp(1.5rem, 2vw, 2rem);
    row-gap: 0;
    justify-content: center;
  }
  .wiki-reader :deep(.article-layout:not(.has-toc)) {
    grid-template-columns: clamp(11.5rem, 16vw, 13.75rem) minmax(0, 51rem);
  }
  .wiki-document-header { grid-column: 2; grid-row: 1; }
  .wiki-reader :deep(.article-body) { grid-column: 2; grid-row: 2; }
  .wiki-reader :deep(.article-toc) { grid-column: 3; grid-row: 1 / span 2; }
  .wiki-documents {
    grid-column: 1;
    grid-row: 1 / span 2;
    position: sticky;
    top: calc(var(--reader-header, 77px) + 1rem);
    max-height: calc(100dvh - var(--reader-header, 77px) - 2rem);
    overflow: hidden;
  }
}
@media (max-width: 1179px) {
  .wiki-reader { max-width: 52rem; }
  .wiki-reader :deep(.article-layout) { grid-template-columns: minmax(0, 1fr); gap: .75rem; }
  .wiki-document-header { order: 0; padding-inline: clamp(.25rem, 3vw, 1.25rem); }
  .wiki-documents { order: 1; }
  .wiki-reader :deep(.article-toc) { order: 2; position: static; }
  .wiki-reader :deep(.article-body) { order: 3; }
  .wiki-reader :deep(.article-toc-card) {
    border: 1px solid var(--line);
    border-radius: var(--radius-media);
    background: var(--panel);
    overflow: hidden;
  }
  .wiki-reader :deep(.article-toc-desktop-title) { display: none; }
  .wiki-reader :deep(.article-toc-toggle) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    width: 100%;
    min-height: 3rem;
    padding: .7rem .85rem;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .wiki-reader :deep(.article-toc nav) {
    display: none;
    max-height: min(50dvh, 24rem);
    padding: 0 .4rem .4rem;
  }
  .wiki-reader :deep(.article-toc nav.is-expanded) { display: grid; }
  .wiki-nav-title, .wiki-documents nav:not(.open) { display: none; }
  .wiki-documents button {
    display: block;
    width: 100%;
    min-height: 3rem;
    padding: .7rem .85rem;
    text-align: start;
    color: inherit;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-media);
  }
  .wiki-documents nav.open {
    max-height: min(50dvh, 24rem);
    margin-top: .4rem;
    padding: .35rem;
    border: 1px solid var(--line);
    border-radius: var(--radius-media);
    background: var(--panel);
  }
}
@media (max-width: 600px) {
  .wiki-reader { width: min(100% - 1.25rem, 52rem); }
  .wiki-document-header { padding-inline: .35rem; }
  .wiki-reader :deep(.article-body) { padding: 1.25rem .35rem; }
}
</style>

<script setup lang="ts">
import { seoConfig } from '~/utils/seo'
import { wikiTopics } from '~/utils/wikiNavigation'

usePageSeo(() => ({ ...seoConfig.pages.wiki, path: '/wiki' }))

const { data: wikiEntries } = await useWikiSummaries()
const topicEntries = computed(() => wikiTopics(wikiEntries.value || []))
</script>

<template>
  <div class="site-container page-shell wiki-page">
    <header class="page-header">
      <h1>Wiki 知识库</h1>
      <p>这里整理我在工程学习、科研项目和技术实践中反复用到的知识点。</p>
    </header>

    <ContentFilters v-slot="{ results }" collection="Wiki" :items="topicEntries">
      <div class="post-list">
        <WikiCard v-for="item in results" :key="item.slug" :item="item" />

        <article v-if="!results.length" class="post-card post-empty-state">
          <h2 class="post-card-title">没有找到相关知识条目</h2>
          <p class="post-card-excerpt">可以更换知识领域或清除筛选。</p>
        </article>
      </div>
    </ContentFilters>
  </div>
</template>

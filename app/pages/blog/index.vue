<script setup lang="ts">
import { seoConfig } from '~/utils/seo'
import type { PostSummary } from '~/composables/useContentCollections'

usePageSeo(() => ({ ...seoConfig.pages.blog, path: '/blog' }))

const { data: posts } = await usePostSummaries()

const searchFields = (post: PostSummary) => [post.title, post.description, post.excerpt, post.tags]
</script>

<template>
  <div class="site-container page-shell blog-page">
    <header class="page-header">
      <p class="section-kicker">Blog</p>
      <h1>博客文章</h1>
      <p>{{ seoConfig.pages.blog.description }}</p>
    </header>

    <ContentFilters v-slot="{ results }" collection="Blog" :items="posts || []" :search-fields="searchFields">
      <section class="post-list">
        <PostCard v-for="post in results" :key="post.slug" :post="post" />

        <article v-if="!results.length" class="post-card post-empty-state">
          <h2 class="post-card-title">没有找到相关文章</h2>
          <p class="post-card-excerpt">可以更换分类、标签或关键词。</p>
          <NuxtLink :to="{ path: '/blog' }" class="post-card-link">返回全部文章</NuxtLink>
        </article>
      </section>
    </ContentFilters>
  </div>
</template>

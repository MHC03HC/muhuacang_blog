import { cleanLabel, cleanTags } from '~/utils/contentFacets'
import { seoConfig } from '~/utils/seo'
import { projectSummary, sortProjects, type ProjectSummary } from '~/utils/projects'

export type PostSummary = {
  title: string
  slug: string
  description: string
  excerpt?: string
  date: string
  author: string
  category: string
  tags: string[]
}

export type WikiSummary = {
  topic: string
  topicIndex: boolean
  navId: string
  navParent: string
  title: string
  slug: string
  description: string
  category: string
  tags: string[]
  updated: string
}

const timestamp = (value: string) => {
  const result = new Date(value).getTime()
  return Number.isNaN(result) ? 0 : result
}

export const usePostSummaries = () => {
  return useAsyncData('post-summaries', async (): Promise<PostSummary[]> => {
    const posts = await queryCollection('posts')
      .select('title', 'slug', 'description', 'excerpt', 'date', 'author', 'category', 'tags')
      .all()

    return posts
      .map((post) => ({
        title: post.title,
        slug: post.slug,
        description: post.description,
        excerpt: post.excerpt,
        date: post.date,
        author: post.author || seoConfig.author,
        category: cleanLabel(post.category),
        tags: cleanTags(post.tags)
      }))
      .sort((a, b) => timestamp(b.date) - timestamp(a.date))
  })
}

export const useWikiSummaries = () => {
  return useAsyncData('wiki-summaries', async (): Promise<WikiSummary[]> => {
    const entries = await queryCollection('wiki')
      .select('title', 'slug', 'description', 'category', 'tags', 'updated', 'topic', 'topicIndex', 'navId', 'navParent')
      .all()

    return entries
      .map((entry) => ({
        title: entry.title,
        topic: entry.topic,
        topicIndex: entry.topicIndex,
        navId: entry.navId,
        navParent: entry.navParent,
        slug: entry.slug,
        description: entry.description,
        category: cleanLabel(entry.category),
        tags: cleanTags(entry.tags),
        updated: entry.updated
      }))
      .sort((a, b) => timestamp(b.updated) - timestamp(a.updated) || a.slug.localeCompare(b.slug))
  })
}

export const useProjectSummaries = () => {
  return useAsyncData('project-summaries', async (): Promise<ProjectSummary[]> => {
    const projects = await queryCollection('projects')
      .select('title', 'slug', 'description', 'status', 'featured', 'order', 'updated', 'technologies', 'github', 'cover')
      .all()

    return sortProjects(projects.map(projectSummary))
  })
}

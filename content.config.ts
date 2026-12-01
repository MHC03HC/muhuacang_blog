import { defineContentConfig, defineCollection } from '@nuxt/content'
import { postSchema, projectSchema, wikiSchema } from './project-schema'

export default defineContentConfig({
  collections: {
    posts: defineCollection({
      type: 'page',
      source: 'posts/**/*.md',
      schema: postSchema
    }),
    projects: defineCollection({
      type: 'page',
      source: 'projects/**/*.md',
      schema: projectSchema
    }),
    wiki: defineCollection({
      type: 'page',
      source: 'wiki/**/*.md',
      schema: wikiSchema
    })
  }
})

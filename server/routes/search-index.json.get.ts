import { queryCollection, queryCollectionSearchSections } from '@nuxt/content/server'
import type { Section } from '@nuxt/content/server'
import { projectPath } from '../../app/utils/projects'
import type { SearchDocument } from '../../app/utils/fullTextSearch'
import { disclosureTags, indexReadingSections } from '../utils/readingSearch'

type IndexSection = Section & { slug: string, description: string }

function documents<T extends IndexSection>(sections: T[], pages: { path: string, body: unknown }[],
  kind: SearchDocument['kind'], date: (section: T) => string) {
  const result = new Map<string, SearchDocument>()
  for (const section of sections) {
    const hash = section.id.indexOf('#')
    const path = hash < 0 ? section.id : section.id.slice(0, hash)
    if (hash < 0) {
      result.set(path, { kind, path: kind === 'project' ? projectPath(section.slug) : `/${kind}/${section.slug}`, title: section.title,
        description: section.description, date: date(section), sections: [] })
    }
    result.get(path)!.sections.push({
      heading: hash < 0 ? '' : section.title, anchor: hash < 0 ? '' : section.id.slice(hash + 1), content: section.content
    })
  }
  for (const page of pages) {
    const indexed = result.get(page.path)
    if (indexed) indexReadingSections(page.body, indexed.sections)
  }
  return [...result.values()]
}

export default defineEventHandler(async event => {
  const options = { ignoredTags: ['style', 'script', ...disclosureTags], minHeading: 'h1' as const, maxHeading: 'h6' as const }
  const [posts, wiki, projects, postPages, wikiPages, projectPages] = await Promise.all([
    queryCollectionSearchSections(event, 'posts', { ...options, extraFields: ['slug', 'description', 'date'] }),
    queryCollectionSearchSections(event, 'wiki', { ...options, extraFields: ['slug', 'description', 'updated'] }),
    queryCollectionSearchSections(event, 'projects', { ...options, extraFields: ['slug', 'description', 'updated', 'startDate'] }),
    queryCollection(event, 'posts').select('path', 'body').all(),
    queryCollection(event, 'wiki').select('path', 'body').all(),
    queryCollection(event, 'projects').select('path', 'body').all()
  ])
  setResponseHeader(event, 'Content-Type', 'application/json; charset=utf-8')
  return JSON.stringify([...documents(posts, postPages, 'blog', s => s.date), ...documents(wiki, wikiPages, 'wiki', s => s.updated),
    ...documents(projects, projectPages, 'project', s => s.updated || s.startDate || '')])
})

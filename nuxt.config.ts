import { wikiFileIdentity } from './scripts/wiki-file.mjs'
import { siteOrigin } from './app/utils/seo'
import { getFeaturedCovers, validateProjectSources } from './scripts/content-sources.mjs'
import { enhanceReadingAst, preserveCodeSource } from './scripts/reading-markdown.mjs'
import { readingSlots } from './app/utils/readingSlots'
import { assertNoPrivateMedia } from './scripts/release-media-guard.mjs'
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  modules: [
    async (_options, nuxt) => {
      const root = nuxt.options.rootDir
      if (!nuxt.options.dev) {
        nuxt.hook('build:before', async () => { await assertNoPrivateMedia(nuxt.options.dir.public) })
      }
      await validateProjectSources(root)
      nuxt.options.runtimeConfig.public.featuredCovers = await getFeaturedCovers(root)
    },
    '@nuxt/content'
  ],
  nitro: { prerender: { routes: ['/search', '/projects', '/sitemap.xml', '/rss.xml', '/search-index.json'] } },
  content: {
    renderer: {
      anchorLinks: false
    },
    build: {
      markdown: {
        toc: { depth: 5, searchDepth: 6 },
        remarkPlugins: {
          'remark-math': {},
          // Bump this when the afterParse AST representation changes so Nuxt Content invalidates cached documents.
          'reading-code-source': { instance: preserveCodeSource, options: { version: 3 } }
        },
        rehypePlugins: { 'rehype-katex': {} },
        highlight: {
          theme: { default: 'github-light-high-contrast', dark: 'github-dark' },
          langs: ['js', 'jsx', 'json', 'ts', 'tsx', 'vue', 'css', 'html', 'bash', 'shell', 'md', 'mdc', 'yaml', 'cpp', 'c', 'python']
        }
      }
    }
  },
  css: [
    '@fontsource-variable/inter',
    '@fontsource-variable/jetbrains-mono',
    '~/assets/css/theme.css',
    '~/assets/css/app.css'
  ],
  runtimeConfig: {
    public: {
      siteUrl: siteOrigin,
      featuredCovers: [] as string[]
    }
  },
  hooks: {
    'content:file:beforeParse': ({ collection, parserOptions }) => {
      if (collection.name === 'wiki' && parserOptions.markdown) parserOptions.markdown.contentHeading = false
    },
    'content:file:afterParse': ({ collection, content }) => {
      if (collection.name === 'wiki') {
        Object.assign(content, wikiFileIdentity(content.id.slice('wiki/wiki/'.length), content.slug))
        for (const key of ['navId', 'navParent']) {
          content[key] = typeof content[key] === 'string' ? content[key].trim() : ''
        }
      }
      enhanceReadingAst(content.body, readingSlots)
    },
    'build:manifest': (manifest) => {
      // Keep optional reader features on demand.
      const seen = new Set<string>()
      const disablePrefetch = (key: string) => {
        if (seen.has(key)) return
        seen.add(key)
        const entry = manifest[key]
        if (!entry) return
        entry.prefetch = false
        for (const dep of entry.imports || []) {
          if (!manifest[dep]?.isEntry) disablePrefetch(dep)
        }
        for (const dep of entry.dynamicImports || []) disablePrefetch(dep)
      }
      for (const key of Object.keys(manifest)) {
        if (/CommandPalette|ArticleMediaViewer|ReaderDialog|VideoPlayer|renderMermaid|node_modules\/mermaid\//.test(key)) disablePrefetch(key)
      }
    }
  }
})

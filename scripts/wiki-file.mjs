import { createHash } from 'node:crypto'

// Keep generated routes compatible with the existing static URL and feed contracts.
export function wikiFileIdentity(relativeFile, explicitSlug) {
  const stem = relativeFile.replaceAll('\\', '/').replace(/\.md$/, '')
  const parts = stem.split('/')
  const topic = parts[0]
  const fileName = parts.at(-1)
  const generatedStem = parts.length > 1 && fileName !== topic && !fileName.startsWith(topic + '-')
    ? `${topic}-${fileName}`
    : fileName
  const digest = createHash('sha256').update(stem).digest('hex').slice(0, 20)
  const slug = explicitSlug || (/^[a-zA-Z0-9_-]+$/.test(generatedStem) ? generatedStem : 'wiki-' + digest)
  return { slug, topic }
}

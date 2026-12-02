import { createHash } from 'node:crypto'

// Keep generated routes compatible with the existing static URL and feed contracts.
export function wikiFileIdentity(relativeFile, explicitSlug) {
  const stem = relativeFile.replaceAll('\\', '/').replace(/\.md$/, '')
  const digest = createHash('sha256').update(stem).digest('hex').slice(0, 20)
  const slug = explicitSlug || (/^[a-zA-Z0-9_-]+$/.test(stem) ? stem : 'wiki-' + digest)
  const topic = stem.split('/')[0]
  return { slug, topic }
}

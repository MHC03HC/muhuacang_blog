import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wikiNavigation, wikiTopics } from '../app/utils/wikiNavigation.ts'
import { wikiFileIdentity } from '../scripts/wiki-file.mjs'

test('Wiki navigation isolates topics, preserves sibling order and recovers broken references', () => {
  const docs = [['leaf','child'], ['child','root'], ['root'], ['missing','other'], ['bad','dup'],
    ['dup'], ['dup'], ['a','b'], ['b','a'], ['self','self'], ['plain']].map(([navId,navParent], index) =>
    ({ topic: 'cpp', slug: String(index), title: navId, navId, navParent }))
  const rows = wikiNavigation([...docs, { ...docs[0], topic: 'other' }], 'cpp')
  assert.deepEqual(rows.map(row => [row.doc.title, row.depth]), [
    ['root',0], ['child',1], ['leaf',2], ...['missing','bad','dup','dup','a','b','self','plain'].map(name => [name,0])])
})

test('Wiki topics keep a marked index document and nested files receive stable routes', () => {
  const docs = [
    { topic: 'cpp', slug: 'cpp-advanced', topicIndex: false },
    { topic: 'git', slug: 'gti', topicIndex: true },
    { topic: 'cpp', slug: 'cpp', topicIndex: true },
    { topic: 'git', slug: 'git-advanced', topicIndex: false }
  ]
  assert.deepEqual(wikiTopics(docs).map(doc => doc.slug), ['cpp', 'gti'])
  assert.deepEqual(wikiFileIdentity('cpp/advanced.md'), { slug: 'cpp-advanced', topic: 'cpp' })
  assert.equal(wikiFileIdentity('cpp/中文.md').topic, 'cpp')
  assert.match(wikiFileIdentity('cpp/中文.md').slug, /^wiki-[a-f0-9]{20}$/)
})

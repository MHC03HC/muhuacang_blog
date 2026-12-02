import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wikiNavigation } from '../app/utils/wikiNavigation.ts'

test('Wiki navigation isolates topics, preserves sibling order and recovers broken references', () => {
  const docs = [['leaf','child'], ['child','root'], ['root'], ['missing','other'], ['bad','dup'],
    ['dup'], ['dup'], ['a','b'], ['b','a'], ['self','self'], ['plain']].map(([navId,navParent], index) =>
    ({ topic: 'cpp', slug: String(index), title: navId, navId, navParent }))
  const rows = wikiNavigation([...docs, { ...docs[0], topic: 'other' }], 'cpp')
  assert.deepEqual(rows.map(row => [row.doc.title, row.depth]), [
    ['root',0], ['child',1], ['leaf',2], ...['missing','bad','dup','dup','a','b','self','plain'].map(name => [name,0])])
})

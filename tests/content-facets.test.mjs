import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanLabel, cleanTags, countFacets, matchesFacets } from '../app/utils/contentFacets.ts'

test('labels preserve display spelling and fold Unicode, case, duplicate tags and whitespace', () => {
  assert.equal(cleanLabel('  前端   项目 '), '前端 项目')
  assert.deepEqual(cleanTags([' Git ', 'GIT', 'Café', 'Cafe\u0301', '', null]), ['Git', 'Café'])
  assert.deepEqual(cleanTags('  C++ '), ['C++'])
  assert.deepEqual(cleanTags(undefined), [])
})

test('each collection counts documents independently and missing metadata remains browsable', () => {
  const docs = [{ category: 'Linux', tags: ['Git'] }, { category: 'linux', tags: ['git'] }, { category: '', tags: [] }]
  assert.deepEqual(countFacets(docs, 'category').map(e => [e.label, e.count]), [['Linux', 2], ['未分类', 1]])
  assert.deepEqual(countFacets(docs, 'tags'), [{ key: 'git', label: 'Git', count: 2 }])
  assert.deepEqual(countFacets([], 'category'), [])
  assert.equal(docs.filter(x => matchesFacets(x, '', '')).length, 3)
  assert.equal(docs.filter(x => matchesFacets(x, 'Linux', ' GIT ')).length, 2)
  assert.ok(matchesFacets(docs[2], '未分类', ''))
  assert.ok(!matchesFacets(docs[2], '未分类', 'Git'))
})

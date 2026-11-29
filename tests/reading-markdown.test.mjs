import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enhanceReadingAst, preserveCodeSource } from '../scripts/reading-markdown.mjs'
import { readerUrl } from '../app/utils/readerUrl.ts'
import { readingSlots } from '../app/utils/readingSlots.ts'

test('fence metadata keeps exact source and bounds all native highlight groups', () => {
  const fence = { type: 'code', lang: 'python', meta: '[file{2026}.py] {0,2-100000000,3,-1} {1-100000000} start=17',
    value: '\tfirst  \n\nthird\n' }
  const empty = { type: 'code', value: '', position: { start: { line: 1 }, end: { line: 3 } } }
  preserveCodeSource()({ children: [fence, empty] })
  assert.equal(fence.meta, '[file2026.py] {2,3,4}  start=17')
  assert.equal(fence.data.hProperties.dataReaderFilename, 'file{2026}.py')
  assert.equal(fence.data.hProperties.dataReaderSource, '\tfirst  \n\nthird\n\n')
  assert.equal(empty.data.hProperties.dataReaderSource, '\n')
})

test('line decoration retains Shiki nodes and only classifies real diff rows', () => {
  const shikiLine = ['span', { className: ['line', 'highlight'] }, ['span', { style: '--shiki-default:#000' }, '+literal\n']]
  const known = ['pre', { language: 'python', highlights: [1] }, ['code', { dataReaderSource: '+literal\n\n' }, shikiLine]]
  const diff = ['pre', { language: 'diff' }, ['code', { dataReaderSource: '--- a\n+++ b\n@@ -1 +1 @@\n--- subtracted\n+++ inserted\n context\n' }]]
  enhanceReadingAst({ type: 'minimark', value: [known, diff] }, readingSlots)
  assert.equal(known[2][2], shikiLine)
  assert.deepEqual(known[2][3], ['span', { className: 'line', emptyLinePlaceholder: true }, '\n'])
  assert.equal(known[1].code, '+literal\n\n')
  assert.deepEqual(diff[2].slice(2).map(line => line[1].className),
    ['line', 'line', 'line', 'line diff-removed', 'line diff-added', 'line'])
})

test('generated panel IDs avoid author anchors and follow MDC slot order', () => {
  const panel = ['tabs', {}, ['template', { '#one': true }, 'one'], ['template', { '#two': true }, 'two']]
  const details = ['reader-details', {}, ['p', {}, 'nested']]
  const body = { type: 'minimark', value: [['h2', { id: 'reading-section-1-2' }, 'Existing'], panel, details] }
  enhanceReadingAst(body, readingSlots)
  assert.equal(panel[1].readerAnchor, 'reading-section-2')
  assert.equal(details[1].readerAnchor, 'reading-section-3')
  assert.deepEqual(readingSlots(panel.slice(2)), [['one', ['one']], ['two', ['two']]])
})

test('media and citation URLs allow web resources and reject alternate schemes', () => {
  assert.equal(readerUrl('/images/example.png'), '/images/example.png')
  assert.equal(readerUrl('../images/example.png'), '../images/example.png')
  assert.equal(readerUrl('https://example.test/source', true), 'https://example.test/source')
  assert.equal(readerUrl('/images/example.png', true), undefined)
  for (const value of ['javascript:invalid', 'data:image/svg+xml,ignored', 'file:///ignored', 'java\nscript:invalid', '\\example.test', 123]) {
    assert.equal(readerUrl(value), undefined)
  }
})

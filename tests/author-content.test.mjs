import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkBody, checkContent } from '../scripts/check-content.mjs'

test('author checks use MDC and ignore fenced examples', async () => {
  const sample = ['~~~md', '::video-player{src="/videos/private.mp4"}', '::', '~~~',
    '::video-player', '---', 'src: https://example.org/demo.mp4', '---', '::'].join('\n')
  assert.deepEqual(await checkBody(sample, process.cwd()), { errors: [], warnings: [] })
})

test('author checks identify missing resources separately from editorial warnings', async () => {
  const sample = '## A\n\n#### B\n\n![](/images/absent.png)\n\n::video-player{provider="unknown"}\n::'
  const result = await checkBody(sample, process.cwd())
  assert.equal(result.errors.length, 2)
  assert.equal(result.warnings.length, 2)
})

test('author checks reject unrecognized file targets', async () => {
  const result = await checkContent(process.cwd(), 'README.md')
  assert.ok(result.errors.includes('未找到指定集合内的 Markdown 文件'))
})

test('manual review and hard failures stay distinct for broken author markup', async () => {
  const result = await checkBody('::tabs\nplain text\n\n![实验][missing]\n\n[missing]: /images/missing.png', process.cwd(), 10)
  assert.ok(result.errors.some(item => item.includes('命名面板')))
  assert.ok(result.errors.some(item => item.includes('missing.png')))
  assert.ok(result.warnings.some(item => item.includes('第 11 行')))
})

test('collection diagnostics reject invalid metadata and duplicate routes without editing sources', async t => {
  const root = await mkdtemp(join(tmpdir(), 'blog-author-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  for (const dir of ['public', 'content/posts', 'content/wiki', 'content/projects']) {
    await mkdir(join(root, dir), { recursive: true })
  }
  const samples = {
    'posts/a': 'title: A\nslug: example\ndescription: A\ndate: 2025-02-29',
    'posts/b': 'title: B\nslug: example\ndescription: B\ndate: 2026-01-01\ntags: Python',
    'wiki/a': 'title: W\nslug: chapter\ndescription: W\ndate: 2026-01-01',
    'projects/a': 'title: P\nslug: Bad/Name\ndescription: P'
  }
  for (const [path, data] of Object.entries(samples)) {
    await writeFile(join(root, 'content', path + '.md'), '---\n' + data + '\n---\n正文\n')
  }
  const { errors } = await checkContent(root)
  for (const reason of ['日期无效', '重复 slug', 'tags', 'updated', 'slug']) {
    assert.ok(errors.some(error => error.includes(reason)), reason)
  }
  for (const [path, data] of Object.entries(samples)) {
    assert.equal(await readFile(join(root, 'content', path + '.md'), 'utf8'), '---\n' + data + '\n---\n正文\n')
  }
})

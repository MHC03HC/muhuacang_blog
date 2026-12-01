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

test('CLI gates nested collections, resolves forward links and leaves inputs intact', async t => {
  const root = await mkdtemp(join(tmpdir(), 'blog-author-ci-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { spawnSync } = await import('node:child_process')
  const { fileURLToPath } = await import('node:url')
  const cli = fileURLToPath(new URL('../scripts/check-content.mjs', import.meta.url))
  for (const dir of ['public/images', 'content/posts/notes', 'content/wiki/topics', 'content/projects/archive', 'drafts']) {
    await mkdir(join(root, dir), { recursive: true })
  }
  const post = join(root, 'content/posts/notes/post.md')
  const wiki = join(root, 'content/wiki/topics/wiki.md')
  const project = join(root, 'content/projects/archive/project.md')
  const base = '---\ntitle: Example\nslug: example\ndescription: Example\n'
  const valid = base + 'date: 2026-01-01\n---\n[Wiki](/wiki/example#chapter)\n![pic](../images/sample.png)\n'
  await writeFile(join(root, 'public/images/sample.png'), 'fixture')
  await writeFile(join(root, 'drafts/note.md'), 'unfinished')
  await writeFile(wiki, base + 'updated: 2026-01-01\n---\n## Chapter\n')
  await writeFile(project, base + '---\nProject\n')
  function run() {
    const result = spawnSync(process.execPath, ['--experimental-strip-types', cli], { cwd: root, encoding: 'utf8' })
    assert.ifError(result.error)
    return { code: result.status, text: result.stdout + result.stderr }
  }
  await writeFile(post, valid)
  assert.equal(run().code, 0)
  for (const [file, invalid, reason] of [
    [post, valid.replace('title: Example\n', ''), 'title'],
    [post, valid.replace('sample.png', 'absent.png'), 'absent.png'],
    [post, valid.replace('/wiki/example#chapter', '/wiki/missing'), '/wiki/missing'],
    [wiki, base + 'updated: 2026-01-01\n---\n[link](file:///invalid)\n', '协议'],
    [project, base + 'status: unsupported\n---\n', 'status'],
    [post, valid.replace('date: ', 'draft: true\ndate: '), 'draft']
  ]) {
    const original = await readFile(file, 'utf8')
    await writeFile(file, invalid)
    const result = run()
    assert.equal(result.code, 1, result.text)
    assert.ok(result.text.includes(reason) && result.text.includes('第 '), result.text)
    assert.equal(await readFile(file, 'utf8'), invalid)
    await writeFile(file, original)
  }
  await writeFile(post, valid.replace('#chapter', '#missing'))
  const warning = run()
  assert.equal(warning.code, 0)
  assert.match(warning.text, /P1.*第 7 行.*#missing/)
  await writeFile(join(root, 'content/posts/duplicate.md'), valid)
  assert.match(run().text, /重复 slug/)
  assert.equal(run().code, 1)
})

test('math and Mermaid diagnostics identify editorial issues without blocking publication', async () => {
  const result = await checkBody('~~~mermaid\nunknownDiagram\n~~~\n\n$$\nx+y', process.cwd())
  assert.equal(result.errors.length, 0)
  assert.ok(result.warnings.some(message => message.includes('Mermaid')))
  assert.ok(result.warnings.some(message => message.includes('公式')))
})

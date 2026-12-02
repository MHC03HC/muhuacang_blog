import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { basename, join } from 'node:path'
import { stripTypeScriptTypes } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import sirv from 'sirv'
import { englishVtt, writeVideoMedia } from '../fixtures/video-media.mjs'

const sampleTitle = '构建样例 & C++ <T> 与 </script>'
const sampleSlug = 'feed-integration-sample'
const root = fileURLToPath(new URL('../../', import.meta.url))
let workspace, browser, server, base, mermaidChunks, searchChunk, paletteChunk, viewerChunks, videoChunks

before(async () => {
  const buildRoot = join(root, '.data')
  await mkdir(buildRoot, { recursive: true })
  workspace = await mkdtemp(join(buildRoot, 'blog-reader-'))
  for (const name of ['app', 'server', 'content', 'public', 'nuxt.config.ts', 'content.config.ts', 'project-schema.ts', 'scripts', 'package.json', 'tsconfig.json', '.nuxtrc']) {
    await cp(join(root, name), join(workspace, name), { recursive: true })
  }
  await cp(join(root, 'tests/fixtures/reading.md'), join(workspace, 'content/wiki/reading-fixture.md'))
  await cp(join(root, 'tests/fixtures/reading-experience.md'), join(workspace, 'content/wiki/reading-experience-fixture.md'))
  await cp(join(root, 'tests/fixtures/project.md'), join(workspace, 'content/projects/project-fixture.md'))
  const wikiTopic = join(workspace, 'content/wiki/reading-fixture')
  const fixtureSeo = 'seo:\n  robots: noindex, follow\n'
  await mkdir(wikiTopic)
  await writeFile(join(wikiTopic, 'child.md'), `---\ntitle: 导航样例\n${fixtureSeo}---\n# 同名章节\n正文开头\n## 同名章节\n正文末尾`)
  await writeFile(join(wikiTopic, 'parent.md'), `---\ntitle: 父级示例\nnavId: parent\n${fixtureSeo}---\n# 单节正文`)
  await writeFile(join(wikiTopic, 'nested.md'), `---\ntitle: 子级示例\nnavParent: parent\n${fixtureSeo}---\n正文`)
  for (let index = 1; index <= 8; index++) {
    await writeFile(join(wikiTopic, `extra-${index}.md`), `---\ntitle: 附加文档 ${index}\n${fixtureSeo}---\n只有正文 ${index}`)
  }
  const videoFixture = await readFile(join(root, 'tests/fixtures/video.md'), 'utf8')
  const demo = videoFixture.match(/::video-player\r?\n[\s\S]*?\r?\n::(?=\r?\n)/)[0]
  await writeFile(join(workspace, 'content/wiki/video-fixture.md'), videoFixture)
  await writeVideoMedia(join(workspace, 'public/video-fixture'))
  const projectFixture = join(workspace, 'content/projects/project-fixture.md')
  await writeFile(projectFixture, await readFile(projectFixture, 'utf8') + '\n\n' + demo + '\n')
  await mkdir(join(workspace, 'public/images/projects'), { recursive: true })
  await cp(join(root, 'public/images/avatar.webp'), join(workspace, 'public/images/projects/fixture.webp'))
  await writeFile(join(workspace, 'public/images/reading-missing.webp'), 'Invalid image bytes')
  // This post exists only in the isolated build and exercises automatic feed discovery.
  await writeFile(join(workspace, 'content/posts/new-article.md'), `---
title: ${JSON.stringify(sampleTitle)}
slug: ${sampleSlug}
description: "XML & JSON-LD 测试"
date: 2026-06-08
---
正文

${demo}
${await readFile(join(root, 'tests/fixtures/control-tutorial.md'), 'utf8')}
`)
  await symlink(join(root, 'node_modules'), join(workspace, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
  execFileSync(process.execPath, [join(root, 'node_modules/@nuxt/cli/bin/nuxi.mjs'), 'generate'], {
    cwd: workspace, stdio: 'inherit'
  })
  execFileSync(process.execPath, [join(root, 'scripts/check-static-output.mjs')], { cwd: workspace, stdio: 'inherit' })
  const { default: manifest } = await import(pathToFileURL(join(workspace, '.nuxt/dist/server/client.manifest.mjs')))
  mermaidChunks = new Set(Object.entries(manifest)
    .filter(([key]) => /renderMermaid|node_modules\/mermaid\//.test(key))
    .map(([, chunk]) => chunk.file))
  assert.ok(mermaidChunks.size > 1)
  paletteChunk = manifest['components/CommandPalette.vue'].file
  searchChunk = manifest['pages/search.vue'].file
  viewerChunks = new Set(Object.entries(manifest)
    .filter(([key]) => /components\/(ArticleMediaViewer|ReaderDialog)\.vue/.test(key))
    .map(([, entry]) => entry.file))
  assert.ok(viewerChunks.size > 0)
  videoChunks = new Set(Object.entries(manifest)
    .filter(([key]) => /components\/content\/VideoPlayer\.vue/.test(key))
    .flatMap(([, entry]) => [entry.file, ...(entry.css || [])]))
  assert.ok(videoChunks.size > 0)
  const serve = sirv(join(workspace, '.output/public'))
  const fallback = await readFile(join(workspace, '.output/public/404.html'))
  server = createServer((req, res) => serve(req, res, () => {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(fallback)
  }))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${server.address().port}`
  browser = await chromium.launch({ channel: 'chrome', executablePath: process.env.CHROME_BIN })
})

after(async () => {
  await browser?.close()
  if (server) await new Promise(resolve => server.close(resolve))
  if (workspace) await rm(workspace, { recursive: true, force: true })
})

async function open(t, width, path, configure) {
  const context = await browser.newContext({
    viewport: { width, height: 820 }, reducedMotion: 'reduce', colorScheme: 'light',
    permissions: ['clipboard-read', 'clipboard-write']
  })
  const page = await context.newPage()
  if (configure) await configure(page)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => {
    if (msg.type() === 'error' || /hydration/i.test(msg.text())) errors.push(msg.text())
  })
  const diagramRequests = []
  const paths = []
  page.on('request', req => {
    paths.push(new URL(req.url()).pathname)
    if (mermaidChunks.has(basename(new URL(req.url()).pathname))) diagramRequests.push(req.url())
  })
  t.after(async () => {
    await context.close()
    assert.deepEqual(errors, [])
  })
  await page.goto(base + path)
  await page.waitForLoadState('networkidle')
  return { page, diagramRequests, paths }
}

const assertFits = async page => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
}

test('Blog pagination follows list order and centers the first return link', async t => {
  const { page } = await open(t, 1440, '/blog')
  const urls = await page.locator('.post-list .post-card-title a').evaluateAll(links =>
    links.map(link => link.getAttribute('href')))
  assert.ok(urls.length >= 3)
  for (const index of [0, 1, urls.length - 1]) {
    await page.goto(base + urls[index])
    const nav = page.locator('.article-pagination')
    for (const [selector, expected] of [['.is-prev', urls[index - 1]], ['.is-next', urls[index + 1]]]) {
      const card = nav.locator(selector)
      if (expected) assert.equal(await card.getAttribute('href'), expected)
      else assert.equal(await card.count(), 0)
    }
    const back = nav.getByRole('link', { name: '返回全部文章' })
    assert.equal(await back.getAttribute('href'), '/blog')
    if (index !== 0) continue
    for (const width of [320, 360, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 820 })
      await assertFits(page)
      const [container, link, next] = await Promise.all([nav.boundingBox(), back.boundingBox(), nav.locator('.is-next').boundingBox()])
      if (width > 900) {
        assert.ok(Math.abs(link.x + link.width / 2 - container.x - container.width / 2) < 1)
        assert.ok(Math.abs(next.x + next.width - container.x - container.width) < 1)
      } else assert.ok(next.y >= link.y + link.height)
    }
  }
})

test('search index loads once on demand across queries and route changes', async t => {
  const { page, paths, diagramRequests } = await open(t, 1440, '/blog/blog-officially-starts')
  const indexRequests = () => paths.filter(path => path === '/search-index.json').length
  assert.ok(!paths.includes('/_nuxt/' + searchChunk))
  assert.equal(indexRequests(), 0)
  assert.deepEqual(diagramRequests, [])
  assert.ok(!paths.some(path => /katex|ArticleMathStyles/i.test(path)))
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByRole('link', { name: '打开完整搜索页' }).click()
  await page.locator('.search-page input[type=search]').waitFor()
  await page.waitForLoadState('networkidle')
  assert.equal(indexRequests(), 0)
  for (const q of ['指针', 'C++']) {
    await page.locator('.search-page input[type=search]').fill(q)
    await page.locator('button[type=submit]').click()
    await page.waitForURL(url => url.searchParams.get('q') === q)
    await page.getByRole('status').filter({ hasText: `“${q}”` }).waitFor()
    await page.locator('.search-result').first().waitFor()
    assert.equal(indexRequests(), 1)
  }
  await page.locator('.search-result h2 a').first().click()
  await page.getByRole('progressbar').waitFor()
  await page.goBack()
  await page.locator('.search-result').first().waitFor()
  assert.equal(indexRequests(), 1)
})

async function atAnchor(page, expectedHash) {
  await page.waitForFunction(expected => {
    if (expected && decodeURIComponent(location.hash) !== expected) return false
    const id = decodeURIComponent(location.hash.slice(1))
    const target = document.getElementById(id)
    const header = document.querySelector('.site-header')
    return target && Math.abs(target.getBoundingClientRect().top - header.getBoundingClientRect().bottom - 24) < 3
  }, expectedHash)
}

async function atFocusedHash(page, hash) {
  await page.waitForFunction(expected => {
    const target = document.getElementById(expected.slice(1))
    if (!target || decodeURIComponent(location.hash) !== expected || document.activeElement !== target) return false
    const rect = target.getBoundingClientRect()
    return rect.bottom > document.querySelector('.site-header').getBoundingClientRect().bottom && rect.top < innerHeight
  }, hash)
}

test('static HTTP serves the sitemap, updated feed and crawl rules without JavaScript', async () => {
  for (const [path, pattern] of [
    ['/rss.xml', /<rss version="2.0"/], ['/sitemap.xml', /<urlset /], ['/robots.txt', /Sitemap: https:\/\/www\.muhuacang\.cn\/sitemap\.xml/]
  ]) {
    const response = await fetch(base + path)
    assert.equal(response.status, 200, path)
    assert.match(response.headers.get('content-type'), path.endsWith('.xml') ? /xml/ : /text\/plain/)
    const body = await response.text()
    assert.match(body, pattern)
    if (path.endsWith('.xml')) {
      assert.ok(body.includes('https://www.muhuacang.cn/blog/' + sampleSlug))
      assert.ok(!body.includes('reading-fixture'))
      assert.ok(!body.includes('project-fixture'))
      assert.equal(body.includes('https://www.muhuacang.cn/projects/technical-blog'), path === '/sitemap.xml')
    }
  }
})

for (const width of [360, 768, 1440]) {
  test(`${width}px · home RSS discovery and SEO across client navigation`, async t => {
    const { page } = await open(t, width, '/')
    assert.equal(await page.title(), '阿木木的技术博客')
    assert.equal(await page.locator('head link[type="application/rss+xml"]').getAttribute('href'), '/rss.xml')
    assert.equal(await page.getByRole('link', { name: 'RSS 订阅' }).getAttribute('href'), '/rss.xml')
    await assertFits(page)
    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '博客' }).click()
    await page.locator(`a[href="/blog/${sampleSlug}"]`).first().click()
    await page.waitForFunction(name => document.title === name + ' - 阿木木的技术博客', sampleTitle)
    const schema = JSON.parse(await page.locator('head script[type="application/ld+json"]').textContent())
    assert.equal(schema.headline, sampleTitle)
    assert.equal(schema.url, await page.locator('head link[rel=canonical]').getAttribute('href'))
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await page.getByRole('link', { name: '打开完整搜索页' }).click()
    await page.locator('meta[name=robots][content="noindex, follow"]').waitFor({ state: 'attached' })
    assert.equal(await page.locator('script[type="application/ld+json"]').count(), 0)
    assert.equal(await page.locator('head link[rel=canonical]').getAttribute('href'), 'https://www.muhuacang.cn/search')
  })

  test(`${width}px · long TOC, hash reload, body progress and keyboard return`, async t => {
    const { page, diagramRequests } = await open(t, width, '/wiki/cpp')
    const nav = page.getByRole('navigation', { name: '本文目录' })
    const openToc = async () => {
      if (width <= 900) await page.locator('.article-toc-toggle').click()
    }
    await openToc()
    const links = nav.locator('a')
    assert.ok(await links.count() > 40)
    const before = await page.evaluate(() => scrollY)
    await nav.evaluate(el => { el.scrollTop = 240 })
    assert.ok(await nav.evaluate(el => el.scrollTop > 0))
    assert.equal(await page.evaluate(() => scrollY), before)
    await nav.getByRole('button', { name: '全部折叠' }).click()
    assert.ok(await links.count() < 40)
    const folded = links.nth(1)
    const foldedHref = await folded.getAttribute('href')
    await folded.click()
    await atAnchor(page, foldedHref)
    if (width <= 900) await openToc()
    await nav.getByRole('button', { name: '全部展开' }).click()
    const link = links.nth(15)
    const href = await link.getAttribute('href')
    await link.click()
    await atAnchor(page, href)
    await page.waitForFunction(hash => document.querySelector('.article-toc-link.is-active')?.getAttribute('href') === hash, href)
    await page.reload()
    await atAnchor(page)
    const body = page.locator('.article-body')
    await body.evaluate(el => {
      const rect = el.getBoundingClientRect()
      const h = document.querySelector('.site-header').getBoundingClientRect().bottom
      scrollBy(0, rect.top - h + (rect.height - innerHeight + h) / 2)
    })
    await page.waitForFunction(() => Math.abs(Number(document.querySelector('[role=progressbar]').ariaValueNow) - 50) <= 1)
    // Growing the body without scrolling must invalidate progress.
    await body.evaluate(el => { el.style.paddingBottom = '5000px' })
    await page.waitForFunction(() => Number(document.querySelector('[role=progressbar]').ariaValueNow) < 49)
    await body.evaluate(el => {
      el.style.paddingBottom = ''
      scrollBy(0, el.getBoundingClientRect().bottom - innerHeight - 8)
    })
    await page.waitForFunction(() => document.querySelector('[role=progressbar]').ariaValueNow === '99')
    await page.evaluate(() => scrollBy(0, 9))
    await page.waitForFunction(() => document.querySelector('[role=progressbar]').ariaValueNow === '100')
    await page.getByRole('button', { name: '返回顶部' }).press('Enter')
    await page.waitForFunction(() => scrollY === 0 && !document.querySelector('.article-top-button'))
    await openToc()
    await links.nth(8).click()
    await atAnchor(page)
    assert.deepEqual(diagramRequests, [])
    await assertFits(page)
  })

  test(`${width}px · search and history across article and list routes`, async t => {
    const { page, diagramRequests } = await open(t, width, '/search?q=指针')
    assert.equal(await page.getByRole('progressbar').count(), 0)
    const hit = page.locator('.search-hit-heading[href*="/wiki/cpp#"]').first()
    await hit.click()
    await atAnchor(page)
    await page.goBack()
    await hit.waitFor()
    await page.goForward()
    await atAnchor(page)
    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '博客' }).click()
    await page.waitForURL('**/blog')
    assert.equal(await page.getByRole('progressbar').count(), 0)
    await page.locator('a[href="/blog/blog-officially-starts"]').first().click()
    await page.getByRole('progressbar').waitFor()
    await assertFits(page)
    assert.deepEqual(diagramRequests, [])
  })

  test(`${width}px · MDC callouts, H1–H6, tab keyboard and exact clipboard text`, async t => {
    const { page } = await open(t, width, '/wiki/reading-fixture')
    const body = page.locator('.article-body')
    assert.match(await body.locator('.katex').first().evaluate(el => getComputedStyle(el).fontFamily), /KaTeX_Main/)
    const headings = await body.locator('h1,h2,h3,h4,h5,h6').evaluateAll(nodes => nodes.map(n => n.tagName))
    assert.deepEqual(headings, ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
    assert.equal(await page.locator('.article-toc-link').count(), 6)
    assert.equal(await body.getByRole('note').count(), 4)
    assert.equal(await body.getByRole('note', { name: '说明' }).locator('code').textContent(), 'main.cpp')
    assert.equal(await body.getByRole('note', { name: '技巧' }).locator('li a').getAttribute('href'), '#example')
    assert.equal(await body.locator('blockquote').count(), 1)
    if (width === 360) {
      assert.ok(await body.getByRole('tablist').evaluate(el => el.scrollWidth > el.clientWidth))
      for (const selector of ['table', '.katex-display', 'pre.language-bash']) {
        const wide = body.locator(selector).last()
        assert.ok(await wide.evaluate(el => el.scrollWidth > el.clientWidth), selector)
      }
      assert.ok(await body.locator('a[href="#example"]').last().evaluate(el => el.getClientRects().length > 1))
    }
    const tab = body.getByRole('tab', { name: 'Python' })
    await tab.press('End')
    await body.getByRole('tab', { name: 'Bash' }).press('ArrowLeft')
    const panel = body.getByRole('tabpanel')
    assert.equal(await panel.getAttribute('aria-labelledby'), await body.getByRole('tab', { name: 'C++' }).getAttribute('id'))
    assert.equal(await panel.locator('.code-filename').textContent(), 'main.cpp')
    await panel.getByRole('button', { name: '复制当前代码块' }).click()
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'), 'int main() { return 0; }\n')
    await body.getByRole('tab', { name: 'C++' }).press('Home')
    assert.equal(await panel.locator('pre.shiki .line').textContent(), 'print("Python")\n')
    assert.ok(await body.locator('pre.language-js').isVisible())
    assert.ok(await body.locator('pre.language-json').filter({ hasText: '{"name": "example"}' }).isVisible())
    await page.getByRole('combobox', { name: '外观主题' }).selectOption('dark')
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
    await assertFits(page)
  })

  test(`${width}px · Mermaid loading, three diagram types, theme and error fallback`, async t => {
    const { page, diagramRequests } = await open(t, width, '/wiki/gti')
    const diagrams = page.locator('.article-diagram')
    assert.equal(await diagrams.count(), 6)
    assert.deepEqual(diagramRequests, [])
    for (const diagram of await diagrams.all()) {
      await diagram.scrollIntoViewIfNeeded()
      const image = diagram.locator('img')
      await image.waitFor()
      await image.evaluate(el => el.decode())
    }
    assert.ok(diagramRequests.length)
    await assertFits(page)
    await page.goto(base + '/wiki/reading-fixture')
    for (const name of ['训练流程', '消息时序', '系统架构']) {
      const figure = page.locator('figure').filter({ has: page.getByText(name, { exact: true }) })
      await figure.scrollIntoViewIfNeeded()
      const img = figure.locator('img')
      await img.waitFor()
      await img.evaluate(el => el.decode())
      assert.ok(await img.evaluate(el => el.naturalWidth > 0))
    }
    const arch = page.getByRole('img', { name: '系统架构' })
    const initial = await arch.getAttribute('src')
    const requests = diagramRequests.length
    await page.getByRole('combobox', { name: '外观主题' }).selectOption('dark')
    await page.waitForFunction(src => document.querySelector('img[alt="系统架构"]')?.src !== src, initial)
    assert.equal(await page.locator('figure .diagram-measure svg').count(), 0)
    assert.equal(diagramRequests.length, requests)
    await page.getByRole('combobox', { name: '外观主题' }).selectOption('light')
    await page.waitForFunction(src => document.querySelector('img[alt="系统架构"]')?.src === src, initial)
    await arch.evaluate(img => img.decode())
    const failures = page.locator('.article-diagram').filter({ has: page.locator('pre') })
    await failures.last().scrollIntoViewIfNeeded()
    await page.waitForFunction(() => document.querySelectorAll('.article-diagram [role=status]').length === 2)
    assert.match(await failures.first().textContent(), /invalid diagram/)
    assert.match(await failures.last().textContent(), /不支持内嵌配置/)
    await assertFits(page)
  })
}

for (const width of [360, 768, 1440]) {
  test(`${width}px · four homepage sections, featured links, project navigation and on-demand payloads`, async t => {
    const { page, paths, diagramRequests } = await open(t, width, '/')
    assert.deepEqual(await page.locator('.home-page > section').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-labelledby'))),
      ['home-title', 'home-featured', 'home-projects', 'home-about'])
    assert.deepEqual(await page.locator('.featured-card h3 a').evaluateAll(links => links.map(link => link.pathname)),
      ['/blog/blog-officially-starts', '/wiki/gti', '/wiki/cpp'])
    assert.equal(await page.locator('.featured-card.is-primary').count(), 1)
    assert.equal(await page.locator('.featured-card.is-primary a').getAttribute('href'), '/blog/blog-officially-starts')
    assert.equal(await page.locator('[aria-labelledby=home-projects] .project-card').count(), 1)
    assert.equal(paths.includes('/images/avatar.webp'), width > 600)
    assert.ok(!paths.includes('/search-index.json'))
    assert.ok(!paths.some(path => path.startsWith('/projects/technical-blog/') && path.endsWith('_payload.json')))
    assert.ok(!paths.includes('/_nuxt/' + paletteChunk))
    assert.deepEqual(diagramRequests, [])
    assert.equal(await page.locator('.katex').count(), 0)
    assert.ok(!paths.some(path => /katex|ArticleMathStyles|jetbrains-mono/i.test(path)))
    assert.ok(!paths.some(path => viewerChunks.has(basename(path))))
    await assertFits(page)

    const nav = page.getByRole('navigation', { name: '主导航' })
    assert.equal(await nav.getByRole('link', { name: '首页' }).getAttribute('aria-current'), 'page')
    for (const [slug, heading] of [['blog/blog-officially-starts', '我的个人博客正式启用'], ['wiki/gti', 'git使用教程'], ['wiki/cpp', 'C++探索之旅']]) {
      await page.locator(`.featured-card a[href="/${slug}"]`).click()
      await page.getByRole('heading', { level: 1, name: heading }).waitFor()
      await page.goBack()
    }
    await page.getByRole('link', { name: '查看全部项目' }).click()
    await page.getByRole('heading', { level: 1, name: '科研与工程项目' }).waitFor()
    assert.equal(await nav.getByRole('link', { name: '项目' }).getAttribute('aria-current'), 'page')
    assert.deepEqual(await page.locator('.project-card-title a').evaluateAll(links => links.map(link => link.pathname)),
      ['/projects/project-fixture', '/projects/technical-blog'])
    await page.waitForLoadState('networkidle')
    assert.ok(!paths.some(path => /^\/projects\/[^/]+\/_payload\.json$/.test(path)))
    assert.ok(!paths.includes('/search-index.json'))
    assert.ok(!paths.some(path => /katex|ArticleMathStyles/i.test(path)))
    await assertFits(page)
    await page.goBack()
    await page.locator('[aria-labelledby=home-projects]').getByRole('link', { name: '查看项目' }).click()
    await page.getByRole('heading', { level: 1, name: '个人技术博客与知识库' }).waitFor()
    assert.equal(await nav.getByRole('link', { name: '项目' }).getAttribute('aria-current'), 'page')
    assert.equal(await page.locator('head link[rel=canonical]').getAttribute('href'), 'https://www.muhuacang.cn/projects/technical-blog')
    await assertFits(page)
  })

  test(`${width}px · project reader uses Markdown, MDC, KaTeX and Mermaid and links to the search chapter`, async t => {
    const { page } = await open(t, width, '/search?q=orbitalFixtureNeedle')
    const result = page.locator('.search-result').filter({ hasText: '项目渲染验收样例' })
    assert.equal(await result.locator('.post-card-meta span').textContent(), '项目')
    await result.getByRole('link', { name: /技术方案/ }).click()
    await atAnchor(page)
    await page.getByRole('heading', { level: 1, name: '项目渲染验收样例' }).waitFor()
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content'), 'noindex, follow')
    assert.equal(await page.locator('meta[property="og:image"]').getAttribute('content'), 'https://www.muhuacang.cn/images/projects/fixture.webp')
    assert.equal(await page.locator('.project-detail-cover').evaluate(img => img.complete && img.naturalWidth > 0), true)
    assert.equal(await page.getByRole('progressbar').count(), 1)
    assert.equal(await page.locator('.article-toc-link').count(), 2)
    const body = page.locator('.article-body')
    await body.locator('pre.shiki').last().waitFor()
    await body.getByRole('note', { name: '技巧' }).waitFor()
    await body.getByRole('tab', { name: 'Bash' }).click()
    await body.getByRole('tabpanel').getByText('echo', { exact: true }).waitFor()
    assert.match(await body.locator('.katex').evaluate(el => getComputedStyle(el).fontFamily), /KaTeX_Main/)
    await body.locator('.article-diagram').scrollIntoViewIfNeeded()
    const diagram = body.getByRole('img', { name: '项目示意图' })
    await diagram.waitFor()
    await diagram.evaluate(img => img.decode())
    assert.ok(await diagram.evaluate(img => img.naturalWidth > 0))
    await body.getByRole('table').waitFor()
    await assertFits(page)
  })
}

test('theme preferences persist, old values survive, and system responds to media changes', async t => {
  const { page } = await open(t, 768, '/')
  const select = page.getByRole('combobox', { name: '外观主题' })
  const expectTheme = async (preference, theme) => {
    await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, theme)
    assert.equal(await select.inputValue(), preference)
  }
  await expectTheme('system', 'light')
  await page.evaluate(() => localStorage.setItem('amumu-theme', 'dark'))
  await page.reload()
  await expectTheme('dark', 'dark')
  await select.selectOption('light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.reload()
  await expectTheme('light', 'light')
  await select.selectOption('system')
  await expectTheme('system', 'dark')
  assert.equal(await page.evaluate(() => localStorage.getItem('amumu-theme')), 'system')
  await page.emulateMedia({ colorScheme: 'light' })
  await expectTheme('system', 'light')
  await page.evaluate(() => localStorage.setItem('amumu-theme', 'invalid'))
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.reload()
  await expectTheme('system', 'dark')
})

test('mobile navigation is operable by keyboard with visible focus and usable controls', async t => {
  const { page } = await open(t, 360, '/')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const visited = []
  for (let index = 0; index < 8; index++) {
    const target = await page.evaluate(() => {
      const el = document.activeElement
      const visibleFocus = el.matches('select') ? el.parentElement : el
      return { label: el.getAttribute('aria-label') || el.textContent.trim(),
        visibleFocus: parseFloat(getComputedStyle(visibleFocus).outlineWidth) >= 2, height: el.getBoundingClientRect().height }
    })
    visited.push(target.label)
    assert.ok(target.visibleFocus, target.label)
    assert.ok(target.height >= 44, target.label)
    await page.keyboard.press('Tab')
  }
  for (const name of ['首页', '博客', 'Wiki', '项目', '关于', '搜索', '外观主题']) assert.ok(visited.includes(name), name)
})

test('project not found serves the same noindex fallback with working navigation', async t => {
  const response = await fetch(base + '/projects/missing-project')
  assert.equal(response.status, 404)
  assert.match(await response.text(), /页面走丢了/)
  const { page } = await open(t, 360, '/404.html')
  assert.equal(await page.locator('meta[name=robots]').getAttribute('content'), 'noindex, follow')
  await page.getByRole('link', { name: '浏览 Wiki' }).click()
  await page.getByRole('heading', { level: 1, name: /Wiki.*知识库/ }).waitFor()
  await assertFits(page)
})

test('rendered palette, controls, search highlights and Shiki syntax meet contrast thresholds', async t => {
  const { page } = await open(t, 1440, '/')
  async function measure(selectors) {
    return page.evaluate(selectors => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      function pixel(color) {
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = color
        ctx.fillRect(0, 0, 1, 1)
        return [...ctx.getImageData(0, 0, 1, 1).data]
      }
      const luminosity = rgb => rgb.slice(0, 3).map(channel => {
        const srgb = channel / 255
        return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
      }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
      const ratio = (one, two) => (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05)
      function background(node) {
        const style = getComputedStyle(node)
        const [r, g, b, alpha] = pixel(style.backgroundColor)
        if (alpha === 255) return [r, g, b]
        const under = node.parentElement ? background(node.parentElement) : [255, 255, 255]
        return [r, g, b].map((channel, index) => (channel * alpha + under[index] * (255 - alpha)) / 255)
      }
      return selectors.map(([selector, property, minimum = 4.5]) => {
        const nodes = [...document.querySelectorAll(selector)]
        if (selector.includes('.shiki')) {
          return [selector, minimum, ...nodes.filter(node => node.textContent.trim())
            .map(node => ratio(luminosity(pixel(getComputedStyle(node).color)), luminosity(background(node))))]
        }
        const node = nodes[0]
        const color = property === 'placeholder' ? getComputedStyle(node, '::placeholder').color
          : getComputedStyle(node)[property || 'color']
        return [selector, minimum, ratio(luminosity(pixel(color)), luminosity(background(node)))]
      })
    }, selectors)
  }
  for (const theme of ['light', 'dark']) {
    await page.goto(base + '/')
    await page.getByRole('combobox', { name: '外观主题' }).selectOption(theme)
    const home = await measure([['.hero-copy h1'], ['.hero-summary'], ['.primary-btn'], ['.ghost-btn'],
      ['.featured-card.is-primary p'], ['.featured-meta span'], ['.project-status'], ['.section-link']])
    await page.goto(base + '/search?q=orbitalFixtureNeedle')
    await page.locator('.search-result mark').first().waitFor()
    const search = await measure([['input[type=search]'], ['input[type=search]', 'placeholder'],
      ['input[type=search]', 'borderTopColor', 3], ['.search-result mark'], ['.search-hit-heading']])
    await page.goto(base + '/blog?category=未分类')
    await page.locator('.filter-reset').waitFor()
    const filters = await measure([['.facet-options button[aria-pressed=true]'], ['.filter-status'], ['.filter-reset']])
    await page.locator('.site-search-link').click()
    await page.locator('dialog input').fill('Git')
    await page.locator('dialog mark').first().waitFor()
    const palette = await measure([['dialog .palette-kind'], ['dialog .palette-summary'], ['dialog mark'], ['dialog footer a']])
    await page.goto(base + '/projects/project-fixture')
    const tokenSelector = '.article-body pre.shiki .line > span'
    const reading = await measure([['.article-body p'], ['.article-body a'], ['.article-callout strong'], [tokenSelector],
      ['.video-play'], ['.video-play', 'borderTopColor', 3], ['.article-video figcaption']])
    await page.goto(base + '/wiki/cpp')
    const cpp = await measure([[tokenSelector]])
    await page.goto(base + '/wiki/gti')
    const git = await measure([[tokenSelector]])
    for (const [selector, minimum, ...ratios] of [...home, ...search, ...filters, ...palette, ...reading, ...cpp, ...git]) {
      assert.ok(ratios.length && Math.min(...ratios) >= minimum, `${theme} ${selector}: ${Math.min(...ratios)}:1`)
    }
    const regular = [...home, ...search, ...filters, ...palette, ...reading].filter(([, minimum]) => minimum === 4.5)
    const syntax = [reading.at(-1), cpp[0], git[0]].flatMap(row => row.slice(2))
    t.diagnostic(`${theme}: minimum text ratio ${Math.min(...regular.flatMap(row => row.slice(2))).toFixed(2)}:1, `
      + `syntax ${Math.min(...syntax).toFixed(2)}:1, search border ${search[2][2].toFixed(2)}:1`)
  }
})

for (const width of [360, 768, 1440]) {
  test(`${width}px · combined filters, history, collection boundaries and empty states`, async t => {
    const { page } = await open(t, width, '/blog?keep=1')
    const button = name => page.getByRole('button', { name })
    const status = page.locator('.filter-status [role=status]')
    const count = async n => {
      await page.waitForFunction(n => document.querySelector('.filter-status')?.textContent.includes(n + ' 篇'), n)
    }
    const articles = page.locator('.post-list h2 a')
    const total = await articles.count()
    await button(new RegExp('未分类 ' + (total - 1))).click()
    await count(total - 1)
    assert.ok(await articles.filter({ hasText: sampleTitle }).count())
    if (width === 360) await button(/展开标签/).click()
    await button(/^工程项目 1$/).click()
    await count(1)
    await button(/^教程&问题 1$/).click()
    await page.getByRole('heading', { name: '没有找到相关文章' }).waitFor()
    await page.reload()
    await count(0)
    await page.goBack()
    await count(1)
    await page.goForward()
    await count(0)
    await button('清除筛选').click()
    await count(total)
    assert.equal(new URL(page.url()).search, '?keep=1')
    if (width === 360) await button(/展开标签/).click()
    await button(/^Fedora 1$/).click()
    await count(1)
    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: 'Wiki' }).click()
    await page.locator('.wiki-card').first().waitFor()
    const wikiTotal = await articles.count()
    assert.match(await status.textContent(), /全部内容/)
    await button(/^算法学习 2$/).click()
    await count(2)
    if (width === 360) await button(/展开标签/).click()
    await button(/^强化学习 1$/).click()
    await count(1)
    await articles.first().click()
    await page.waitForURL('**/wiki/reinforcement-learning')
    await page.goBack()
    await count(1)
    await button(/^系统环境 1$/).click()
    await page.getByRole('heading', { name: '没有找到相关知识条目' }).waitFor()
    await button(/^全部 Wiki/).click()
    await count(wikiTotal)
    await assertFits(page)
  })

  test(`${width}px · palette shortcuts, viewport, focus, IME, ranking and shared index`, async t => {
    const { page, paths } = await open(t, width, '/')
    const trigger = page.locator('.site-search-link')
    const dialog = page.getByRole('dialog', { name: '快捷搜索' })
    const input = dialog.getByRole('combobox')
    await trigger.focus()
    for (const shortcut of ['Control+k', 'Meta+k', '/']) {
      await page.keyboard.press(shortcut)
      await input.waitFor()
      assert.ok(await input.evaluate(el => el === document.activeElement))
      await input.press('Shift+Tab')
      assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), '打开完整搜索页')
      await page.keyboard.press('Tab')
      assert.ok(await input.evaluate(el => el === document.activeElement))
      await input.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      assert.ok(await trigger.evaluate(el => el === document.activeElement))
    }
    assert.equal(paths.filter(path => path === '/search-index.json').length, 0)
    await page.getByRole('combobox', { name: '外观主题' }).selectOption('dark')
    await trigger.click()
    await input.dispatchEvent('compositionstart')
    await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    await input.dispatchEvent('keydown', { key: 'Escape', isComposing: true })
    assert.ok(await dialog.isVisible())
    await input.dispatchEvent('compositionend')
    await input.fill('Git')
    const rows = dialog.getByRole('option')
    await rows.first().waitFor()
    await input.press('ArrowUp')
    await page.waitForFunction(() => {
      const row = document.querySelector('dialog [aria-selected=true]')
      const list = row?.parentElement
      return row && row === list.lastElementChild && row.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 1
    })
    await input.press('ArrowDown')
    assert.equal(await rows.first().getAttribute('aria-selected'), 'true')
    await input.fill('不存在xxyyzz')
    await dialog.getByRole('status').filter({ hasText: '没有找到' }).waitFor()
    await input.fill('Linux')
    await input.fill('Git')
    await rows.first().waitFor()
    const titles = await rows.locator('strong').allTextContents()
    assert.deepEqual([...new Set(await rows.locator('.palette-kind').allTextContents())].sort(), ['Blog', 'Project', 'Wiki'])
    assert.ok(await dialog.locator('mark').count())
    assert.ok(await page.evaluate(() => getComputedStyle(document.documentElement).overflow === 'hidden'))
    if (width === 360) await page.setViewportSize({ width, height: 350 })
    assert.ok(await dialog.evaluate(el => {
      const box = el.getBoundingClientRect()
      const footer = el.querySelector('footer').getBoundingClientRect()
      return box.left >= 0 && box.right <= innerWidth && footer.bottom <= innerHeight
    }))
    await assertFits(page)
    await dialog.getByRole('link', { name: '查看全部搜索结果' }).click()
    await page.locator('.search-result').first().waitFor()
    assert.deepEqual(titles, (await page.locator('.search-result h2').allTextContents()).slice(0, 8))
    assert.equal(paths.filter(path => path === '/search-index.json').length, 1)
    const fullInput = page.locator('.search-page input')
    await fullInput.press('/')
    await fullInput.press('Control+k')
    assert.equal(await dialog.count(), 0)
    await trigger.click()
    await dialog.getByRole('button', { name: 'Git', exact: true }).click()
    await rows.first().waitFor()
    const title = await rows.first().locator('strong').textContent()
    await input.press('Enter')
    await page.getByRole('heading', { level: 1, name: title, exact: true }).first().waitFor()
    assert.equal(paths.filter(path => path === '/search-index.json').length, 1)
  })
}

test('palette history is bounded, case-insensitive, persistent and only records confirmations', async t => {
  const { page } = await open(t, 768, '/projects/technical-blog')
  const key = 'amumu-recent-searches'
  await page.evaluate(key => localStorage.setItem(key, '{broken'), key)
  const trigger = page.locator('.site-search-link')
  await trigger.click()
  const dialog = page.getByRole('dialog')
  const input = dialog.getByRole('combobox')
  await input.fill('unconfirmed')
  await input.press('Escape')
  await trigger.click()
  await dialog.waitFor({ state: 'visible' })
  assert.ok(!await dialog.getByText('unconfirmed').count())
  await dialog.getByRole('link', { name: '打开完整搜索页' }).click()
  const form = page.locator('.search-page-form')
  for (const term of ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', ' EIGHT ']) {
    await form.locator('input').fill(term)
    await form.getByRole('button', { name: '搜索', exact: true }).click()
    await page.waitForURL(url => url.searchParams.get('q') === term.trim())
  }
  const expected = ['EIGHT', 'nine', 'seven', 'six', 'five', 'four', 'three', 'two']
  const storedHistory = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)
  assert.deepEqual(await storedHistory(), expected)
  await page.reload()
  // The search form restores the URL query on mount after static-page hydration.
  await page.waitForFunction(term => document.querySelector('.search-page-form input')?.value === term, expected[0])
  assert.deepEqual(await storedHistory(), expected)
  await trigger.click()
  await dialog.waitFor({ state: 'visible' })
  const entries = dialog.locator('.history-item button:first-child')
  await entries.nth(expected.length - 1).waitFor({ state: 'visible' })
  assert.deepEqual(await entries.allTextContents(), expected)
  await dialog.getByRole('button', { name: '删除记录 nine' }).click()
  assert.equal(await dialog.locator('.history-item').count(), 7)
  await dialog.getByRole('button', { name: '清空记录' }).click()
  assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key), [])
})

test('palette retries a failed index, reuses an in-flight request and handles unavailable storage', async t => {
  const context = await browser.newContext({ isMobile: true, hasTouch: true, viewport: { width: 360, height: 720 } })
  t.after(() => context.close())
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage disabled') } }))
  let attempts = 0
  let release
  const delayed = new Promise(resolve => { release = resolve })
  await page.route('**/search-index.json', async route => {
    if (++attempts === 1) return route.fulfill({ status: 404, body: '' })
    await delayed
    return route.continue()
  })
  await page.goto(base + '/projects')
  await page.waitForLoadState('networkidle')
  await page.locator('.site-search-link').tap()
  const dialog = page.getByRole('dialog')
  const input = dialog.getByRole('combobox')
  await input.fill('Git')
  await dialog.getByRole('alert').waitFor()
  await dialog.getByRole('button', { name: '重新加载' }).tap()
  await input.fill('orbitalFixtureNeedle')
  await dialog.getByRole('link', { name: '查看全部搜索结果' }).tap()
  await page.waitForURL(url => url.searchParams.get('q') === 'orbitalFixtureNeedle')
  release()
  await page.locator('.search-result').filter({ hasText: '项目渲染验收样例' }).waitFor()
  await page.locator('.site-search-link').tap()
  await dialog.getByRole('button', { name: 'orbitalFixtureNeedle', exact: true }).tap()
  await dialog.getByRole('option').filter({ hasText: 'Project' }).first().tap()
  await page.waitForURL('**/projects/project-fixture')
  assert.equal(attempts, 2)
  assert.deepEqual(errors, [])
})

test('shortcuts respect editors, composition and other dialogs, and browser back dismisses the palette', async t => {
  const { page } = await open(t, 768, '/wiki')
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '关于' }).click()
  await page.waitForURL('**/about')
  await page.evaluate(() => {
    const editor = document.createElement('div')
    editor.contentEditable = 'true'
    const area = document.createElement('textarea')
    const modal = document.createElement('dialog')
    document.body.append(editor, area, modal)
  })
  for (const selector of ['[contenteditable=true]', 'textarea']) {
    const field = page.locator(selector)
    await field.press('/')
    assert.equal(await field.evaluate(el => el.value ?? el.textContent), '/')
    await field.press('Meta+k')
    assert.equal(await page.getByRole('dialog', { name: '快捷搜索' }).count(), 0)
  }
  await page.evaluate(() => document.querySelector('dialog').showModal())
  await page.keyboard.press('Control+k')
  assert.equal(await page.getByRole('dialog', { name: '快捷搜索' }).count(), 0)
  await page.evaluate(() => document.querySelector('dialog').close())
  await page.locator('.site-search-link').focus()
  await page.locator('.site-search-link').dispatchEvent('keydown', { key: '/', isComposing: true })
  assert.equal(await page.getByRole('dialog', { name: '快捷搜索' }).count(), 0)
  await page.keyboard.press('/')
  const panel = page.getByRole('dialog', { name: '快捷搜索' })
  await panel.waitFor()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.imeSetComposition', { text: '指针', selectionStart: 2, selectionEnd: 2 })
  await panel.getByRole('combobox').dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await cdp.send('Input.insertText', { text: '指针' })
  await panel.getByRole('option').first().waitFor()
  assert.equal(await panel.getByRole('combobox').inputValue(), '指针')
  await page.goBack()
  await page.waitForURL('**/wiki')
  await panel.waitFor({ state: 'hidden' })
  assert.ok(await page.evaluate(() => getComputedStyle(document.documentElement).overflow !== 'hidden'))
})

const experiencePath = '/wiki/reading-experience-fixture'
const originalFence = 'import torch\n\n\tvalue = 3\nprint(value)\n\n'

function experience(t, width, hash = '') {
  return open(t, width, experiencePath + hash, async page => {
    await page.route('https://fixture-images.example.test/sample.webp', route => route.fulfill({
      path: join(root, 'public/images/avatar.webp'), contentType: 'image/webp'
    }))
  })
}

for (const width of [360, 768, 1440]) {
  test(width + 'px · fences label languages and support highlighting, folding and exact copying without a modal', async t => {
    const { page, paths } = await experience(t, width)
    const highlighted = page.locator('.code-block-shell').filter({ hasText: 'very-long-training-pipeline' })
    assert.equal(await highlighted.locator('.code-language').textContent(), 'Python')
    const lines = highlighted.locator('.line')
    assert.equal(await lines.count(), 5)
    assert.deepEqual(await highlighted.locator('.line.highlight').evaluateAll(rows => rows.map(row => [...row.parentElement.children].indexOf(row) + 1)), [1, 3, 4])
    assert.ok(await highlighted.locator('pre').evaluate(el => el.classList.contains('code-numbered') && getComputedStyle(el).getPropertyValue('--code-start').trim() === '40'))
    assert.ok(await lines.nth(1).evaluate(el => el.getBoundingClientRect().height > 10))
    const plain = page.locator('pre').filter({ hasText: 'plain text' })
    assert.equal(await page.locator('.code-block-shell').filter({ has: plain }).locator('.code-language').textContent(), '文本')
    assert.equal(await plain.locator('.line').count(), 2)
    assert.ok(!(await plain.getAttribute('class')).includes('code-numbered'))
    assert.equal(await page.locator('pre.language-unrecognized-fixture-lang .line').count(), 3)
    assert.deepEqual(await page.locator('pre.language-diff .diff-added, pre.language-diff .diff-removed').allTextContents(), ['-旧值\n', '+新值\n'])
    assert.equal(await page.locator('pre:not(.language-diff) :is(.diff-added, .diff-removed)').count(), 0)

    const collapsed = page.locator('.code-block-shell').filter({ has: page.getByText('long.txt', { exact: true }) })
    const fold = collapsed.getByRole('button', { name: /展开全部|折叠代码/ })
    assert.equal(await collapsed.locator('.line:visible').count(), 20)
    assert.ok(await collapsed.locator('pre').evaluate(el => el.scrollWidth > el.clientWidth))
    const full = (await readFile(join(root, 'tests/fixtures/reading-experience.md'), 'utf8')).replace(/\r\n/g, '\n')
      .split('\x60\x60\x60text [long.txt]\n')[1].split('\x60\x60\x60')[0]
    const copied = () => page.evaluate(() => navigator.clipboard.readText().then(text => text.replace(/\r\n/g, '\n')))
    await collapsed.getByRole('button', { name: '复制当前代码块' }).click()
    assert.equal(await copied(), full)
    await fold.click()
    assert.equal(await collapsed.locator('.line:visible').count(), 35)
    await fold.click()
    assert.equal(await collapsed.locator('.line:visible').count(), 20)
    assert.equal(await page.locator('.code-block-shell').filter({ hasText: 'always-open.txt' }).locator('.line:visible').count(), 31)

    assert.ok(!paths.some(path => viewerChunks.has(basename(path))))
    assert.equal(await page.locator('.code-toolbar [aria-haspopup="dialog"]').count(), 0)
    await highlighted.getByRole('button', { name: '复制当前代码块' }).press('Enter')
    assert.equal(await copied(), originalFence)
    await highlighted.getByRole('status').filter({ hasText: '已复制' }).waitFor()
    assert.equal(await page.getByRole('dialog').count(), 0)
    await page.getByRole('combobox', { name: '外观主题' }).selectOption('dark')
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
    await assertFits(page)
  })

  test(width + 'px · image fallbacks, media gestures, focus restoration and Mermaid export reuse', async t => {
    const { page, paths } = await experience(t, width)
    const trigger = page.getByRole('button', { name: '放大图片：普通本地图' })
    const inline = page.locator('.article-body').getByRole('img', { name: '普通本地图' })
    await inline.scrollIntoViewIfNeeded()
    assert.equal(await inline.getAttribute('title'), '原始图片标题')
    assert.equal(await inline.getAttribute('loading'), 'lazy')
    await inline.evaluate(img => img.decode())
    await trigger.scrollIntoViewIfNeeded()
    await trigger.focus()
    const scroll = await page.evaluate(() => scrollY)
    const initialImageRequests = paths.filter(path => path === '/images/avatar.webp').length
    await trigger.press('Enter')
    const dialog = page.getByRole('dialog')
    const image = dialog.locator('img')
    await image.evaluate(img => img.decode())
    assert.ok(await page.evaluate(() => getComputedStyle(document.documentElement).overflow === 'hidden'))
    await page.keyboard.press('Control+k')
    assert.equal(await page.getByRole('dialog').count(), 1)
    assert.ok(paths.some(path => viewerChunks.has(basename(path))))
    assert.equal(await image.getAttribute('src'), await inline.evaluate(img => img.currentSrc))
    assert.equal(paths.filter(path => path === '/images/avatar.webp').length, initialImageRequests)
    const stage = dialog.locator('.media-stage')
    const ratio = dialog.locator('output')
    await dialog.getByRole('button', { name: '原始比例' }).click()
    assert.equal(await ratio.textContent(), '100%')
    await stage.dispatchEvent('wheel', { deltaY: -480, clientX: width / 2, clientY: 400 })
    assert.ok(parseInt(await ratio.textContent()) > 100)
    for (let i = 0; i < 10; i++) await stage.dispatchEvent('wheel', { deltaY: -400, clientX: width / 2, clientY: 400 })
    assert.equal(await ratio.textContent(), '500%')
    const before = await image.getAttribute('style')
    const rect = await stage.boundingBox()
    const x = rect.x + rect.width / 2
    const y = rect.y + rect.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 75, y + 55)
    await page.mouse.up()
    assert.notEqual(await image.getAttribute('style'), before)
    await dialog.getByRole('button', { name: '适应窗口' }).click()
    assert.ok(parseInt(await ratio.textContent()) <= 100)
    assert.equal(await dialog.getByRole('link', { name: '打开原图' }).getAttribute('href'), base + '/images/avatar.webp')
    await stage.focus()
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), '关闭查看器')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await trigger.evaluate(el => el === document.activeElement))
    assert.ok(await page.evaluate(() => getComputedStyle(document.documentElement).overflow !== 'hidden'))
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - scroll) < 3)
    await page.getByRole('img', { name: '无图示例' }).scrollIntoViewIfNeeded()
    await page.getByRole('status').filter({ hasText: '无图示例' }).waitFor()
    assert.equal(await page.getByRole('button', { name: '放大图片：无图示例' }).count(), 0)
    const linked = page.getByRole('link', { name: '链接图片' })
    assert.equal(await linked.locator('button').count(), 0)
    assert.equal(await linked.getAttribute('href'), '/about')
    await page.getByRole('button', { name: '放大图片：远程示例' }).click()
    assert.equal(await dialog.getByRole('link', { name: '打开原图' }).getAttribute('href'), 'https://fixture-images.example.test/sample.webp')
    await page.keyboard.press('Escape')
    const diagram = page.locator('.article-diagram').filter({ hasText: '安全流程' })
    await diagram.scrollIntoViewIfNeeded()
    const drawing = diagram.locator('img')
    await drawing.evaluate(img => img.decode())
    const blob = await drawing.getAttribute('src')
    await diagram.getByRole('button', { name: '查看图表' }).click()
    assert.equal(await dialog.locator('img').getAttribute('src'), blob)
    const svgLink = dialog.getByRole('link', { name: '导出 SVG' })
    assert.equal(await svgLink.getAttribute('href'), blob)
    assert.equal(await svgLink.getAttribute('download'), 'mermaid-安全流程.svg')
    const exported = await svgLink.evaluate(async link => {
      const text = await (await fetch(link.href)).text()
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
      return { root: doc.documentElement.localName, width: doc.documentElement.getAttribute('width'),
        viewBox: doc.documentElement.getAttribute('viewBox'), scripts: doc.querySelectorAll('script, foreignObject, [onload]').length,
        styles: doc.querySelector('style')?.textContent }
    })
    assert.equal(exported.root, 'svg')
    assert.ok(parseFloat(exported.width) > 0 && exported.viewBox)
    assert.equal(exported.scripts, 0)
    assert.match(exported.styles, /stroke|fill/)
    await dialog.getByRole('button', { name: '查看源码' }).click()
    await dialog.getByRole('button', { name: '复制 Mermaid 源码' }).click()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText().then(text => text.replace(/\r\n/g, '\n'))),
      'flowchart LR\n  A[输入] --> B[输出]\n')
    await page.evaluate(() => {
      const revoke = URL.revokeObjectURL
      window.revokedReaderUrls = []
      URL.revokeObjectURL = url => { window.revokedReaderUrls.push(url); revoke(url) }
      document.querySelector('.site-nav-link[href="/about"]').click()
    })
    await page.waitForURL('**/about')
    await dialog.waitFor({ state: 'hidden' })
    await page.waitForFunction(() => getComputedStyle(document.documentElement).overflow !== 'hidden')
    await page.waitForFunction(url => window.revokedReaderUrls.includes(url), blob)
    await assertFits(page)
  })

  test(width + 'px · MDC, KaTeX, footnotes and hidden section links', async t => {
    const { page } = await experience(t, width)
    const body = page.locator('.article-body')
    const callouts = body.getByRole('note')
    assert.equal(await callouts.count(), 5)
    assert.equal(await body.getByRole('note', { name: '请先确认' }).getAttribute('data-kind'), 'danger')
    assert.equal(await body.getByRole('note', { name: '说明' }).getAttribute('data-kind'), 'note')
    assert.equal(await body.locator('.article-steps > li').count(), 2)
    assert.equal(await body.locator('.article-steps .katex').count(), 1)
    assert.equal(await body.locator('.article-steps .code-block-shell').count(), 1)
    assert.ok(await body.getByRole('img', { name: '步骤图片' }).count())
    assert.equal(await page.locator('.article-toc-link').filter({ hasText: '准备环境' }).count(), 0)
    assert.equal(await body.locator('.article-file-tree [data-file-kind="folder"]').count(), 2)
    assert.match(await body.locator('.article-file-tree').textContent(), /<特殊 & 名称>\.ts/)
    assert.match(await body.locator('.article-figure').first().locator('figcaption').textContent(), /图 1 手动独立题注/)
    assert.equal(await body.getByRole('link', { name: '示例来源' }).getAttribute('href'), 'https://example.com/reference')
    assert.equal(await body.getByRole('link', { name: '危险链接文字' }).count(), 0)

    const details = body.locator('.article-details').filter({ has: page.locator('summary', { hasText: '外层推导' }) }).first()
    assert.ok(!await details.evaluate(el => el.open))
    assert.ok(await body.locator('details').filter({ has: page.locator('summary', { hasText: '默认展开' }) }).evaluate(el => el.open))
    assert.ok(!await body.getByRole('heading', { name: '隐藏推导章节' }).isVisible())
    const codeTabs = body.getByRole('tablist', { name: '代码语言' })
    await codeTabs.getByRole('tab', { name: '训练脚本' }).press('End')
    assert.equal(await codeTabs.getByRole('tab', { name: '配置文件' }).getAttribute('aria-selected'), 'true')
    const groups = body.getByRole('tablist', { name: '内容选项卡' })
    assert.equal(await groups.count(), 2)
    const ids = await body.locator('[role=tab], [role=tabpanel]').evaluateAll(el => el.map(item => item.id))
    assert.equal(new Set(ids).size, ids.length)
    await groups.first().getByRole('tab', { name: 'Linux' }).press('ArrowRight')
    assert.equal(await groups.first().getByRole('tab', { name: 'Windows' }).getAttribute('aria-selected'), 'true')
    assert.equal(await groups.last().getByRole('tab', { name: 'first' }).getAttribute('aria-selected'), 'true')
    await groups.first().getByRole('tab', { name: 'Windows' }).press('Home')
    assert.ok(!await body.getByRole('heading', { name: 'Windows 隐藏小节' }).isVisible())

    await body.getByRole('link', { name: '代码章节链接' }).press('Enter')
    await atAnchor(page, '#代码与差异')
    await atFocusedHash(page, '#代码与差异')
    await body.getByRole('link', { name: '独立的公式引用' }).click()
    await atAnchor(page, '#eq-energy')
    await atFocusedHash(page, '#eq-energy')
    assert.equal(await body.locator('#eq-energy .katex-display').count(), 1)
    assert.equal(await body.locator('#eq-energy a').textContent(), '(1)')
    const allReferences = body.locator('[data-footnote-ref]')
    const noteHash = await allReferences.first().getAttribute('href')
    const references = body.locator(`[data-footnote-ref][href="${noteHash}"]`)
    assert.equal(await references.count(), 2)
    const referenceIds = await allReferences.evaluateAll(nodes => nodes.map(node => node.id))
    assert.equal(new Set(referenceIds).size, 3)
    const backlinks = body.locator(noteHash).locator('[data-footnote-backref]')
    assert.deepEqual(await backlinks.evaluateAll(nodes => nodes.map(node => node.hash)), referenceIds.slice(0, 2).map(id => '#' + id))
    await references.last().click()
    await atFocusedHash(page, noteHash)
    assert.ok(await page.evaluate(() => document.activeElement.closest('.footnotes') !== null))
    await backlinks.last().click()
    await atFocusedHash(page, '#' + referenceIds[1])
    assert.ok(await references.last().evaluate(el => el === document.activeElement))
    await page.goBack()
    await atFocusedHash(page, noteHash)
    await page.goForward()
    await atFocusedHash(page, '#' + referenceIds[1])
    await page.reload()
    await atFocusedHash(page, '#' + referenceIds[1])
    await references.first().press('Enter')
    await atFocusedHash(page, noteHash)
    await backlinks.first().press('Enter')
    await atFocusedHash(page, '#' + referenceIds[0])
    const single = allReferences.last()
    const singleHash = await single.getAttribute('href')
    assert.notEqual(singleHash, noteHash)
    await single.press('Enter')
    await atFocusedHash(page, singleHash)
    await body.locator(singleHash).locator('[data-footnote-backref]').press('Enter')
    await atFocusedHash(page, '#' + referenceIds[2])
    await body.getByRole('button', { name: '复制引用' }).click()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'Vaswani et al. Attention Is All You Need. NeurIPS, 2017.')
    await body.getByText('BibTeX', { exact: true }).click()
    await body.getByRole('button', { name: '复制 BibTeX' }).click()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText().then(text => text.replace(/\r\n/g, '\n'))),
      '@article{vaswani2017,\n  title={Attention Is All You Need},\n  year={2017}\n}\n')

    await page.getByRole('combobox', { name: '外观主题' }).selectOption('dark')
    await assertFits(page)
  })
}

test('hidden search sections and direct hash reveal nested details and independent panels', async t => {
  const { page } = await experience(t, 1440, '#隐藏推导章节')
  const details = page.locator('.article-body details').filter({ has: page.locator('summary', { hasText: /推导/ }) })
  await atAnchor(page, '#隐藏推导章节')
  assert.deepEqual(await details.evaluateAll(items => items.map(item => item.open)), [true, true])
  const nestedLink = page.locator('.article-toc-link[href="#隐藏推导章节"]')
  for (const container of [details.last(), details.first()]) {
    await nestedLink.and(page.locator('[aria-current="location"].is-active')).waitFor()
    await container.locator(':scope > summary').click()
    await page.locator('[id="隐藏推导章节"]').waitFor({ state: 'hidden' })
    await nestedLink.and(page.locator(':not(.is-active):not([aria-current])')).waitFor()
    await nestedLink.click()
    await atAnchor(page, '#隐藏推导章节')
    assert.deepEqual(await details.evaluateAll(items => items.map(item => item.open)), [true, true])
  }
  const index = await (await fetch(base + '/search-index.json')).json()
  const document = index.find(item => item.path === experiencePath)
  const needle = token => document.sections.find(section => section.content.includes(token))
  assert.equal(needle('nestedDisclosureNeedle').anchor, '隐藏推导章节')
  assert.match(needle('panelBodyOnlyNeedle').anchor, /^reading-section-\d+-2$/)
  assert.match(needle('fixtureHiddenCode').anchor, /^reading-section-\d+-2$/)
  assert.ok(needle('Attention Is All You Need'))
  assert.ok(document.sections.every(section => !/复制当前代码块|展开全部|复制 BibTeX|关闭查看器/.test(section.content)))

  await page.locator('.site-search-link').click()
  const paletteInput = page.getByRole('dialog', { name: '快捷搜索' }).getByRole('combobox')
  await paletteInput.fill('hiddenWindowsNeedle')
  await page.getByRole('option').filter({ hasText: '技术阅读增强验收' }).waitFor()
  await paletteInput.press('Enter')
  await atAnchor(page, '#windows-隐藏小节')
  assert.equal(await page.getByRole('tab', { name: 'Windows' }).getAttribute('aria-selected'), 'true')

  await page.goto(base + '/search?q=hiddenWindowsNeedle')
  const result = page.getByRole('link', { name: 'Windows 隐藏小节' })
  await result.click()
  await atAnchor(page, '#windows-隐藏小节')
  assert.equal(await page.getByRole('tab', { name: 'Windows' }).getAttribute('aria-selected'), 'true')
  const tocLink = page.locator('.article-toc-link').filter({ hasText: 'Windows 隐藏小节' })
  const linux = page.getByRole('tab', { name: 'Linux' })
  const windows = page.getByRole('tab', { name: 'Windows' })
  await tocLink.and(page.locator('[aria-current="location"].is-active')).waitFor()
  await linux.click()
  await page.locator('[id="windows-隐藏小节"]').waitFor({ state: 'hidden' })
  await tocLink.and(page.locator(':not(.is-active):not([aria-current])')).waitFor()
  assert.ok(!await tocLink.evaluate(el => el.classList.contains('is-active')))
  await linux.press('End')
  await windows.press('Home')
  assert.equal(await linux.getAttribute('aria-selected'), 'true')
  assert.equal(await page.getByRole('tab', { name: 'first', exact: true }).getAttribute('aria-selected'), 'true')
  await tocLink.click()
  await atAnchor(page, '#windows-隐藏小节')
  assert.equal(await page.getByRole('tab', { name: 'Windows' }).getAttribute('aria-selected'), 'true')
  await nestedLink.click()
  await atAnchor(page, '#隐藏推导章节')
  await linux.click()
  await page.goBack()
  await atAnchor(page, '#windows-隐藏小节')
  assert.equal(await windows.getAttribute('aria-selected'), 'true')
  await page.goForward()
  await atAnchor(page, '#隐藏推导章节')
  await page.goto(base + experiencePath + '#' + needle('panelBodyOnlyNeedle').anchor)
  await page.getByText('无标题面板词 panelBodyOnlyNeedle。').waitFor()
})

test('media touch gestures in an emulated Chromium touch context', async t => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 820 } })
  t.after(() => context.close())
  const page = await context.newPage()
  const session = await context.newCDPSession(page)
  await page.goto(base + '/wiki/cpp')
  const trigger = page.locator('.article-image-open').first()
  await trigger.tap()
  const dialog = page.getByRole('dialog')
  const stage = dialog.locator('.media-stage')
  await dialog.locator('img').evaluate(img => img.decode())
  const bounds = await stage.boundingBox()
  const y = Math.round(bounds.y + bounds.height / 2)
  const x = 180
  const touch = (type, points) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map(([id, dx, dy]) => ({ id, x: x + dx, y: y + dy }))
  })
  const zoom = dialog.locator('output')
  const before = parseInt(await zoom.textContent())
  await touch('touchStart', [[1, -30, 0], [2, 30, 0]])
  await touch('touchMove', [[1, -120, 0], [2, 120, 0]])
  await touch('touchEnd', [])
  assert.ok(parseInt(await zoom.textContent()) > before)
  await dialog.getByRole('button', { name: '原始比例' }).tap()
  const transform = await dialog.locator('img').getAttribute('style')
  await touch('touchStart', [[1, 0, 0]])
  await touch('touchMove', [[1, 70, -40]])
  await touch('touchEnd', [])
  assert.notEqual(await dialog.locator('img').getAttribute('style'), transform)
})

test('SVG sanitizer strips active markup and external resources while retaining local geometry', async () => {
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    const implementation = stripTypeScriptTypes(await readFile(join(root, 'app/utils/diagramSvg.ts'), 'utf8'))
    const result = await page.evaluate(async implementation => {
      const sanitizer = await import('data:text/javascript;base64,' + btoa(String.fromCharCode(...new TextEncoder().encode(implementation))))
      return sanitizer.prepareDiagramSvg(
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 80 40" width="100%" onclick="ignored()">' +
        '<script/><foreignObject/><style>@import url(https://example.test/sample.css);</style>' +
        '<style>@keyframes safe{from{opacity:0}to{opacity:1}}.keep{fill:url(#ok);cursor:url(https://example.test/cursor.svg), auto}</style>' +
        '<image href="https://example.test/image.svg"/>' +
        '<linearGradient id="ok"/><rect width="30" height="20" fill="url(#ok)" filter="url(https://example.test/f.svg#x)"/>' +
        '<use xlink:href="#ok"/><a href="https://example.test/"><text>safe label</text></a></svg>'
      ).svg
    }, implementation)
    assert.match(result, /viewBox="0 0 80 40" width="80" height="40"/)
    assert.match(result, /fill="url\(#ok\)"/)
    assert.match(result, /\.keep\{fill:url\(["']?#ok["']?\)/)
    assert.match(result, /xlink:href="#ok"/)
    assert.ok(!/<script|<foreignObject|<image|onclick|@import|example\.test/.test(result))
  } finally {
    await context.close()
  }
})

test('static HTML renders full code, all tabs and native controls without JavaScript', async t => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 360, height: 820 } })
  t.after(() => context.close())
  const page = await context.newPage()
  await page.route('https://fixture-images.example.test/sample.webp', route => route.fulfill({
    path: join(root, 'public/images/avatar.webp'), contentType: 'image/webp'
  }))
  await page.goto(base + experiencePath)
  const code = page.locator('.code-block-shell').filter({ has: page.getByText('long.txt', { exact: true }) })
  assert.equal(await code.locator('.line:visible').count(), 35)
  assert.equal(await page.locator('.code-tab-list:visible').count(), 0)
  assert.ok(await page.getByText('无标题面板词 panelBodyOnlyNeedle。').isVisible())
  await page.getByText('外层推导', { exact: true }).click()
  await page.getByText('内层推导', { exact: true }).click()
  assert.ok(await page.getByRole('heading', { name: '隐藏推导章节' }).isVisible())
  assert.ok(await page.locator('.article-diagram pre').first().isVisible())
  assert.ok(await page.getByRole('link', { name: '链接图片' }).isVisible())
  await assertFits(page)
})

test('Wiki facets and long entry titles fit the desktop and narrow reading layouts', async t => {
  const { page } = await open(t, 1440, '/wiki')
  const facets = page.locator('.wiki-page .content-filters')
  const list = page.locator('.wiki-page .post-list')
  const rail = await facets.boundingBox()
  const entries = await list.boundingBox()
  assert.ok(rail.x + rail.width <= entries.x)
  const title = list.locator('.post-card-title a').first()
  assert.equal(await page.locator('.wiki-card').filter({ hasText: '导航样例' }).count(), 0)
  assert.equal(await page.locator('.wiki-card').filter({ hasText: '阅读组件验收' }).count(), 1)
  await title.evaluate(link => { link.textContent = '长标题' + 'ResearchSimulation'.repeat(16) })
  for (const width of [1024, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 820 })
    await assertFits(page)
    if (width < 1024) {
      const filters = await facets.boundingBox()
      const results = await list.boundingBox()
      assert.ok(filters.y + filters.height <= results.y + 1)
    }
    assert.ok(await title.evaluate(link => link.getBoundingClientRect().right <= innerWidth))
  }
})

const videoPath = '/wiki/video-fixture'
const platformUrls = [
  'https://player.bilibili.com/player.html?bvid=BV1B7411m7LV&autoplay=0',
  'https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?playsinline=1&autoplay=0'
]
const videoRequests = paths => paths.filter(path => /\.(?:mp4|webm|vtt)$/.test(path) || /^\/(?:player\.html|embed\/)/.test(path))

async function openVideo(t, width) {
  return open(t, width, videoPath, async page => {
    await page.route('https://captions.example.test/en.vtt', route => route.fulfill({
      contentType: 'text/vtt', body: englishVtt, headers: { 'Access-Control-Allow-Origin': '*' }
    }))
    await page.route(platformUrls[0], route => route.fulfill({ contentType: 'text/html', body: '<h1>Local player substitute</h1>' }))
    await page.route(platformUrls[1], route => route.fulfill({ contentType: 'text/html', body: '<h1>Playback unavailable (simulated)</h1>' }))
    await page.addInitScript(() => {
      window.videoTiming = {}
      window.videoLayoutShifts = []
      new PerformanceObserver(list => {
        window.videoLayoutShifts.push(...list.getEntries().filter(entry => !entry.hadRecentInput).map(entry => entry.value))
      }).observe({ type: 'layout-shift', buffered: true })
      document.addEventListener('click', event => {
        const figure = event.target.closest('.video-play')?.closest('.article-video')
        if (figure) window.videoTiming[figure.getAttribute('aria-labelledby')] = performance.now()
      }, true)
      document.addEventListener('playing', event => {
        const id = event.target.closest('.article-video')?.getAttribute('aria-labelledby')
        if (id && typeof window.videoTiming[id] === 'number') {
          window.videoTiming[id] = { startupMs: performance.now() - window.videoTiming[id] }
        }
      }, true)
    })
  })
}

for (const width of [360, 768, 1440]) {
  test(width + 'px · native video mounts on demand with cover, caption, ratio, playback and WebVTT', async t => {
    const { page, paths } = await openVideo(t, width)
    const figures = page.locator('.article-video')
    assert.equal(await figures.count(), 8)
    const horizontal = page.getByRole('figure', { name: 'MP4 实验录屏' })
    const vertical = page.getByRole('figure', { name: '竖版 WebM' })
    const start = horizontal.getByRole('button', { name: '播放：MP4 实验录屏' })
    await start.scrollIntoViewIfNeeded()
    await horizontal.locator('img').evaluate(img => img.decode())
    assert.equal(await horizontal.locator('img').getAttribute('loading'), 'lazy')
    assert.match(await horizontal.locator('figcaption').innerText(), /视频 1.*MP4 实验录屏/s)
    assert.equal(await horizontal.getByRole('link', { name: '实验来源' }).getAttribute('rel'), 'noopener noreferrer')
    assert.equal(await page.locator('.article-video video, iframe').count(), 0)
    assert.equal(await vertical.locator('img').count(), 0)
    assert.deepEqual(videoRequests(paths), [])
    assert.ok(paths.some(path => videoChunks.has(basename(path))))
    const box = await horizontal.locator('.video-stage').boundingBox()
    assert.ok(Math.abs(box.width / box.height - 16 / 9) < 0.02)
    const buttonBox = await start.boundingBox()
    assert.ok(buttonBox.y > box.y + box.height / 2, 'keep the center of the poster visible')
    await assertFits(page)
    const initial = await page.evaluate(() => {
      const resources = performance.getEntriesByType('resource')
      const size = pattern => resources.filter(item => pattern.test(new URL(item.name).pathname))
        .reduce((total, item) => total + item.transferSize, 0)
      return {
        requests: resources.length + 1,
        bytes: performance.getEntriesByType('navigation')[0].transferSize + size(/./),
        jsBytes: size(/\.js$/), cssBytes: size(/\.css$/),
        initialShiftSum: window.videoLayoutShifts.reduce((a, b) => a + b, 0)
      }
    })

    await start.press('Enter')
    const mp4 = horizontal.getByLabel('MP4 实验录屏', { exact: true })
    await page.waitForFunction(() => {
      const video = document.querySelector('.article-video video')
      return video?.readyState >= 2 && !video.paused && document.activeElement === video
    })
    assert.ok(videoRequests(paths).includes('/video-fixture/sample.mp4'))
    if (width === 1440) {
      const partial = await fetch(base + '/video-fixture/sample.mp4', { headers: { Range: 'bytes=0-127' } })
      assert.equal(partial.status, 206)
      assert.match(partial.headers.get('content-type'), /^video\/mp4/)
      assert.equal((await partial.arrayBuffer()).byteLength, 128)
    }
    assert.equal(await mp4.getAttribute('playsinline'), '')
    assert.equal(await mp4.getAttribute('autoplay'), null)
    assert.equal(await mp4.getAttribute('loop'), null)
    assert.equal(await mp4.getAttribute('crossorigin'), 'anonymous')
    assert.equal(await mp4.locator('track').count(), 3)
    assert.equal(await mp4.locator('track[default]').getAttribute('srclang'), 'zh-CN')
    await mp4.evaluate(video => {
      video.pause()
      video.currentTime = 2
      video.playbackRate = 1.25
      video.volume = 0.25
      video.muted = true
      for (const track of video.querySelectorAll('track')) track.track.mode = 'hidden'
    })
    await page.waitForFunction(() => Array.from(document.querySelectorAll('video track'), el => el.readyState).join() === '2,2,3')
    assert.deepEqual(await mp4.evaluate(video => [video.paused, video.currentTime, video.playbackRate, video.volume, video.muted]),
      [true, 2, 1.25, 0.25, true])
    assert.deepEqual(await mp4.locator('track').evaluateAll(tracks => tracks.map(el => el.track.cues?.[0]?.text || '')),
      ['实验字幕', 'Demo caption', ''])
    await horizontal.getByRole('status').filter({ hasText: '部分字幕无法加载' }).waitFor()
    if (width === 1440) {
      await mp4.evaluate(video => video.requestFullscreen())
      assert.ok(await mp4.evaluate(video => document.fullscreenElement === video))
      await page.evaluate(() => document.exitFullscreen())
    }
    assert.equal((await horizontal.locator('.video-stage').boundingBox()).height, box.height)
    await mp4.evaluate(video => { video.currentTime = 0; return video.play() })
    await vertical.getByRole('button', { name: '播放：竖版 WebM' }).click()
    const webm = vertical.locator('video')
    await page.waitForFunction(() => {
      const videos = [...document.querySelectorAll('.article-video video')]
      return videos.length === 2 && videos[0].paused && !videos[1].paused && videos[1].readyState >= 2
    })
    assert.equal(await webm.getAttribute('crossorigin'), null)
    assert.equal(await webm.locator('track').count(), 0)
    assert.ok(videoRequests(paths).includes('/video-fixture/sample.webm'))
    assert.ok((await vertical.locator('.video-stage').boundingBox()).height <= 513)
    await vertical.getByRole('button', { name: '返回封面' }).click()
    await webm.waitFor({ state: 'detached' })
    await page.getByRole('combobox', { name: '外观主题' }).selectOption('dark')
    await assertFits(page)
    if (width === 360) {
      await page.setViewportSize({ width: 820, height: 360 })
      await assertFits(page)
    }
    const timings = await page.evaluate(() => Object.values(window.videoTiming))
    assert.equal(timings.filter(item => item.startupMs > 0).length, 2)
    t.diagnostic(JSON.stringify({ width, initial, beforePlaybackMediaRequests: 0, afterPlayback: videoRequests(paths), timings }))
  })
}

test('MDC video coexists with reader content and is lazy on Blog, Wiki and Projects', async t => {
  const { page, paths } = await open(t, 1440, '/')
  assert.ok(!paths.some(path => videoChunks.has(basename(path))))
  assert.deepEqual(videoRequests(paths), [])
  await page.goto(base + '/wiki/cpp')
  await page.waitForLoadState('networkidle')
  assert.ok(!paths.some(path => videoChunks.has(basename(path))))
  assert.deepEqual(videoRequests(paths), [])
  for (const path of ['/blog/' + sampleSlug, '/projects/project-fixture', videoPath]) {
    await page.goto(base + path)
    await page.getByRole('figure', { name: 'MP4 实验录屏' }).waitFor()
    assert.equal(await page.locator('.article-video video, iframe').count(), 0)
  }
  await page.locator('.article-diagram').scrollIntoViewIfNeeded()
  await page.locator('.article-diagram img').waitFor()
  assert.ok(await page.getByRole('img', { name: '普通配图' }).count())
  assert.ok(await page.locator('.article-body .katex').count())
  assert.ok(await page.locator('.article-body pre').count())
  assert.equal(await page.locator('.article-toc a').filter({ hasText: 'MP4 实验录屏' }).count(), 0)
  assert.deepEqual(videoRequests(paths), [])
  const context = await browser.newContext({ javaScriptEnabled: false })
  t.after(() => context.close())
  const staticPage = await context.newPage()
  await staticPage.goto(base + videoPath)
  const cover = staticPage.getByRole('figure', { name: 'MP4 实验录屏' })
  await cover.getByRole('link', { name: '打开原始视频' }).waitFor()
  assert.ok(!await cover.locator('.video-play').isVisible())
  assert.equal(await staticPage.locator('.article-video video, iframe').count(), 0)
})

test('hidden video sections reveal from search or hash and release players on close and navigation', async t => {
  const { page } = await openVideo(t, 1440)
  const documents = await (await fetch(base + '/search-index.json')).json()
  const doc = documents.find(item => item.path === videoPath)
  const detailsSection = doc.sections.find(section => section.content.includes('detailVideoSearchNeedle'))
  const panelSection = doc.sections.find(section => section.content.includes('tabVideoSearchNeedle'))
  assert.ok(doc.sections.some(section => section.content.includes('可搜索的编号演示')))
  assert.ok(doc.sections.some(section => section.content.includes('实验来源')))
  assert.ok(doc.sections.every(section => !/sample\.mp4|正在加载视频|重试播放/.test(section.content)))
  await page.goto(base + videoPath + '#' + detailsSection.anchor)
  await atAnchor(page, '#' + detailsSection.anchor)
  const detail = page.getByRole('figure', { name: 'Detail 视频' })
  await detail.getByRole('button', { name: '播放：Detail 视频' }).click()
  await page.waitForFunction(() => document.querySelector('.article-details video')?.paused === false)
  await page.locator('summary').filter({ hasText: '折叠实验' }).click()
  await detail.locator('video').waitFor({ state: 'detached' })
  await page.locator('summary').filter({ hasText: '折叠实验' }).click()
  assert.equal(await detail.locator('video').count(), 0)
  await page.goto(base + '/search?q=tabVideoSearchNeedle')
  await page.locator('.search-hit-heading').filter({ hasText: 'experiment' }).click()
  await atAnchor(page, '#' + panelSection.anchor)
  const panel = page.getByRole('tabpanel', { name: 'experiment' })
  await panel.getByRole('button', { name: '播放：Tab 实验视频' }).click()
  await page.waitForFunction(() => document.querySelector('[role="tabpanel"] video')?.paused === false)
  await page.getByRole('tab', { name: 'intro' }).click()
  await page.locator('[role="tabpanel"] video').waitFor({ state: 'detached' })
  await page.getByRole('tab', { name: 'experiment' }).click()
  assert.equal(await panel.locator('video').count(), 0)
  await panel.getByRole('button', { name: '播放：Tab 实验视频' }).click()
  await page.waitForFunction(() => document.querySelector('[role="tabpanel"] video')?.paused === false)
  await page.evaluate(() => {
    window.lastVideo = document.querySelector('[role="tabpanel"] video')
    document.querySelector('.site-nav-link[href="/about"]').click()
  })
  await page.waitForURL('**/about')
  await page.waitForFunction(() => window.lastVideo.paused && !window.lastVideo.isConnected && !window.lastVideo.getAttribute('src'))
})

test('video source and poster failures recover and simulated platform embeds only use approved URLs', async t => {
  const { page, paths } = await openVideo(t, 1440)
  const failed = page.getByRole('figure', { name: '资源失效回退' })
  const invalid = page.getByRole('figure', { name: '<script>literal</script>' })
  assert.ok(await invalid.getByText('视频地址或提供方配置无效。').isVisible())
  assert.equal(await invalid.locator('script, iframe, [srcdoc], [onerror], a, button').count(), 0)
  await failed.locator('.video-stage').scrollIntoViewIfNeeded()
  await failed.locator('img').waitFor({ state: 'detached' })
  assert.equal(await page.locator('iframe').count(), 0)
  assert.deepEqual(videoRequests(paths), [])
  await failed.getByRole('button', { name: '播放：资源失效回退' }).click()
  await failed.getByRole('status').filter({ hasText: '无法加载视频' }).waitFor()
  assert.match(await failed.getByRole('link', { name: '打开原始视频' }).getAttribute('href'), /missing\.mp4$/)
  await failed.getByText('重试播放').click()
  await failed.getByRole('status').filter({ hasText: '无法加载视频' }).waitFor()
  await failed.getByRole('button', { name: '返回封面' }).click()
  for (const [index, name] of ['B 站模拟嵌入', 'YouTube 模拟嵌入'].entries()) {
    const platform = page.getByRole('figure', { name })
    await platform.getByRole('button', { name: '播放：' + name }).click()
    const frame = platform.locator('iframe')
    assert.equal(await frame.getAttribute('src'), platformUrls[index])
    assert.equal(await frame.getAttribute('allow'), null)
    assert.equal(await frame.getAttribute('srcdoc'), null)
    await platform.frameLocator('iframe').getByText(index === 0 ? 'Local player substitute' : 'Playback unavailable (simulated)').waitFor()
    const original = platform.getByRole('link', { name: '打开原始视频' })
    assert.ok(await original.isVisible())
    assert.equal(await original.getAttribute('href'), index === 0
      ? 'https://www.bilibili.com/video/BV1B7411m7LV' : 'https://www.youtube.com/watch?v=M7lc1UVf-VE')
    if (index === 0) {
      await platform.getByRole('button', { name: '返回封面' }).click()
      await frame.waitFor({ state: 'detached' })
    } else {
      await page.evaluate(() => document.querySelector('.site-nav-link[href="/about"]').click())
      await page.waitForURL('**/about')
      await frame.waitFor({ state: 'detached' })
    }
  }
})

test('when programmatic playback is blocked, the mounted native control can still play', async t => {
  const { page } = await open(t, 768, videoPath, async page => {
    await page.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        HTMLMediaElement.prototype.play = play
        return Promise.reject(new DOMException('Blocked by browser playback policy', 'NotAllowedError'))
      }
    })
  })
  const figure = page.getByRole('figure', { name: '竖版 WebM' })
  await figure.getByRole('button', { name: '播放：竖版 WebM' }).press('Enter')
  const video = figure.locator('video[controls]')
  await video.waitFor()
  assert.equal(await video.evaluate(el => el.paused), true)
  assert.equal(await figure.getByText('无法加载视频', { exact: false }).count(), 0)
  await video.evaluate(el => el.play())
  assert.equal(await video.evaluate(el => el.paused), false)
})

test('reader, navigation and media fit mobile through ultrawide viewports', async t => {
  const { page } = await openVideo(t, 1440)
  for (const route of ['/', '/blog', '/wiki', '/projects', '/about', '/search', videoPath]) {
    await page.goto(base + route)
    for (const width of [320, 360, 390, 414, 768, 820, 1024, 1280, 1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 820 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route + ' at ' + width)
    }
  }
})

test('video recovers after a failed request and releases each repeated playback session', async t => {
  const { page } = await openVideo(t, 768)
  const figure = page.getByRole('figure', { name: '资源失效回退' })
  await figure.getByRole('button', { name: '播放：资源失效回退' }).click()
  const retry = figure.getByRole('button', { name: '重试播放：资源失效回退' })
  await retry.waitFor()
  await page.route('**/video-fixture/missing.mp4', route => route.fulfill({
    path: join(workspace, 'public/video-fixture/sample.mp4'), contentType: 'video/mp4'
  }))
  await retry.click()
  for (let cycle = 0; cycle < 3; cycle++) {
    const video = figure.locator('video')
    await video.evaluate(async el => {
      await el.play()
      await new Promise(resolve => {
        el.addEventListener('ended', resolve, { once: true })
        el.currentTime = el.duration - 0.15
      })
      await el.play()
    })
    const old = await video.elementHandle()
    await figure.getByRole('button', { name: '返回封面' }).click()
    await video.waitFor({ state: 'detached' })
    const released = await old.evaluate(el => ({
      paused: el.paused,
      detached: !el.isConnected,
      source: el.getAttribute('src'),
      childSources: el.querySelectorAll('source[src], track[src]').length,
      readyState: el.readyState,
      buffered: el.buffered.length
    }))
    assert.deepEqual(released, {
      paused: true, detached: true, source: null, childSources: 0, readyState: 0, buffered: 0
    })
    await old.dispose()
    const trigger = figure.getByRole('button', { name: '播放：资源失效回退' })
    assert.ok(await trigger.evaluate(el => el === document.activeElement))
    if (cycle < 2) await trigger.press('Enter')
  }
})

test('author tutorial renders research notation and diagrams across layouts', async t => {
  const { page } = await open(t, 390, '/blog/' + sampleSlug)
  assert.equal(await page.locator('.katex-error').count(), 0)
  assert.ok(await page.locator('.katex-display').count() >= 7)
  const diagrams = page.locator('.article-diagram')
  assert.equal(await diagrams.count(), 7)
  for (const theme of ['light', 'dark']) {
    await page.getByRole('combobox', { name: '外观主题' }).selectOption(theme)
    for (const diagram of await diagrams.all()) {
      await diagram.scrollIntoViewIfNeeded()
      const img = diagram.locator('img')
      await img.waitFor({ timeout: 7000 }).catch(async e => { throw new Error(await diagram.innerText(), { cause: e }) })
      await img.evaluate(el => el.decode())
    }
    for (const width of [320, 360, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 820 })
      await assertFits(page)
    }
  }
  await page.route('https://fixture-images.example.test/sample.webp', route => route.fulfill({
    path: join(root, 'public/images/avatar.webp'), contentType: 'image/webp'
  }))
  for (const [route, title] of [[experiencePath, 'C++ 的输入参数与状态更新'], ['/projects/project-fixture', '阅读组件的工程边界']]) {
    await page.goto(base + route)
    await page.locator('.article-body').getByText(title, { exact: true }).waitFor()
    for (const theme of ['dark', 'light']) {
      await page.getByRole('combobox', { name: '外观主题' }).selectOption(theme)
      for (const width of [320, 360, 390, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 820 })
        await assertFits(page)
      }
    }
  }
})

for (const width of [360, 768, 1024, 1440, 1920]) {
  test(`Wiki document switching and scoped anchors at ${width}px`, async t => {
    const { page } = await open(t, width, '/wiki/reading-fixture')
    const docs = page.getByRole('navigation', { name: '专题文档' })
    if (width < 1180) await page.getByRole('button', { name: /专题文档/ }).click()
    assert.equal(await docs.getByText('子级示例').evaluate(link => link.style.getPropertyValue('--wiki-depth')), '1')
    await docs.getByRole('link', { name: '父级示例' }).click()
    await page.getByRole('heading', { name: '父级示例', exact: true }).waitFor()
    assert.equal(await page.locator('.article-toc-link').count(), 1)
    if (width < 1180) await page.getByRole('button', { name: /专题文档/ }).click()
    await docs.getByRole('link', { name: '子级示例' }).click()
    await page.locator('.article-body').getByText('正文', { exact: true }).waitFor()
    assert.equal(await page.locator('.article-toc').count(), 0)
    if (width < 1180) await page.getByRole('button', { name: /专题文档/ }).click()
    await docs.getByRole('link', { name: '导航样例' }).click()
    await page.getByRole('heading', { name: '导航样例', exact: true }).waitFor()
    await assertFits(page)
    if (width < 1180) await page.locator('.article-toc-toggle').click()
    const links = page.locator('.article-toc-link')
    assert.equal(await links.count(), 2)
    assert.notEqual(await links.first().getAttribute('href'), await links.last().getAttribute('href'))
    await links.last().click()
    assert.match(await page.locator('.article-body').innerText(), /正文末尾/)
    if (width >= 1440) {
      const left = await docs.boundingBox()
      const center = await page.locator('.article-body').boundingBox()
      const right = await page.locator('.article-toc').boundingBox()
      assert.ok(left.x + left.width <= center.x && center.x + center.width <= right.x + 1)
      await page.setViewportSize({ width, height: 300 })
      await docs.getByRole('link', { name: '附加文档 8' }).click()
      await page.waitForURL('**/wiki/reading-fixture-extra-8')
      await page.waitForFunction(() => document.querySelector('#wiki-document-list').scrollTop > 0)
    }
  })
}

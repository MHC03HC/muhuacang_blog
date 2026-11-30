import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { publishMedia } from '../scripts/media-publish.mjs'
import { assertNoPrivateMedia, checkPublishedMedia, mediaSizeWarning, mediaTotalWarning } from '../scripts/release-media-guard.mjs'
import { authorMediaUrl, checkMediaReferences } from '../scripts/static-video-references.mjs'

async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), 'static-video-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

function box(name, payload = '') {
  const buffer = Buffer.alloc(8 + payload.length)
  buffer.writeUInt32BE(buffer.length)
  buffer.write(name + payload, 4)
  return buffer
}

function mp4(fastStart = true) {
  const atoms = [box('moov'), box('mdat', 'frame')]
  return Buffer.concat([box('ftyp', 'isom0000'), ...(fastStart ? atoms : atoms.reverse())])
}

const jpg = Buffer.from([0xff, 0xd8, 0, 0xff, 0xd9])
const vtt = 'WEBVTT\n\n00:00.000 --> 00:01.000\n演示\n'

test('Git ignores local media and temporary outputs while allowing nested published assets', async t => {
  const root = await workspace(t)
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
  git('init', '-q')
  await cp(new URL('../.gitignore', import.meta.url), join(root, '.gitignore'))
  const allowed = join(root, 'public/videos/published/research/demo-v1.mp4')
  await mkdir(join(root, 'public/videos/published/research'), { recursive: true })
  await writeFile(allowed, mp4())
  await writeFile(join(root, 'public/videos/demo.mp4'), mp4())
  await writeFile(join(root, 'public/videos/demo.jpg'), jpg)
  await writeFile(join(root, 'public/videos/published/research/demo-v2.mp4.part'), 'partial')
  assert.equal(git('ls-files', '--others', '--exclude-standard', '--', 'public/videos').trim(),
    'public/videos/published/research/demo-v1.mp4')
})

test('published inventory sums video, poster, and subtitle sizes and rejects invalid files and links', async t => {
  const root = await workspace(t)
  const category = join(root, 'videos/published/research')
  await mkdir(category, { recursive: true })
  await writeFile(join(category, 'demo-v1.mp4'), mp4())
  await writeFile(join(category, 'demo-v1.jpg'), jpg)
  await writeFile(join(category, 'demo-v1.zh-CN.vtt'), vtt)
  const { files, stats } = await assertNoPrivateMedia(root)
  assert.equal(files.get('/videos/published/research/demo-v1.zh-CN.vtt').kind, 'subtitle')
  assert.deepEqual(stats, { videos: 1, videoBytes: mp4().length, coverBytes: jpg.length,
    subtitleBytes: Buffer.byteLength(vtt), totalBytes: mp4().length + jpg.length + Buffer.byteLength(vtt) })
  for (const [name, bytes, pattern] of [['notes.txt', 'extra', /类型/], ['demo.partial.mp4', mp4(), /临时/],
    ['broken.jpg', 'not an image', /格式/], ['late.mp4', mp4(false), /Fast Start/],
    ['truncated.mp4', Buffer.concat([mp4(), Buffer.from('truncated').subarray(0, 3)]), /不完整/]]) {
    const file = join(category, name)
    await writeFile(file, bytes)
    await assert.rejects(assertNoPrivateMedia(root), pattern)
    await rm(file)
  }
  await symlink(root, join(category, 'escape'), process.platform === 'win32' ? 'junction' : 'dir')
  await assert.rejects(assertNoPrivateMedia(root), /符号链接/)
})

test('release thresholds warn at configured boundaries and block only above the per-file maximum', () => {
  assert.equal(mediaSizeWarning(19_999_999, 'demo.mp4'), undefined)
  assert.match(mediaSizeWarning(20_000_000, 'demo.mp4'), /预警/)
  assert.match(mediaSizeWarning(25_000_000, 'demo.mp4'), /预警/)
  assert.throws(() => mediaSizeWarning(25_000_001, 'demo.mp4'), /超过/)
  assert.equal(mediaTotalWarning(99_999_999), undefined)
  assert.match(mediaTotalWarning(100_000_000), /体积增长/)
  assert.match(mediaTotalWarning(200_000_000), /对象存储/)
})

test('static media check requires identical file paths and hashes in the output', async t => {
  const root = await workspace(t)
  const source = join(root, 'source'), output = join(root, 'output')
  const path = 'videos/published/research'
  await mkdir(join(source, path), { recursive: true })
  await writeFile(join(source, path, 'demo-v1.jpg'), jpg)
  await assert.rejects(checkPublishedMedia(source, output), /缺少/)
  await cp(source, output, { recursive: true })
  await checkPublishedMedia(source, output)
  await writeFile(join(output, path, 'demo-v1.jpg'), Buffer.from([0xff, 0xd8, 1, 0xff, 0xd9]))
  await assert.rejects(checkPublishedMedia(source, output), /SHA-256/)
  await writeFile(join(output, path, 'demo-v1.jpg'), jpg)
  await writeFile(join(output, path, 'unlisted.vtt'), vtt)
  await assert.rejects(checkPublishedMedia(source, output), /未授权/)
})

test('MDC reference checks include nested posters and tracks, skip examples, and leave external HTTPS offline', async () => {
  const content = [
    ':::details{title="展开"}', '::video-player', '---', 'src: /videos/published/demo.mp4',
    'poster: /videos/published/poster.jpg', 'tracks:', '  - src: /videos/published/demo.zh-CN.vtt',
    '---', '::', ':::', '',
    '::video-player', '---', 'src: https://video.example.invalid/example.mp4', '---', '::', '',
    '```md', '::video-player{src="/videos/published/code-example.mp4"}', '```'
  ].join('\n')
  const names = ['/videos/published/demo.mp4', '/videos/published/poster.jpg', '/videos/published/demo.zh-CN.vtt']
  const files = new Map(['video', 'cover', 'subtitle'].map((kind, index) => [names[index], { kind }]))
  assert.deepEqual(await checkMediaReferences(content, files), [])
  const missing = await checkMediaReferences(content, new Map())
  assert.equal(missing.length, names.length)
  names.forEach(name => assert.ok(missing.some(line => line.endsWith(name))))
  assert.equal(authorMediaUrl('/videos/published/中文 demo.mp4?x=10'), '/videos/published/%E4%B8%AD%E6%96%87%20demo.mp4?x=10')
  for (const path of ['/videos/published/../a.mp4', '/videos/published/%2E%2E/a.mp4', '/videos/published/%252e%252e/a.mp4',
    '/videos/published/a%2Fb.mp4', 'D:\\video.mp4', 'javascript:invalid']) assert.equal(authorMediaUrl(path), undefined)
})

function probe(codec) {
  return { stdout: JSON.stringify({
    format: { format_name: 'mov,mp4', tags: { major_brand: 'isom' }, duration: '1' },
    streams: [{ index: 0, codec_type: 'video', codec_name: codec, width: 1280, height: 720,
      pix_fmt: 'yuv420p', avg_frame_rate: '30/1' }]
  }) }
}

test('publish dry-runs, reuses compatible media byte for byte and refuses paths and conflicts', async t => {
  const root = await workspace(t)
  const publicDir = join(root, 'public'), input = join(root, '视频 演示.mp4'), poster = join(root, '封面 图.jpg')
  await writeFile(input, mp4())
  await writeFile(poster, jpg)
  const options = {
    poster, category: 'research/robot', name: 'robot-demo-v1',
    render: (src, cover, media) => [src, cover, media.video.ratio].join('\n'),
    execute: async tool => { assert.equal(tool, 'ffprobe'); return probe('h264') }
  }
  const plan = await publishMedia(input, publicDir, { ...options, dryRun: true })
  assert.equal(plan.action, 'reuse')
  assert.equal(plan.src, '/videos/published/research/robot/robot-demo-v1.mp4')
  assert.deepEqual((await readdir(root)).sort(), ['封面 图.jpg', '视频 演示.mp4'].sort())
  const result = await publishMedia(input, publicDir, options)
  assert.match(result.markdown, /robot-demo-v1\.jpg\n16:9$/)
  assert.deepEqual(await readFile(plan.video), await readFile(input))
  assert.deepEqual(await readFile(plan.poster), await readFile(poster))
  assert.deepEqual((await publishMedia(input, publicDir, { ...options, dryRun: true })).conflicts, [plan.video, plan.poster])
  await assert.rejects(publishMedia(input, publicDir, options), /目标已存在/)
  await assert.rejects(publishMedia(input, publicDir, { ...options, category: '../private' }), /分类/)
  await assert.rejects(publishMedia(input, publicDir, { ...options, name: '../private' }), /安全的文件名/)
  await symlink(root, join(publicDir, 'videos/published/link'), process.platform === 'win32' ? 'junction' : 'dir')
  await assert.rejects(publishMedia(input, publicDir, { ...options, category: 'link/deeper' }), /非普通目录/)
})

test('manually named videos, posters and subtitles pass the same static integrity and reference checks', async t => {
  const root = await workspace(t)
  const source = join(root, 'source'), output = join(root, 'output')
  const category = 'videos/published/研究演示'
  await mkdir(join(source, category), { recursive: true })
  await writeFile(join(source, category, '机械臂 v1.mp4'), mp4())
  await writeFile(join(source, category, '独立封面.jpg'), jpg)
  await writeFile(join(source, category, '中文字幕.zh-CN.vtt'), vtt)
  await cp(source, output, { recursive: true })
  const { files } = await checkPublishedMedia(source, output)
  const paths = ['/videos/published/研究演示/机械臂 v1.mp4', '/videos/published/研究演示/独立封面.jpg',
    '/videos/published/研究演示/中文字幕.zh-CN.vtt'].map(authorMediaUrl)
  assert.deepEqual(await checkMediaReferences(['::video-player', '---', `src: ${paths[0]}`,
    `poster: ${paths[1]}`, 'tracks:', `  - src: ${paths[2]}`, '---', '::'].join('\n'), files), [])
})

test('publish transcodes and remuxes through prepare and cleans failed staging', async t => {
  const root = await workspace(t)
  const publicDir = join(root, 'public'), input = join(root, 'source.mp4'), poster = join(root, 'cover.jpg')
  await writeFile(input, mp4(false))
  await writeFile(poster, jpg)
  for (const [codec, action, expected] of [['hevc', 'transcode', 'libx264'], ['h264', 'remux', 'copy']]) {
    const options = {
      poster, category: 'tutorials', name: codec + '-v1',
      render: src => src,
      execute: async (tool, _binary, args) => {
        if (tool === 'ffprobe') return probe(args.at(-1) === input ? codec : 'h264')
        assert.equal(args[args.indexOf('-c:v') + 1], expected)
        assert.equal(args[args.indexOf('-movflags') + 1], '+faststart')
        await writeFile(args.at(-1), mp4())
      }
    }
    assert.equal((await publishMedia(input, publicDir, { ...options, dryRun: true })).action, action)
    await publishMedia(input, publicDir, options)
  }
  await assert.rejects(publishMedia(input, publicDir, {
    poster, category: 'projects', name: 'failed', render: src => src,
    execute: async (tool, _binary, args) => {
      if (tool === 'ffprobe') return probe('hevc')
      await writeFile(args.at(-1), 'partial')
      throw new Error('encoding failed')
    }
  }), /encoding failed/)
  assert.deepEqual(await readdir(join(root, '.data')), [])
  assert.deepEqual(await readdir(join(publicDir, 'videos/published')), ['tutorials'])
  assert.deepEqual(await readFile(input), mp4(false))
})

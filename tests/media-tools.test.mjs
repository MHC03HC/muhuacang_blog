import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { cover, inspect, prepare, presets, processMediaInputs } from '../scripts/media-files.mjs'
import { verifyMediaUrl } from '../scripts/media-url.mjs'
import { assertNoPrivateMedia } from '../scripts/release-media-guard.mjs'

const script = fileURLToPath(new URL('../scripts/media.mjs', import.meta.url))
const cli = (...args) => execFileSync(process.execPath, ['--experimental-strip-types', script, ...args], { encoding: 'utf8' })
const rejected = (...args) => spawnSync(process.execPath, ['--experimental-strip-types', script, ...args], { encoding: 'utf8' })

async function sandbox(t) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'media-tools-')))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

function boxes(...names) {
  return Buffer.concat(names.map(name => Buffer.from('\0\0\0\x08' + name, 'latin1')))
}

function probe(codec, audio) {
  const streams = [{
    index: 0, codec_type: 'video', codec_name: codec, pix_fmt: 'yuv420p', width: 1280, height: 720,
    avg_frame_rate: '30000/1001', display_aspect_ratio: '16:9'
  }]
  if (audio) streams.push({ index: 1, codec_type: 'audio', codec_name: audio, profile: 'LC' })
  return { stdout: JSON.stringify({ format: { format_name: 'mov,mp4', tags: { major_brand: 'mp42' }, duration: '7.2' }, streams }) }
}

test('CLI documents its commands and exits unsuccessfully on invalid inputs and missing ffprobe', async t => {
  const dir = await sandbox(t)
  assert.match(cli('--help'), /inspect[\s\S]*verify-url/)
  assert.equal(rejected('inspect', join(dir, 'absent.mp4')).status, 1)
  assert.equal(rejected('prepare', 'a.mp4', '--output', dir, '--name', '../a.mp4').status, 1)
  assert.match(rejected('verify-url', 'http://example.com/demo.mp4?secret=credential').stderr, /HTTPS/)
  assert.doesNotMatch(rejected('verify-url', 'https://user:credential@example.com/a').stderr, /credential/)
  const input = join(dir, '科研 演示.mp4')
  await writeFile(input, boxes('moov', 'mdat'))
  assert.match(rejected('inspect', input, '--ffprobe', join(dir, 'missing')).stderr, /找不到 ffprobe/)
})

test('CLI supports a session-local FFmpeg directory, with an explicit tool path taking precedence', async t => {
  const dir = await sandbox(t)
  const file = join(dir, 'sample.mp4')
  await writeFile(file, boxes('moov', 'mdat'))
  const run = (...args) => spawnSync(process.execPath, ['--experimental-strip-types', script, 'inspect', file, ...args], {
    encoding: 'utf8',
    env: { ...process.env, BLOG_MEDIA_FFMPEG_DIR: join(dir, 'session-tool-dir') }
  })
  const configured = run()
  assert.equal(configured.status, 1)
  assert.match(configured.stderr, /session-tool-dir/)
  const explicit = run('--ffprobe', join(dir, 'one-time-tool'))
  assert.equal(explicit.status, 1)
  assert.match(explicit.stderr, /one-time-tool/)
  assert.doesNotMatch(explicit.stderr, /session-tool-dir/)
})

test('a batch ignores sidecars and subdirectories, reuses ready media and continues after an error', async t => {
  const dir = await sandbox(t)
  const input = join(dir, '输入目录')
  const output = join(dir, '输出目录')
  await mkdir(input)
  await mkdir(join(input, 'nested'))
  await writeFile(join(input, '坏片.mp4'), 'broken')
  await writeFile(join(input, '已就绪 大写.MP4'), boxes('moov', 'mdat'))
  await writeFile(join(input, '待转换.webm'), boxes('moov', 'mdat'))
  await writeFile(join(input, '封面.jpg'), 'cover')
  await writeFile(join(input, 'nested', 'ignored.mp4'), 'ignored')
  const result = await processMediaInputs(input, (file, batch) => {
    assert.ok(batch)
    return prepare(file, join(output, basename(file) + '-publish.mp4'), { execute: async (tool, _path, args) => {
      const inspected = args.at(-1)
      if (tool === 'ffmpeg') {
        assert.equal(args[args.indexOf('-c:v') + 1], 'libx264')
        await writeFile(inspected, boxes('moov', 'mdat'))
        return
      }
      if (inspected.endsWith('坏片.mp4')) throw new Error('媒体损坏')
      return probe(inspected.endsWith('待转换.webm') ? 'vp9' : 'h264')
    } })
  })
  assert.deepEqual(result.map(item => item.action ?? item.error).sort(), ['reuse', 'transcode', '媒体损坏'].sort())
  assert.deepEqual(await readdir(output), ['待转换.webm-publish.mp4'])
  assert.equal(await readFile(join(input, '坏片.mp4'), 'utf8'), 'broken')
  assert.deepEqual(await readFile(join(input, '已就绪 大写.MP4')), boxes('moov', 'mdat'))
  assert.equal(rejected('prepare', input, '--output', output, '--name', 'one.mp4').status, 1)
  const failed = rejected('inspect', input, '--json', '--ffprobe', join(dir, 'missing-probe'))
  assert.equal(failed.status, 1)
  assert.equal(JSON.parse(failed.stdout).length, 3)
})

test('the three encoding presets select the documented CRF without writing files in dry-run', async t => {
  const dir = await sandbox(t)
  const input = join(dir, 'sample.mp4')
  const output = join(dir, 'out', 'output.mp4')
  await writeFile(input, boxes('moov', 'mdat'))
  for (const [name, expected] of [['quality', '21'], ['balanced', '23'], ['compact', '27']]) {
    const plan = await prepare(input, output, { execute: async () => probe('hevc'), dryRun: true, crf: presets[name] })
    assert.equal(plan.args[plan.args.indexOf('-crf') + 1], expected)
    assert.equal(plan.args[plan.args.indexOf('-movflags') + 1], '+faststart')
  }
  assert.deepEqual(await readdir(dir), ['sample.mp4'])
})

test('inspect checks the actual MP4 layout, aspect ratio, fps, and codec compatibility', async t => {
  const dir = await sandbox(t)
  const file = join(dir, '科研 演示.mp4')
  await writeFile(file, boxes('moov', 'mdat'))
  const hevc = await inspect(file, { execute: async (_tool, _bin, args) => {
    assert.equal(args.at(-1), file)
    return probe('hevc', 'aac')
  } })
  assert.equal(hevc.action, 'transcode')
  assert.equal(hevc.video.ratio, '16:9')
  assert.equal(hevc.video.fps, 30000 / 1001)
  assert.match(hevc.notes.join(' '), /HEVC/)
  const execute = async () => probe('h264')
  assert.equal((await prepare(file, file, { execute })).action, 'reuse')
  const slow = join(dir, 'slow.mp4')
  await writeFile(slow, boxes('mdat', 'moov'))
  assert.equal((await inspect(slow, { execute })).action, 'remux')
  const plan = await prepare(slow, join(dir, 'fast.mp4'), { execute, dryRun: true })
  assert.deepEqual(plan.args.slice(plan.args.indexOf('-c:v'), -1), ['-c:v', 'copy', '-c:a', 'copy', '-movflags', '+faststart'])
  assert.equal((await inspect(file, { execute: async () => probe('h264', 'opus') })).action, 'transcode')
})

test('prepare passes paths as arguments, verifies output, and cleans failed or conflicting writes', async t => {
  const dir = await sandbox(t)
  const input = join(dir, '原件 demo.mp4'), output = join(dir, '发布 版.mp4')
  const source = boxes('moov', 'mdat')
  await writeFile(input, source)
  const execute = async (tool, _bin, args) => {
    const path = args.at(-1)
    if (tool === 'ffprobe') return probe(path === input ? 'hevc' : 'h264', 'aac')
    assert.equal(args[args.indexOf('-i') + 1], input)
    assert.equal(args[args.indexOf('-crf') + 1], '25')
    assert.equal(dirname(dirname(path)), dir)
    await writeFile(path, source)
  }
  assert.equal((await prepare(input, output, { execute, crf: 25 })).file, output)
  await assert.rejects(prepare(input, output, { execute }), /已存在/)
  await assert.rejects(prepare(input, input, { execute }), /已存在/)
  await assert.rejects(prepare(input, join(dir, 'failed.mp4'), { execute: async (tool, bin, args) => {
    if (tool === 'ffprobe') return execute(tool, bin, args)
    await writeFile(args.at(-1), 'partial bytes')
    throw new Error('encoder error')
  } }), /encoder error/)
  assert.deepEqual((await readdir(dir)).sort(), [basename(input), basename(output)].sort())
  assert.deepEqual(await readFile(input), source)
})

test('cover rejects out-of-range times and encoding failures without overwriting its source', async t => {
  const dir = await sandbox(t)
  const input = join(dir, 'demo.mp4')
  await writeFile(input, boxes('moov', 'mdat'))
  await assert.rejects(cover(input, join(dir, 'cover.jpg'), 8, { execute: async () => probe('h264') }), /早于/)
  await assert.rejects(cover(input, join(dir, 'cover.jpg'), 2, { execute: async tool => {
    if (tool === 'ffprobe') return probe('h264')
    throw new Error('mock unavailable')
  } }), /mock unavailable/)
  assert.deepEqual(await readdir(dir), ['demo.mp4'])
})

test('Markdown uses safe YAML scalars, validates subtitles and does not overwrite an existing file', async t => {
  const dir = await sandbox(t)
  const file = join(dir, '输出.md')
  const title = '实验: "A"\n---\n::iframe\n😀'
  const from = 'https://media.example.com/示例 video.mp4?x=one%20two&y=2'
  const tracks = { src: '/subtitles/demo.zh-CN.vtt', srclang: 'zh-CN', label: '中文', default: true }
  const args = ['markdown', '--src', from, '--poster', '/covers/demo.jpg', '--title', title,
    '--number', '1', '--ratio', '16:9', '--track', JSON.stringify(tracks)]
  const result = cli(...args)
  assert.equal(result.split('\n').filter(line => line === '---').length, 2)
  const data = parse(result.split('---\n')[1])
  assert.equal(data.title, title)
  assert.equal(data.src, new URL(from).href)
  assert.equal(data.type, 'video/mp4')
  assert.equal(data.number, '1')
  assert.deepEqual(data.tracks[0], { ...tracks, kind: 'subtitles' })
  cli(...args, '--output', file)
  assert.equal(rejected(...args, '--output', file).status, 1)
  assert.equal(await readFile(file, 'utf8'), result)
  assert.equal(rejected('markdown', '--src', '/demo.mp4', '--poster', 'javascript:bad').status, 1)
  assert.equal(rejected('markdown', '--src', '/demo.mp4', '--ratio', '1:99').status, 1)
})

test('WebVTT validates UTF-8 and cue times against the video duration', async t => {
  const dir = await sandbox(t)
  const file = join(dir, '字幕.zh-CN.vtt')
  await writeFile(file, '\ufeffWEBVTT\r\n\r\nNOTE 备注\r\n\r\n1\r\n00:00.200 --> 00:02.100\r\n欢迎\r\n')
  assert.deepEqual(JSON.parse(cli('subtitles', file, '--duration', '3')), { cues: 1, lastEnd: 2.1, encoding: 'UTF-8' })
  assert.equal(rejected('subtitles', file, '--duration', '2').status, 1)
  await writeFile(file, Buffer.from([255]))
  assert.equal(rejected('subtitles', file).status, 1)
})

test('verify-url validates real bounded range responses, MIME, CORS, redirects and errors', async t => {
  const origin = 'https://blog.example'
  const seen = []
  const server = createServer((req, res) => {
    const mode = req.url.split('?')[0]
    seen.push([req.method, mode, req.headers.range])
    if (mode === '/slow') return
    if (mode === '/missing') return res.writeHead(404).end()
    if (mode === '/redirect') return res.writeHead(302, { Location: '/ok?token=secret' }).end()
    if (mode === '/unsafe') return res.writeHead(302, { Location: 'https://127.0.0.1/path' }).end()
    res.setHeader('Content-Type', mode === '/wrong' ? 'text/html' : 'video/mp4')
    if (mode !== '/cors') res.setHeader('Access-Control-Allow-Origin', origin)
    if (req.method === 'HEAD') return res.writeHead(200, { 'Content-Length': 4096 }).end()
    if (mode === '/full') return res.writeHead(200, { 'Content-Length': 500000 }).end(Buffer.alloc(500000))
    res.writeHead(206, { 'Content-Range': 'bytes 0-1023/4096' })
    if (mode === '/short') return res.end(Buffer.alloc(511))
    if (mode === '/long') {
      res.write(Buffer.alloc(900))
      return res.end(Buffer.alloc(200))
    }
    res.end(Buffer.alloc(1024))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.closeAllConnections(); server.close() })
  const options = {
    type: 'video/mp4', origin, timeout: 1000,
    resolve: async () => [{ address: '93.184.216.34', family: 4 }],
    transport: (url, config, cb) => request(`http://127.0.0.1:${server.address().port}${url.pathname}${url.search}`,
      { method: config.method, headers: config.headers, signal: config.signal }, cb)
  }
  const check = (path, extra) => verifyMediaUrl('https://media.example' + path, { ...options, ...extra })
  const ok = await check('/redirect')
  assert.equal(ok.ok, true)
  assert.equal(ok.get.bytes, 1024)
  assert.deepEqual(ok.get.redirects, [{ status: 302, origin: 'https://media.example' }])
  assert.doesNotMatch(JSON.stringify(ok), /secret/)
  assert.deepEqual(seen.slice(0, 4), [['HEAD', '/redirect', undefined], ['HEAD', '/ok', undefined],
    ['GET', '/redirect', 'bytes=0-1023'], ['GET', '/ok', 'bytes=0-1023']])
  for (const mode of ['/wrong', '/missing', '/short', '/long', '/cors']) assert.equal((await check(mode)).ok, false, mode)
  const full = await check('/full')
  assert.equal(full.ok, false)
  assert.equal(full.get.bytes, 1024)
  assert.equal(full.get.truncated, true)
  await assert.rejects(check('/unsafe'), /私有/)
  await assert.rejects(check('/ok', { resolve: async () => [{ address: '::ffff:127.0.0.1', family: 6 }] }), /私有/)
  await assert.rejects(check('/slow', { timeout: 30 }), /超时/)
})

test('production guard reserves public/videos for local assets including future and nested files', async t => {
  const dir = await sandbox(t)
  await assertNoPrivateMedia(dir)
  await mkdir(join(dir, 'videos'))
  await mkdir(join(dir, 'video-fixture'))
  await writeFile(join(dir, 'video-fixture', 'allowed.mp4'), 'fixture')
  await assertNoPrivateMedia(dir)
  await mkdir(join(dir, 'videos', 'future'))
  await writeFile(join(dir, 'videos', 'future', 'another.webm'), 'private')
  await assert.rejects(assertNoPrivateMedia(dir), /public\/videos/)
})

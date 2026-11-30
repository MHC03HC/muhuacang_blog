import assert from 'node:assert/strict'
import { test } from 'node:test'
import { videoRatio, videoSource, videoText, videoTracks, videoUrl } from '../app/utils/videoMedia.ts'

test('video URLs accept local paths and HTTPS and reject unsafe protocols and ambiguous authorities', () => {
  for (const url of ['/media/a.mp4', './watch.webm', 'media/a.mp4', 'https://media.example/a.mp4?v=2']) {
    assert.equal(videoUrl(url), url)
  }
  for (const url of [null, 12, '//media.example/a.mp4', 'http://media.example/a', 'https:///media.example/a',
    'https://media.example@other.example/a', 'https://@other.example/a', 'https://media.example\\@other.example/a',
    'https://media.example/%0d', 'https://media.example/%5C', 'java\nscript:noop', 'javascript:noop',
    'vbscript:noop', 'data:video/mp4,0', 'blob:https://media.example/video', 'file:///video.mp4', '#video',
    'https://media.example/' + 'a'.repeat(2048)]) assert.equal(videoUrl(url), undefined, String(url))
})

test('provider input produces only fixed-origin embeds and native video types are constrained', () => {
  assert.equal(new URL(videoSource({ provider: 'youtube', id: 'M7lc1UVf-VE', src: 'https://spoof.example' }).url).origin,
    'https://www.youtube-nocookie.com')
  assert.equal(new URL(videoSource({ provider: 'bilibili', id: 'BV1B7411m7LV' }).url).origin,
    'https://player.bilibili.com')
  for (const props of [{ provider: 'iframe', id: 'M7lc1UVf-VE' }, { provider: 'youtube', id: '../watch?v=' },
    { provider: 'bilibili', id: 'BV1B7411m7LV&autoplay=1' }, { src: 'http://media.example/video' },
    { src: '/demo', type: 'text/html' }, { src: '/demo', type: [] }, {}]) assert.equal(videoSource(props), undefined)
  assert.equal(videoSource({ src: '/demo', type: 'video/webm' }).kind, 'native')
})

test('video ratios and captions are bounded and WebVTT tracks carry only supported attributes', () => {
  for (const [input, ratio] of [['4:3', 4 / 3], ['1:1', 1], ['9/16', 9 / 16], ['21:9', 21 / 9],
    ['9:0', 16 / 9], ['1:200', 16 / 9], ['9:16; color:red', 16 / 9], [[], 16 / 9]]) {
    assert.equal(videoRatio(input), ratio)
  }
  assert.equal(Array.from(videoText('🎥'.repeat(200), 160)).length, 160)
  const track = { src: '/zh.vtt', srclang: 'zh-CN', label: '简体中文', default: true, onload: 'ignored' }
  assert.deepEqual(videoTracks([track, track, { src: 'https://subtitle.example/en.vtt', srclang: 'en', label: 'English',
    kind: 'captions', default: true }, false, { ...track, src: 'data:text/vtt,x' }, { ...track, srclang: 'wrong lang' }]), [
    { key: 'subtitles:zh-cn:简体中文', src: '/zh.vtt', lang: 'zh-CN', label: '简体中文', kind: 'subtitles', default: true },
    { key: 'captions:en:English', src: 'https://subtitle.example/en.vtt', lang: 'en', label: 'English', kind: 'captions', default: false }
  ])
})

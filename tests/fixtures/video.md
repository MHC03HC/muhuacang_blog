---
title: 视频内容验收
slug: video-fixture
description: 本地视频、字幕和隐藏播放器。
updated: 2026-11-30
---

## 播放演示

::video-player
---
src: /video-fixture/sample.mp4
poster: /images/avatar.webp
title: MP4 实验录屏
caption: 可搜索的编号演示
number: 1
source: 实验来源
sourceUrl: https://example.com/experiment
type: video/mp4
tracks:
  - src: /video-fixture/zh.vtt
    srclang: zh-CN
    label: 简体中文
    kind: captions
    default: true
  - src: https://captions.example.test/en.vtt
    srclang: en
    label: English
  - src: /video-fixture/missing.vtt
    srclang: fr
    label: Français
  - src: "javascript:invalid"
    srclang: de
    label: Invalid
---
::

::video-player
---
src: /video-fixture/sample.webm
title: 竖版 WebM
ratio: "9:16"
type: video/webm
---
::

![普通配图](/images/avatar.webp)

$$E = mc^2$$

~~~text
mixed fixture
~~~

~~~mermaid
flowchart LR
  A --> B
~~~

## 隐藏播放器

:::details{title="折叠实验"}
::video-player
---
src: /video-fixture/sample.mp4
title: Detail 视频
caption: detailVideoSearchNeedle
---
::
:::

:::tabs
#intro
常规面板。

#experiment
::video-player
---
src: /video-fixture/sample.webm
title: Tab 实验视频
caption: tabVideoSearchNeedle
ratio: "4:3"
---
::
:::

## 平台和错误回退

::video-player
---
provider: bilibili
id: BV1B7411m7LV
title: B 站模拟嵌入
---
::

::video-player
---
provider: youtube
id: M7lc1UVf-VE
title: YouTube 模拟嵌入
---
::

::video-player
---
src: /video-fixture/missing.mp4
poster: /video-fixture/missing.webp
title: 资源失效回退
ratio: "0:16"
---
::

::video-player
---
src: "https://trusted.example@spoof.example/video.mp4"
sourceUrl: "javascript:invalid"
title: "<script>literal</script>"
provider: iframe
srcdoc: "<script>invalid</script>"
onerror: "invalid()"
---
::

<iframe src="https://spoof.example/frame"></iframe>

## 结尾

用于验证锚点定位。

# 阿木木的技术博客

一个使用 Nuxt 4 和 Nuxt Content 构建的静态个人技术博客，用于记录学习、工程实践与科研过程。

## 已有功能

- 首页、博客列表、文章详情、Wiki、关于页面和 404 页面
- Markdown 博客文章与 Wiki 知识条目
- 全站搜索、深色模式及主题偏好持久化
- 左侧文章目录、移动端折叠目录、上一篇/下一篇导航
- 代码块横向滚动、主题适配和复制按钮
- 响应式布局，支持桌面端与移动端
- favicon、基础 SEO、静态站点生成
- 博客与 Wiki 共用轻量内容摘要查询层
- GitHub Actions 自动构建与静态产物检查
- 静态部署，不需要独立后端或数据库服务

## 技术栈

- Nuxt 4
- Vue 3
- Nuxt Content 3
- TypeScript
- Markdown
- CSS Variables

## 架构概览

```text
Markdown 内容
    -> Nuxt Content 构建时解析
    -> 内容查询层生成轻量摘要
    -> Nuxt 页面预渲染
    -> .output/public 静态文件
```

文章详情按需读取完整 Markdown AST，首页和列表页使用轻量摘要。搜索页通过 Nuxt Content 的 `queryCollectionSearchSections()` 在静态生成时提取博客、Wiki 与 Projects 的章节标题和正文，并结合文章元数据生成搜索索引，随静态页面数据加载到浏览器。

搜索采用文章级 AND 匹配，空格分隔的全部关键词可以分布在不同章节，忽略英文大小写并去除重复关键词。文章按标题完全匹配、标题命中词数、最佳章节标题命中词数、简介命中词数、最佳章节命中词数依次排序，同分按 URL 排序。章节只根据自身标题和正文匹配，按命中词数、章节标题完全匹配、标题命中词数和正文命中词数依次排序，同分保留原文顺序。每篇文章仅显示一个结果及最多三个去重的相关章节，摘要与高亮来自实际命中位置。支持中文、英文和 `C++`、`&&`、`||` 等字面字符。

不需要自建搜索接口或数据库服务。Nuxt Content 在客户端导航等场景下可能使用浏览器端 WASM SQLite 执行内容查询。阅读次数暂未接入统计服务。

## 本地运行

推荐使用 Node.js 22。使用 Anaconda 创建环境：

```bash
conda create -n nuxt-blog -c conda-forge nodejs=22 -y
conda activate nuxt-blog
npm install
npm run dev
```

浏览器访问终端显示的地址，通常是 <http://localhost:3000>。

规范链接使用正式域名 `https://www.muhuacang.cn`。构建已提供默认值，如设置 `NUXT_PUBLIC_SITE_URL`，请使用同一域名。

## 内容位置

- 博客文章：`content/posts/*.md`
- Wiki 条目：`content/wiki/*.md`
- 页面：`app/pages/`
- 主题变量：`app/assets/css/theme.css`
- 样式入口：`app/assets/css/app.css`；基础、布局、公共组件、页面与正文分别位于同目录的 `base.css`、`layout.css`、`components.css`、`pages.css`、`content.css`。
- 站点 SEO：`app/utils/seo.ts`
- 静态检查：`scripts/check-static-output.mjs`

## 技术文章写法

博客和 Wiki 使用相同的 MDC 语法。常用提示有 `note`、`tip`、`warning`、`important`，可包含列表、链接和行内代码。

````md
::callout{type="tip"}
运行前检查 `config.yaml` 中的数据路径。
::

::code-tabs
#python
```python [train.py]
print("ready")
```

#cpp
```cpp [main.cpp]
int main() { return 0; }
```
::

```mermaid
flowchart LR
  A[读取配置] --> B[开始训练]
```
````

单独的代码围栏也支持方括号文件名。Mermaid 使用站点主题，支持 `accTitle` 作为图片说明。内嵌配置会触发源码降级。更多示例见 [阅读组件测试样例](tests/fixtures/reading.md)。

## RSS 与索引

读者可从页脚或阅读器订阅 [博客 RSS](https://www.muhuacang.cn/rss.xml)。[Sitemap](https://www.muhuacang.cn/sitemap.xml) 收录可索引的博客、Wiki 与项目。新增文章后重新静态生成即可更新两份文件。仅供验证的内容可在 Frontmatter 设置 `seo: { robots: "noindex, follow" }` 退出收录。

博客的 `date` 表示发布日期。RSS 按规范将日期编码为当天 00:00 GMT。博客和 Wiki 的 `updated` 用于结构化数据和 Sitemap 的修改日期，缺少该字段时省略修改日期。

## 构建

```bash
npm ci
npm test
npm run typecheck
npm run build
npm run generate
npm run check:static
```

静态生成结果位于 `.output/public/`。

GitHub Actions 会自动执行单元测试、类型检查、生产构建、静态生成、HTML/XML 检查和浏览器回归。正式部署仍然只需要发布 `.output/public/`，不需要运行 Node.js 服务。

使用 `npm run typecheck` 检查 TypeScript 和 Vue 模板。`npm test` 覆盖全文搜索、目录、阅读进度及 Sitemap、RSS、Canonical 和 JSON-LD 的生成规则。安装 Chrome 后可用 `npm run test:browser` 验证静态页面交互，或设置 `CHROME_BIN` 指向本机 Chromium。浏览器测试从临时目录生成含样例的站点。

## 作者从这里开始

在项目根目录使用 Node 22 和 `npm ci`。先选集合，再从下面的最小 Frontmatter 起稿。Markdown 文件使用 UTF-8，首行是 `---`。页面地址取自 slug，文件名可以不同。同一集合中的 slug 应唯一且长期稳定。正文通常从二级标题开始，页面已显示文章标题。

| 用途 | 文件位置 | 公开 URL | 必填字段 |
| --- | --- | --- | --- |
| Blog，讲清一次实践或一个问题 | `content/posts/*.md` | `/blog/<slug>` | title、slug、description、date |
| Wiki，长期维护的主题或章节 | `content/wiki/*.md` | `/wiki/<slug>` | title、slug、description、updated |
| Projects，有实现依据的项目档案 | `content/projects/*.md` | `/projects/<slug>` | title、slug、description |

### 三个起点

以下为可复制的教学样例。发布前替换日期、主题和结论。

```md
---
title: 用 Python 检查状态更新
slug: python-state-update
description: 用一个标量算例核对状态、输入与预测值。
date: "2026-11-30"
---

## 预测一步

假设采样模型为 $x_{k+1}=x_k+u_k$。从 2 出发施加 −1，手算结果是 1。
先用这个结果核对实现，再把输入换成零，检查无输入时状态是否保持。
```

```md
---
title: 离散状态与采样周期
slug: discrete-state-sampling
description: 区分状态索引、物理时间和一次采样间隔。
updated: "2026-11-30"
---

## 从索引换算时间

若采样周期固定为 $T$，从零时刻起，第 $k$ 次采样对应 $kT$。
练习：把周期从 10 ms 改为 20 ms，比较两种情况下第十次采样的时刻。
```

```md
---
title: 标量预测器设计练习
slug: scalar-predictor
description: 记录一个用于核对单步预测的练习项目及其验收条件。
status: planned
---

## 功能边界

计划输入一个初始状态和一项控制量，返回单步预测值。
用输入 (2, −1) 与手算结果 1 比较。实现与运行记录齐备后，再填写实测结果。
```

### 元数据字典

- 三类的 title、description、slug 均为非空字符串。Blog/Wiki 的 Schema 仅规定最短长度，但正式静态检查要求 slug 只含 ASCII 字母、数字、下划线或短横线；推荐小写。Projects 强制小写 ASCII 字母或数字分段、单个短横线连接，最长 80 字符；title 最长 120、description 最长 500，均须有非空白字符。
- Blog 可选 `excerpt`、`updated`。缺省 `category: ""`、`author: 阿木木`、`tags: []`。Wiki 缺省 `category: ""`、`tags: []`、`related: []`；related 填已有 Wiki 的 **slug**。category 是单一字符串，tags、related 是字符串数组。
- Projects 缺省 `status: ongoing`、`featured: false`、`order: 999`、`technologies: []`。状态可选 planned、ongoing、completed、archived；order 为 0–99999 整数，技术栈最多 16 项，每项 1–48 字。可选 startDate、updated、github、cover。github 与 cover 均最长 240 字符。github 填真实的 HTTPS GitHub 仓库根地址；cover 须是 public/images 内实际存在的 JPG/JPEG、PNG、WebP 或 AVIF，路径段使用英文数字、短横线或下划线。精选项目按 order 后 slug 排序，首页最多三个。博客精选另由站点配置管理。
- 日期使用真实的 `YYYY-MM-DD`。无可选信息就省略字段，避免 YAML 空值。三个集合没有自定义 draft 字段；公开目录不能用来存放私稿。`repository` 不能代替 github，`date` 不能代替 Wiki 的 updated，`tags: Python` 应改为 `tags: [Python]`。
- title、description 用于页面、搜索摘要和 SEO；slug 决定规范链接。项目封面参与社交分享。RSS 收录 Blog；Sitemap 收录可索引的 Blog、Wiki、Projects。日期影响订阅排序或修改日期。验证页面可使用框架字段 `seo: { robots: "noindex, follow" }`；这并非访问控制。

### 按写作目的组织正文

| 任务 | 用什么材料起稿 | 建议组织 |
| --- | --- | --- |
| 教程 | 环境版本、最小输入、操作记录 | 目标 → 前置知识 → 原理 → 安装和步骤 → 可运行示例 → 预期与实测 → 常见问题 |
| 算法 | 明确问题、假设、推导及对照数据 | 定义符号 → 目标函数 → 推导 → 伪代码 → 实现 → 实验与局限 |
| 故障排查 | 原始报错、系统版本、最小复现 | 现象 → 假设 → 区分各个假设的检查 → 修复 → 回归证据 |
| 文献阅读 | 原文、正式链接和实际读到的段落 | 题录 → 问题 → 方法 → 实验与原文结论 → 局限 → 个人理解与待验证推测 |
| Wiki 总览 | 已有章节与先修关系 | 主题 → 路线 → 核心概念 → 章节链接 → 资料；单章按目标、定义、例题、误区、练习、相关章节编排 |
| 项目 | 仓库、可复现入口、实际进度 | 背景 → 功能 → 架构与算法 → 安装使用 → 可复现实验 → 演示 → 局限与计划 |

C++ 可按类型、对象生命周期、资源管理组织；Python 可按数据结构、模块、测试组织；Git 和 Linux 可按本地操作、协作或权限、故障恢复组织。深度学习与 Transformer 从张量形状进入网络结构，强化学习从状态与回报进入算法，控制与机器人从模型、坐标系进入预测与控制。每章使用独立 Wiki slug，再由总览链接。跨集合也使用真正的路由，例如 `[C++ 类型](/wiki/cpp)`。中文标题可用 `[状态空间](#状态空间)`；重复标题依次为 `状态空间-1`、`状态空间-2`。改标题后重新核对深链接。

### 正文速查

| 功能 | 写法或参数 | 阅读表现 |
| --- | --- | --- |
| H1–H6 | 1–6 个井号加空格 | 有 id 的正文标题进入层级目录，父项可折叠；脚注区除外。至少有两个标题才显示目录，小屏使用折叠目录 |
| 段落和强调 | 空行分段，`**粗体**`、`*斜体*`、`~~删除~~`、反斜杠转义 | 随正文换行 |
| 列表 | `- 项目`、`1. 项目`、缩进子项、`- [x] 已做` | 嵌套保留层级；任务清单表达记录状态 |
| 引用和分隔 | `> 引文`、独立一行 `---` | 不生成目录项 |
| 表格和代码 | 竖线表头加分隔行，反引号行内代码，三反引号围栏 | 宽表和代码在各自区域滚动 |
| 脚注和链接 | `结论[^a]`，另起段 `[^a]: 材料说明`；`[文字](URL)` | 同一脚注可多处引用并返回；隐藏内容定位会展开容器 |
| 数学 | `$x_k$`，独占行的 `$$` 包裹块级公式 | KaTeX；长式可分行或区域滚动。分组用 aligned，矩阵用 bmatrix，分段用 cases |
| Mermaid | 使用 mermaid 围栏，可附 `[图名]` | 按需渲染；沿用站点主题。避免内嵌 config、init、外部资源和事件 |
| 图片 | `![图意](/images/avatar.webp)` | 可打开查看器并缩放；链接内的图片保留链接行为。普通图片交给浏览器解码，正文 SVG 与项目封面的格式规则不同 |

不靠公式源代码或媒体文件名传达检索关键词。全文检索匹配标题、描述、各节标题及提取出的正文文本，代码可以被检索，数学文本取决于渲染树；没有公式语义检索。图的 caption/source，视频的 title/caption/source，Callout 标题、Details 正文及 Tabs 面板均有专门处理。标签、分类和项目技术栈不是独立全文匹配字段。只有标题生成目录项。UI 高亮随阅读位置变化；跳转隐藏命中时可展开相应折叠层及切换面板。

### 作者组件

以下是 Markdown 调用名。普通正文写默认插槽，嵌套时外层使用更多冒号，如 `:::steps` 包 `::step`。不要手写 ProsePre、ProseImg、ProseA、ReaderDetails 或内部锚点属性。组件的完整组合用法见[阅读综合样例](tests/fixtures/reading-experience.md)和[控制教程样例](tests/fixtures/control-tutorial.md)。

| 组件 | 内容与参数 |
| --- | --- |
| callout | 默认插槽支持 Markdown。`type` 和 `title` 为可选文本。note、tip、warning、important、danger、example、definition、conclusion 各有固定图标与缺省标题，未知类型回到 note |
| details | 可选字符串 title，缺省“补充说明”；布尔 open 默认关闭。正文可嵌代码、公式、图片、视频乃至另一层 details |
| tabs、code-tabs | 用独占一行的 `#linux`、`#windows` 等命名插槽；可选 labels 映射键到显示名，首个有效面板默认选中。没有 tab 子组件。切换隐藏面板时播放器释放媒体 |
| steps、step | 外层 steps 放 step，step 可设字符串 title；每步正文用默认插槽 |
| file-tree | 默认插槽写嵌套无序列表；不会读取真实目录 |
| figure | src 指向图片，alt 描述含义。可选 title、caption、source、source-url，width/height、number 可用数字或文本。默认插槽可放题注；编号手填 |
| equation | 默认插槽放块级数学；可选 label 文本及 number 数字或文本。`::equation{label="loss" number="1"}` 对应 `[式（1）](#eq-loss)`。没有全篇自动编号或 LaTeX 文献管理 |
| references、reference | 外层放 reference；每项可填 title、authors、venue、doi、url、citation、bibtex 文本及 year 文本或数字。按已有材料填写，显式提供引用或 BibTeX 可供复制 |
| video-player | 原生资源填 src，或 provider 与 id。可选 type、poster、title、caption、number、ratio（缺省 16:9）、source、sourceUrl、tracks。无内容插槽。tracks 为对象数组，每项填 src、srclang、label，可选 kind（subtitles/captions）和布尔 default |

在三个反引号之后填写 `python [train.py] {1,3-4} start=41`。文件名、起始显示行号及高亮按需使用，高亮按源码行计数。默认带复制，超过 30 行可折叠，收起保留前 20 行；`no-fold` 禁用折叠，`no-line-numbers` 隐藏行号。预加载语法包括 python、c、cpp、js、jsx、ts、tsx、vue、css、html、json、bash、shell、md、mdc、yaml。静态产物实测 PowerShell 与 SQL 保留源码、行号与复制，未产生按语法着色的 token；未知语言同样保留可读源码。跨平台命令分别标清 Shell。Mermaid 和公式的可运行组合见[控制教程](tests/fixtures/control-tutorial.md)。

### 图片与视频发布

把可公开的图片放在 `public/images/` 下，正文省略 public 前缀。文章中的路径保留实际文件名，建议使用有意义的 alt，图注写明实验条件或资料来源。图片的尺寸应与原比例相符。

**手动**：将达标 MP4、JPEG/WebP 封面、可选 WebVTT 自行命名，放入 `public/videos/published/`，构建和播放无需 FFmpeg。路径可以有中文，空格可写为 %20。推荐 H.264、yuv420p、AAC 和 Fast Start，扩展名不能证明可解码。单文件达到 20,000,000 B 提醒，超过 25,000,000 B 拦截。目录内所有文件都将公开，包括未被文章引用的文件。以下路径仅示意，换成真实资源后使用。

```md
::video-player
---
src: "/videos/published/研究/机械臂%20v1.mp4"
poster: "/videos/published/研究/独立封面.jpg"
title: "机械臂控制演示"
type: "video/mp4"
ratio: "16:9"
---
::
```

**脚本辅助**：在当前 PowerShell 会话配置工具目录。先预演，核对后去掉最后的 `--dry-run`。命令只准备站内文件并输出引用。

```powershell
$env:BLOG_MEDIA_FFMPEG_DIR = 'D:\tools\ffmpeg\bin'
node scripts/media.mjs publish 'D:\videos\robot-demo.mp4' --poster 'D:\videos\robot-demo.jpg' --title '机械臂控制演示' --category research --name robot-demo-v1 --dry-run
```

inspect 检测文件或目录，prepare 按需复用、重封装或转码，publish 安装发布文件，cover 提取封面，subtitles 检查 WebVTT 字幕，markdown 生成引用，verify-url 检查公开 HTTPS 资源。不要在正文放磁盘路径、签名参数或临时文件。外部直链填 HTTPS src；平台视频分别使用 `provider="youtube"` 配真实 11 字符 id，或 `provider="bilibili"` 配真实 BV 号。播放器按白名单构造嵌入地址。

### 发布前操作

GitHub Actions 在安装依赖后运行 `npm run check:content`。它递归读取三个正式集合，按页面 URL 解析相对链接，并检查站内资源、Wiki 相关文章和正文锚点。P0 错误会使命令退出失败；P1 阅读提醒和 P2 编辑建议可根据文件位置人工复核。草稿和临时样例应保存在三个集合之外；在正式集合中写 `draft: true` 会阻断检查。外站的实时可达性需单独抽查。

1. 将原始笔记和可公开的资源交给 AI，说明集合、主题、读者及深度。要求保留资料出处，区分推导、假设、手算、实测与个人判断。
2. 保存草稿到对应集合，检查引用的 slug、图片、字幕和视频。运行 `npm run check:content`；单篇用 `npm run check:content -- content/wiki/cpp.md`。命令只读，重复 slug 和项目来源也会跨文件核对。提醒留给作者判断，错误返回非零退出码。工具无法验证数学证明、代码结果或远程文献真伪。
3. 用 `npm run dev` 打开实际文章路由，检查显示、深浅主题、窄屏、锚点和播放。用干净检出运行 `npm run generate` 和 `npm run check:static`。若 public/videos 中还有本地原件，保留原件，在隔离检出中正式构建。
4. 人工确认公开范围，运行 `git status --short`，按文件 `git add`，核对 `git diff --cached`，再 commit 和 push 到配置的发布分支。GitHub Actions 验证仓库，EdgeOne Pages 按已有项目设置发布静态产物；推送后检查两处状态并打开正式 URL。

### 从笔记改写为不同体裁

下列正文可替换前面模板的正文。方括号内的是作者需要核实的材料。保留与文章有关的段落即可。

**Blog · 算法原理**

````md
## 问题与假设

给定离散线性模型 $x_{k+1}=Ax_k+Bu_k$，目标是在有限时域内跟踪参考状态。先注明采样周期、状态维度、输入约束，以及模型适用的工作区间。

## 滚动计算

在当前估计状态上解有限时域问题，只施加最优控制序列的第一项。下一次采样后更新初值并重新求解。伪代码应明确这一停止点。

## 对照实验

分别记录预测时域、求解器容差和单步求解时间。[填入日志与对照设置]。没有时延记录时，将实时性列为待验证问题。
````

**Blog · 问题排查**

````md
## 现象与复现环境

[贴出系统、版本、运行目录、最小输入和脱敏后的原始报错]。写明同一操作在哪个环境可以成功。

## 区分两个原因

若怀疑 Python 解释器与安装包的位置不一致，在发生错误的终端运行下列命令，保留实际输出。

```bash
python -c "import sys; print(sys.executable)"
python -m pip --version
```

## 验证修复

使用相同输入重试原命令，对比前后输出。[记录仍未解决的差异]。
````

**Blog · 文献阅读**

```md
## 文献与问题

[按原文填写题名、作者、年份和正式链接]。论文试图解决什么问题？列出一个原文明确采用的假设，并标记页码或小节。

## 原文报告的证据

[从具体表格或图中抄录指标、单位、基线、数据集和实验条件]。说明指标支持哪一条结论。

## 我的理解与待验证问题

[用自己的话解释方法]。若将该方法用于我的任务，需要重新验证[具体条件]。DOI 只在原文或出版方提供时填写。
```

**Wiki · 总览**

```md
## 主题与起点

本主题按“先掌握状态表示，再实现更新，最后分析误差”的顺序学习。开始前应能说明变量的数据类型与取值范围。

## 路线

1. 在 [C++ 知识条目](/wiki/cpp) 中复习变量与函数参数。
2. 给一个标量状态选取初值，手算一次离散更新。
3. 将手算步骤改成函数，把输入域和边界条件写成例题。

## 自查

能否解释改变采样周期后哪些量必须重新估计？有了实际章节后，再将第 2、3 项替换成对应 Wiki 链接。
```

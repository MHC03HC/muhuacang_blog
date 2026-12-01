---
title: 技术阅读增强验收
slug: reading-experience-fixture
description: V2.1-C 独立阅读样例
updated: 2026-11-29
seo:
  robots: noindex, follow
---

# 普通 Markdown

普通段落保留 **粗体**、[代码章节链接](#代码与差异) 和 [独立的公式引用](#eq-energy)。

- 普通列表
- 第二项

> 普通引用保留原义。

| 项目 | 状态 |
| --- | --- |
| Markdown | 可读 |

## 代码与差异


```python [very-long-training-pipeline-configuration-filename-that-should-truncate.py] {1,3-4,99999999-99999999,garbage} start=41
import torch

	value = 3
print(value)

```

```text no-line-numbers
plain text
with another line
```

```unrecognized-fixture-lang
first

second
```

```diff [changes.diff]
--- a/main.txt
+++ b/main.txt
@@ -1,2 +1,2 @@
-旧值
+新值
 保留
```

```text [long.txt]
Line 1
Line 2
xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
Line 4
Line 5
Line 6
Line 7
Line 8
Line 9
Line 10
Line 11
Line 12
Line 13
Line 14
Line 15
Line 16
Line 17
Line 18
Line 19
Line 20
Line 21
Line 22
Line 23
Line 24
Line 25
Line 26
Line 27
Line 28
Line 29
Line 30
Line 31
Line 32
Line 33
Line 34
Line 35
```

```text [always-open.txt] no-fold
Unfolded 1
Unfolded 2
Unfolded 3
Unfolded 4
Unfolded 5
Unfolded 6
Unfolded 7
Unfolded 8
Unfolded 9
Unfolded 10
Unfolded 11
Unfolded 12
Unfolded 13
Unfolded 14
Unfolded 15
Unfolded 16
Unfolded 17
Unfolded 18
Unfolded 19
Unfolded 20
Unfolded 21
Unfolded 22
Unfolded 23
Unfolded 24
Unfolded 25
Unfolded 26
Unfolded 27
Unfolded 28
Unfolded 29
Unfolded 30
Unfolded 31
```


::code-tabs
---
labels:
  train: 训练脚本
  config: 配置文件
---
#train

```python [train.py]
print("train")
```

#config
```yaml [config.yaml]
fixtureHiddenCode: true
```
::


## 图片与图表

![普通本地图]( /images/avatar.webp "原始图片标题")

![无图示例](/images/reading-missing.webp)

![远程示例](https://fixture-images.example.test/sample.webp "远程图")

[![链接图片](/images/avatar.webp)](/about)

::figure{src="/images/avatar.webp" alt="图示替代文本" number="1" caption="手动独立题注" source="示例来源" source-url="https://example.com/reference" width="128" height="128"}
::

::figure{src="/images/avatar.webp" alt="来源安全测试" source="危险链接文字" source-url="javascript:invalid"}
::


```mermaid [安全流程]
flowchart LR
  A[输入] --> B[输出]
```

```mermaid
---
config:
  theme: dark
---
flowchart LR
  A --> B
```


## 扩展组件

:::steps
::step{title="准备环境"}
先核对列表、图片与公式 $x^2$。

- 第一个检查项
- 第二个检查项

![步骤图片](/images/avatar.webp)


```bash
echo ready
```

::

::step{title="运行"}
在本地运行命令。
::
:::

:::details{title="外层推导"}
### 外层章节

收录 outerDisclosureNeedle。

::details{title="内层推导"}
### 隐藏推导章节

收录 nestedDisclosureNeedle，并使用 $a+b$。
::
:::

::details{title="默认展开" open}
已展开的补充内容。
::

::file-tree
- 项目/
  - src/
    - &lt;特殊 & 名称&gt;.ts
    - 这是一段用于检查换行的中文超长目录名称-this-is-a-very-long-and-unbroken-filename-for-mobile.png
  - README.md
::

::tabs
---
labels:
  linux: Linux
  windows: Windows
---
#linux
### Linux 小节

Linux 内容和 $x^2$。

#windows
### Windows 隐藏小节

搜索词 hiddenWindowsNeedle，便于验证跳转。

| 项目 | 内容 |
| --- | --- |
| Shell | PowerShell |
::

::tabs
#first
第一个面板。

#second
无标题面板词 panelBodyOnlyNeedle。
::

::callout{type="danger" title="请先确认"}
危险提示正文。
::

::callout{type="example"}
示例正文。
::

::callout{type="definition"}
定义正文。
::

::callout{type="conclusion"}
结论正文。
::

::callout{type="unknown"}
未知类型回退。
::

## 数学、脚注及引用

::equation{label="energy" number="1"}

$$
E = mc^2
$$

::

Transformer 使用自注意力机制。[^transformer] 再次引用。[^transformer]

单独引用的脚注。[^single]

[^transformer]: Vaswani et al., 2017.
[^single]: 仅有一个返回位置。

:::references
::reference
---
title: Attention Is All You Need
authors: Vaswani et al.
year: 2017
venue: NeurIPS
doi: 10.48550/arXiv.1706.03762
url: https://arxiv.org/abs/1706.03762
citation: Vaswani et al. Attention Is All You Need. NeurIPS, 2017.
bibtex: |
  @article{vaswani2017,
    title={Attention Is All You Need},
    year={2017}
  }
---
::
:::

## 样例结束

检查阅读进度及页尾布局。


## C++ 的输入参数与状态更新

设状态为 $x$、增量为 $u$。下面两种写法都产生新状态，不修改调用方保存的旧值。用 $x=2,u=-1$ 手算，再考虑整型溢出时这个类比的边界。

C++

```cpp [state.cpp]
int advance(int x, int u) { return x + u; }
```

Python

```python [state.py]
def advance(x, u):
    return x + u
```

先读 [C++ 基础](/wiki/cpp)，再回到[代码与差异](#代码与差异)比较两种语言的值传递语义。

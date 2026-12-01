## 从状态到控制量

用标量系统检查预测维度。取 $A=B=1$，若当前状态为 2、控制量为 −1，下一状态应为 1。下面的脚本可用于核对这个算例。[^model]

```python [predict.py] {2}
def predict(x, u):
    return x + u

print(predict(2, -1))
```

| 输入状态 | 控制量 | 手算下一状态 |
| --- | --- | --- |
| 2 | −1 | 1 |

- [x] 确认矩阵维度
  - 状态与控制量分开记录
- [ ] 替换为实际采样模型

::callout{type="definition"}
预测模型中的离散步长应与采样周期一致。
::

::details{title="对照模型"}
### 机械臂坐标变换

$$
{}^0T_1=\begin{bmatrix}R&p\\0&1\end{bmatrix}
$$

::

::tabs
#model
状态空间模型为 $x_{k+1}=Ax_k+Bu_k$。

#cost
有限时域 MPC 在给定输入约束下求解

$$
\min_{u_{0:H-1}}\sum_{k=0}^{H-1}\left(\|x_k-r_k\|_Q^2+\|u_k\|_R^2\right).
$$
::

## 比较优化目标

PPO 中 $r$ 表示新旧策略的概率比，$\hat A$ 表示优势估计。

$$
L^{\mathrm{clip}}=\mathbb E_t[\min(r_t\hat A_t,\operatorname{clip}(r_t,1-\epsilon,1+\epsilon)\hat A_t)].
$$

SAC 最大化含熵的折扣回报。下式中 $\alpha$ 为温度。

$$
J(\pi)=\mathbb E_\pi\sum_{t=0}^{\infty}\gamma^t[r_t-\alpha\log\pi(a_t\mid s_t)].
$$

固定策略的 Bellman 关系与注意力算子分别为

$$
\begin{aligned}
V^\pi(s)&=\mathbb E_\pi[r+\gamma V^\pi(s')\mid s],\\
\operatorname{Attention}(Q,K,V)&=\operatorname{softmax}(QK^\top/\sqrt{d_k})V.
\end{aligned}
$$

iLQR 在名义轨迹附近对局部目标作二阶近似，其中 $z$ 拼接状态和控制的扰动。

$$
Q(z)\approx Q(0)+\nabla Q(0)^\top z+\tfrac12 z^\top \nabla^2Q(0) z.
$$

另可用下式核对分段、积分、极限和偏导排版。

$$
g(x)=\begin{cases}\int_0^x t\,dt & x>0\\0 & x\le0\end{cases},
\qquad \lim_{h\to0}\frac{g(x+h)-g(x)}{h}=\frac{\partial g}{\partial x}.
$$

![站点头像，用于检验本地图片路径](/images/avatar.webp)

延伸阅读见 [C++ 知识页](/wiki/cpp) 与 [本站公开源码](https://github.com/MHC03HC/muhuacang_blog)。

[^model]: 此处采用离散时间标量模型，仅用于检查实现。

```mermaid [滚动控制]
flowchart LR
  X[估计状态] --> S[求解] --> U[施加首个控制量] --> X
```

```mermaid [训练交互]
sequenceDiagram
  participant A as Actor
  participant C as Critic
  A->>C: 评估动作
  C-->>A: 更新信号
```

```mermaid [协作流程]
stateDiagram-v2
  [*] --> Draft
  Draft --> Review
  Review --> Merged
```

```mermaid [机械臂控制]
classDiagram
  Controller --> Robot
  Controller : update()
```

```mermaid [训练计划]
gantt
  dateFormat YYYY-MM-DD
  section Training
  Collect :a, 2026-01-01, 1d
  Update :after a, 1d
```

```mermaid [实验记录]
erDiagram
  RUN ||--o{ SAMPLE : contains
```

```mermaid [编码器]
flowchart LR
  E[Embedding] --> A[Attention] --> F[FFN]
```

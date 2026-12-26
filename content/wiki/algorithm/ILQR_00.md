---
title: "iLQR 概览"
slug: ilqr-overview
topicIndex: true
description: "从有限时域 LQR 到 iLQR，串起代价、反馈增益与反向递推。"
category: 算法学习
updated: "2026-12-24"
tags:
  - "iLQR"
  - "最优控制"
  - "学习笔记"
---

# ILQR

## 1\.基础知识

### 1\.1权重影响

$ J=w_p(p-p_{\mathrm{target}})^2+w_u u^2 $

- 增大位置误差$w_p
$权重，系统更倾向于接近目标位置。

- 增大控制量$w_u
$权重，系统更倾向于减少控制输入。

### 1\.2优化目标

$ \min_U J= \sum_{k=0}^{N-1}l(x_k,u_k)+l_f(x_N) $

其中还需要满足$x_{k+1}=f(x_k,u_k) $

- **阶段代价**：$ l(x_k,u_k) $评价机械臂在每一个时间步的运动表现

- **终端代价：**$l_f(x_N) $评价机械臂最终是否完成目标

整个最优控制问题可以归纳为一句话：**在已知初始状态和系统模型的情况下，寻找一组控制输入，使得未来整个运动过程的累计代价最小。**

## 2\.LQR

**LQR **（Linear Quadratic Regulator）是针对线性系统和二次型代价函数设计的最优控制方法。

### 2\.1线性系统

离散线性系统可以表示为：

$x_{k+1}=Ax_k+Bu_k$

其中：

- $A$：状态转移矩阵，描述当前状态对下一状态的影响。

- $B$：控制输入矩阵，描述控制量对下一状态的影响。

举一个简单的例子，假设一个物体只能沿直线移动，其状态由位置和速度组成：

$x= \begin{bmatrix} p\\ v \end{bmatrix} $

控制量为加速度：

$u=a $

根据基础物理学公式，假设一个时间步内加速度恒定：

$p_{k+1}=p_k+v_k\Delta t+ \frac{1}{2}u_k\Delta t^2 $

$v_{k+1}=v_k+u_k\Delta t $

将两个公式组合为矩阵形式：

$ \begin{bmatrix} p_{k+1}\\ v_{k+1} \end{bmatrix} = \underbrace{ \begin{bmatrix} 1&\Delta t\\ 0&1 \end{bmatrix}}_{A} \begin{bmatrix} p_k\\ v_k \end{bmatrix} + \underbrace{ \begin{bmatrix} \frac{1}{2}\Delta t^2\\ \Delta t \end{bmatrix}}_{B} u_k $

这就是一个典型的线性系统。

### 2\.2二次线性系统

LQR 的标准有限时域代价函数为：

$ J=\frac12 x_N^TQ_fx_N+ \frac12\sum_{k=0}^{N-1} (x_k^TQx_k+u_k^TRu_k) $

其中，假设状态已经表示为相对于目标平衡状态的误差，控制量也采用相应的偏差坐标。

通常要求 $Q$ 和 $Q_f$ 为半正定矩阵，$R$ 为正定矩阵。

例如：

$Q= \begin{bmatrix} 100&0\\ 0&10 \end{bmatrix} $

那么：

$ x^TQx=100p^2+10v^2 $

这里位置误差对应的权重为 100，速度误差对应的权重为 10。

### 问题一：这几个矩阵的维度是怎么确定的？

### 2\.3LQR求解的是什么？

对于标准的有限时域 LQR 问题，其最优反馈控制律为：

$u_k^*=-K_kx_k$

其中 $K_k$ 被称为反馈增益矩阵（Feedback Gain Matrix）。

$K_k\in\mathbb R^{7\times14} $

这意味着，当我们获得机械臂的当前状态误差之后，可以通过矩阵乘法得到最优控制输入。

而 $K_k$ 可以通过黎卡提方程（Riccati Equation）从终端时刻向前递推求得。

$ P_N=Q_f 
$

$ K_k=(R+B^TP_{k+1}B)^{-1} B^TP_{k+1}A $

$
 P_k=Q+A^TP_{k+1}A- A^TP_{k+1}BK_k $

目前不需要强行记住这些公式，先理解它的核心意义：**LQR 利用未来状态的代价信息，计算当前时刻的最优反馈控制策略。**

## 3\.ILQR

针对非线性系统，iLQR 的思路是：在当前参考轨迹附近，将非线性系统近似为线性系统，将代价函数近似为二次型函数，再利用类似 LQR 的方法计算改进量，随后重新进行近似与优化。

### 3\.1局部线性化

假设非线性函数为：

$f(x)=\sin x $

虽然整个函数是非线性的，但是在某一点附近，我们可以使用一条直线近似该函数。

使用一阶泰勒展开，可以得到：

$ f(x)\approx f(\bar x)+ f'(\bar x)(x-\bar x) $

对于具有状态量和控制量的多变量非线性系统：

$x_{k+1}=f(x_k,u_k) $

在参考状态和参考控制量附近展开：

$\begin{aligned} f(x_k,u_k)\approx {}& f(\bar x_k,\bar u_k)\\ &+A_k(x_k-\bar x_k)\\ &+B_k(u_k-\bar u_k) \end{aligned} $      （1）

其中：

$A_k=\left. \frac{\partial f}{\partial x} \right|_{\bar x_k,\bar u_k} $

$B_k=\left. \frac{\partial f}{\partial u} \right|_{\bar x_k,\bar u_k} $

定义状态偏差和控制偏差：

$ \delta x_k=x_k-\bar x_k $

$\delta u_k=u_k-\bar u_k $

当参考轨迹满足原始动力学方程时，带入（1）式可以得到：

$ \delta x_{k+1}\approx A_k\delta x_k+B_k\delta u_k $

现在，原本的非线性动力学系统就被近似转换成了一个局部线性系统。

这就是 iLQR 中 Linear 的来源。

### 3\.2**代价函数二次近似**

如果原始代价函数不是二次型函数，就在当前参考点进行二阶泰勒展开：

$\begin{aligned} l(x,u)\approx {}&l(\bar x,\bar u)\\ &+l_x^T\delta x+l_u^T\delta u\\ &+\frac12\delta x^Tl_{xx}\delta x\\ &+\delta u^Tl_{ux}\delta x\\ &+\frac12\delta u^Tl_{uu}\delta u \end{aligned} $

其中，一阶偏导数用于描述代价函数的变化方向，二阶偏导数用于描述代价函数的曲率。

至此，我们已经完成了两个重要操作：

现在就可以利用 LQR 的思想求解局部最优控制策略。

但是，由于这只是局部近似，求解之后需要更新参考轨迹，并再次线性化，直到算法收敛。

这就是 iLQR 中 Iterative 的来源。该方法由 Weiwei Li 和 Emanuel Todorov 在 2004 年发表的相关论文中提出，其核心正是围绕名义轨迹反复进行局部近似与反馈控制优化。

### 3\.3传播

#### 3\.3\.1反向传播

从终端时刻开始，将未来代价信息向前递推

反向传播主要是为了计算两个增益：

前馈增益$k_k=-Q_{uu}^{-1}Q_u
 $，改进原来的控制输入

反馈增益$K_k=-Q_{uu}^{-1}Q_{ux}$，根据新旧状态的偏差修正控制量

结合起来可以得到局部控制增量：

$\delta u_k=k_k+K_k\delta x_k$

注意，这里采用的 $K_k$ 已经包含负号，因此与前面标准 LQR 中 $u=-Kx$ 的符号约定有所区别。

#### 3\.1\.2前向传播

从初始时刻开始：

$0\rightarrow1\rightarrow\cdots\rightarrow N $

利用反向传播得到的控制策略更新控制序列：

$u_k^{\mathrm{new}}= \bar u_k+\alpha k_k+ K_k(x_k^{\mathrm{new}}-\bar x_k) $

然后通过原始的非线性模型更新状态：

$x_{k+1}^{\mathrm{new}}= f(x_k^{\mathrm{new}},u_k^{\mathrm{new}}) $

其中，$\alpha$ 是线搜索步长，一般尝试若干个不超过 1 的正数。

### 问题二：这些公式的原理

### 问题三：为什么每次都需要重新计算动力学偏导数，代价函数偏导数

### 3\.4核心数学原理：动态规划

#### 3\.4\.1价值（代价）函数

假设机械臂需要经过 100 个时间步完成寻孔任务。

当前处于第 60 个时间步，那么从当前状态开始，采用最优控制策略完成剩余任务所需要付出的最小累计代价是多少？

这个最小累计代价就是价值函数：

$ V_k(x_k)= \min_{u_k,\ldots,u_{N-1}} \left[ \sum_{i=k}^{N-1}l(x_i,u_i)+l_f(x_N) \right] $

价值函数描述的是：**从当前状态出发，未来能够达到的最小累计代价。**

在终端时刻，没有后续的控制量，因此：

$V_N(x_N)=l_f(x_N) $

这也是反向传播从终端时刻开始的原因。

#### 3\.4\.2贝尔曼方程

根据动态规划原理：

$V_k(x_k)= \min_{u_k} \left[ l(x_k,u_k)+V_{k+1}(f(x_k,u_k)) \right] $

也就是说：

$\text{最优总代价} = \min(\text{当前代价}+\text{未来最优代价})$

为了方便后续推导，我们定义状态动作价值函数：

$Q_k(x_k,u_k)= l(x_k,u_k)+V_{k+1}(f(x_k,u_k)) $

注意，这里的 $Q_k(x_k,u_k)$ 是一个函数，并不是前面 LQR 中的状态权重矩阵 $Q$。

#### 3\.4\.3**Q 函数的二阶展开**

将 Q 函数在当前参考轨迹附近进行二阶近似：

$\begin{aligned} Q(\delta x,\delta u)\approx {}& Q_0+Q_x^T\delta x+Q_u^T\delta u\\ &+\frac12\delta x^TQ_{xx}\delta x\\ &+\delta u^TQ_{ux}\delta x\\ &+\frac12\delta u^TQ_{uu}\delta u \end{aligned} $

在 iLQR 忽略动力学二阶导数项的近似下，可以得到以下五个核心公式。

一阶偏导数

$ Q_x=l_x+A^TV_x' $

$Q_u=l_u+B^TV_x' $

二阶偏导数

$Q_{xx}=l_{xx}+A^TV_{xx}'A $

$Q_{uu}=l_{uu}+B^TV_{xx}'B $

$Q_{ux}=l_{ux}+B^TV_{xx}'A $

其中，撇号表示下一时间步的价值函数导数。

#### 3\.4\.4**求解最优控制增量**

为了让 Q 函数最小，需要对控制增量求导，并令其等于零：

$\frac{\partial Q}{\partial\delta u} =Q_u+Q_{uu}\delta u+Q_{ux}\delta x =0 $

整理得到：

$Q_{uu}\delta u=-Q_u-Q_{ux}\delta x $

假设 $Q_{uu}$ 正定：

$\delta u^*= -Q_{uu}^{-1}Q_u -Q_{uu}^{-1}Q_{ux}\delta x $

令：

$k=-Q_{uu}^{-1}Q_u $

$K=-Q_{uu}^{-1}Q_{ux} $

最终得到：

$\boxed{\delta u^*=k+K\delta x} $

这就是前面介绍的前馈增益与反馈增益的数学来源。

将最优控制增量代回 Q 函数后，可以进一步得到当前时刻的价值函数导数：

$V_x=Q_x-Q_{ux}^TQ_{uu}^{-1}Q_u$

$V_{xx}=Q_{xx}-Q_{ux}^TQ_{uu}^{-1}Q_{ux} $

### 问题四：这部分是怎么带入计算的呢？

再将当前时刻的价值函数信息传递给上一时刻，持续进行递推，这就构成了完整的反向传播过程。

工程实现中，通常使用线性方程求解或矩阵分解代替显式矩阵求逆，并采用正则化处理数值稳定性问题。




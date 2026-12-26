---
title: "梯度、雅可比矩阵与海森矩阵"
slug: ilqr-derivatives
description: "区分动力学与代价的导数，并推导末端误差的梯度。"
category: 算法学习
updated: "2026-12-24"
tags:
  - "iLQR"
  - "最优控制"
  - "学习笔记"
---

# 梯度、雅可比矩阵与海森矩阵

## 01. 学习目标

上一课建立了状态空间模型、动力学方程、轨迹展开以及有限时域代价函数。本课从一元函数求导开始，依次学习偏导数、梯度、雅可比矩阵、链式法则、海森矩阵和正定性，并将它们应用于七自由度机械臂的最优控制建模。

本课结束后，应能够独立计算离散动力学的一阶导数和代价函数的一阶、二阶导数，并判断各个矩阵的维度。

| 数学工具 | 主要含义 | iLQR 中的用途 |
|---|---|---|
| 梯度 | 标量函数对各输入的一阶导数 | 代价函数的一阶近似 |
| 雅可比矩阵 | 向量函数各输出对各输入的一阶导数 | 动力学局部线性化 |
| 海森矩阵 | 标量函数的二阶偏导数 | 代价函数的二次近似 |

## 02. 一元函数与导数

### 2.1 导数的定义

设标量函数为 $f(x)=x^2$。导数描述函数在某一点的瞬时变化率。

$$
f'(x)=\lim_{\Delta x\to 0}\frac{f(x+\Delta x)-f(x)}{\Delta x}
$$

代入原函数：

$$
\begin{aligned}
f'(x)&=\lim_{\Delta x\to0}\frac{(x+\Delta x)^2-x^2}{\Delta x}\\
&=\lim_{\Delta x\to0}(2x+\Delta x)\\
&=2x
\end{aligned}
$$

| 求导点 | 函数值 | 导数 | 局部减小函数值的方向 |
|---|---|---|---|
| $x=-2$ | $4$ | $-4$ | 正方向 |
| $x=0$ | $0$ | $0$ | 一阶导数为零 |
| $x=2$ | $4$ | $4$ | 负方向 |

导数为零表示一阶变化率为零，但对一般函数而言，并不必然表示最小值。

### 2.2 机械臂中的导数

关节角度对时间的一阶导数为角速度，二阶导数为角加速度。

$$
\dot q=\frac{dq}{dt},\qquad \ddot q=\frac{d^2q}{dt^2}
$$

代价函数对控制输入的导数则描述控制输入变化时，代价的变化率，而不是机械臂的运动速度。

$$
\frac{dJ}{du}
$$

## 03. 多元函数与偏导数

给定一个具有两个输入和一个输出的函数：

$$
J(x,y)=x^2+2y^2
$$

对某一个变量求偏导时，将其他独立变量视为常数。

$$
\frac{\partial J}{\partial x}=2x,\qquad
\frac{\partial J}{\partial y}=4y
$$

在点 $(x,y)=(1,2)$ 处，两个偏导数分别为 $2$ 和 $8$。对于相同的微小正向变量增量，第二个变量对代价的一阶影响更大。该比较以当前坐标及其数值尺度为前提。

| 对比 | 普通导数 | 偏导数 |
|---|---|---|
| 符号 | $df/dx$ | $\partial f/\partial x$ |
| 典型函数 | $f(x)$ | $f(x,y)$ |
| 含义 | 自变量的变化率 | 固定其他独立变量后的变化率 |

## 04. 梯度（Gradient）

### 4.1 梯度的定义

梯度就是将标量函数对所有输入变量的一阶偏导数组合成一个向量。本课程统一使用列向量梯度约定。

设 $z=[z_1,\ldots,z_n]^T\in\mathbb{R}^n$，标量函数 $f:\mathbb{R}^n\to\mathbb{R}$ 的梯度为：

$$
\nabla_z f=\begin{bmatrix}
\frac{\partial f}{\partial z_1}\\
\vdots\\
\frac{\partial f}{\partial z_n}
\end{bmatrix}\in\mathbb{R}^n
$$

对于前面的二元函数：

$$
\nabla J=\begin{bmatrix}2x\\4y\end{bmatrix}
$$

在 $(1,2)$ 处：

$$
\nabla J(1,2)=\begin{bmatrix}2\\8\end{bmatrix}
$$

在给定欧氏坐标与范数下，梯度方向是函数局部上升最快的方向，负梯度是局部下降最快的方向。若梯度非零，单位最速下降方向为：

$$
d=-\frac{\nabla J}{\|\nabla J\|_2}
$$

### 4.2 梯度下降的直观理解

$$
z^{\mathrm{new}}=z-\alpha\nabla J(z)
$$

其中 $\alpha>0$ 为步长。取初始点 $z=[1,2]^T$，步长 $\alpha=0.1$：

$$
z^{\mathrm{new}}=\begin{bmatrix}1\\2\end{bmatrix}-0.1\begin{bmatrix}2\\8\end{bmatrix}=\begin{bmatrix}0.8\\1.2\end{bmatrix}
$$

更新前的代价为 $J=9$，更新后的代价为 $J=3.52$。步长太大时也可能导致代价增大，因此实际优化需要选择合适步长。iLQR 并不是普通梯度下降，而是进一步利用局部曲率与时间结构。

### 4.3 代价函数的状态梯度和控制梯度

设单关节状态为 $x=[q,v]^T$，其中 $v=\dot q$，控制输入为标量 $u$，目标状态为 $[1,0]^T$。

$$
l(x,u)=\frac{1}{2}\left[10(q-1)^2+2v^2+u^2\right]
$$

分别对状态和控制量求偏导：

$$
l_x=\frac{\partial l}{\partial x}=\begin{bmatrix}10(q-1)\\2v\end{bmatrix},\qquad l_u=\frac{\partial l}{\partial u}=u
$$

当 $q=0.6$、$v=0.5$、$u=0.2$ 时：

$$
l_x=\begin{bmatrix}-4\\1\end{bmatrix},\qquad l_u=0.2
$$

位置梯度为负，说明保持其他变量不变、增加少量关节位置会降低当前阶段代价。速度与控制梯度为正，说明减小这些变量有助于降低当前阶段代价。这些偏导描述局部代价变化，并不表示真实机械臂可以独立、瞬时改变所有状态；实际控制仍然必须满足动力学。

## 05. 雅可比矩阵（Jacobian Matrix）

### 5.1 从标量输出推广到向量输出

梯度用于一个标量输出；若函数有多个输出，则需要将每个输出对所有输入的偏导数排列为矩阵。

对于 $f:\mathbb{R}^n\to\mathbb{R}^m$：

$$
f(z)=\begin{bmatrix}f_1(z)\\\vdots\\f_m(z)\end{bmatrix}
$$

雅可比矩阵定义为：

$$
J_f=\frac{\partial f}{\partial z}=\begin{bmatrix}
\frac{\partial f_1}{\partial z_1}&\cdots&\frac{\partial f_1}{\partial z_n}\\
\vdots&\ddots&\vdots\\
\frac{\partial f_m}{\partial z_1}&\cdots&\frac{\partial f_m}{\partial z_n}
\end{bmatrix}\in\mathbb{R}^{m\times n}
$$

行数等于输出维度，列数等于输入维度。第 $i$ 行、第 $j$ 列表示第 $i$ 个输出对第 $j$ 个输入的局部变化率。

在本课程约定下，标量函数的雅可比矩阵是行向量，等于其列梯度的转置。

### 5.2 手算一个雅可比矩阵

$$
f(x,y)=\begin{bmatrix}x^2+y\\xy\end{bmatrix}
$$

对每个输出分别求偏导：

$$
J_f=\begin{bmatrix}2x&1\\y&x\end{bmatrix}
$$

在 $(1,2)$ 处：

$$
J_f(1,2)=\begin{bmatrix}2&1\\2&1\end{bmatrix}
$$

若输入增量为 $\delta z=[0.1,0.05]^T$，则输出的一阶预测增量为：

$$
\delta f\approx J_f\delta z=\begin{bmatrix}0.25\\0.25\end{bmatrix}
$$
此处的一阶增量是根据导数的定义来计算的。

原输出为 $[3,2]^T$，新输出的一阶预测为 $[3.25,2.25]^T$，实际输出为 $[3.26,2.255]^T$。两者的差异来自被忽略的高阶项。

### 5.3 iLQR 为什么需要两个雅可比矩阵

离散动力学具有两个输入组：当前状态和当前控制量。

$$
x_{k+1}=f(x_k,u_k)
$$

定义状态雅可比矩阵和控制雅可比矩阵：

$$
A_k=\left.\frac{\partial f}{\partial x}\right|_{(\bar x_k,\bar u_k)},\qquad B_k=\left.\frac{\partial f}{\partial u}\right|_{(\bar x_k,\bar u_k)}
$$

其中 $\bar x_k$ 和 $\bar u_k$ 为当前名义轨迹上的状态与控制量。若名义轨迹满足原始动力学，局部状态偏差满足：

$$
\delta x_{k+1}\approx A_k\delta x_k+B_k\delta u_k
$$

这两个矩阵分别描述当前状态偏差和控制输入偏差对下一状态的影响。

### 5.4 线性动力学的导数

上一课的恒加速度精确离散模型为：

$$
f(x,u)=\begin{bmatrix}q+v\Delta t+\frac{1}{2}u\Delta t^2\\v+u\Delta t\end{bmatrix}
$$

因此，对状态量求导：

$$
A=\frac{\partial f}{\partial x}=\begin{bmatrix}1&\Delta t\\0&1\end{bmatrix},\qquad B=\frac{\partial f}{\partial u}=\begin{bmatrix}\frac{1}{2}\Delta t^2\\\Delta t\end{bmatrix}
$$

线性模型的雅可比矩阵不随状态和控制输入变化。

### 5.5 非线性单关节动力学的导数

考虑一个简化的受重力与阻尼影响的旋转关节模型。设 $c>0$ 为重力项系数，$b\geq0$ 为阻尼系数，$u$ 为等效角加速度输入（不是直接的力矩）。

$$
\begin{aligned}
\dot q&=v\\
\dot v&=-c\sin q-bv+u
\end{aligned}
$$

使用前向欧拉法离散化：

$$
f(x,u)=\begin{bmatrix}q+\Delta t\,v\\v+\Delta t(-c\sin q-bv+u)\end{bmatrix}
$$

逐项求导得到：

$$
A_k=\begin{bmatrix}1&\Delta t\\-c\Delta t\cos q_k&1-b\Delta t\end{bmatrix},\qquad B_k=\begin{bmatrix}0\\\Delta t\end{bmatrix}
$$

取 $\Delta t=0.1$、$c=2$、$b=0.2$ 和 $q_k=\pi/3$：

$$
A_k=\begin{bmatrix}1&0.1\\-0.1&0.98\end{bmatrix},\qquad B_k=\begin{bmatrix}0\\0.1\end{bmatrix}
$$

由于重力项与关节角度有关，状态雅可比矩阵会随名义轨迹改变。这正是非线性系统需要反复线性化的原因之一。

注意：iLQR 所需的是离散状态转移函数的雅可比矩阵，不应直接将连续时间动力学的导数当作离散矩阵。若采用前向欧拉法，则：

$$
A_k=I+\Delta t\frac{\partial f_c}{\partial x},\qquad B_k=\Delta t\frac{\partial f_c}{\partial u}
$$

若采用其他积分方法，则应对相应的离散状态转移函数求导。

## 06. 链式法则与机械臂末端代价

七自由度机械臂的任务通常定义在末端空间，而控制变量可能定义在关节空间，因此需要借助链式法则传递导数。

设末端位置为 $p=h(q)$，末端位置误差为 $e_p=h(q)-p_d$，对称权重矩阵为 $W_p$。

$$
l_p(q)=\frac{1}{2}e_p^TW_pe_p
$$

定义位置雅可比矩阵 $J_p(q)=\partial h/\partial q$，则：

$$
\nabla_q l_p=J_p(q)^TW_pe_p
$$

对于三维位置和七维关节向量，$J_p\in\mathbb{R}^{3\times7}$，所得梯度属于 $\mathbb{R}^7$。

单关节案例：设末端在某个方向的位置为 $p=L\sin q$，标量权重为 $w>0$。

$$
l_p(q)=\frac{1}{2}w(L\sin q-p_d)^2
$$

根据链式法则：

$$
\frac{dl_p}{dq}=w(L\sin q-p_d)L\cos q
$$

这说明末端位置误差可以通过运动学导数转换为关节空间中的代价梯度。末端运动学雅可比矩阵与离散动力学的雅可比矩阵都属于雅可比矩阵，但描述的是不同函数，不可混为一谈。

## 07. 海森矩阵（Hessian Matrix）

### 7.1 从一阶导数到二阶导数

一阶导数描述变化率，二阶导数描述变化率本身如何变化。

对于 $f(x)=x^2$：

$$
f'(x)=2x,\qquad f''(x)=2
$$

对于 $f(x)=-x^2$：

$$
f'(x)=-2x,\qquad f''(x)=-2
$$

两者在 $x=0$ 处的一阶导数都是零，但前者为最小值点，后者为最大值点。二阶信息有助于判断局部曲率。

### 7.2 多元函数的海森矩阵

对于标量函数 $f(z)$，将各变量之间的二阶偏导数排列成矩阵：

$$
H_f=\nabla_z^2 f=\begin{bmatrix}
\frac{\partial^2f}{\partial z_1^2}&\cdots&\frac{\partial^2f}{\partial z_1\partial z_n}\\
\vdots&\ddots&\vdots\\
\frac{\partial^2f}{\partial z_n\partial z_1}&\cdots&\frac{\partial^2f}{\partial z_n^2}
\end{bmatrix}\in\mathbb{R}^{n\times n}
$$

如果函数的二阶偏导数连续，则混合偏导可以交换顺序，海森矩阵是对称矩阵。

对于函数：

$$
J(x,y)=x^2+2y^2+xy
$$

梯度与海森矩阵分别为：

$$
\nabla J=\begin{bmatrix}2x+y\\x+4y\end{bmatrix},\qquad H=\begin{bmatrix}2&1\\1&4\end{bmatrix}
$$

对角元素描述每个变量自身的二阶变化，非对角元素描述变量间的局部二阶耦合。

### 7.3 正定性与最小值判断

对于实对称矩阵 $H$，若对任意非零向量 $d$ 均满足 $d^THd>0$，则称 $H$ 为正定矩阵，记为 $H\succ0$。

在梯度为零的驻点处，若海森矩阵正定，则该点是严格局部最小值；若负定，则是严格局部最大值；若不定，则是鞍点。若海森矩阵仅半正定，则二阶条件本身通常不足以确定驻点性质。

| 函数 | 原点梯度 | 海森矩阵性质 | 原点性质 |
|---|---|---|---|
| $x^2+y^2$ | 零向量 | 正定 | 最小值 |
| $-x^2-y^2$ | 零向量 | 负定 | 最大值 |
| $x^2-y^2$ | 零向量 | 不定 | 鞍点 |

对于二阶对称矩阵，可以通过顺序主子式判断正定性。上例中第一个顺序主子式为 $2>0$，行列式为 $2\times4-1\times1=7>0$，因此海森矩阵正定。

对于全局具有常数正定海森矩阵的二次函数，驻点是唯一全局最小值。

### 7.4 iLQR 中的代价函数二阶导数

回顾单关节阶段代价：

$$
l(x,u)=\frac{1}{2}\left[10(q-1)^2+2v^2+u^2\right]
$$

一阶导数为：

$$
l_x=\begin{bmatrix}10(q-1)\\2v\end{bmatrix},\qquad l_u=u
$$

二阶导数为：

$$
l_{xx}=\begin{bmatrix}10&0\\0&2\end{bmatrix},\qquad l_{uu}=\begin{bmatrix}1\end{bmatrix},\qquad l_{ux}=\begin{bmatrix}0&0\end{bmatrix}
$$

本课程采用以下维度约定：

$$
l_{ux}=\frac{\partial l_u}{\partial x}\in\mathbb{R}^{m\times n},\qquad l_{xu}=l_{ux}^T
$$

完整的二阶导数矩阵可以按状态与控制量分块：

$$
\nabla_{(x,u)}^2l=\begin{bmatrix}l_{xx}&l_{xu}\\l_{ux}&l_{uu}\end{bmatrix}
$$

若代价存在状态与控制之间的耦合，混合偏导不一定为零。例如加入 $\frac{1}{2}(v+u)^2$ 这一数学示例项（假定变量已经归一化或具有相容量纲），该项对应的混合偏导为：

$$
l_{ux}=\begin{bmatrix}0&1\end{bmatrix}
$$

### 7.5 非线性代价的曲率

对于末端位置代价 $l_p(q)=\frac{1}{2}w(L\sin q-p_d)^2$，二阶导数为：

$$
\frac{d^2l_p}{dq^2}=wL^2\cos^2q-w(L\sin q-p_d)L\sin q
$$

即使代价是误差平方，误差关于关节变量的非线性关系仍可能导致海森矩阵不正定。例如取 $w=L=1$、$p_d=0$ 和 $q=\pi/2$，此时二阶导数为 $-1$。

对于一般非线性最小二乘代价 $l=\frac{1}{2}e^TWe$，其中 $W$ 为常数对称半正定矩阵，定义 $J_e=\partial e/\partial z$，则精确海森矩阵为：

$$
\nabla_z^2 l=J_e^TWJ_e+\sum_i(We)_i\nabla_z^2e_i
$$

Gauss–Newton 近似保留第一项：

$$
H_{\mathrm{GN}}=J_e^TWJ_e
$$

该近似为半正定矩阵，在残差较小的区域通常更有效，但不一定等于精确海森矩阵。iLQR 忽略动力学的二阶导数项，并不意味着所有实现都必须使用 Gauss–Newton 代价海森矩阵；两者是不同层次的近似。

## 08. 综合案例：重新理解上一课的最优控制

给定初始状态 $x_0=2$，动力学 $x_{k+1}=x_k+u_k$，预测步数 $N=2$，代价为：

$$
J=\frac{1}{2}(x_0^2+u_0^2+x_1^2+u_1^2+x_2^2)
$$

将 $x_1=2+u_0$ 和 $x_2=2+u_0+u_1$ 代入：

$$
J(U)=\frac{1}{2}[4+u_0^2+(2+u_0)^2+u_1^2+(2+u_0+u_1)^2]
$$

定义控制序列向量 $U=[u_0,u_1]^T$，可得到梯度：

$$
\nabla_UJ=\begin{bmatrix}3u_0+u_1+4\\u_0+2u_1+2\end{bmatrix}
$$

继续求导得到海森矩阵：

$$
H=\begin{bmatrix}3&1\\1&2\end{bmatrix}
$$

该矩阵的顺序主子式分别为 $3$ 和 $5$，均大于零，所以代价函数严格凸。

令梯度为零并求解线性方程：

$$
\begin{bmatrix}3&1\\1&2\end{bmatrix}\begin{bmatrix}u_0\\u_1\end{bmatrix}=\begin{bmatrix}-4\\-2\end{bmatrix}
$$

得到唯一全局最优解：

$$
U^*=\begin{bmatrix}-1.2\\-0.4\end{bmatrix},\qquad J^*=3.2
$$

若以 $U=[0,0]^T$ 为初始点，其梯度为 $g=[4,2]^T$。求解 $H\delta U=-g$，得到 $\delta U=[-1.2,-0.4]^T$。这就是牛顿更新的基本思想。由于本例为严格凸二次函数，使用精确海森矩阵和完整步长可以一步到达最优解；一般非线性函数并不具有这一性质。

这里的梯度和海森矩阵针对整个控制序列，而前面阶段代价的导数仅针对单个时间步的状态和控制。iLQR 利用时间结构，通过反向递推计算局部控制策略，避免直接构造并求解完整的稠密控制序列海森矩阵。

## 09. 七自由度机械臂寻孔中的矩阵维度

假设使用关节位置与速度作为状态，七维关节加速度或力矩作为控制输入。该模型是教学假设，实际寻孔项目的状态定义和接口可能不同。

$$
x=\begin{bmatrix}q\\\dot q\end{bmatrix}\in\mathbb{R}^{14},\qquad u\in\mathbb{R}^7
$$

| 符号 | 含义 | 维度 |
|---|---|---|
| $A_k=f_x$ | 离散动力学状态雅可比矩阵 | $14\times14$ |
| $B_k=f_u$ | 离散动力学控制雅可比矩阵 | $14\times7$ |
| $l_x$ | 阶段代价状态梯度 | $14\times1$ |
| $l_u$ | 阶段代价控制梯度 | $7\times1$ |
| $l_{xx}$ | 阶段代价状态海森矩阵 | $14\times14$ |
| $l_{uu}$ | 阶段代价控制海森矩阵 | $7\times7$ |
| $l_{ux}$ | 阶段代价混合偏导 | $7\times14$ |
| $l_{xu}$ | 阶段代价混合偏导的转置 | $14\times7$ |
| $l_{f,x}$ | 终端代价状态梯度 | $14\times1$ |
| $l_{f,xx}$ | 终端代价状态海森矩阵 | $14\times14$ |

标准 iLQR 采用动力学的一阶导数和代价函数的一阶、二阶导数。完整 DDP 还在二阶递推中考虑动力学的二阶导数项。

接触力若出现在代价函数中，需要通过可求导的预测模型、扩展状态或其他合理近似反映其对状态及控制量的依赖。仅有当前传感器读数，不足以直接确定未来接触力的梯度。接触切换与摩擦可能引入不光滑性，实际项目应明确模型的适用范围。

## 10. 工程中的导数计算方法

| 方法 | 原理 | 主要特点 |
|---|---|---|
| 解析求导 | 手动推导或直接实现公式 | 精确、可解释，但复杂模型开发成本高 |
| 有限差分 | 微小扰动输入后观察输出变化 | 容易实现，适合验证；存在截断误差和舍入误差 |
| 自动微分 | 通过计算图和链式法则传播导数 | 适合可微的程序模型，需要兼容的计算实现 |

对向量函数 $f(z)$，使用中心有限差分计算雅可比矩阵第 $i$ 列：

$$
(J_f)_{:,i}\approx\frac{f(z+\varepsilon e_i)-f(z-\varepsilon e_i)}{2\varepsilon}
$$

其中 $e_i$ 为第 $i$ 个标准基向量，$\varepsilon$ 为正的扰动步长。步长过大时截断误差可能明显，过小时舍入误差可能明显。对于不同量纲的状态变量，应考虑适当的扰动尺度。

## 11. 课后练习

### 练习一：梯度与海森矩阵

已知 $J(x,y)=3x^2+y^2+2xy$，求梯度和海森矩阵，计算点 $(1,-1)$ 处的梯度，并判断海森矩阵是否正定。

### 练习二：非线性动力学雅可比矩阵

已知 $x=[q,v]^T$，离散模型为：

$$
f(x,u)=\begin{bmatrix}q+0.1v\\v+0.1(u-3\sin q)\end{bmatrix}
$$

求 $A$ 和 $B$，并计算 $q=0$ 时的数值。

### 练习三：代价函数导数

$$
l(x,u)=\frac{1}{2}\left[20(q-2)^2+4v^2+3u^2\right]
$$

求 $l_x$、$l_u$、$l_{xx}$、$l_{uu}$ 与 $l_{ux}$。

### 练习四：链式法则

已知末端位置 $p=2\sin q$，代价 $l=\frac{1}{2}(p-1)^2$，求关节梯度及海森矩阵，并计算 $q=0$ 时的数值。

### 参考答案

**练习一**

$$
\nabla J=\begin{bmatrix}6x+2y\\2y+2x\end{bmatrix},\qquad H=\begin{bmatrix}6&2\\2&2\end{bmatrix}
$$

$$
\nabla J(1,-1)=\begin{bmatrix}4\\0\end{bmatrix}
$$

顺序主子式为 $6$ 和 $8$，均为正，因此海森矩阵正定。

**练习二**

$$
A=\begin{bmatrix}1&0.1\\-0.3\cos q&1\end{bmatrix},\qquad B=\begin{bmatrix}0\\0.1\end{bmatrix}
$$

$$
A\big|_{q=0}=\begin{bmatrix}1&0.1\\-0.3&1\end{bmatrix}
$$

**练习三**

$$
l_x=\begin{bmatrix}20(q-2)\\4v\end{bmatrix},\qquad l_u=3u
$$

$$
l_{xx}=\begin{bmatrix}20&0\\0&4\end{bmatrix},\qquad l_{uu}=\begin{bmatrix}3\end{bmatrix},\qquad l_{ux}=\begin{bmatrix}0&0\end{bmatrix}
$$

**练习四**

$$
\frac{dl}{dq}=2(2\sin q-1)\cos q
$$

$$
\frac{d^2l}{dq^2}=4\cos^2 q-2(2\sin q-1)\sin q
$$

在 $q=0$ 处，一阶导数为 $-2$，二阶导数为 $4$。

## 12. 本课总结与下一课

梯度描述标量函数的一阶变化，雅可比矩阵描述向量函数的局部线性映射，海森矩阵描述标量函数的二阶曲率。

对于状态维度为 $n$、控制维度为 $m$ 的 iLQR 问题，重点掌握以下导数：

$$
A_k=\frac{\partial f}{\partial x},\qquad B_k=\frac{\partial f}{\partial u}
$$

$$
l_x,\quad l_u,\quad l_{xx},\quad l_{uu},\quad l_{ux}
$$

下一课：泰勒展开与牛顿优化法。重点学习如何利用一阶导数将非线性动力学局部线性化，如何利用一阶与二阶导数将一般代价函数近似为二次型，以及如何通过局部近似计算优化更新量。

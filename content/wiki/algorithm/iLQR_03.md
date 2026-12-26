---
title: "iLQR 核心数学推导"
slug: ilqr-derivation
description: "推导局部控制律、价值函数递推及非线性前向线搜索。"
category: 算法学习
updated: "2026-12-24"
tags:
  - "iLQR"
  - "最优控制"
  - "学习笔记"
---

# iLQR 核心数学推导（修订版）

本节从有限时域最优控制问题出发，完整推导贝尔曼方程、局部 LQ 模型、控制增益、价值函数递推及前向更新。默认已掌握矩阵求导与泰勒展开。梯度统一采用列向量约定；状态与控制分别位于 $\mathbb R^n$ 和 $\mathbb R^m$。时间步使用 $k$，前馈增量使用 $d_k$（对应常见记号 $k_k$），反馈增益使用 $K_k$，且负号已包含在 $K_k$ 中。

## 1. 最优控制与贝尔曼方程

给定离散动力学和固定初始状态：

$$
\begin{aligned}
\min_U\quad &J(U)=\sum_{k=0}^{N-1}l_k(x_k,u_k)+l_f(x_N)\\
\mathrm{s.t.}\quad &x_{k+1}=f_k(x_k,u_k),\quad x_0=x_{\mathrm{init}}.
\end{aligned}
$$

定义价值函数：

$$
V_k(x_k)=\min_{u_k,\ldots,u_{N-1}}\left[\sum_{i=k}^{N-1}l_i(x_i,u_i)+l_f(x_N)\right].
$$

拆分当前控制和未来控制。给定 $x_k,u_k$ 后，下一状态已确定，因此

$$
\begin{aligned}
V_k(x_k)&=\min_{u_k}\left[l_k(x_k,u_k)+\min_{u_{k+1},\ldots,u_{N-1}}\left(\sum_{i=k+1}^{N-1}l_i(x_i,u_i)+l_f(x_N)\right)\right]\\
&=\min_{u_k}[l_k(x_k,u_k)+V_{k+1}(f_k(x_k,u_k))].
\end{aligned}
$$

这就是贝尔曼方程，终端条件为 $V_N=l_f$。定义状态动作价值函数：

$$
\mathcal Q_k(x_k,u_k)=l_k(x_k,u_k)+V_{k+1}(f_k(x_k,u_k)).
$$

于是 $V_k(x_k)=\min_{u_k}\mathcal Q_k(x_k,u_k)$，$u_k^*(x_k)=\arg\min_{u_k}\mathcal Q_k(x_k,u_k)$。精确价值函数一般难以计算，iLQR 递推的是名义轨迹附近的局部二次模型，而不是整个状态空间上的精确价值函数。

## 2. 名义轨迹与局部线性二次型问题

给定控制序列 $\bar U$，用原始动力学 rollout：

$$
\bar x_0=x_{\mathrm{init}},\qquad \bar x_{k+1}=f_k(\bar x_k,\bar u_k).
$$

定义 $\delta x_k=x_k-\bar x_k$，$\delta u_k=u_k-\bar u_k$。以下暂省略时间下标，撇号表示下一时刻。

对动力学做一阶泰勒展开：

$$
f(\bar x+\delta x,\bar u+\delta u)=f(\bar x,\bar u)+A\delta x+B\delta u+O(\|\delta z\|^2),
$$

其中 $\delta z=[\delta x^T,\delta u^T]^T$，$A=f_x$，$B=f_u$ 均在名义点计算。减去 $\bar x'=f(\bar x,\bar u)$ 得

$$
\delta x'\approx A\delta x+B\delta u.
$$

阶段代价的二阶泰勒展开为

$$
\begin{aligned}
l\approx \bar l+l_x^T\delta x+l_u^T\delta u
+\frac{1}{2}\delta x^Tl_{xx}\delta x
+\delta u^Tl_{ux}\delta x
+\frac{1}{2}\delta u^Tl_{uu}\delta u.
\end{aligned}
$$

这里 $l_{ux}=\partial l_u/\partial x$，$l_{xu}=l_{ux}^T$（假设二阶偏导连续）。终端价值模型初始化为

$$
V_N(\bar x_N+\delta x_N)\approx l_f(\bar x_N)+l_{f,x}^T\delta x_N+\frac{1}{2}\delta x_N^Tl_{f,xx}\delta x_N.
$$

## 3. Q 函数导数的完整推导

假设下一时间步局部价值函数已经写成

$$
V_{k+1}(\bar x'+\delta x')\approx c'+v'^T\delta x'+\frac{1}{2}\delta x'^TP'\delta x',
$$

其中 $v'=V_{k+1,x}$，$P'=V_{k+1,xx}$ 是局部二次模型的系数，$c'$ 为常数项。代入线性化动力学并展开：

$$
\begin{aligned}
V_{k+1}\approx{}&c'+v'^T(A\delta x+B\delta u)\\
&+\frac{1}{2}(A\delta x+B\delta u)^TP'(A\delta x+B\delta u)\\
={}&c'+\delta x^TA^Tv'+\delta u^TB^Tv'\\
&+\frac{1}{2}\delta x^TA^TP'A\delta x\\
&+\frac{1}{2}\delta x^TA^TP'B\delta u\\
&+\frac{1}{2}\delta u^TB^TP'A\delta x\\
&+\frac{1}{2}\delta u^TB^TP'B\delta u.
\end{aligned}
$$

因为 $P'=P'^T$，两个交叉项都是相等的标量，合并为 $\delta u^TB^TP'A\delta x$。与阶段代价相加：

$$
\begin{aligned}
\mathcal Q\approx{}&\bar l+c'\\
&+(l_x+A^Tv')^T\delta x+(l_u+B^Tv')^T\delta u\\
&+\frac{1}{2}\delta x^T(l_{xx}+A^TP'A)\delta x\\
&+\delta u^T(l_{ux}+B^TP'A)\delta x\\
&+\frac{1}{2}\delta u^T(l_{uu}+B^TP'B)\delta u.
\end{aligned}
$$

与标准二次形式逐项比较，得到

$$
\begin{aligned}
\mathcal Q_0&=\bar l+c',\\
\mathcal Q_x&=l_x+A^Tv',\\
\mathcal Q_u&=l_u+B^Tv',\\
\mathcal Q_{xx}&=l_{xx}+A^TP'A,\\
\mathcal Q_{ux}&=l_{ux}+B^TP'A,\\
\mathcal Q_{uu}&=l_{uu}+B^TP'B.
\end{aligned}
$$

每个导数都包含当前阶段代价与未来代价经动力学传递的贡献。这里的二阶系数是 iLQR 的近似，并非原始非线性复合函数的精确 Hessian。

### iLQR 与 DDP 的区别

令 $F=[A\ B]$，若对每个动力学输出做二阶展开，则

$$
\delta x'_i=F_{i,:}\delta z+\frac{1}{2}\delta z^T\nabla_z^2 f_i\delta z+o(\|\delta z\|^2).
$$

代入价值函数的一次项 $v'^T\delta x'$，会额外产生

$$
\frac{1}{2}\delta z^T\left(\sum_{i=1}^{n}v'_i\nabla_z^2 f_i\right)\delta z.
$$

所以完整 DDP 的二阶系数为

$$
\mathcal Q_{zz}=l_{zz}+F^TP'F+\sum_{i=1}^{n}v'_i\nabla_z^2f_i.
$$

iLQR 忽略最后一项，即动力学二阶导数的贡献；这与对代价函数采用 Gauss–Newton Hessian 是两个不同的近似。

## 4. 最优控制律推导

固定 $\delta x$，把 Q 函数中与 $\delta u$ 有关的项提取出来：

$$
\min_{\delta u}\left[(\mathcal Q_u+\mathcal Q_{ux}\delta x)^T\delta u+\frac{1}{2}\delta u^T\mathcal Q_{uu}\delta u\right].
$$

一阶最优条件为

$$
\mathcal Q_u+\mathcal Q_{ux}\delta x+\mathcal Q_{uu}\delta u=0.
$$

若 $\mathcal Q_{uu}\succ0$，局部二次问题存在唯一最小值：

$$
\delta u^*=-\mathcal Q_{uu}^{-1}\mathcal Q_u-\mathcal Q_{uu}^{-1}\mathcal Q_{ux}\delta x=d+K\delta x,
$$

$$
d=-\mathcal Q_{uu}^{-1}\mathcal Q_u,\qquad K=-\mathcal Q_{uu}^{-1}\mathcal Q_{ux}.
$$

前馈量 $d$ 改进名义输入，反馈增益 $K$ 修正新轨迹相对于名义轨迹的状态偏差。实际求解线性系统而非显式求逆。维度为 $d\in\mathbb R^m$、$K\in\mathbb R^{m\times n}$。

## 5. 价值函数的反向递推

由贝尔曼方程，把最优局部控制律代回 Q 函数。为清晰起见，暂记 $s=\delta x$、$H=\mathcal Q_{uu}$、$C=\mathcal Q_{ux}$。

$$
\begin{aligned}
V(s)={}&\mathcal Q_0+\mathcal Q_x^Ts+\mathcal Q_u^T(d+Ks)\\
&+\frac{1}{2}s^T\mathcal Q_{xx}s+(d+Ks)^TCs\\
&+\frac{1}{2}(d+Ks)^TH(d+Ks).
\end{aligned}
$$

各项展开：

$$
\begin{aligned}
\mathcal Q_u^T(d+Ks)&=\mathcal Q_u^Td+s^TK^T\mathcal Q_u,\\
(d+Ks)^TCs&=s^TC^Td+s^TK^TCs,\\
\frac{1}{2}(d+Ks)^TH(d+Ks)&=\frac{1}{2}d^THd+s^TK^THd+\frac{1}{2}s^TK^THKs.
\end{aligned}
$$

利用 $s^TK^TCs=\frac{1}{2}s^T(K^TC+C^TK)s$，按常数、一次、二次项收集，与 $V(s)=c+v^Ts+\frac{1}{2}s^TPs$ 比较：

$$
\begin{aligned}
c&=\mathcal Q_0+\mathcal Q_u^Td+\frac{1}{2}d^THd,\\
v&=\mathcal Q_x+K^T\mathcal Q_u+C^Td+K^THd,\\
P&=\mathcal Q_{xx}+K^THK+K^TC+C^TK.
\end{aligned}
$$

未正则化精确增益满足 $Hd=-\mathcal Q_u$ 与 $HK=-C$，因此

$$
K^T\mathcal Q_u+K^THd=0,\qquad K^THK+K^TC=0.
$$

于是

$$
\begin{aligned}
c&=\mathcal Q_0-\frac{1}{2}\mathcal Q_u^TH^{-1}\mathcal Q_u,\\
v&=\mathcal Q_x-C^TH^{-1}\mathcal Q_u,\\
P&=\mathcal Q_{xx}-C^TH^{-1}C.
\end{aligned}
$$

最后一个公式是控制变量消元后的 Schur 补。也可通过对控制增量配方直接得到：

$$
V(s)=\mathcal Q_0+\mathcal Q_x^Ts+\frac{1}{2}s^T\mathcal Q_{xx}s-\frac{1}{2}(\mathcal Q_u+Cs)^TH^{-1}(\mathcal Q_u+Cs).
$$

终端初始化 $c_N=l_f(\bar x_N)$、$v_N=l_{f,x}$、$P_N=l_{f,xx}$，随后从 $k=N-1$ 到 $0$ 递推。这里的 $c,v,P$ 是局部模型系数，不应直接认为 $c$ 等于当前名义轨迹的剩余代价。

## 6. LQR 与 Riccati 方程是上述推导的特殊情形

线性系统 $x'=Ax+Bu$，二次阶段代价 $l=\frac{1}{2}(x^TQx+u^TRu)$，终端代价 $l_f=\frac{1}{2}x^TQ_fx$。假设价值函数为 $V_{k+1}(x')=\frac{1}{2}x'^TP_{k+1}x'$。

代入贝尔曼方程的待最小化函数：

$$
\mathcal Q=\frac{1}{2}x^T(Q+A^TP'A)x+u^TB^TP'Ax+\frac{1}{2}u^T(R+B^TP'B)u.
$$

对 $u$ 求导并令其为零：

$$
(R+B^TP'B)u+B^TP'Ax=0.
$$

采用标准 LQR 符号 $u^*=-L_kx$，得到

$$
L_k=(R+B^TP'B)^{-1}B^TP'A.
$$

代回价值函数（或使用第 5 节 Schur 补公式）：

$$
P_k=Q+A^TP'A-A^TP'B(R+B^TP'B)^{-1}B^TP'A,\qquad P_N=Q_f.
$$

这就是离散有限时域 Riccati 递推。标准 LQR 的模型是精确的，因此一次反向求解即可；iLQR 的模型是局部近似，必须更新名义轨迹并重复求解。

## 7. Forward Pass 与线搜索

将局部控制律代入绝对控制量 $u=\bar u+\delta u$。为降低局部近似误差，通常只对前馈增量进行步长缩放：

$$
u_k^{\mathrm{new}}=\bar u_k+\alpha d_k+K_k(x_k^{\mathrm{new}}-\bar x_k),\qquad x_0^{\mathrm{new}}=x_{\mathrm{init}}.
$$

使用原始非线性动力学 rollout：

$$
x_{k+1}^{\mathrm{new}}=f_k(x_k^{\mathrm{new}},u_k^{\mathrm{new}}).
$$

计算实际总代价 $J_{\mathrm{new}}$。若满足下降接受条件，则接受新轨迹；否则减小 $\alpha$ 或增加正则化后重试。

未正则化的精确局部 LQ 递推下，预测代价变化为

$$
\Delta J_{\mathrm{pred}}(\alpha)=\sum_{k=0}^{N-1}\left(\alpha\mathcal Q_{u,k}^Td_k+\frac{\alpha^2}{2}d_k^T\mathcal Q_{uu,k}d_k\right).
$$

其符号为新代价减旧代价。由 $\mathcal Q_{uu,k}d_k=-\mathcal Q_{u,k}$，进一步得到

$$
\Delta J_{\mathrm{pred}}(\alpha)=-\alpha\left(1-\frac{\alpha}{2}\right)\sum_k d_k^T\mathcal Q_{uu,k}d_k.
$$

正定且存在非零前馈增量时，$0<\alpha\le1$ 对局部模型给出负的预测代价变化，但不能保证原非线性模型的完整步长也下降。可用实际与预测下降之比判断近似质量。正则化情况下需按实际采用的模型与增益一致地计算预测下降。

## 8. 正则化与工程实现

若控制 Hessian 不正定或病态，常用 $\widetilde H=H+\lambda I$，选择足够大的正则化系数，使其可通过 Cholesky 分解求解 $\widetilde H d=-\mathcal Q_u$ 与 $\widetilde H K=-C$。若评价原未正则化模型，应使用第 5 节完整系数递推，不能直接套用基于 $Hd=-\mathcal Q_u$ 的简化式。正则化过大则会使更新保守。

完整流程：初始化控制序列与 rollout；沿名义轨迹计算导数；从终端反向计算 Q 系数、增益和价值模型；使用非线性动力学前向 rollout 与线搜索；接受更新并重新计算导数；根据代价改善、更新幅度、梯度或最大迭代次数停止。

对于七自由度机械臂，若采用 $x=[q^T,\dot q^T]^T$、$u=\tau$，则 $A$ 为 $14\times14$、$B$ 为 $14\times7$、$H$ 为 $7\times7$、$C$ 为 $7\times14$、$K$ 为 $7\times14$。这是示例模型，并非项目源码的确认结果。固定状态和控制维度时，反向递推的计算量随预测步数线性增长。

标准 iLQR 求解无一般硬约束的局部问题，不保证全局最优、接触安全或孔位可观测性。实际寻孔仍需结合接触动力学、状态估计、搜索目标与独立的安全限制。

---
title: "C++ 核心编程：内存与引用"
slug: cpp-core-programming
description: "整理对象生命周期、函数参数、返回引用与常量引用。"
category: 编程语言
updated: "2026-12-24"
tags:
  - "C++"
  - "工程开发"
  - "学习笔记"
---

# 1内存分区模型
C++程序在执行时，将内存大方向划分为4个区域：
- 代码区：存放函数体的二进制代码，由操作系统进行管理的
- 全局区存：放全局变量和静态变量以及常量
- 栈区：由编译器自动分配释放，存放函数的参数值,局部变量等
- 堆区：由程序员分配和释放,若程序员不释放,程序结束时由操作系统回收堆区:
**内存四区意义**:不同区域存放的数据，赋予不同的生命周期，给我们更大的灵活编程
## 1.1程序运行前
在程序编译后，生成了exe可执行程序，未执行该程序前分为两个区域
**代码区**:
- 存放CPU执行的机器指令
- 代码区是共享的，共享的目的是对于频繁被执行的程序，只需要在内存中有一份代码即可
- 代码区是只读的，使其只读的原因是防止程序意外地修改了它的指令
**全局区**:
- 全局变量和静态变量存放在此.
- 全局区还包含了常量区，字符串常量和其他常量（const）也存放在此.
- 该区域的数据在程序结束后由操作系统释放
```cpp
#include <iostream>
using namespace std;
#include <string>
//全局变量
int g_a = 10;
const int g_c_a = 10;//const修饰的全局变量，也就是全局常量
int main(){
    //局部变量
    int a = 10;
    cout << "a = " << (long long)&a << endl;//现代C++中，指针默认是64位的，所以这里用long long来接收地址
    cout << "g_a = " << (long long)&g_a << endl;

    //静态变量 在普通变量前加上static关键字就是静态变量，静态变量的生命周期是整个程序运行期间，静态变量在程序运行期间只会被初始化一次，静态变量的作用域是定义它的函数内部
    static int s_a = 10;
    cout << "s_a = " << (long long)&s_a << endl;

    //常量
    //字符串常量
    cout << "字符串常量 = " << (long long)&"hello world" << endl;
    //const修饰的变量，变量是可以修改的，但是const修饰的变量是不能修改的
    //const修饰的全局变量，const修饰的局部变量
    const int c_a = 10;
    cout << "局部常量c_a = " << (long long)&c_a << endl;
    cout << "全局常量g_c_a = " << (long long)&g_c_a << endl;
    return 0;
}
```
**总结**：
- C++中在程序运行前分为全局区和代码区
- 代码区特点是共享和只读
- 全局区中存放全局变量、静态变量（static）、常量
- 常量区中存放const修饰的全局常量和字符串常量

**栈区**：由编译器自动分配释放，存放函数的参数值，局部变量等
**注意**：不要返回局部变量的地址，栈区开辟的数据由编译器自动释放
```cpp
#include <iostream>
using namespace std;
//栈区数据注意事项 --不要返回局部变量的地址
//指针变量的生命周期与其指向对象的生命周期是相互独立的。指针仍然存在，不代表它指向的对象仍然有效。
int * func()
//这里的 * 修饰的是函数的返回值类型
//int**返回的是指针变量本身的地址
{
    int a = 10;//返回后a的生命周期结束
    static int a = 10;//可以返回局部变量地址，因为是静态存储
    return &a; //返回局部变量的地址
}
int main(){
    //接收func()函数的返回值
    int *p = func();
    cout << "*p = " << *p << endl;
    cout << "*p = " << *p << endl;
    return 0;
}
```

**堆区**：主要用于动态内存分配，由程序员分配释放，若程序员不释放，程序结束时由操作系统回收，在C++中主要利用`new`在堆区开辟内存，通过 delete 释放内存。
```cpp
#include <iostream>
using namespace std;
int* func() {
    int* a = new int(10);//在栈区创建指针a，在堆区创建整数对象10
    return a;//return a返回的是指针a中保存的地址，&a返回的是指针变量a的地址，类型为 int**，这个局部指针变量的生命周期仍然会随着函数结束而终止。
}

int main() {
    int* p = func();
    cout << *p << endl;  // 正常输出 10
    delete p;
    p = nullptr;//nullptr 表示空指针，不指向任何对象。
    return 0;
}
```
```cpp
//栈区和堆区的数据创建对比
int a = 10;
int* p = &a;
int* q = new int(20);
```
**四区总结**：
- 代码区：存放程序的机器指令。
- 全局区：存放全局变量和静态变量。
- 栈区：主要存放普通局部变量，自动管理生命周期。
- 堆区：存放动态分配的对象，可以自主控制生命周期。
- 指针：自身的存储区域与所指向对象的存储区域相互独立。
```cpp
#include <iostream>
using namespace std;
int g = 10;              // 全局区
static int s = 20;       // 全局区
int* func(int x) {       // 函数代码在代码区
    int a = 30;          // 栈区
    static int b = 40;   // 全局区
    int* p = new int(50);
    // p 本身在栈区，p 指向的对象在堆区
    return p;
}
int main() {             // 函数代码在代码区
    int c = 60;          // 栈区
    static int d = 70;   // 全局区
    int* ptr = func(c);  // ptr 在栈区
    cout << *ptr << endl;
    delete ptr;          // 释放堆区对象
    ptr = nullptr;
    return 0;
}
```
### 指针遗忘补充

| 表达式 | 数据类型 | 含义 |
| --- | --- | --- |
| `a` | `int` | 变量 a 的值 |
| `&a` | `int*` | 变量 a 的地址 |
| `p` | `int*` | 指针 p 保存的地址 |
| `*p` | `int`（左值） | 指针 p 指向的变量 |
| `&p` | `int**` | 指针变量 p 自身的地址 |
```cpp
//int func();     返回 int 类型
//int* func();    返回 int* 类型
//int** func();   返回 int** 类型
int* func() {
    static int a = 10;
    return &a;
}

int main() {
    cout << func() << endl;   // 输出 a 的地址
    cout << *func() << endl;  // 输出 10
}
```
### 函数指针
**函数指针**就是指向函数的指针，可以通过它间接调用函数。
表达式：`返回值类型 (*指针变量名)(参数类型列表);`
```cpp
#include <iostream>
using namespace std;

int add(int a, int b) {
    return a + b;
}

int main() {
    // 声明函数指针
    int (*p)(int, int);
    // 将函数地址赋值给指针
    //int (*p)(int,int)=add,该语境下可以省略&，自动判别为地址
    p = &add;//指针本身就是地址
    // 直接调用函数
    cout << add(10, 20) << endl;
    // 通过函数指针调用函数，对函数指针解引之后调用函数
    //*p解引用，得到指针指向的函数
    cout << (*p)(10, 20) << endl;
    // 简化写法，C++允许省略解引用*，普通指针不能省略*
    cout << p(10, 20) << endl;
    return 0;
}
```

# 2引用
## 2.1引用的基本使用
**作用**：给变量起别名
**语法**：`数据类型 &别名 = 原名`
**注意事项**：
- 引用必须初始化
- 引用在初始化之后不可变
```cpp
#include<iostream>
using namespace std;
int main()
{
    int a = 10;
    // 使用别名之后，原本定义的变量还在
    int &b = a; 
    //通过别名修改变量值
    b = 20;
    // 引用在定义的时候必须赋予一个变量，也就是初始化
    int &c;//这是不允许的，必须初始化
    int c = 15;
    //同一作用域内不能重复定义同名的变量或引用。引用一旦绑定某个对象，就不能重新绑定其他对象。
    int &b = c;
    cout << "a = " << a << endl;
    cout << "b = " << b << endl;
    return 0;
}
```

## 2.2引用做函数参数
**作用**：函数传参数时，可以利用引用的技术让形参修饰实参
**优点**：可以简化指针修改实参
```cpp
#include<iostream>
using namespace std;
//函数的引用传递
//引用传递的本质是让形参成为实参的别名，函数内部对形参的操作就是对实参的直接操作
void swap01(int &x, int &y)
{
    int temp = x;
    x = y;
    y = temp;
}
//指针传递
void swap02(int* x ,int* y)
{
    int temp = *x;
    *x = *y;
    *y = temp;
}
int main()
{
    int a = 10;
    int b = 20;
    // swap01(a,b);
    swap02(&a,&b);
    cout << "a = " << a << endl;
    cout << "b = " << b << endl;
    return 0;
}
```
**理解错误**
```cpp
#include<iostream>
using namespace std;
//错误用法
void swap02(int* x ,int* y)
{
    //这种实现的是交换地址，地址中保存的变量并没有改变
    int* temp = x;
    x = y;
    y = temp;
}
int main()
{
    int a = 10;
    int b = 20;
    swap02(&a,&b);
    cout << "a = " << a << endl;
    cout << "b = " << b << endl;
    return 0;
}
```

## 2.4引用做函数返回值
```cpp
#include<iostream>
using namespace std;
//局部变量的引用不可以返回
// int& test()//int&含义为返回值类型为 int 类型的引用
// {
//     int a = 10;//局部变量存放于栈区
//     return a;
// }
int& test02()//返回类型为整形的a的引用
{
    static int a = 20;//static的作用是保证函数结束之后a仍然存在
    return a;
}
int main()
{
    // int &b = test();
    // cout << b << endl;//第一次可以输出10,编译器做了保留
    // cout << b << endl;//第二次结果错误，因为内存已经释放
    int& c = test02();//c为函数返回的对象 a 的引用，相当于int& c = a;
    cout << c << endl;
    test02() = 30;//修改函数返回的引用所绑定的对象
    cout << c << endl;
    return 0;
}
```
## 2.5引用的本质
其实就是在C++内部实现一个指针常量
```cpp
#include<iostream>
using namespace std;
//引用的本质就是一个指针常量
//发现是引用，转换为int* const ref = &a;
void func(int& ref)
{
    ref=100;// ref是引用，转换为* ref = 100
}
int main()
{
    int a = 10;
    //自动转换为int* const ref = &a;指针常量是指针指向不可改，也说明为什么引用不可更改
    int& ref = a;
    ref = 20;//内部发现ref是引用，自动帮我们转换为:* ref = 20;
    cout << "a:" << a << endl;
    cout << "ref:" << ref << endl;
    func(a);
    cout << "a:" << a << endl;
    return 0;
}
```
## 2.6常量引用
```cpp
int& r1 = a;
// 类似于指针常量
int* const r1 = &a;

const int& r2 = a;
// 类似于
const int* const r2 = &a;//指向常量的指针常量
```
```cpp
int a = 10;
const int& b = a;
//const 限制的是通过 b 修改 a 的权限，而不是将 a 变成常量
b = 20;  // 错误：不能通过常量引用修改 a

a = 30;  // 正确：a 本身不是常量

cout << b << endl;  // 输出 30
```
**总结**：
`int&              ≈ int* const`
`const int&        ≈ const int* const`

# 3函数提高
## 3.1函数默认参数

# 宇宙科幻 · 黑洞飞越

[镜头源码](scene.mjs)以 GPU 对每个采样点逆向追迹光线。天球、气体湍流和星云由程序现场生成。只有黑洞、吸积盘与扭曲的星空，无音乐、台词、飞船或星球模型。用作科幻示意，不能拿来证明天体实际光度、尺寸或运动。

## 控制

[场景菜单](style.json)支持横竖构图，5 至 12 秒。橙金、冰蓝、紫红三组盘面色温，向左和向右两种环绕方向。选择“掠过”时，由远处靠近低角度掠过再离开。选择“拉远”时从近处退出，选择“俯冲”时从远处接近。运镜按秒数分配，盘面差速旋转按实际秒数推进。只写“黑洞”时默认橙金、向右、掠过。

从工具根目录执行以下试帧。先按[离线渲染说明](../../engine/studio/README.md)设置 BRUSH、PLAYWRIGHT_PATH、CHROME_PATH，并让 OUT 指向尚不存在的试验目录。

```sh
node engine/studio/render.mjs styles/cosmos/scene.mjs --prompt '镜头向右绕行，掠过橙金色的黑洞吸积盘，远处星光扭曲成光环。' --fps 24 --seconds 8 --frames 0,92,96,98,191,96 --out "$OUT"
```

## 复用代码

- [Marco Pragliola，黑洞模拟器](https://github.com/mpragliola/black-hole-relativistic-simulator/blob/3f11f729741bc62966dfbb029b9db633febb9b26/index.html#L193-L266)。采用施瓦西平面轨道四阶 Runge–Kutta 积分核心，改造盘面交点插值、角步长与终止条件。复用[圆周速度和多普勒计算](https://github.com/mpragliola/black-hole-relativistic-simulator/blob/3f11f729741bc62966dfbb029b9db633febb9b26/index.html#L130-L144)。保留 [MIT 许可](LICENSE.black-hole)。原作者明确将星空图片排除在许可外，本模块未取该图，也不加载上游网页。
- [Stefan Gustavson 和 Ian McEwan，psrdnoise2.glsl](https://github.com/stegu/psrdnoise/blob/419175a270862ce7ae692038fafafb42ec0427e9/src/psrdnoise2.glsl)。使用完整周期流噪声函数，规范化换行与行尾空格。许可保留在模块和[单独的 MIT 文本](LICENSE.psrdnoise)中。
- 本次自制 4096×2048 程序天球、盘面多尺度扰动、摄影机轨道、临界区八次采样及半浮点双尺度光晕，沿用[主引擎 Three.js](../../engine/SOURCES.md)。工作时不需要额外安装或联网。运行要求 WebGL 2 浮点颜色附件与线性采样，已在 Chromium 和 Metal 环境验证，其他显卡未测。

固定版本、原始文件摘要和已取代码范围见[出处记录](SOURCES.json)。再分发时两份 MIT 原许可须随代码保留。本镜头有限步长、薄盘假设、色温及光晕都为画面效果作取舍，微小亮点仍可能闪烁。

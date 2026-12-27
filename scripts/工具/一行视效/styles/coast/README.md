# 海岸灯塔 · coast

适合海上日落、风暴夜航氛围和灯塔转场。Rex Video 离线引擎执行固定的程序化三维场景。中文控制时段、天气、海况、运镜和海鸥。结构、美术和运动算法均由人预制。这里不推理，不请求网络。

## 本地调用

先将 `OUT` 设为实验输出目录，在一行视效根目录使用现成的画笔 Three.js 和 Chromium，环境见 [studio](../../engine/studio/README.md)。输出目录每次换新。以下仅抽帧，去掉 `--frames` 由主流程完整渲染。

```sh
p='夕阳下贴海推进，金色波光掠过礁石，海鸥飞向红白灯塔'
node styles/scene.mjs coast "$p" 6
node engine/studio/render.mjs styles/coast/scene.mjs --prompt "$p" --seconds 6 --fps 24 --frames 0,54,70,143,0 --out "$OUT/01-sunset"
p='暴雨之夜环绕海岸灯塔，巨浪拍岸，乌云闪电'
node engine/studio/render.mjs styles/coast/scene.mjs --prompt "$p" --seconds 6 --fps 24 --wide --frames 0,39,54,70,143,0 --out "$OUT/02-storm"
```

- `describe` 给出 sky、weather、swell、camera、birds 和拍岸事件 events。默认日落、晴、普通涌浪、推进。月夜和风暴默认无鸟。可指定海鸥或不要海鸥。平静海面关闭溅浪，其他海况在时长 29% 和 72% 左右打出浪花，事件标记供外层拟音。
- 时段可选日出、白天、日落、月夜。天气可选海雾、阴天、暴雨。雷雨模拟云层闪光和雨线。请避免同镜给出互斥条件。固定镜头保留波动、光束和云动。环绕约 64°，拉远同时抬升。推近同时从海面升起。
- 编辑 `scene.mjs` 中的 `hours` 改配色，`waveVertex` 与 `waveFragment` 控制波形和浪光，`addBeacon` 控制灯塔，末尾的 `build` 设运镜。横竖屏共用 42° 垂直视角，建议 5 到 12 整秒，24 或 30 fps。
- 画风是带棱角的风格化礁岸。固定一塔一屋，无船、人或可换岛型。日月和云采用美术时标，浪花按设定时点作抛物线运动，未求解真实流体或岩石碰撞。远海使用法线近似，镜面反射按水平面算，风暴可见重复的波列。闪电只体现为云闪。字幕、拟音和成片剪辑由上层负责。

## 来源与改编

本机画笔已带 Three.js 0.186.0。对照官方 [r186](https://github.com/mrdoob/three.js/tree/r186) 的提交 `9b4a2ac29c63ccb43fd51c5661f2f873ac2c39b8`，按原始文件校验 SHA-256。Copyright © 2010-2026 three.js authors，MIT，随场景保留 [LICENSE-THREE](LICENSE-THREE) 和 [SOURCES.json](SOURCES.json)。

| 文件与 SHA-256 | scene.mjs 内使用范围 |
|---|---|
| [Water.js](https://github.com/mrdoob/three.js/blob/9b4a2ac29c63ccb43fd51c5661f2f873ac2c39b8/examples/jsm/objects/Water.js) · `3386670ba86003a32f5efe449041bd108d4cf1e0661849caa814741a2aaf395b` | 改用程序法线，沿用四层滚动采样、反射方向、菲涅尔项、镜像投影和斜裁切。改为海平面上物体单独渲染，增加六组位移波、浪尖、岸边泡沫及飞溅粒子。 |
| [Sky.js](https://github.com/mrdoob/three.js/blob/9b4a2ac29c63ccb43fd51c5661f2f873ac2c39b8/examples/jsm/objects/Sky.js) · `34121b60a3bd9adc004a5a637f6135e9d2b72757eeb9e476ae1988fe2db6a9fb` | 直接嵌入 gradient、noise、fbm 三个 GLSL 函数，另写分层云、地平线、星月、日光和天气。 |
| [LICENSE](https://github.com/mrdoob/three.js/blob/9b4a2ac29c63ccb43fd51c5661f2f873ac2c39b8/LICENSE) · `8b378ebe60e2fe500158cb0ac71cb5e8b7d92953c2abcc63a0eb90499653b5bc` | 全文保留。 |

模型、法线场和画面元素均由本模块代码本地生成。未带入上游示例的水面贴图、模型、照片、音视频、商标或字体资源。

# 星灯机器人 · toon

一个角色、两种表演。接星时，机器人先抬头，蓄力起跳，在空中接住流星，落地后抱着它笑。打招呼时，手指张开再挥手，可以接一个鞠躬。建议接星用 6 秒竖版，问候用 5 到 6 秒横版。

在一行视效根目录运行，沿用 [Rex Video 引擎环境](../../engine/README.md)。输出目录须未使用。抽帧命令只画所列帧，不运行本地模型或拟音。

```bash
: "${OUT:?请先设置 OUT 为本期实验目录}"
star='月夜草地上，橙色卡通小机器人跳起来接住一颗流星，抱在胸前开心地笑'
wave='白天，戴兔耳的薄荷绿小机器人向镜头挥手后鞠躬'
node styles/toon/test.mjs
node styles/scene.mjs toon "$star" 6
node styles/scene.mjs toon "$wave" 6
node engine/studio/render.mjs styles/toon/scene.mjs --prompt "$star" --seconds 6 --fps 24 --frames 0,70,72,143,72 --out "$OUT/star"
node engine/studio/render.mjs styles/toon/scene.mjs --prompt "$wave" --seconds 6 --fps 30 --frames 0,55,128,179,55 --out "$OUT/wave" --wide
```

先设置 `OUT` 为本期实验目录。去掉 `--frames` 及其参数并换一个新目录可直接输出静音视频。带音效和自动剪辑由 Rex Video 总入口调度。

## 可改的地方

| 控件 | 支持的措辞 | 在画面中的作用 |
|---|---|---|
| action | 跳起接流星、挥手、鞠躬、挥手后鞠躬 | 抛物线跳跃和双手接物，或单手问候和弯腰 |
| color | 橙、红、黄、绿、蓝、粉、紫、白 | 外壳和手套配色，默认橙 |
| head | 兔耳、天线 | 软耳摆动或灯球摆动，默认天线 |
| sky | 白天、夜晚 | 天空、树林、灯光和星点。接星默认夜景，问候默认日景 |
| 时长与画幅 | 5 到 12 整秒，24 或 30 fps，横竖 1080p | 在调用参数里指定，构图跟随宽高比 |

`describe` 解析这些有限控件，`events` 返回带起止时间的动作标记。接星在全片一半，起跳和落地各相隔 0.39 秒。六秒版的三个时间点为 2.61、3.00、3.39 秒。手脚用固定骨长的双节逆运动学，重心跳跃按恒定重力，落地后膝盖弯曲，耳朵和天线有衰减摆动。流星采用编排轨迹，接住后跟随双手。没有刚体碰撞仿真。

角色、草地和动作编排固定。没有多人、行走、变形、任意道具或一般语言理解。单镜不可同时接星和挥手。提示词尽量把颜色放在机器人前面。程序会拒绝部分不支持的动作，不能识别所有修饰语和否定句。模型可选镜和整理提示，具体动作、表情、灯光和机位来自本模块。可编辑源为独立的 [scene.mjs](scene.mjs)。

## 来源和改编

- [Three.js r186](https://github.com/mrdoob/three.js/tree/r186)，[MIT](LICENSE-three.txt)。沿用引擎提供的 MeshToonMaterial、WebGLRenderer 和 RoundedBoxGeometry。将 [OutlineEffect.js](https://github.com/mrdoob/three.js/blob/r186/examples/jsm/effects/OutlineEffect.js) 的背面顶点扩张改成按像素宽度描边，只给角色和道具选定部件加线。没有更改共享渲染循环。
- [motion-pack](https://github.com/ANVEAI/motion-pack/tree/33f36b3f1a3c69a12352cf2a55e29b446cfeb991/camera)，[MIT](LICENSE-motion-pack.txt)。复用 Rex Video 引擎已有的相机、确定性随机数和缓动函数。
- [KayKit Medieval Hexagon Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0/tree/84fa4e91af6a88989be7c99e0891cede11f2ca38)，Kay Lousberg，[作者许可](LICENSE-KayKit.txt)、[CC0 全文](LICENSE-CC0.txt)。从 Rex Video 微缩场景取已压缩的两棵树和一朵云，重新配色、缩放并组合成云团。原始 glTF、二进制网格、色板和许可已按上游提交核验。
- 机器人、星星、花丛、骨架、动作和机位由本模块制作，未引入任何现成角色、商标、真人、图像或音乐。来源文件、上游版本、SHA-256 和改动见 [SOURCES.json](SOURCES.json)。

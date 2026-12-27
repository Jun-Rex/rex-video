# 编写离线动画镜头

Rex Video 把单个 HTML 文档、SVG 或一段绘图程序交给独立的无界面 Chromium，按指定的时间点截图。适合动态排版、产品界面、图解和可控的三维镜头。保留透明区域时请让背景透明，按[输出说明](studio-encode.md)选择支持透明的格式。

## 镜头写法

| kind | source 内容 |
| --- | --- |
| `html` | 自包含的 HTML，支持内联 CSS、内联脚本、SVG 和 Canvas。可用 CSS 关键帧，或定义 `window.render = ctx => { … }`。 |
| `svg` | 完整 `<svg viewBox="…">…</svg>`。默认按画幅缩放根元素，支持 SVG 动画与 CSS 动画。 |
| `canvas` | 一段定义 `function render(ctx) { … }` 的脚本。使用已创建的 `ctx.canvas` 与 `ctx.g` 二维上下文。每帧开始时清空并重置二维上下文。 |
| `three` | 同样的渲染函数，使用 `ctx.THREE` 与 `ctx.canvas`。Three.js 从本地运行库加载。 |
| `jsx` | 导出 default 或名为 Scene 的组件。支持本地 React 和 Remotion 的逐帧组件，需要额外的本地运行库。 |

场景在浏览器沙盒中执行。请将素材内嵌为数据，可以使用 data URL 图片和字体。不要在场景内访问网络、加载 file 路径、打开弹窗或嵌入网页。场景代码不在 Node 进程中执行，不能依赖 Node 文件系统、包安装脚本或远程模块。已有项目需要先整理成上述自包含镜头。请只使用自己有权处理的源码和素材。

## 逐帧函数

- `frame` 从 0 开始，`fps` 为帧率，`time = frame / fps`，`duration` 为镜头秒数。首帧进度 `progress` 为 0，末帧为 1，单帧时为 0。CSS 和 SVG 按实际时间定位，所以持续 1 秒的动画在 30 fps 下最后一次采样为 29/30 秒。重要落版应预留停留时间。
- `width`、`height` 是实际像素尺寸。`props` 接收 JSON 数据。`cues` 提供[本镜动作事件](studio-beats.md)。`pulse` 在事件最近的一帧达到对应的 weight，随后按指数衰减。多个事件同现时取最大值。
- 可以返回 Promise。函数结束后，浏览器按帧时间调整当前 CSS、Web Animations 和 SVG 动画，并等待字体。每个渲染步骤有 15 秒超时。
- 抽帧可能按任意顺序进行。请从帧号或时间直接计算姿态。避免用计时器、真实时钟、每帧累加位移或无种子随机数驱动画面。同一请求重复抽取一个帧号时会检查像素文件是否一致。

Canvas 示例。将此脚本作为 `source`，设置 `kind` 为 `canvas`。圆点沿抛物线飞过透明画面，节奏点令它稍微放大。

```js
function render({g, width, height, progress: t, props, pulse}) {
  const radius = Math.min(width, height) * (0.05 + 0.015 * pulse)
  g.fillStyle = props.color || '#14b8a6'
  g.beginPath()
  g.arc(width * (0.1 + 0.8*t), height * (0.78 - 2.2*t*(1-t)), radius, 0, 2*Math.PI)
  g.fill()
}
```

Three.js 示例。保留绘图缓冲，在第一次调用时构建场景，后续按当前帧设置旋转。

```js
let renderer, scene, camera, cube
function render({canvas, THREE: T, width, height, progress}) {
  if (!renderer) {
    renderer = new T.WebGLRenderer({canvas, alpha: true, antialias: true, preserveDrawingBuffer: true})
    scene = new T.Scene()
    camera = new T.PerspectiveCamera(50, width / height, 0.1, 100)
    camera.position.z = 4
    cube = new T.Mesh(new T.BoxGeometry(), new T.MeshNormalMaterial())
    scene.add(cube)
  }
  cube.rotation.set(0.3, progress * Math.PI, 0.25)
  renderer.render(scene, camera)
}
```

## 单独验证镜头

在仓库根目录按[运行说明](../QUICKSTART.md)准备 `BRUSH` 及 Chromium。直接运行下层工具时，需从环境变量传入浏览器和运行库路径。将下列内容保存为 `scene.json`。

```json
{
  "kind": "svg", "width": 640, "height": 360, "fps": 60, "seconds": 1,
  "frames": [0, 30, 59, 30],
  "source": "<svg viewBox='0 0 640 360'><circle cy='180' r='28' fill='teal'><animate attributeName='cx' from='70' to='570' dur='1s'/></circle></svg>"
}
```

```sh
mkdir -p cuts/frame-check
node scripts/studio/render.mjs scene.json cuts/frame-check
```

生成 000000.png、000030.png、000059.png，并复查第 30 帧。请使用新的输出目录。脚本保留 Chromium 沙箱，无法启用时请检查浏览器安装和运行用户权限。

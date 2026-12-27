# Rex Video 镜头来源

| 来源 | 使用范围与改动 | 许可 |
|---|---|---|
| [Rex VFX · pc-to-rocket](https://github.com/Jun-Rex/rex-vfx/tree/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/pc-to-rocket/source) | 在 Blender 导出 229 种网格、2082 实例、三姿态和弹出曲线。motion.pose 另烘对照动作。新写程序壁纸、材质、机械翼、行星、穿环路径、快门累积、拟音。原 Linux 渲染器与烟雾未接。| [MIT，Rex](vendor/rex-vfx/LICENSE) |
| [Rex VFX · dive-into-a-word](https://github.com/Jun-Rex/rex-vfx/tree/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/dive-into-a-word/source) | 取字、灯体、交错铜线、dpWire、位开关与按位拟音移植到浏览器和 Python。用系统汉字字体，不分发字体文件。| [MIT，Rex](vendor/rex-vfx/LICENSE) |
| [Rex VFX · window-to-city](https://github.com/Jun-Rex/rex-vfx/tree/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/window-to-city/source) | 从 geometry(seed=7) 和 cam_raw 导出街区与轨迹，复用亮灯曲线、选窗、敲键和声场做法。亮窗按输入计数，用终点可见像素筛选，未读取个人记录。 | [MIT，Rex](recipes/city/LICENSE) |
| [breakdown](https://github.com/artemnovitckii/claude-animation-skills/tree/e225238a715e5533c0c8f1579eb159a2b849760a/skills/breakdown) | 复用 template.html 的三次缓入缓出、错层展开节奏，原手机模型及字体未带入。| [MIT](vendor/breakdown/LICENSE) |
| [motion-pack](https://github.com/ANVEAI/motion-pack/tree/33f36b3f1a3c69a12352cf2a55e29b446cfeb991/camera) | 引入 cam3d.js、ease.js，按时钟叠加环绕、冲击、镜头偏移。横版按画幅校正默认中心。 | [MIT](vendor/motion-pack/LICENSE) |
| [motlab](https://github.com/staryone/motlab/blob/947330e9630d8638347d7e72af10e18586cc1fef/skills/motlab/scripts/lookdev3d.js) | 引入 lookdev3d.js，使用灯架与材质接口，按镜头重新设置曝光、灯位和环境。 | [MIT 选项](vendor/motlab/LICENSE-MIT) |
| [Three.js r186](https://github.com/mrdoob/three.js/tree/r186) | 使用主工程画笔的 WebGLRenderer、RoomEnvironment、RoundedBoxGeometry 等，实验早期为 r187。 | [MIT](vendor/three/LICENSE) |
| [Rapier JS](https://github.com/dimforge/rapier.js) | 在本机用 0.12.0 计算弹珠骨牌姿态与接触时刻。未分发物理引擎和 WASM。 | Apache-2.0 |
| [Playwright](https://github.com/microsoft/playwright)、[FFmpeg](https://ffmpeg.org/legal.html) | 调用已有浏览器捕获画面，FFmpeg 作 H.264/AAC 编码。不分发这些二进制文件。 | Playwright 为 Apache-2.0。FFmpeg 依编译选项而定。 |

花朵与骨牌场景为本次实验按题原创再参数化，含程序材质、几何、镜头和非音乐拟音。未用其他示例媒体、个人录音或外部采样包。

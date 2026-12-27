# 双扉剪纸贺卡

画面从合拢的花窗开始。门扉朝两侧翻开，背光穿过四层镂空纸页，锦鲤跃出或蝴蝶振翅，花叶散开，最后出现祝福。有字时保留片尾三成时长读字，无字时在下方加一枝金色团花。可用于节庆贺卡、开业祝福、毕业寄语。

## 用法

在 Rex Video 工具根目录，用[已有的离线渲染环境](../../engine/studio/README.md)，让 `OUT` 指向可写的本期实验目录。每次选择新的输出子目录。

```sh
a='新春红金剪纸贺卡，双扉打开，锦鲤从花窗里跃出，落款「年年有余」'
b='夏日青绿立体贺卡，蝴蝶从层层剪纸间飞起，写上「愿你一路生花」'
node styles/scene.mjs papercut "$a" 6
node engine/studio/render.mjs styles/papercut/scene.mjs --prompt "$a" --fps 24 --seconds 6 --frames 0,26,70,83,99,143,70 --out "${OUT:?}/koi"
node engine/studio/render.mjs styles/papercut/scene.mjs --prompt "$b" --wide --fps 24 --seconds 6 --frames 0,45,70,88,143,0 --out "${OUT:?}/butterfly"
```

生成完整静音片时去掉 `--frames` 及其帧号并换新目录。支持竖屏 1080×1920、横屏 1920×1080，24 或 30 fps，5 至 12 整秒。直调只验证画面，Rex Video 总装负责选镜、声音和剪辑。

| 控件 | 可选范围 |
|---|---|
| 主体 | 任选一种。锦鲤摆尾、带胡须和镂空鳞片。蝴蝶收翅起飞，竖版越过上窗沿、横版从右侧飞出，盘旋后回到窗心。未指定时新年类用锦鲤，其余用蝴蝶。 |
| 季节 | 春天叠瓣花，夏天尖瓣荷花，秋天枫叶，冬天白色五瓣花。默认春天。 |
| 纸色 | 红金、青绿、靛蓝、藕粉。默认夏季青绿、冬季靛蓝，其他红金。 |
| 短句 | 用一对「」括住 1 至 8 个字符。支持中文、英数和部分中文标点。没有引号时不自动写祝福。短句里的季节或颜色不参与选型。 |

适合单个贺卡镜头。每张卡只支持一条短句和一个主角，多组引号或多主角会报错。请将多镜内容中的贺卡原句单独传入。建议不要额外叠字幕。常用字依赖本机字体，生僻字请看尾帧。动作基于转轴、预设姿态和绝对时间，不提供实体纸样、工程折叠模拟或任意新动物建模。自定义图案改 `scene.mjs` 的 `koi`、`butterfly` 或 `blossom`，自定义颜色改 `palette`。

## 代码与素材

- [Rex VFX 的 mkui.py](https://github.com/Jun-Rex/rex-vfx/blob/b9b2e0f05d70f09ea5d96dd3d7f95eeffc41d115/skills/dive-into-a-word/source/src/mkui.py) 经 [Rex Video 汉字电路](../../engine/recipes/word/scene.mjs) 的 `raster` 接入 `greetingMask`，保留字形测量、8×8 覆盖率采样，改为逐字方格、同行基线。[MIT © Rex](LICENSE-rex-vfx)
- [simplex-noise.js 4.0.3](https://github.com/jwagner/simplex-noise.js/blob/6bfff874f5f0efed6375a9bf27fbd39b3cec6b4e/simplex-noise.ts) 的二维噪声和排列函数移植到本文件，使用引擎的种子生成纸面起伏。[MIT © Jonas Wagner](LICENSE-simplex-noise)
- 通过 Rex Video 使用 [Three.js r186](https://github.com/mrdoob/three.js/tree/r186) 的镂空挤出和真实阴影，及 [motion-pack](https://github.com/ANVEAI/motion-pack/tree/33f36b3f1a3c69a12352cf2a55e29b446cfeb991/camera) 的相机与缓动。见 [Three.js 许可](LICENSE-three)、[motion-pack 许可](LICENSE-motion-pack)。
- 纸雕图形、层级、运镜、着色与动作由本模块手写。系统字体只在本机取字，不随代码分发。无外部图片、字体文件、音频或视频。版本和 SHA-256 见 [SOURCES.json](SOURCES.json)。

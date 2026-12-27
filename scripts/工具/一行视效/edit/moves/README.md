# Rex Video 入场转场

在提示里点名一种转场，例如「把三段产品镜头剪成短片，镜头之间用扫光转场」。这会让 Rex Video 请求导演为后续镜头设置 `fade`，再把实际发生的叠化换成相应效果。切点是模型或剪辑表给出的，效果由本地 FFmpeg 计算。模型若全选硬切，保持硬切，检查 `receipt.json` 的 `review`。

已有素材清单和剪辑表时，从 Rex Video 目录重剪。两条命令只换画面过渡，不重新推理。输出目录须未使用。

```sh
./rex-video --replay "$RESULT/edit.json" --media "$RESULT/sources.json" --move glint --out "$NEXT"
./rex-video --replay "$RESULT/edit.json" --media "$RESULT/sources.json" --move none --out "$CONTROL"
```

| 参数 | 可用提示 | 效果和取舍 |
|---|---|---|
| `glint` | 扫光转场 | 暖色斜光带交替向右、向左扫过。适合金属高光，亮带会短暂遮住细节。 |
| `diamond` | 菱形转场 | 沿中心展开，再从外缘合拢。两镜的主体在画面中央时容易看清。 |
| `bands` | 交错百叶转场 | 六条交错推进，横条和竖条轮换。图形节奏强，慎用于人脸和原片文字。 |
| `iris` | 光圈转场 | 径向软边开合，适合圆形主体。与单独的轮毂遮挡层分开使用。 |
| `whip` | 甩镜转场 | 水平拖影模拟快甩。没有估计相机轨迹。 |
| `pixel` | 像素转场 | 切口先像素化再恢复。纯色画面效果可能与普通叠化相同。 |
| `slide` | 横推转场 | 后一镜从左右交替滑入，下面一镜原位播放。 |
| `none` | 不指定特殊效果 | 只还原 `fade` 的普通叠化。要取消重叠，把剪辑表中对应镜头的 `transition` 改为 `cut`。 |

## 实现范围

- [接口](__init__.py) 暴露 `NAMES`、`match(text)`、`xfade(key, index)`。指令匹配忽略引号中的标题。支持「不用扫光转场，改用菱形」和「取消光圈」。多种效果并列或未命中时返回 `None`。匹配依赖短语，复杂否定或按镜头指定多种效果请先拆分。本版只接受全片一个 `move`。
- [合成器](../assemble.py) 用从 0 开始的镜头索引，第二镜传 1，第三镜传 2，硬切也计入编号。仅替换视频 `xfade=transition=...` 的值，不处理音频或改写素材。使用 Rex Video 的 SDR 8 位 `yuv444p`，字幕在转场后叠加。原有音频交叉淡化和字幕切点保持不变，字幕按整数帧中点换字，不按遮罩面积换字。
- 交叠帧数取 `round(0.25*fps)` 和两侧镜头各自帧数整除 3 的最小值。长镜头按 24 fps 为 6 帧，30 fps 为 8 帧。极短交叠只有 1 帧时几乎看不到效果。
- 保留 `edit.json`、`sources.json` 及原素材即可重新合成。带转场的 Remotion 导出默认用净片保留效果，换回独立素材需回 Rex Video 重做。FCPXML 只保留基础淡变，无法复刻这些滤镜。
- 三个移植效果在 CPU 逐像素计算，成本高于内置效果。优先用在关键切点。所有表达式来自固定表，提示词和任意滤镜字符串不会成为 FFmpeg 命令。

## 来源和复测

[gl-transitions](https://github.com/gl-transitions/gl-transitions/tree/938f483816ad85bfb93d5ea20201e9be211f3d07) 的 [LightWipe](https://github.com/gl-transitions/gl-transitions/blob/938f483816ad85bfb93d5ea20201e9be211f3d07/transitions/LightWipe.glsl)、[DiamondWipe](https://github.com/gl-transitions/gl-transitions/blob/938f483816ad85bfb93d5ea20201e9be211f3d07/transitions/DiamondWipe.glsl)、[BandWipe](https://github.com/gl-transitions/gl-transitions/blob/938f483816ad85bfb93d5ea20201e9be211f3d07/transitions/BandWipe.glsl) 均由 gre 署名，文件头逐一核实为 MIT。改为 FFmpeg 的固定表达式，反转进度方向，适配 YUV 和画布长宽。扫光采用单采样高斯亮带，菱形改用余弦软边，百叶改用六条分组推进。只移植上述逻辑，无上游图片、音频或示例视频。保留 [MIT 全文](LICENSE.gl-transitions)、[来源、指纹和改动](SOURCES.json)。

其余效果直接调用 [FFmpeg xfade](https://github.com/FFmpeg/FFmpeg/blob/bf1b838f2ab88b4f8fd83443325c782ea0e0f7fa/libavfilter/vf_xfade.c) 的 `circleopen`、`circleclose`、`hblur`、`pixelize`、`coverleft` 和 `coverright`。本机验证为 FFmpeg 9.0.1，命令行构建为 GPL-3.0-or-later，未打包 FFmpeg 或其他程序。无需 OpenGL、插件、额外模型或网络。

```sh
ffmpeg -hide_banner -h filter=xfade
python3 -IB edit/moves/test_moves.py -v
```

测试用三段动态与静态信号源，覆盖横版 24 fps、竖版 30 fps、相邻奇偶交叠。无损输出按帧比对，检查交叠外与基线相同、两段交叠都有效果、三种移植效果单线程和双线程一致，同时检查中文指令和许可证指纹。

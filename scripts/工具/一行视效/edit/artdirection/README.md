# Rex Video 全片美术处理

从 Rex Video 根目录执行。已有剪辑决定和素材清单时，可单独换滤镜重新合成。

```sh
./rex-video --list-styles
./rex-video --replay "$计划" --media "$原片清单" --look popart --out "$新目录"
python3 -IB edit/artdirection/test_artdirection.py -v
```

也可在一句话里写“用漫画波普做一条公路超车短片”，或在剪辑计划顶层填入 `"look":"popart"`。提示词匹配忽略引号内文字、常见否定句和本组并列选择。混合多种风格、引用风格名和谈论某种滤镜时，以 `--look` 显式指定一套最稳。用 `--look none` 关闭。

| 参数 | 画面处理 | 适用与代价 |
| --- | --- | --- |
| `halftone` 印刷半调 | 旋转网点、深蓝油墨、暖纸、轮廓压印 | 适合强剪影。红色暗部、小字和细网格可能被吞掉 |
| `popart` 漫画波普 | 分档配色、Sobel 描边、网点暗纹 | 公路、动画色块。高纹理细节可能变成色斑 |
| `lightleak` 胶片漏光 | 时间驱动双侧光斑、轻微亮度起伏、动态颗粒 | 适合暖色回忆，画面边缘会染色 |
| `infrared` 红外假色 | 按可见光亮度映射多段伪彩 | 只适合视觉示意，不含温度、红外或测量信息 |
| `vhs` 磁带故障 | 扫描线、局部水平撕裂、色边、底部抖动 | 适合短段复古演示。避免原画有小字的录屏 |
| `woodcut` 木刻版画 | 随亮度变宽的弯曲线网、墨绿与赭色双色刻印 | 适合建筑、树木和地形。细线会受视频压缩影响 |
| `portrait` 自然人像 | 克制高光、微调曲线、冷色降饱和 | 适合轻调色。没有人脸分割和磨皮，已测合成色块，未用真人样片验肤色 |

本模块用 Python 标准库返回 FFmpeg 滤镜图。仅允许表内的键名，用户文本不进入滤镜表达式。也可直接处理已经剪好的片子。

```sh
graph=$(python3 -IB -c 'import runpy; look = runpy.run_path("edit/artdirection/__init__.py")["filters"]; print(look("woodcut"))')
ffmpeg -nostdin -n -filter_threads 2 -i "$原片" -vf "$graph" -map 0:v:0 -map '0:a?' -c:v libx264 -crf 16 -pix_fmt yuv420p -c:a copy "$新片"
```

使用带兼容音频的 SDR 输入。按主工程 8 位 YUV 4:4:4 工作画面设计，图内不改变时长与宽高，整片在转场后、Rex Video 新字幕前处理。已压进原片的字会一起变色。分支有内部名称，一张滤镜图只接一次。网版用首帧建立并逐帧复用，漏光按低分辨率光斑计算后插值，磁带逐行生成水平位移，在本机 FFmpeg 9.0.1 验证。若旧版不识别 `scale=rw:rh`，漏光和磁带无法运行。精确还原的证据图、白板小字和产品颜色，建议保留原片。

## 代码与素材来源

- [Pixi Filters Dot](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/dot/dot.frag) 的旋转正弦网点经亮度查表移植至半调及波普。移植时改了网距、灰阶混合与轮廓。该滤镜[注明上游](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/dot/DotFilter.ts)为 [glfx.js Dot Screen](https://github.com/evanw/glfx.js/blob/86ae72acfffcd50774507eb7b69887ba2493dc35/src/filters/fun/dotscreen.js)。
- [Pixi Filters Glitch](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/glitch/glitch.frag) 的按行位移和分色移植到磁带。固定水平方向、边缘钳位，另写时变位移图与跟踪带。波普、版画沿用 Rex Video 既有 [漫画描边](../looks/looks.py) 的亮度取边流程。其余曲线、伪彩、漏光、刻线及人像调色在本地编写。
- [来源清单与 SHA-256](SOURCES.json) · [Pixi MIT](LICENSE-PixiFilters) · [glfx.js MIT](LICENSE-glfx)。分发模块保留两份原文与版权声明。本机独立调用 FFmpeg，未捆绑其源码或二进制。模块不附带第三方样片、字体、图片、音效或模型，无需 Pixi 运行时。

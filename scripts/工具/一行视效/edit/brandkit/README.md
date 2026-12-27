# Rex Video 全片版式

把同一段视频放进可换片名和署名的画框。它不改镜头时序、音频、原字幕文字或原素材，不生成新镜头。一个计划用一款版式即可。

| 指令片段 | `style` | 构图 |
|---|---|---|
| 时装杂志版式 | `magazine` | 朱红大字、纸面和双线。竖片用顶刊名，横片用左书脊。 |
| 胶片底片版式 | `negative` | 左侧或上沿透光，沿片基排齿孔，片名和署名各占一边。 |
| 太空取景器版式 | `hud` | 折线外框、两翼轨道符号和弧形刻线，中心无遮挡。 |
| 街头拼贴版式 | `collage` | 胶带、荧光纸、网点与撕纸边叠放。 |
| 极简纪录片版式 | `documentary` | 细纸框与下方留白，片名和署名分别靠两端。 |
| 数码相机 REC 版式 | `rec` | 全幅画面，取景角、录制样式和边缘渐暗。 |

优先使用四至八个汉字的片名和短署名。文字过长会等比缩小，横屏长标题或中英混排会旋转整行。空值留白，不替用户虚构署名、日期、焦距、帧率或电量。REC 是静态取景器装饰，不可作真实设备录制、检测或时间证据。原片边缘有关键内容时选前五种画框。它们在输入画幅内完整等比缩小视频。换横竖片源仍由上游处理取景。

## 只做版式

在 `工具/一行视效` 目录执行。设 `OUT` 为本次新建的工作目录，`INPUT` 为同画幅的原片。依赖 Python、Pillow 和本地已有字体。单做画框无需模型、FFmpeg、浏览器或网络。

```sh
mkdir -p "$OUT"
printf '%s\n' '{"width":1080,"height":1920,"title":"向海而生","credit":"Rex","style":"magazine"}' > "$OUT/spec.json"
python3 -EBP edit/brandkit/render.py "$OUT/spec.json" "$OUT"
```

输出 `plate.png` 为与画幅同大的 RGBA 图层。`layout.json` 内 `video` 的顺序是左、上、宽、高，单位为像素，四项均为偶数。`labels` 记录实际字体和每段文字的边界。`protected_regions` 直接使用 Rex Video 字幕的归一化左、上、右、下格式。片名和署名保留在 JSON，可以改完重新执行到另一个目录。

用 FFmpeg 单独合到同画幅视频，输入和输出文件分别通过 `INPUT` 和 `OUT` 指定。普通静态 PNG 由 overlay 重用到片尾，音轨只映射原片中存在的一条。

```sh
read W H LEFT TOP A B <<< "$(python3 -IB -c 'import json,sys; d=json.load(open(sys.argv[1]));print(d["width"],d["height"],*d["video"])' "$OUT/layout.json")"
ffmpeg -n -i "$INPUT" -i "$OUT/plate.png" \
  -filter_complex "[0:v]scale=${A}:${B}:flags=lanczos,setsar=1,pad=${W}:${H}:${LEFT}:${TOP}[v];[v][1:v]overlay=0:0[out]" \
  -map '[out]' -map '0:a:0?' -c:a aac -c:v libx264 -crf 16 -pix_fmt yuv420p "$OUT/film.mp4"
```

## 接入剪辑

标准库可用 `runpy.run_path('edit/brandkit/__init__.py')` 读取 `NAMES` 和 `match(text)`。自然语言示例为「做一条海边灯塔短片，时装杂志版式，片名《向海而生》」。单说暖调胶片、纪录片题材、拍摄相机时不自动套版。命令行可明确选择 `--frame-style magazine --title 向海而生`，或用 `--frame-style none` 关闭。

先合成原片和调色，按 `video` 放置，再叠全画幅版式，最后放字幕。旧素材的硬字幕会跟着原片缩放。若受保护位置原本按全幅原片给出，要先按新的 `video` 映射，再与版式的保护区合并。请勿把版式渲染程序输出到总装的结果根目录，两者都写 `layout.json`。

```sh
python3 -EBP edit/brandkit/test_brandkit.py -v
```

回归范围包含横竖 720p 和 1080p、标题和署名位置、透明度、原始比例、相同输入复跑、否定词和四种现有字幕的避让。视觉检查仍需看真实素材。竖屏发布平台的浮层不在测试范围。

## 来自哪里

版式、图形和纹理合成逻辑由 Rex Video 编写。`paper.py` 把 [Ashima Arts 的二维单纯形噪声](https://github.com/stegu/webgl-noise/blob/22434e04d7753f7e949e8d724ab3da2864c17a0f/src/noise2D.glsl) 移植到 Python 标量运算，供撕纸轮廓、片边和纸张明暗使用。版本及校验指纹见 [SOURCES.json](SOURCES.json)，授权保留在 [LICENSE.webgl-noise](LICENSE.webgl-noise)。

本地字体优先宋体、Noto Sans CJK SC、Menlo 和 Bodoni 72，按字形和字体可用性切换。机器缺字时会明确报错。不同字体和 Pillow 版本可能改变排版或像素。包中不含字体、片源、音轨、贴图或第三方标识，原始素材与本机字体的使用权限独立确认。

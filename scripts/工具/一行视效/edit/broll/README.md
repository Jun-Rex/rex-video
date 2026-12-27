# 给主讲轨加插镜

用 Rex Video 已有的剪辑表和原片清单，在成片第 2 至 5 秒切到演示画面，同时让主讲人出现在右下角。第 5 秒主讲画面恢复全屏。下一张截图只在左上角出现。主轨全程正常走时，插镜不参与混音。

把以下内容保存成 `layers.json`，素材放在清单旁边。例子要求主轨不少于 8 秒，演示视频不少于 4 秒。

```json
{
  "layers": [
    {"path":"演示.mp4","start":2,"end":5,"in":1,"mode":"full","fit":"contain"},
    {"source":"main","start":2,"end":5,"mode":"pip","position":"br","width":0.28},
    {"path":"截图.png","start":6,"end":8,"mode":"pip","rect":[0.05,0.08,0.55,0.30],"fit":"contain","fade_frames":4}
  ]
}
```

从 Rex Video 目录调用。令 `RESULT` 指向旧作业的 `render/result`，`NEXT` 指向未使用的目录。下列调用都不启动模型。

```sh
./rex-video --replay "$RESULT/edit.json" --media "$RESULT/sources.json" --broll layers.json --out "$NEXT"
```

成片在 `$NEXT/render/result/film.mp4`。修改该目录里的 `broll.json`，再用同目录的剪辑表、原片清单和新目录重放。

```sh
R="$NEXT/render/result"
./rex-video --replay "$R/edit.json" --media "$R/sources.json" --broll "$R/broll.json" --out "$NEXT-recut"
```

只有旧片的净片、剪辑表和字幕版面时，可在其上再合成一次。

```sh
python3 -IB edit/broll/overlay.py "$RESULT" layers.json "$NEXT-overlay"
```

这条命令从 `clean.mp4` 重新编码画面，照 `layout.json` 的帧范围和原位重贴 `plates/`。也可以传目录中的 `film.mp4`，此时采用它的音轨，画面仍取同目录净片。保留 `edit.json`。输出目录只写 `film.mp4`、`broll.json` 和 `qc.json`，后者校验帧数、画幅、帧率和主音轨压缩载荷摘要。对已有插镜的净片，这会再叠一层。要改旧插镜，用上面的主线重剪。

## 可调参数

- `start` 与 `end` 是剪辑完成后的秒数，换算到最近整帧，半帧取偶数。含起帧，不含尾帧。叠化和变速已经计入主轨。后写的层在上，字幕在所有插镜上方。
- 每层填 `path` 或 `source`。清单文件中的相对路径从该文件所在目录算起，可用本地视频、Rex Video 生成的净片或 PNG、JPEG 等静态图。视频 `in` 是相对首个视频帧的秒数，默认 0。视频流须有可测时长并覆盖选段。静态图不设入点。保留透明图的透明区域。
- `source:"main"` 取正在播放的主画面，始终与主轨同帧。也可用主轨已选的素材 ID 读取原始视频，按 `in` 另取起点。其他素材直接传 `path`。
- `mode:"full"` 平铺整幅。主画面默认 `pip`，外部素材默认 `full`。`fit:"cover"` 居中裁切填满，`fit:"contain"` 保留完整内容并填黑边。截图、数字与真实操作优先用 `contain`。
- `mode:"pip"` 下，`position` 可选 `tl`、`tr`、`bl`、`br`、`center`，默认右上。`width` 为相对宽度 0.05–0.90，默认 0.34，高度最多约六成。下方锚点为字幕预留画高的 22%。也可以用 `rect:[左,上,宽,高]` 精确覆盖，以整幅画面占比计，优先于锚点和宽度。小窗默认细白边，可设 `border:false`。
- `fade_frames` 指单侧淡入或淡出帧数，默认 0，需留至少一帧全显。画面结束后自然露出下一层或主轨。
- 结果清单附带 `from_frame`、`to_frame`、`box_px` 供检查，编辑时改秒数和比例。路径相对结果目录，外部素材不会随清单复制。新版清单有 `input_sha256`，同路径素材内容变化会拒绝复跑。确认主动换片后再删掉该项旧摘要。

## 边界与来源

主线的 [layers.py](../layers.py) 在画面剪接之后、版式和字幕之前调用 [build](__init__.py)。输入清单和插入时刻由调用方提供。这个模块不代选素材，不做口型、人脸或语义识别。被标成硬字幕的主镜头不接受覆盖。只有一份压好字的成片时无法还原原字幕像素，需找回同版净片和字幕工程。插图本身的权利、真实性、关键区域与主体位置需要另核。横版可利用主线的叠后画面采样，固定锚点仍需检查是否遮挡主体。

Remotion 导出用净片保留已合成画面，插镜参数回 Rex Video 清单改。FCPXML 的基础镜头与原声导出不等于保留独立插镜轨。路径和影音留本机，素材的许可与模块代码分开管理。

[MoviePy v2.2.1](https://github.com/Zulko/moviepy/blob/f515b100e1fd069da6f29d5b01b1d42b52d8068d/moviepy/tools.py) 的定位逻辑改写为角落锚点、安全边距和偶数像素定位，附 [MIT 许可](LICENSE.moviepy)。实际合成调用本机 [FFmpeg overlay](https://github.com/FFmpeg/FFmpeg/blob/bf1b838f2ab88b4f8fd83443325c782ea0e0f7fa/libavfilter/vf_overlay.c) 与 [fps](https://github.com/FFmpeg/FFmpeg/blob/bf1b838f2ab88b4f8fd83443325c782ea0e0f7fa/libavfilter/vf_fps.c) 等滤镜。验证用 9.0.1，命令行程序按其构建为 [GPL-3.0-or-later](LICENSE.ffmpeg.GPLv3)。未打包 FFmpeg、MoviePy 运行库和上游素材。[版本、改动和指纹](SOURCES.json)。

```sh
python3 -IB edit/broll/test_broll.py -v
```

测试按帧核对横版 24 fps、竖版 30 fps、缩窗同步、插入静态图、主画面回切、淡变、尾帧、素材变更和许可摘要。

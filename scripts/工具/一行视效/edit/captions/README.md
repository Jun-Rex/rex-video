# Rex Video 双语字幕

在一行需求中明确写「新闻下三分之一」「醒目口播字幕」或「简洁电影字幕」。只提新闻、口播、电影题材时不换样式。指定参数的优先级高于提示词，省略时沿用已有计划或原版。中文字幕在上，英文在下，每种语言一行。

| 参数 | 排版 |
| --- | --- |
| `default` | 原版双语。半透明暗底，圆角，居中。 |
| `news` | 新闻下三分之一。浅色标题、红色竖线、深蓝译文条。横版优先左下，竖版沿安全区左侧对齐。 |
| `punch` | 醒目口播。大号黄色中文，白色译文，随实际字号调节深色描边。 |
| `cinema` | 简洁电影字幕。暖白中文、淡色译文、细描边和柔影，背景透明。 |

在一行视效目录执行。下例用已有生成任务的模型原答重放，`$OUT` 是未用目录。

```sh
./rex-video --replay "$JOB/model/output.txt" --caption-style cinema --out "$OUT"
python3 -EBP edit/captions/test_captions.py -v
```

有净片和源素材的剪辑任务可直接在新版计划顶层指定 `"caption_style": "news"`，用 [assemble.py](../README.md) 和原素材清单重新合成。剪辑器把选项传给字板进程的 `KA_CAPTION`，未知值会报错。直接调字板进程只需准备同目录的 `edit.json`、`captions.json` 和空的 `plates/`，此入口不做横版画面抽样。

```sh
KA_CAPTION=punch python3 -EBP edit/plates.py "$PREPARED"
```

各行按真实字形和排印宽度缩放。按短边 1080 像素计，中文最小 38 像素，英文最小 27 像素。放不下、缺字或保护区无空位会停止。请在剪辑计划里拆短，避免截断或改写台词。横版自动选位可能漏掉低对比主体，可用 `regions` 手动避让。字板只消费已有中英文字幕和帧区间，不做翻译、听写、逐词高亮或延时。没有字幕时不会凭空生成字幕。

布局记录在 `layout.json` 的 `layers`，新增版式带 `style`，原版沿用旧字段。Remotion 读入时沿用原 PNG 底板。直接在 Remotion 里改字会切回其通用文字层，如需保留所选设计，请从 Rex Video 重制字板或重新合成。

## 来源与改动

- 将 [MoviePy VideoClip.py](https://github.com/Zulko/moviepy/blob/211e4b15f6ce4f34a6a9efbfff40590e43a68f77/moviepy/video/VideoClip.py) 的 `TextClip.__find_optimum_font_size` 改为带字号上下限的单行二分搜索，用 Rex Video 的字形与排印宽度核验结果，旧版保留原搜索。[MIT 全文](LICENSE.moviepy)。
- 从 [OpenCaptions styles.py](https://github.com/AmirB22/OpenCaptions/blob/f4b5d103b28fb5120651544982a564d2db6c9f37/opencaptions/styles.py) 取 `heavy-caps` 的 88 像素字号与 7 像素描边比例，以及 `Style.shadow` 的 1.5 像素阴影偏移。Pillow 绘制双语描边和柔影，保留英文大小写，未接入上游模型、字体或单词动画。[MIT 全文](LICENSE.opencaptions)。
- 新闻条设计、原字板、读速和数字提示、保护框、选位与帧边界来自 Rex Video。两份源码的提交号和文件 SHA-256 见 [SOURCES.json](SOURCES.json)。只调用已有 Pillow 和本机字体，未复制素材或字体文件。

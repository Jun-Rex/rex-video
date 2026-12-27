# 把本地照片放进 Rex Video 剪辑清单

日常剪辑把照片和视频放在同一个目录，照常使用 Rex Video 的 `--media`。这条命令走本机导演，静帧先经规则转成可供选择的独立镜头。导演决定取用哪些片段、顺序与切点，照片不一定全部入选。

```sh
"$K/rex-video" '横屏，照片慢慢推近，再切到点火的视频，保留完整起飞，约十秒。' --media "$素材目录" --out "$新任务目录"
```

只做素材准备时按下面的方式调用。

在一行视效工具根目录执行。图转镜头的规则确定，调用时不启动模型。使用 Python 3.11+ 标准库入口，照片处理进程与 `catalog/boards.py` 一样通过 `python3 -EBP` 加载本机 Pillow，另需 FFmpeg、ffprobe。实测 Python 3.14.6、Pillow 13.0.0（WebP 与 Little CMS 可用）、FFmpeg 9.0.1（libx264 与 perspective 可用）。纯视频目录不需要 Pillow。

```sh
python3 -IB catalog/photo/__init__.py "$素材目录" "$新镜头目录" '横屏，先推近，再拉远，最后从左到右平移' --fps 24 --seconds 8
```

输出目录存新镜头和 `photo.json`。原视频仍在原处。合并扫描时使用返回的列表或本地记录的 `paths` 字段，单独扫输出目录会漏掉原视频。以下代码从素材目录直接创建剪辑所需的本地 JSON。

```python
import json, runpy
from pathlib import Path

photo = runpy.run_path('catalog/photo/__init__.py')
scan = runpy.run_path('catalog/make_catalog.py')
paths = photo['prepare']('待剪素材', '新工作区/照片镜头', '竖屏，轻轻推近，再拉远', fps=24)
data = scan['catalog'] (paths)
with Path('新工作区/清单.json').open('x', encoding='utf8') as stream:
    json.dump(data, stream, ensure_ascii=False, indent=2)
```

## 约定

- 顶层支持 JPG、JPEG、静态 PNG、静态 WebP、MP4、MOV，忽略隐藏文件、软链接和子目录。原视频与原标注留原路径，不复制。照片原件只读，输出目录需新建或为空。无照片时直接返回视频列表，不创建目录。
- 默认每张 8 秒、30 fps、720×1280。可传 `fps=24` 或 `30`，`seconds=6` 至 `9`，实际时长按帧取整。提示里的横屏、横版、16:9 会换成 1280×720。显式 `size=(1920, 1080)` 等偶数宽高优先。建议与成片画幅及帧率相同，避免二次缩放或重采样。提示中的总时长交给下游导演处理。
- 按照片文件名排序分配运镜，依次循环明确写出的推近、拉远、平移等词，默认也是这三种。运动方向指摄影机方向。可写“向左平移”“从左到右平移”“保持静止”。这一步只匹配词语，剪序另定。照片镜头无音轨。
- 提供 `A.rex-video.json` 和 `A.srt` 的方法见[扫描规则](../README.md)。`A.jpg.rex-video.json`、`A.jpg.srt` 优先。存在 `A.mp4` 或 `A.mov` 时，短名标注归视频。字幕与事件不能超过镜头时长。照片侧车每份不超过 1 MiB，软链接标注报错。默认不猜文字含义，明确压字时标记 `"burned_in": true`，并在剪辑阶段使用保留画面的取景方式。
- `photo.json` 记录来源、原件 SHA-256、EXIF 方向、ICC、画幅、帧数、锚点、前景框以及起止取景窗。取景窗是底图的归一化左上角横坐标、纵坐标与边长倍率，前景框是底图像素坐标及宽高。记录含绝对路径，只在本机保留。改运镜或画幅时另选新目录重跑，重剪相同素材可直接复用本地清单。

## 工作原理与局限

Pillow 按 EXIF 归正图像，带 ICC 的图片转换到 sRGB，透明区合到深色底，无 ICC 时按普通 SDR 处理。输出 H.264、YUV 4:2:0、BT.709 矩阵与视频范围，显式写入色彩标签。未做 HDR、广色域交付或校色监视器验收。

[Smartcrop.js](https://github.com/jwagner/smartcrop.js/tree/0e207ed910625f91b07d35865c71a9621a63ebdb) 的边缘、饱和度和构图评分经移植后用于选锚点。取景窗交集始终容纳整张照片，边缘用原图柔焦补齐。提示出现截图、文字、海报等词或有压字标记时进一步留边、减幅。此法没有 OCR、人脸识别或景深重建。极宽与极窄图片换画幅后主体会变小，小字仍需在目标屏幕复核。

按绝对帧号做余弦缓动，FFmpeg 的 [perspective](https://ffmpeg.org/ffmpeg-filters.html#perspective) 滤镜以三次插值采样，减少整数裁切造成的跳步。移植范围与版权记录在 [SOURCES.json](SOURCES.json) 和 [LICENSE.smartcrop](LICENSE.smartcrop)。不附带第三方素材、模型、Pillow 或 FFmpeg 程序。

## 自检

```sh
python3 -EBP catalog/photo/verify.py "$获准的本地短片" "$新验收目录"
```

自检取本机首帧生成三种格式，核对旋转与 ICC、无声视频规格、标注、原件校验、夹带原视频的清单及去重。只检查适配层，不调用导演或导出整片。

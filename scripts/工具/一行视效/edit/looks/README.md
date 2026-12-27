# Rex Video 视频风格

在自媒体主仓的剪辑计划顶层写入 `"look":"comic"`。改好计划后用原素材重新合成。只想换色时，不需要重新规划、拍摄或生成三维镜头。

```sh
工具/一行视效/rex-video --replay "$计划" --media "$原片清单" --out "$新目录"
```

[合成器](../assemble.py)在完成选段、调速和转场后调用 [looks.py](looks.py)，随后叠加字幕。净片带风格，不含本次叠加的字。原来已烧录在原片上的字也会被滤镜处理。现有编码器输出 SDR，请先把 HDR 片源转成适合工程的工作色域。

| 调用名 | 画面 | 使用建议 |
|---|---|---|
| `film` | 暖调胶片 | 降低青蓝饱和，暖色高光，镜头四角略暗，固定种子的动态亮度颗粒。适合物件近景。 |
| `noir` | 黑白电影 | 加权灰度、反差曲线、局部锐化、暗角。适合金属和侧光。颜色本身带含义的内容慎用。 |
| `comic` | 漫画描边 | 平滑亮度后取 Sobel 轮廓，把连续颜色压成块，再以灰度线稿正片叠底。细网格和夜景小灯可能消失，渐变天空会出现明显色带。 |
| `retro` | 复古录像 | 红蓝各错开三像素，色度软化，每四行压暗一行，叠加暗角和颗粒。缩略图上扫描线不明显。 |
| `duotone` | 双色海报 | 将亮度映射至靛蓝和杏金之间，适合反差明显的物体。不会保留原来的物体颜色。 |
| `none` 或省略 | 直通 | 不调色。核实关键数字、小字、色彩或对照原画时使用。 |

也可以直接用 Python 标准库加载。其返回值是单输入单输出滤镜图，作为 FFmpeg 的一个完整参数传入。漫画用到了分支及命名标签，同一张图内只加入一次。

```python
import runpy
api = runpy.run_path("工具/一行视效/edit/looks/looks.py")
filters = api["filters"]
graph = filters("duotone")
```

## 上游与改动

[上游文件清单](upstream.json)记录固定提交、逐文件哈希、改动与许可路径。发布源码或二进制时一并保留这些许可和声明。用到开源实现的运算和系数，没有分发原项目的应用、贴图、品牌、演示媒体、声音或 FFmpeg 程序。

- [PixiJS ColorMatrixFilter](https://github.com/pixijs/pixijs/blob/faa85b9db4656c4cfcca7ad21a2d0049b18ff85b/src/filters/defaults/color-matrix/ColorMatrixFilter.ts) 的 vintage 矩阵和 blackAndWhite 权重移入 Python。vintage 与单位矩阵按 52% 强度混合，偏置并入分段曲线，追加暗角与亮度噪点。[MIT](licenses/PixiJS-MIT)
- [Pixi Filters RGB Split](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/rgb-split/rgb-split.frag) 的通道取样位移改为整数像素。将 [CRT](https://github.com/pixijs/filters/blob/bbad64db7384b166315612aa7babdf27afc891b0/src/crt/crt.frag) 的线纹、噪点与暗角重新组合，保留四行周期，不引入镜头形变。[MIT](licenses/PixiFilters-MIT)
- [GPUImageFalseColorFilter](https://github.com/BradLarson/GPUImage/blob/167b0389bc6e9dc4bb0121550f91d8d5d6412c53/framework/Source/GPUImageFalseColorFilter.m) 的三通道亮度权重、双色混合改为矩阵与三个曲线查表。换为自定端色并在混合前增加反差映射。[BSD 条款](licenses/GPUImage-BSD)要求源码保留原文，二进制发布在文档或随附材料中保留，未经许可不使用作者和项目名称作背书。
- 漫画图使用 FFmpeg 的现有算子自行组合，没有带入有单独外部来源标注的 Toon 着色器。运行链的选项对照 [FFmpeg 滤镜文档](https://ffmpeg.org/ffmpeg-filters.html)和实际安装版本核验。视觉风格与 GPU 实现之间没有逐像素一致性保证。

从主仓运行 `python3 -IB 工具/一行视效/edit/looks/test_looks.py`。测试检查横竖比例、合成帧数、同输入结果一致性、暗部无异常偏色、时变颗粒、许可与参数拒绝。额外检查真实片源时，应在原尺寸查看画面和压字位置。

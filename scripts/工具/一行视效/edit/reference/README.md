# 按参考图或参考短片调色

在 Rex Video 工具根目录执行。输入与参考都用已获准的本机文件，支持 JPG、JPEG、静态 PNG、静态 WebP、MP4、MOV、M4V、MKV、WebM 和 AVI。处理阶段没有联网、付费服务、模型或人脸识别。主入口使用 Python 标准库，子进程通过 `python3 -EBP` 调用本机 NumPy 和 Pillow，需有 FFmpeg 的 lut3d 过滤器与 ffprobe。照片共用 `catalog/photo/still.py`。

```sh
python3 -IB edit/reference/__init__.py "$原片" --reference "$参考片" --out "$新任务目录"
python3 -IB edit/reference/__init__.py "$照片" --reference "$参考图" --strength 0.55 --out "$另一新目录"
```

强度取 0 至 1，默认 0.85。输出写在新任务目录的 `reference/` 下。

| 文件 | 用途 |
|---|---|
| `comparison.jpg` | 左边输入，右边调色后。使用真实 LUT 处理源画面样本，最多三行。图里可能有本人的原片内容，请留在本机。 |
| `look.cube` | 33³ 立方体 LUT，输入输出范围 0 至 1，红通道变化最快。适用于编码态 SDR RGB，交给 FFmpeg 时使用四面体插值。 |
| `report.json` | 抽帧时间、亮度曲线、色度、强度、参考文件及 LUT 的 SHA-256、前后统计。参考图像只取统计值，报告没有路径。 |
| `graded.png` 或 `graded.mp4` | 仅独立命令导出。照片为 RGB，透明区合到深色底。视频是无声画面预览，不复制任何音轨，奇数宽高补齐到偶数。 |

编辑器接入在插镜后、标题和字幕前调用。请只把调用者通过 `--reference` 明确指定的文件传进来，勿根据模型输出打开其他路径。配合原始素材的清单和已编译时间线，示例为

```python
import runpy
api = runpy.run_path('edit/reference/__init__.py')
result = api['prepare'](edit, clips, reference_path, out)
chain.append(label + result['filter'] + '[matched]')
label = '[matched]'
```

此时只生成前三个文件，调色嵌进画面滤镜链，音轨由原编辑器独立处理。抽样来自时间线所用原片，未把叠化、插镜、画框或字幕算进颜色分布。对照图展示调色倾向，最终构图仍看导出成片。要重复应用已导出的 LUT 可直接用 `api['filter_graph'] (lut_path)` 生成安全转义的 FFmpeg 画面过滤器。

## 调整逻辑

1. 参考视频通常取 5 帧，单张照片取 1 帧。源画面按所选段落时长等距采样，默认 7 帧，最多 12 帧。修正 EXIF 和可用 ICC，忽略近黑、近白的边框及单色领片。
2. 从 [scikit-image 0.25.2](https://github.com/scikit-image/scikit-image/blob/e8a42ba85aaf5fd9322ef9ca51bc21063b22fcae/skimage/exposure/histogram_matching.py) 移植累计分布插值，整条片只估一条亮度曲线。17 个控制点限制亮度偏移和局部对比。参考明暗跨度太小时减弱或停用调色，记录告警。
3. 按暗、中、亮区域估计颜色偏移和饱和度。深暗、接近白色和接近肤色的暖色区域减弱调整，不识别人或身份。同一个 LUT 覆盖所有帧，避免逐帧拟合引起的颜色漂移。该做法不能去除原片里已有的灯光频闪。
4. 支持常规 SDR。识别到 PQ、HLG 或 BT.2020 视频时拒绝。无标记的 Log、HDR 或不准确的色彩元数据仍需人工处理。色调匹配无法重现光照、材质、颗粒、景深或局部遮罩。参考与原片差异大时会优先保护原片层次，无法保证复刻参考色。

移植范围与许可见 [SOURCES.json](SOURCES.json) 和 [LICENSE.scikit-image](LICENSE.scikit-image)。自行核实输入素材的使用权，代码许可不覆盖本机素材。

## 自检

```sh
python3 -EBP edit/reference/verify.py "$获准的短视频" "$参考图或视频" "$新验收目录"
```

检查拟合接口、LUT 取值和端点、参考指纹、灰阶，以及真实滤镜对 8 次相同输入的像素一致性。此项只验证调色链，未验证真人肤色、HDR 或其他软件导入。

# 导出透明动画与可播放预览

请求动效时说明画幅、帧率、时长和用途。例如「做一段 3 秒、1080×1440、60 fps 的透明角标，导出给剪辑软件叠在原片上，另给我一份深蓝背景的预览」。

在 Studio 决策中指定 `format`，另用 `background` 设置预览底色。透明区域来自场景本身。若页面、画布或预设已经画了全屏背景，需要先去掉那层背景。

| format | 交付的 master | 可选音频 |
| --- | --- | --- |
| `mp4` | H.264 视频，图层合成到背景色 | AAC |
| `mov` | ProRes 4444，保留透明通道 | 24 位 PCM |
| `webm` | VP9 透明视频 | Opus |
| `png` | 保留原始 PNG 序列，首帧为 `000000.png` | 仅在 MP4 预览中 |

所有模式都有 `film.mp4` 供直接播放。对 MOV、WebM 和 PNG，发送给剪辑师时应取 `master` 指向的文件或完整帧目录。PNG 序列在剪辑软件里按同一帧率导入，音频需单独挂回原片。WebM 的透明显示取决于播放器，查看透明效果时可以把它叠在有颜色的底图上。Studio 入口使用偶数宽高，帧率为 1 至 60 的整数。下方独立编码模块也能用 H.264 4:4:4 保留已有的奇数宽高帧。

## 依赖与校验

需要本机 FFmpeg 和 ffprobe，基础预览要求 libx264。透明 MOV 要求 prores_ks，WebM 编解码都需要 libvpx-vp9，WebM 带声音时还需 libopus。底色接受 `#RRGGBB`，Studio 默认深色 `#10131a`。仅添加用户已授权的本地 WAV。声音从零开始，不变速、不叠加配乐。以总帧数除以帧率为目标时长，48 kHz 重采样后，长音轨剪去末尾，短音轨在末尾补静音。

完成后可在 `encode.json` 核对以下信息。

- `video` 指向 MP4 预览，`master` 指向所选格式的交付物。
- `probe` 保存实际帧数、画幅、帧率、封装时长和音轨样本数。WebM 带音轨时容器时长可能多几毫秒，按解码帧数和有效采样数检查。
- `alpha` 报告源帧的透明度范围及含透明像素的帧数。MOV 和 WebM 还会解码成片的 alpha 通道，逐帧比较最小值、最大值与均值。允许 8 位量表上至多 2 级的统计偏差。这项检查不能替代审看边缘与光晕。
- `review` 会提示全透明、或者要求透明格式但输入完全不透明等情况。

## 调用编码模块

下例假设工作目录里已有 `frames/000000.png` 到 `frames/000179.png`，每帧 1080×1440，PNG 为直通 alpha。该模块只负责编码，不运行用户场景或模型。

```python
from pathlib import Path
import runpy

encode = runpy.run_path("scripts/studio/encode.py")["encode"]
out = Path("cuts/overlay")
out.mkdir(parents=True)
result = encode(Path("frames"), out, {
    "width": 1080, "height": 1440,
    "fps": 60, "frame_count": 180,
    "format": "mov", "background": "#102038"
})
print(result["master"], result["video"], result["review"])
```

可选 `audio` 填授权 WAV 的绝对路径。每个作业使用新的输出目录。原输入帧和声音文件保留不变。

在仓库根目录运行 `python3 -IB -m unittest discover -s tests -p test_studio_encode.py`。回归测试使用本地合成色块、透明掩膜和短脉冲声，无需模型、下载或外部素材。

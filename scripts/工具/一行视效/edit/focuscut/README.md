# 三段等长镜头的实帧比较

给本地导演补充三段画面的变化、停顿与黑场信息，用于无标注预告二次选段。只读原片，不切片、不更改镜头表，也不调用模型。用户指定的情节、文字读完和结尾完整优先。

在 `工具/一行视效` 下运行。系统已有 FFmpeg 和 Python 3 即可。

```sh
python3 -IB edit/focuscut/analyze.py "$VIDEO" '[[0,3],[2,5],[4,7]]'
python3 -IB edit/focuscut/test_focuscut.py -v
```

```python
import runpy
analyze = runpy.run_path("edit/focuscut/analyze.py")["analyze"]
report = analyze(clip["path"], candidate["windows"])
candidate["画面"] = report["brief"]
```

`windows` 是 [storycheck 的三个候选区间](../storycheck/windows.py)，按原片首个视频帧起算，单位秒，左闭右开，允许重叠。保留原顺序。模型只需读 `brief`，完整记录可另存。解析、缺帧或单文件解码超时会抛 `ValueError`，上游应记录原因，保留原有场记供导演判断。

- `brief` 不超过 65 字。例「0中心前强后缓·峰0.6秒，1中心中段放缓·峰4.8秒，2中心前强后缓·峰4.9秒。动势参考1」。峰值是源片时间，显示 0.3 秒平均变化最强的一处，变化平缓时略过。
- `details` 含三项，每项有 `window`、实帧数、变化描述、启发式得分、近黑帧比例、近静止帧差比例、反向闪变与孤立突变的时间、变化均值、中心与全幅亮度帧差之比、按帧数三等分的均值和峰值时间。得分只比较同一原片内等长的候选。
- `best` 是 0、1、2 之一。`score_gap` 为最高与次高的分差。并列时只返回最靠前的编号并在摘要明示并列。请让本机模型结合原句、场记和原声起音做最后选择，别把编号直接写入镜头表。

## 测量依据与限制

原片只解码一遍，单线程、无音频、18 秒超时。FFmpeg 把帧缩至 96×96，保留原帧时间戳相对首帧的微秒数。先用 `signalstats` 统计全幅，再看中央 64×64 区域。每段第一帧与段外前一帧的差不计入动作。近黑指电视范围亮度均值低于 19 且最大值不超过 28。反复闪动指全幅亮度或色度连续陡变，在 0.25 秒内反向的事件累计至少三次，仅用于剪辑复查。

画面变化综合中心、全幅亮度帧差和全幅色度帧差，减弱整体曝光变化。用前后各两帧的变化识别孤立突变，降低单次硬切的权重。持续变化、短时峰值和中心集中程度提高参考分，静止、黑场和闪变降低参考分。

适合短原片。中心只代表位置，移镜、背景运动、文字跳动都可能影响结果。画边主体和快速局部闪动可能漏判。低帧率、可变帧率或长素材需要另查，不能用这个结果证明动作完整、画面安全或语义正确。水墨月夜开头动势更强，用户要静下来收尾时应看后段。

## 上游与许可

| 来源 | 使用与改动 |
|---|---|
| [PySceneDetect v0.7.4](https://github.com/Breakthrough/PySceneDetect/blob/714943f0d2bc736d46b478086ec77f7f582827cf/scenedetect/detectors/adaptive_detector.py#L113-L140) | 改写 `AdaptiveDetector.process_frame` 的邻域平均、比值与双阈值检查为 `_isolated`，输入为自有帧差数组，输出为拟抑制的突变位置。保留 [BSD 三条款全文](LICENSE.PySceneDetect) 与源文件版权。没有引入整包、OpenCV 或 NumPy。 |
| [FFmpeg n9.0.1 signalstats](https://github.com/FFmpeg/FFmpeg/blob/bf1b838f2ab88b4f8fd83443325c782ea0e0f7fa/libavfilter/vf_signalstats.c) | 通过命令行使用本机安装版。该源文件为 LGPL-2.1-or-later，本机二进制报告 GPL-3.0-or-later。未复制或分发 FFmpeg。 |

没有引入外部素材、模型、字体或音乐。固定提交、上游文件 SHA-256 与授权链接见 [SOURCES.json](SOURCES.json)。

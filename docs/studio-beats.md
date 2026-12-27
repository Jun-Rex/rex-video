# 让画面动作跟着本地音轨走

剪辑切点和画面动作的时间密度可以不同。比如连续敲击两下，镜头可以一直留在原地，物件跟着每次敲击分别弹起。Rex Video 从同一段 WAV 分开给出两类建议，不会因为检测到起音就自动更换镜头。

## 使用

只处理你有权使用的本地 WAV。需要 FFmpeg、Python 3.11+ 和 NumPy，不要求语音模型或联网。要单独复核事件，在仓库根目录运行下面的命令，取音轨最前面的 8 秒，按 60 fps 计算帧号。

```sh
python3 -EBP scripts/studio/beats.py ./input.wav 8 60 ./beats.json
```

输出路径须是新文件。时码从原片第 0 秒算起，帧号从 0 起。输入短于指定时长时只分析实际存在的声音。

| JSON 字段 | 含义 |
| --- | --- |
| `cues` | 画面动作的起音建议。每项有 `t`（秒）、`frame`（最近输出帧）、`weight`（0 到 1 的相对强度）、`kind` 和 `level_db`。同一帧有多个候选时取较强的一个。 |
| `cuts` | [原剪辑器](../scripts/工具/一行视效/edit/rhythm/README.md)的起音和停顿建议，保持原间隔限制，额外给出帧号。 |
| `pauses` | 两端有持续声音的停顿，保留原区间与建议切点。 |
| `silences` | 至少 180 毫秒的低能量区间，含片头和片尾。 |
| `echoes` | 疑似回声，另列 `parent_t`、波形相似度与振幅比，供复核。 |
| `tempo` | 只有连续起音足够规律才给出 BPM 估计、首拍和匹配率，其他情况为 null。 |

在 Studio 的自定义场景中，使用 `ctx.pulse` 把起音强度映射为发光、缩放等动作。比如 `const scale = 1 + ctx.pulse * 0.08` 会在起音时放大，随后回落。画面的具体动作由场景代码决定。静态场景不会只因为加了音轨就开始运动。

## 判断边界

- 动作候选复用 [声响分析](../scripts/工具/一行视效/edit/soundmarks/onset.py) 与 [剪辑节奏检测](../scripts/工具/一行视效/edit/rhythm/detect.py)，另做起音定位、短时波形比对和疑似回声分离。保留自带的 [Cutscene](../scripts/工具/一行视效/edit/soundmarks/LICENSE.cutscene) 与 [pydub](../scripts/工具/一行视效/edit/rhythm/LICENSE.pydub) 许可。
- 短时间内，后一个声响与前一个波形高度相似且明显更弱，可能被归到回声。重复播放同一个音效并刻意调低音量时，听感与回声接近，建议核查 `echoes`。较响的回声也可能误报为第二个动作。
- 分析的是声音变化。人声停顿不一定是完整句子的结尾，口播剪辑还要看字幕和原声。BPM 可能落在半拍或双拍上，低置信度时不要强行按固定间隔切镜。
- [自动测试](../tests/test_studio_beats.py)只用程序产生的短噪声和静音。可运行 `python3 -B -m unittest discover -s tests -p test_studio_beats.py` 复测。

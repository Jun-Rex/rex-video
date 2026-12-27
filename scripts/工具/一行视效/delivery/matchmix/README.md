# Rex Video 硬切混音副片

在已有 Rex Video 短片上检查突然的音量变化。优先保留原声。只有副片复测通过才建议试听，程序不会替换原片、工程、音频和字幕。没有安装、网络、模型、配乐或配音步骤。

## 调用

从自媒体主仓使用，JOB 指向已完成的 Rex Video 作业，也可以直接指向含 film.mp4 和 edit.json 的结果目录。输出必须是未使用的新目录。

```sh
: "${JOB:?请指定已有 Rex Video 作业}"
K="$PWD/工具/一行视效"
OUT="$JOB-混音副片-$(date +%s)"
python3 -IB "$K/delivery/matchmix" "$JOB" "$OUT"
cat "$OUT/report.json"
```

在一行视效目录内可直接导入。隔离模式使用 `runpy.run_path(str(root/'delivery/matchmix/__init__.py'))['run']`。

```python
from delivery.matchmix import run
report = run(result_dir, out_dir)
if report['recommended']:
    print(out_dir / report['output'])  # out_dir 为 Path
```

返回字典与 report.json 相同。只按 `recommended` 选片，`output` 是副片相对路径或 null，可能有需要复听的副片。每次都保留检查记录、切点判定、时间与失败原因。非空目录及已有空目录均拒绝写入。

| status | 处理 |
|---|---|
| recommended | 对照原片试听 mixed.mp4，最终仍由剪辑师决定 |
| kept | 无需单独处理 |
| silent | 无音轨或整轨静音，正常保留 |
| review | 保留原片，看 reasons 和 decisions，已有副片只供查因 |
| error | 输入或执行失败，CLI 返回 2，其余状态返回 0 |

## 仅限已确认的拟音素材

默认保留静场。确认当前作业只有已获准使用的非人声拟音，且前镜切出点后的原声也可使用时，可显式指定 `--foley-tail` 或 `run(result_dir, out_dir, foley_tail=True)`。这会允许上一镜的原声延入下一镜 220 ms，再以余弦曲线渐隐，即 L-cut。视频时间线和入镜音频起点都不变。不得对未核实的录音或有对白的片段启用，程序无法识别人声内容。

该模式需有 sources.json、可读原片和通过比对的 mix.wav。限不同来源的正常速度硬切，前镜保持稳定底声，后镜前 120 ms 接近静音且随后缓慢起声。前镜出点前的 220 ms 原声要与混前轨逐样本相同，跳过最后 20 ms 的原有淡出段做比对。没有足够余量、突入或静音时间过长均保留。report.json 的 decisions 记录实际采用的来源编号及音频入出点。候选仍须通过下列所有回读检查。

## 改动与验收

1. 复用现有 [mixqc 3.1](../mixqc.py) 的时间线、EBU R128 响度与真峰值、切点检查、母带处理及 AAC 编码。以 edit.json 已组装时间线为准，忽略叠化、同一录制的连续分段、近静音、单次冲击、可能爆音及余量不足的短镜头。只处理本地单条双声道 Rex Video 片。多音轨、非静音单声道以及时间线错位均留待复核。
2. 先看切点前后各 120 ms 的 RMS 差是否超过 8 dB，再查 320 ms 窗方向是否一致、三对 40 ms 窗是否有至少两对支持。单独的全片音量偏差不会触发此处理。若有 mix.wav，先同已导出音轨做逐 100 ms 相似度与增益差检查，合格才从混前音轨加工。无可靠混前音轨时从原片解码。
3. 只在命中点两侧各 320 ms 内施加独立增益。切点处增益为零分贝，3 ms 余弦渐变至目标，保持到 120 ms，再平滑退回。安静侧最多升 4.8 dB，响亮侧最多降 7.2 dB，目标相差 4 dB。超过调整能力时跳过。必要时 master 用 FFmpeg 四倍采样前瞻限幅和延迟补偿，回到 48 kHz 再编码。视频包直接复制，不重渲。
4. 回读副片，要求视频压缩包数据和时间戳摘要相同，三个音频锚点延时中位数不超过 1 ms，非调整区域有效窗口的零延迟相似度至少 0.97、增益偏差不超过 1 dB，每个目标切点至少改善 2 dB 且不超 8 dB。整片响度须在 −16 ±1 LUFS 且前后相差不超过 0.5 LU，真峰值不高于 −1.5 dBTP。仍有音频警告时不建议采用。比较结果不能判断创作意图，也无法证明人声清晰度。

## 复验与来源

在已有可写实验区指定新的 TEST_OUT，执行 `python3 -IB "$K/delivery/matchmix/test_matchmix.py" "$TEST_OUT"`。需要 Python 3.12+、ffmpeg、ffprobe。九组检查包含静音、单脉冲、连续素材、双侧增益、错配音轨和导出后回读。单元测试用的噪声和测试信号只留在实验目录。

外部能力通过已安装的 FFmpeg CLI 使用。核对了 [响度滤镜](https://github.com/FFmpeg/FFmpeg/blob/bf1b838f2ab88b4f8fd83443325c782ea0e0f7fa/libavfilter/f_ebur128.c)、[前瞻限幅器](https://github.com/FFmpeg/FFmpeg/blob/bf1b838f2ab88b4f8fd83443325c782ea0e0f7fa/libavfilter/af_alimiter.c)及[许可](https://ffmpeg.org/legal.html)。源文件标示 LGPL 2.1 或后续版本，实测外部程序自报 GPL 3 或后续版本。代码未复制或修改上游程序，仓内不打包其源码、二进制或素材。核对的版本、摘要及版权见 [SOURCES.json](SOURCES.json)。

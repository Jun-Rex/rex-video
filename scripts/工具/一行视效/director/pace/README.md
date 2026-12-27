# 口播气口 · 可选底噪检测 1.4

默认仅允许裁全零空档。已逐句校对、完全同轴、无其他声音的独立人声，可显式加 `--room-tone` 试剪有微弱稳定底噪的句间留白。支持 8 kHz 及以上单、双声道 PCM16 WAV 和同名 SRT。不会转写、修音、降噪、变速或交叉淡化。不要用于漏字字幕、配乐、多人抢话、画面有刻意停顿的成片。输出是待复听的粗剪。

在一行视效目录，先指定输入和未使用的输出目录。日常的本地导演选择只使用候选编号。

```bash
./rex-video '保留反问和停顿，只收掉过长的句间空白' --media "$人声" --room-tone --out "$新目录"
```

只运行检测与执行层时，不调用模型。看过候选后，在另一个文件中填写 `{"remove":[]}` 或要去掉的候选整数编号。两步须使用相同开关。重放旧回答前先核对候选，新模式可能改变编号。

```bash
python3 -IB director/speech.py prepare "$人声" "$检测目录" --room-tone
python3 -IB director/speech.py render "$人声" "$检测目录" "$选择文件" --room-tone
python3 -IB director/pace/test_detect.py
```

## 裁切条件与证据

1. 先由 [speech_cuts.py](../speech_cuts.py) 校验 SRT 顺序、重叠、句间长度、情绪保护、锁区和所有声道峰值。只在两条相邻字幕之间考察已有的 `quiet_gap` 建议。额外检查非零候选两侧字幕有显著活动，跳过疑似重录和纠错。
2. [detect.py](detect.py) 的 `screen(pcm, cues, events)` 为通过的非零建议添加 `roomTone`。每侧向内找 8 ms 内的过零点，前一句结束后至少留 200 ms，后一条开始前至少留 160 ms。对整段和两侧各 50 ms 检测每声道 20 ms RMS，底噪第 20 百分位在 1–28 PCM16 内，峰值不高于 184。突发、直流偏移、持续音调、低频或短时相关性变化、接缝电平突变均可否决。双声道分别检测，不相加抵消。
3. `speech.py` 重新计算候选、源摘要和版本。`verify(pcm, removed, candidates)` 核对选中的采样边界及底噪指标，没有 `roomTone` 的片段仍要求全零。输出的 `nonzero_samples_removed` 是删掉的非零标量采样数，双声道一帧可能有两个。`removed_frames` 按时间采样帧计。所有保留区逐字节回读，SRT 重排仅允许毫秒舍入，产物详见[口播说明](../口播去停顿.md)。

**限制**。字幕外不等于无人声。已发 63.75 秒干轨原本已有数字全零，在句间注入可重现的低电平白噪声后，默认零候选，新模式恢复 5 个。人工全选试剪后，24 条字幕覆盖的波形与原件逐字节一致。该试验没有自然带噪原录。把 120 ms 的句内人声故意塞进字幕空档，信噪比 −9 dB 时，白噪声 1/24、有色噪声 4/24 仍误判为可删。必须复听嵌入工作流的气口，出错时从源文件重新选编号，或改回默认模式。不要据此声称能自动判断所有气口。

## 来源与成本

移植 [WyattBlue/auto-editor 31.13.0](https://github.com/WyattBlue/auto-editor/releases/tag/31.13.0) 的 [src/analyze/audio.nim](https://github.com/WyattBlue/auto-editor/blob/c2a1c6216f7b5863e14334d9d8e21ce7410e501a/src/analyze/audio.nim#L145-L167) 中 `readChunk` 的余差分窗与单声道标量峰值逻辑。提交 `c2a1c6216f7b5863e14334d9d8e21ce7410e501a`，使用第 145–167、231–238 行，见 [SOURCES.json](SOURCES.json) 和 [完整 Unlicense](LICENSE.auto-editor)。该文件没有另列版权声明，上游未发现配套 NOTICE。改用 Python 整数余差、线性 PCM16、保留末窗口，新增 RMS、微弱人声保护、接缝复测和源区间检查。仅使用 Python 标准库，未引入上游二进制、第三方依赖或音视频资产。运行测试不需要 GPU、网络、模型或私人素材。

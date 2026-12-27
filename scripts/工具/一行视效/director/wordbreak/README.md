# 逐词时码分组

[口播分析](../speech_cuts.py) 的 `parse(data)` 在收到 `words` 或 `segs[].w` 时，调用 `split_words`。用下列命令测试，或从工具根把已有逐词 JSON 交给分析器。只生成剪辑建议，不调用模型，不改音频。

```sh
python3 -IB director/wordbreak/test_words.py -v
python3 -IB director/speech_cuts.py "$TRANSCRIPT" --compact
```

- 逐词中文按原标点、说话人、至少 450 毫秒停顿或 42 列软上限分组。中文宽字符通常占两列，时间边界取真实词戳。单个长词、连续数字和末尾标点可能超宽，不切词、不补造时间。估计列数不能代替实际字体测量。
- 词内和词间空格含义不同。保留词内文本，词间首尾空白折为一个空格。如果整段去空白后与逐词去空白完全相同，也从段文恢复词间空格。例如 `Rex` 和 ` AI` 得到 `Rex AI`。两端和段文都没有空格时，不能确定英文是否被拆成子词，保持相连。
- 现成 SRT 或没有逐词数据的段不经过本逻辑。只影响分析阶段的分组和后续建议。字幕烧录、ASR、按词高亮和音频执行层各自独立。分组变化可能改变旧逐词 JSON 的候选，须重新检查。现有 SRT 剪辑的 `source.json` 继续使用核心版本 0.5。

移植了 [HyperFrames v0.10.77](https://github.com/heygen-com/hyperframes/blob/d37b3e291ab9106dddae2f10a08c6039fd4ab981/packages/cli/src/whisper/normalize.ts#L504-L540) 的宽字符列数预估和完整词换组方法，用 Python 标准库计算字符宽度。加入 Rex Video 的原文空白对齐、数字标点、停顿与说话人逻辑。未引入其 CLI、模型、字体、媒体或 HTML 解析器。[来源与指纹](SOURCES.json) · [署名和改动](NOTICE.HyperFrames) · [Apache 2.0 原文](LICENSE.HyperFrames)

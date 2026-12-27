# 按完整句组剪口播

将原片、同轴已核 SRT 和一句剪辑要求交给 Rex Video。程序提供能安全分开的句组、各组原话、时长、停顿和重读线索。本机导演挑选编号，程序把编号编译成同一套原声、原画、原字幕切点。

适合一条未压字视频、第一条音轨为已对齐的独立人声，单声道或双声道。SRT 使用 UTF-8，优先提供与原片同名的校对版。也可以显式传入作业目录中的转录结果，机器转录需要另核人名、术语、数字与时间。原片已有配乐、串音、多人抢话或刻意的无声表演时，先复核候选。程序不能从画面判断停顿中是否有关键动作。

## 日常调用

已核视频与同名 SRT 放在一起。由 Rex Video 主线调用本机模型，原答和重试记录保留在作业目录。示例要求要与实际录音内容相符。

```bash
./rex-video '保留质疑、解释和最后的结论，删去重复示范，收紧句间空白，约 20 秒' --talk --media "$video" --out "$new_folder"
```

没有字幕时主线另有 `--transcribe`，自动转录的文字须另听校。下方仅调用编译器的命令不会自行调用模型。

## 本地调用

从一行视效目录运行。下方 shell 变量分别指向原片、同轴字幕、新作业目录和本机导演的原始 JSON 回答。

```bash
python3 -IB director/talkcuts prepare "$video" "$srt" "$job"
# 读取 director/talkcuts/system.txt，拼接 "$job/candidates.json" 作为系统消息。
# 用户消息用实际的一句话，由 Rex Video 主线调用本机模型，原始回答存为 "$answer"。
python3 -IB director/talkcuts compile "$video" "$srt" "$job" "$answer"
python3 -IB edit/assemble.py "$job/plan.json" "$job/sources.json" "$job/result"
```

准备和编译只用 Python 标准库及本机 ffmpeg、ffprobe。导出走现有 Rex Video 剪辑器，沿用其字体、Pillow 和编码器环境。准备结果和系统消息含原话，只留本机。输出使用新目录，编译拒绝覆盖已有计划。

```python
import json, runpy
from pathlib import Path

folder = Path("director/talkcuts")
m = runpy.run_path(str(folder / "__init__.py"))
menu = m["prepare"](video, srt, job)
system = (folder / "system.txt").read_text() + json.dumps(menu, ensure_ascii=False)
# 交由 Rex Video 主线推理后，用原始文本保留重复 JSON 字段校验。
plan, sources = m["compile_plan"](video, srt, raw_answer, prepared=job)
```

`compile_plan(video,srt,answer)` 也可单独调用，支持原始 JSON 字符串、字典或回答文件 Path。建议传 `prepared=job`，这样会比对源文件摘要、版本和完整候选。省略时只按当前输入重算，无法检出之前换过源片或字幕。作业里的 plan.srt_path、sources.clips[].path 与 srt_path 指向本机文件，搬迁时请按新位置重编译。源文件和回答仍须保留。

## 回答与输出

- 选取片段可用 `{"keep":[2,4],"tighten":true}`。只选实际存在的组号，严格递增。组内连读和非独立分行一起保留。回答不要填原字幕号、时码、速度、字幕或旁白。
- 只删完全重复的前一次可用 `{"remove_repeats":[1],"tighten":false}`，前提是 repeat_pairs 中有相应 earlier，且保留其 later。须原文相同、至少六个归一化字符、间隔至少 400 毫秒、通过保护检查。疑似重复、强调、数字修正只能复核。没有可删的重复时可给空数组。示例只表示数据格式。
- tighten 默认 false。连续选中的组保留中间停顿并合镜。true 按候选收短留白，问句等留更长尾音。首尾足够安静时，两个模式都裁去多余片头片尾空白。各组 seconds 之和是紧凑版的估计时长，保留相邻组停顿时还需加前组的 extra_pause_after。实际以 edit.json.timeline 为准。
- `source.json` 锁定输入，`candidates.json` 供本机决策。可编辑的 `plan.json` 和 `sources.json` 直接交给 Rex Video。`result/film.mp4` 烧录原字，`clean.mp4` 无字，`film.srt` 为重排字幕，`caption_track.json` 记录原文件摘要和映射异常。只重排已提供的文字，不翻译。只有中文源字幕的片段仍需补译与审听才能作为双语正式成片。

## 切点与限制

1. 复用 Rex Video 的 speech_cuts 解析、重读和纠错判定。按句末标点分组，未写句号时至少需要 650 毫秒间隔。逗号、冒号、明显的纠错和受保护重读合在同一组。机器断句仍需复核。
2. 按剪辑器的首视频帧为零点，原声解码到 48 kHz PCM16。复用已移植 auto-editor 的分窗，每声道分别取 10 毫秒峰值与 RMS。改写 Pydub 的静音滑窗、区间合并和留白中点逻辑。候选静音需连续至少 100 毫秒，每窗每声道峰值 ≤184、RMS ≤28。拒绝句间中段有活动的切口，字幕内全静音时报错。底噪偏大时可选组数会减少。音量阈值不能判断语义或排除极弱的人声。
3. 间隔不足 280 毫秒不拆。切点对齐 24 fps 帧格，切口在解码 PCM 的每一声道均须过零或触零。无共同过零帧则不拆。前后每侧至少留 125 毫秒，同一个动作使用原画和原声，原速硬切。拼接采用 Rex Video 现有的短淡入淡出及响度处理，不能声称音频字节保持原样。非 24 fps 素材会换帧，需复看口型。此编译器未做变速、转写或真假话识别。
4. 复用 Rex Video 的帧预算与 OpenTimelineIO 区间投影改写，核对每条可见字幕的源编号和次序。拒绝重叠、截句、消失、少于一帧或非法编号。合法编号仍有可能改变上下文，必须按原声复听条件、转折和前后句。节目语速、双语、真人表情、运营效果另验。

## 复测

```bash
python3 -IB director/talkcuts/test_talkcuts.py "$new_test_folder"
```

测试使用程序色块与定位音，不包含任何真人录音。覆盖左右声道、句间突发声、错时字幕、重读、数字纠错、显式字幕路径、停顿开关和换源拒绝。对照来源与改动见 [SOURCES.json](SOURCES.json)。上游代码涉及 [Pydub](LICENSE.pydub)、[auto-editor](LICENSE.auto-editor) 和 [OpenTimelineIO](LICENSE.OpenTimelineIO) 及其 [声明](NOTICE.OpenTimelineIO)。工程没有捆绑上游二进制、人物、字体或音视频资产。

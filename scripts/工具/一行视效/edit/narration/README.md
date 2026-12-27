# Rex Video 解说预览

这个命令单独运行，默认关。只给**新生成、仅含程序拟音的 Rex Video 镜头**做内部技术副片。默认读逐句授权录音。允许显式开启普通话机器音来听时长和节奏。没有克隆、上传、模型下载、第三方配乐或自动发布。

从 Rex Video 工具目录运行。RESULT 指向新任务的 render/result，保留同级的 S01、S02 等原场景文件夹。NEW 指向原结果目录以外且尚不存在的路径。

```bash
# 逐镜录音默认放在 RESULT/recordings，以 01.wav、02.wav 排列
python3 -IB edit/narration "$RESULT" "$NEW"

# 已有录音目录和自改分镜表时可单独指定
python3 -IB edit/narration "$RESULT" "$NEW-录音" --takes "$TAKES" --script "$SCRIPT"

# 只在本机内部试听普通话机器音
python3 -IB edit/narration "$RESULT" "$NEW-听节奏" --voice espeak-cmn
```

分镜默认来自 edit.json 中的 shots。中文为读稿，英文为第二行字幕。也可复制输出的 script.json，逐镜改 caption 与 en 后用 --script 重做。镜号和排列须保持，文件名按镜序生成，空镜用双空字符串留白。出入帧以真实 timeline 为准，脚本里旧的帧号不会覆盖剪辑。未备录音时会留下可编辑脚本和错误记录，可用新目录重试。不能把录音文字对应、翻译正确或发音准确视为已自动验证。

```json
{"shots":[
  {"id":"S01","caption":"一颗水滴落下","en":"A drop falls"},
  {"id":"S02","caption":"涟漪向外扩散","en":"The ripples spread"}
]}
```

## 保留与重算

- 输入需有 clean.mp4、edit.json、sources.json 及原场景的 film.mp4、plan.json 与原始 foley.wav 或 fx.wav。只接受按 S01 起连续编号的生成场景，拒绝替换外轨、补镜、原片字幕、已有解说、预烧字幕或常规素材池。仅把净片画面放进副片，声音从原场景的独立拟音 WAV 按剪辑时间线重建。不会混入电影文件的原声。目录标记不能验证有人调换过素材，请只对本次生成且未经替换的工程使用。
- 支持 24 或 30 fps，按入场叠化过半的第一帧划分窗口，每句前后各预留两帧。完整读取逐句 WAV，不切字、不加速、不删文件里的静音。任何一句放不下就报出镜号与所需时长。外录请自行保证权利和语义，不用真人录音做合成参考。
- 拟音按整体响度先压到最多 −30 LUFS，解说区间再降至 40% 振幅，前后用 100、350 毫秒过渡。导出后测 AAC，目标 −16 ± 1 LUFS、真峰不超过 −1.5 dBTP。副片用 Rex Video 自有双语字幕渲染，字幕从音频起始帧到句尾向上取整，字幕没有逐词识别。机内复核不能判断重音、美感和语义。
- 成品为 film.mp4 和中文 film.srt。脚本、逐句时钟、双语字幕、拟音、压低版、单声道解说与混合音保留在副片目录。查看 timing.json、captions.json、layout.json、levels.json、qc.json。合成模式另留 takes/。验收以成功退出且生成 qc.json 为准，出错看 error.json。
- 只使用已安装的 FFmpeg、Rex Video 现有字幕环境和 Python。机器音使用 [eSpeak NG 1.52.0](https://github.com/espeak-ng/espeak-ng/tree/4870adfa25b1a32b4361592f1be8a40337c58d6c) 的普通话 cmn 共振峰合成，无真人音色。独立进程从本机已有 VoiceStudio 标准依赖定位 libespeak-ng.dylib 与 espeak-ng-data，也可用 KA_ESPEAK_DIR 指向二者所在目录。未找到时停止合成，绝不转云端。合成助手和依赖适用 GPL-3.0-or-later。本目录不含动态库、字典、外部模型或音频资产。范围见 [来源](SOURCES.json) 与 [许可](LICENSE.espeak-ng)，仅验本地运行。 [Apple macOS 27 许可第 2.F 节](https://www.apple.com/legal/sla/docs/macOS27.pdf#page=3) 对系统声音创作有限制，未接入 Apple 声音或 say。
- 运行回归用 `python3 -IB edit/narration/test_narration.py`。该组测试不需要真实录音或合成器。

## 动作对位

副片默认尝试把**动作词的起音**贴到对应动作。原工程和中英文字不改，整句及其字幕同步平移，仍按整数帧开口。使用 --no-action-sync 可复现原有镜头开始后两帧开口的方式。

- 使用 plan.json 中有 label 的 events[].start 作为场景秒数。支持明确动作词和简单动宾离合形式，例如「架桥」与「架起一座桥」。仅有拟音 kind、语义对不上、匹配多处、原动作已被剪去、缺少词时刻或平移后会挤出两帧保护窗口时保留原位，在 timing.json 逐镜说明。不能识别画面本身，不对没有事件标记的运镜猜测秒数。
- 对旧引擎，word 的 controls.cues 按片长比例转换。flower 的 openStart、openEnd、pollenStart 读取绝对秒。开花是持续动作，明确说开始或完全打开时取对应端点，一般性描述取两端的时间中点，另记 derived_midpoint_of_s。这是排版估计，不代表已检测到第一片花瓣或开度 50%。
- 机器音从实际 eSpeak EVENT_WORD 回调读取目标字的句内毫秒数。voice.json 的 word_events 各项为零起点字序、词长、相对起音毫秒。引擎可能把多个汉字合并成一个词，缺少准确起点时不按字数猜。普通逐句 WAV 没有字时间时保留原位。
- 计算动作在片中的秒数，使用镜头起帧除以帧率，加上源事件时间减剪入点后除以镜头速度。不再扣一次叠化。减去句内起音，取最近合法整帧。timing.json 的 alignment 记录动作来源、目标时间、起音时刻、帧差换算成的毫秒以及退避原因。error_ms 只反映排程相对元数据的差值，不等于音素或画面测量精度。
- 有些动作拟音恰好撞到辅音。词起点前 40 毫秒至后 130 毫秒用单声道能量估算余量，拟音在原有降幅上最多额外衰减 6 dB，前 60 毫秒淡下，之后 160 毫秒恢复。见 levels.json 的 word_focus。仍须实际听校。
- 若需指定事件，可在输出 script.json 的对应镜头加入 "anchor": {"event": "events[0]", "char": 2} 后使用 --script 重做。char 从零开始，指读稿中的原字符位置。已知录音起点时也可用 "anchor": {"event": "events[0]", "offset_ms": 530}。两种标注选一种。可选事件名读 timing.json 的 alignment.available。人工指定记为 annotation，自动对位记为 matched，保留句首记为 lead。

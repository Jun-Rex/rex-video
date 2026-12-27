# Rex Video 动态字幕

在现有剪辑上改字或换样式，直接复用无新增字幕的 clean.mp4。运行时不启动导演、转写模型或在线服务。主入口的可选参数为 `--word-captions highlight|karaoke|simple`，额外成片保存在任务的 words 目录。也可在「工具/一行视效」目录单独使用下列命令。

~~~sh
RESULT="$JOB/render/result"

# 无词时刻时，沿用原中英字幕，中文词时刻标为估时
python3 -IB edit/wordsync/render.py "$RESULT" "$JOB/逐词" --style highlight

# 保留审过的字幕文本，优先套用同源词时刻
python3 -IB edit/wordsync/render.py "$RESULT" "$JOB/扫色" \
  --transcript "$JOB/transcript/transcript.json" --keep-script --style karaoke

# 对照原声检查转写草稿，不采用原句旁白
python3 -IB edit/wordsync/render.py "$RESULT" "$JOB/逐句" \
  --transcript "$JOB/transcript/transcript.json" --style simple

# 改好逐词文件后，复用同一条底片
python3 -IB edit/wordsync/render.py "$RESULT" "$JOB/复跑" \
  --words "$JOB/扫色/words.json" --style highlight
~~~

输出目录必须是新目录。有原字幕选保词，首次看识别稿可省略保词。没有字幕或所有镜头已烧录文字时，程序报错并保存 error.json。原片和已有字幕不会被覆盖。

| 样式 | 动作 |
| --- | --- |
| highlight | 当前词亮黄，词间停顿还原白字，行宽不随高亮而变化 |
| karaoke | 入场上移，薄荷绿按词从左向右扫过全句，停顿期间保留已扫部分 |
| simple | 整句轻抬淡入淡出，缩短极短句的动画，不显示单词高亮 |

## 怎么判断时间来源

输入需有 edit.json 的编译时间线和 clean.mp4。只读第一条视频，保留全部音轨。按零起点的 24 或 30 fps、半开整数帧区间运行。CFR MP4 需要帧数元数据。用现有 [Rex Video 片段时钟](../../director/speech_cuts.py) 校验，用 [字幕轨](../captiontrack/__init__.py) 的规则在叠化中点交接。有硬字幕的邻镜占用完整交叠区。复用 [Rex Video 字板](../plates.py) 的中英字体测量、安全区和保护框避让，尽量沿用 layout.json 的选位，不重新做主体检测。

- 有转写时，优先读取 [Rex Video 本机转写](../../catalog/transcriber/README.md) 的 segs、每句 w 里的起秒、止秒、文字。也接受 Whisper segments[].words 或顶层 words 的 start、end、word。时间以原始素材视频零点为基准，纯音频从首采样点算。每个输入可重复传一个 --transcript，路径前可加素材ID=。优先按素材编号匹配。口播的 voice 别名读取 sources.json 对原片做全 SHA-256 核对。原文件改名或搬家要更新引用。转写时使用的来源须与剪辑来源相同，不能直接把另一个录音的时间套到剪后影片上。
- 先把每个源词裁到镜头区间，再用该镜头起帧加上「源时刻减镜头入点」乘帧率除速度并四舍五入。末端固定到编译出点。多字词不拆时间。跨剪口、同帧短词合并、叠化让位都会产生听审提示。此处处理恒定倍速，不支持时间曲线。
- 不传 --keep-script 时，有转写的镜头按识别文字分页，原英文仅在整句完全一致时沿用。其他镜头沿用已有字幕。传 --keep-script 时，保留 captions.json 的文字、翻译和句界，缺少该文件时读取 film.srt。整词字符完全匹配才能借用词时刻，支持相邻多个识别词拼成一个整词。自动转写生成的 SRT 仍须听校。
- 只有成片 SRT 或按镜头写好的文案时，用本机 Node 的 Intl.Segmenter 分词，无 Node 时用字和英文片段。句内按非标点字符数分配整数帧。原字幕行过长且无翻译时按词分页。保留原文，英文缺失会提醒，不自动翻译。
- 在 words.json、qc.json、ASS 注释和终端结果里核对 timing_counts。transcript 表示来自转写的时刻，estimated 是排版估时，fixture 是显式标记的测试时码，manual 是手动时码。数量按可显示词组计算，不等于模型原始词数。估时提示不烧到画面上，film.srt 仍为干净的中文句级字幕。

## 二次编辑和验收

- 主文件为 film.mp4。输出视频重编码为 H.264 8 位 yuv420p，适用于 Rex Video 的 SDR MP4。音轨用 stream copy。qc.json 记录实际解码的帧数、尺寸、帧率、输入输出音频压缩包指纹和字幕警告。无声片不加声。转写有声片的 quiet_leads 按成片第一条音轨单声道 12 kHz，逐帧测 RMS。连续起始至少 0.2 秒低于 −42 dBFS 的词单列给人工听审，索引从零开始。弱辅音可能误报，混音乐会漏报。音量门限不能验证语义、字音和口型。
- 编辑 words.json 中 cues[].words[].text、from_frame、to_frame 及句级 en。改时刻的词将 timing 改为 manual。必要时相应调整句级帧界。重渲时由词合并出中文，不使用旧的句级 text。输入指纹阻止误把时间套用到不同底片或剪辑。若移动了原镜头，按新工程重新投影转写。
- film.ass 保留颜色、描边、逐词切换和扫色，可用 ASS 编辑器处理。独立修改 ASS 后直接用带 ass 滤镜的 FFmpeg 叠到原 clean.mp4，另存新视频。--words 会从 JSON 重建 ASS。captions.json 提供整句中英轨，layout.json 提供所用位置估算。burn.log 提供实际字体选择。别把字形缺失、遮挡和识别错字当作文件检查已通过。
- 依赖与现有 Rex Video 字板相同的 Python 3.11+ 和用户级 Pillow、ffprobe、支持 libass 和 libx264 的本机 FFmpeg。依次尝试 PATH、Homebrew 的 ffmpeg-full，或用 KA_FFMPEG_ASS 指向已安装的二进制。字体须已装且被 libass 识别。没有字体、音乐、样片、模型权重或编码器随模块分发。

## 代码来源与验证

从 [stable-ts 2.19.1](https://github.com/jianfch/stable-ts/blob/e312072cc024ae9fceb25b057d7d18524873a02b/stable_whisper/text_output.py) 的 words2segments 与 to_ass_word_level_segments 改写逐词区间和 ASS 生成。Rex Video 保留句内空拍，并对绝对帧边界先换算厘秒，再取相邻差值，避免逐词舍入累积。参考 [Remotion 词组分页](https://www.remotion.dev/docs/captions/create-tiktok-style-captions) 和 [Aegisub 扫色定义](https://aegisub.org/docs/latest/ass_tags/)，未移植这两项的源码和资产。第三方代码按 [MIT 全文](LICENSE.stable-ts) 保留版权和许可。固定提交、上游文件哈希和改动见 [来源](SOURCES.json)。

~~~sh
python3 -IB edit/wordsync/test_wordsync.py
~~~

该测试只查时间、分词、样式标签和边界。发布前还须解码实际样片、检查画面安全区、实听转写和字幕。

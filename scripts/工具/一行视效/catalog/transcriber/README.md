# Rex Video 本地听写

把一个本机视频或音频的首条音轨转成可校订的中文 SRT 和带词时的 JSON。手头已有核过的同版本字幕时，沿用已有字幕。机器识别的同音字、专名和切点需要复听。听写模块不选镜、不剪掉静音，不改变用户的源文件。

## 使用

在工具根目录运行。输入是已获准的本机普通文件，输出目录必须尚不存在。默认两个 CPU 线程，允许 1 到 4 个。第一行可单独使用。第二行演示手动提供专名，不计为无提示首跑。

```sh
python3 -I catalog/transcriber/transcribe.py "$INPUT" "$JOB/听写01"
python3 -I catalog/transcriber/transcribe.py "$INPUT" "$JOB/听写02" --prompt 'Rex，AI' --threads 2
```

在 Rex Video 主入口上，单条 MP4 或 MOV 可以把听写接到原声选句。下面一行会继续使用本地导演与渲染器，只有听写步骤使用这里的识别进程。草稿位于任务目录的 transcript 子目录。如果已经有同名已校 SRT，把 --transcribe 换成 --talk。单独转 WAV 用上面的独立入口。

```sh
./rex-video '从这段口播里保留完整的结论和一个例子，剪成约 20 秒。' --media "$VIDEO" --transcribe --out "$JOB/选句01"
```

调用程序也可直接取得三条路径。CLI 成功时标准输出最后一行是相同的 JSON 对象。

```python
import runpy

asr = runpy.run_path("catalog/transcriber/transcribe.py")["transcribe"]
paths = asr(source, outdir, prompt="", threads=2)
```

| 键 | 文件 | 用途 |
|---|---|---|
| srt | transcript.srt | UTF-8、毫秒时码，按原始分段输出。先复制一份校订，保留首稿。 |
| json | transcript.json | dur 为源秒数，segs 每条有 s、e、t、w。w 的每项为起秒、止秒、原始词文。probabilities 按词一一对应。词可含多字、标点及空格。id 为 v 加源文件 SHA-256 前 16 位，完整指纹见 source_sha256。 |
| meta | meta.json | 实际设备与计算类型、依赖版本、快照和五个文件指纹、首音轨偏移、参数、耗时、结果指纹及阶段。reviewed 起始为 false。 |

时间从第一条实际视频流起点开始，提前的音频会裁掉，延后的音频在开头补零，尾端受视频时长约束。纯音频以首样点为零。VAD 只用于识别，不从源音轨删去停顿。时间来自模型估计，词概率未经校准。SRT 取整至毫秒，JSON 保存原始值。手改 SRT 不会重算词时或改写 JSON。

校字、校时后把确认过的副本放入独立工作目录，与对应视频或 PCM16 WAV 同名。现有 [素材目录](../README.md) 与 [口播剪辑](../../director/口播去停顿.md) 均能读同名 SRT。保留原有核过的字幕。无音轨、静音、没有识别到人声、缺权重、时间重叠等情况会报错。已建本次目录时检查 meta.json 的 stage 和 error，仅 stage 为 complete 时消费字幕。没有识别出人声时不写空 SRT。

## 离线边界与复用

- 在有现成 VoiceStudio 语音环境和本地 Whisper 快照的 macOS 宿主机运行。启动端 Python 3.11+，依赖已安装的 FFmpeg、ffprobe。自动读取主工程宿主机脚本中的语音 Python 与模型缓存位置。迁移后可用 KA_ASR_PYTHON 指向已有兼容解释器、KA_WHISPER_DIR 指向同一快照目录，仍须匹配 [五个文件的 SHA-256](SOURCES.json)。不会下载模型，未提供 GPU、云或其他权重回退。
- 仅使用此目录的 transcribe.py 入口。FFmpeg、ffprobe 和语音子进程通过系统沙盒禁止网络，语音子进程再次检查出站限制。关闭模型库的在线行为与 ONNX Runtime 遥测。系统或环境不支持时终止。输出、错误日志、专名提示和识别正文只留在获准位置。
- 沿用自有转写方案的词时格式，增加了首音轨对齐、线程控制、权重校验、禁网、分段 SRT 和回执。CPU 识别时把整段音频解为 16 kHz 单声道浮点样本，面向短视频。超长录音的内存占用未经验证。
- [来源与许可](SOURCES.json) 记录本机安装包、模型与使用方式。未附第三方运行库、模型权重或任何个人音视频。已有识别运行时与模型版权需分别核对，移植工具时不要随工程转发它们。

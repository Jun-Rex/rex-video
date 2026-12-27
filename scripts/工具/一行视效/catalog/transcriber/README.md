# Rex Video 本地听写

从已有同名 SRT、用户指定的本地命令或内置中文识别器中选择。默认不开启自动识别。配置示例和接入方法见[选择语音识别器](../../../../../docs/asr.md)。

## 独立调用

在仓库根目录执行。以下命令直接运行听写模块，只读进程环境中的配置。平常使用 `scripts/rex-video` 时还会加载个人配置文件。输入为已有本机音视频，输出目录必须是新目录。

```sh
export REX_VIDEO_ASR=command
export REX_VIDEO_ASR_COMMAND='["/absolute/path/to/python3","/absolute/path/to/my_asr.py"]'
python3 -IB scripts/工具/一行视效/catalog/transcriber/transcribe.py "$INPUT" "$JOB/asr-01"
```

也可以通过 Python 获取三个文件的路径。

```python
import runpy

asr = runpy.run_path("scripts/工具/一行视效/catalog/transcriber/transcribe.py")["transcribe"]
paths = asr(source, outdir)
```

| 键 | 文件 | 内容 |
|---|---|---|
| `srt` | transcript.srt | UTF-8，毫秒时码。保留首稿，另存副本校对。 |
| `json` | transcript.json | `dur` 为源秒数，`segs` 每条包含起秒 `s`、止秒 `e`、正文 `t` 和词时数组 `w`。SRT 识别命令只提供句级时码，`w` 和 `probabilities` 为空。 |
| `meta` | meta.json | 识别方式、阶段、时长、源文件与字幕指纹、耗时和错误。仅当 `stage` 为 `complete` 时读取结果。 |

时间从第一条实际视频流起点开始，纯音频以首样点为零。机器识别的同音字、专名和切点需要复听。手改 SRT 不会更新指纹或词时，改好的副本应与原片同名，再使用 `--talk`。

## 自定义命令

主入口在配置的参数数组末尾追加原片和输出 SRT 的绝对路径。原始输出保存在 `provider.srt`。空白、越界或重叠的字幕不交付给剪辑器。macOS 使用系统沙盒禁止识别进程联网，其他系统须使用自行核实的离线命令。此模式可接入[自备本地模型和语言的示例](local_whisper.py)，仅要求本地模型目录和已安装的依赖。

## 内置中文词级模式

将 `REX_VIDEO_ASR` 设为 `whisper`。使用 `REX_VIDEO_ASR_PYTHON` 指定语音 Python，`REX_VIDEO_WHISPER_DIR` 指定固定快照。兼容旧变量 `KA_ASR_PYTHON`、`KA_WHISPER_DIR`。文件指纹须符合[依赖清单](SOURCES.json)。仅在有禁网沙盒的 macOS 上运行。识别子进程检查网络限制并关闭模型库遥测，不自动下载模型。

首条音轨按视频起点裁切或补零。CPU 识别时把整段音频解为 16 kHz 单声道浮点样本，面向短视频。可以通过 `--prompt` 提供专有名词，`--threads` 控制 1 至 4 个线程，默认 2。VAD 仅用于识别。词时来自模型估计，词概率未经校准。机器生成的字幕仍需核对。

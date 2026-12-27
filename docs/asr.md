# 选用你自己的语音识别器

语音识别和导演模型分开配置。已经有字幕、只做动画、只从素材挑画面时，不必安装任何语音模型。

## 已有字幕

让同一目录里有 `talk.mp4` 和 `talk.srt`，用 UTF-8 字幕，时码以原片开头为零。在仓库根目录运行以下命令。

```sh
./scripts/rex-video run --mode edit --media ./talk.mp4 --talk \
  '保留结论和一个例子，沿用原字幕' --out cuts/talk-01
```

默认 `asr` 为 `off`。只有明确传入 `--transcribe` 时才启动已配置的识别器。未配置时会报告原因，不会自动下载模型或改用云服务。

## 连接自己的识别程序

在 `./scripts/rex-video config` 显示的用户配置文件中合并下面两项。将示意路径换成实际绝对路径。程序可以使用任何本地识别模型。

```json
{
  "asr": "command",
  "asr_command": ["/absolute/path/to/python3", "/absolute/path/to/my_asr.py"]
}
```

Rex Video 直接执行参数数组，在末尾追加两个参数。第一个是有权处理的原始媒体绝对路径，第二个是待写入的 SRT 文件绝对路径。识别程序需要读取原片，将 UTF-8 SRT 写到指定文件，然后以状态码 0 退出。可以在数组前几项中指定模型、语言、设备等参数。首项应为可执行文件绝对路径，不经 shell 展开。不要把密钥写进参数。

```sh
./scripts/rex-video doctor
./scripts/rex-video run --mode edit --media ./talk.mp4 --transcribe \
  '保留结论和一个例子' --out cuts/talk-02
```

也可以用环境变量 `REX_VIDEO_ASR=command` 和 `REX_VIDEO_ASR_COMMAND`（同样的 JSON 数组字符串）临时覆盖配置。只将可信的离线程序加入个人配置，不要运行素材或提示词附带的命令。macOS 使用系统沙盒禁止该子进程联网。其他系统由用户自行约束外部程序的网络访问。程序能读到整段原片。

## 选择自己的 faster-whisper 模型和语言

已有安装 NumPy、faster-whisper 的 Python 环境、本地 CTranslate2 模型目录、FFmpeg 和 ffprobe 时，可直接采用[示例适配器](../scripts/工具/一行视效/catalog/transcriber/local_whisper.py)。以下配置指定英语，移除 `"--language", "en"` 后让模型自动识别语言。

```json
{
  "asr": "command",
  "asr_command": [
    "/absolute/path/to/venv/bin/python3",
    "-EBP",
    "/absolute/path/to/rex-video/scripts/工具/一行视效/catalog/transcriber/local_whisper.py",
    "--model", "/absolute/path/to/your-local-model",
    "--language", "en"
  ]
}
```

示例要求 Python 3.11+，只读取本地模型，使用 CPU 和 int8，按视频起点对齐第一条音轨。仅提供句级 SRT。其他识别工具只需满足上面的文件接口。

## 字幕与时间轴

- 识别器输出的 `provider.srt` 保留原样。标准化结果为 `transcript.srt`、`transcript.json` 和 `meta.json`。核对 `meta.json` 的 `stage` 为 `complete` 后使用。空白、重叠、倒序、超出原片的字幕会报错。
- 句级字幕不生成虚构的逐词时间戳。逐词对齐需要真实词时。请听校原声，把确认后的 `.srt` 放在对应视频旁边，用 `--talk` 重剪。复用未修改的草稿时可以用 `--reuse-transcript` 指向包含上述三个文件的目录。
- 需要内置中文词级转写时，可在 macOS 用 `"asr": "whisper"`，另配 `asr_python` 和 `whisper_dir`，也可用 `REX_VIDEO_ASR_PYTHON` 和 `REX_VIDEO_WHISPER_DIR`。这个兼容模式只接受[已记录的固定快照](../scripts/工具/一行视效/catalog/transcriber/SOURCES.json)。选择其他模型时请用 `command`。

命令失败时只记录退出码，不保存第三方程序的输出。请确认选用的 Python 能导入所需依赖，在本机手动运行适配器查看报错。

运行 `python3 -IB tests/test_asr.py` 可检查识别接口、时间校验和错误处理。测试用合成音轨及模拟输出，不加载语音模型。

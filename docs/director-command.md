# 连接自己的导演程序

默认的 `host` 让当前 AI 助手自己规划。若想在终端输入一句话，由你已经安装的程序负责决策，可以选择 `command`。它不需要 Glimmer、MLX、模型文件名或专用账号。这个接口只约定本机进程如何收发 JSON。渲染、字幕和导出仍使用 Rex Video 的本地工具。

## 配置

把下面的设置合并到用户目录下的 `~/.config/rex-video/config.json`，把示例路径替换成你信任的适配程序。如果设置了 `XDG_CONFIG_HOME`，配置位于该目录下的 `rex-video/config.json`。也可用 `REX_VIDEO_CONFIG` 指定一个绝对路径。

```json
{
  "director": "command",
  "director_command": ["/path/to/python3", "/path/to/my_director.py"],
  "director_timeout": 120
}
```

只想试一次，可在仓库根目录运行下面的命令。每个阶段单独计时，默认每次调用最多 120 秒。

```sh
REX_VIDEO_DIRECTOR=command \
REX_VIDEO_DIRECTOR_COMMAND='["/path/to/python3","/path/to/my_director.py"]' \
REX_VIDEO_DIRECTOR_TIMEOUT=120 \
./scripts/rex-video run --mode generate '七秒横屏，先大字「舟」再缩回组成「一叶舟」，无字幕。' --out cuts/my-title
```

命令第一个元素用绝对路径或 PATH 中的程序名。其余元素是独立的参数。入口不会执行 shell 展开，也不会将提示词拼进命令。环境变量优先于配置文件。要切回当前助手，将 `director` 改回 `host` 并取消同名环境变量覆盖。

## 进程协议

每次启动进程，标准输入提供一个 UTF-8 JSON 对象，尾随换行，然后关闭输入。下例缩短了分镜要求。

```json
{
  "protocol": "rex-video.director/1",
  "system": "根据所列场景返回一份分镜 JSON，包含 width、height、fps、scenes。",
  "prompt": "七秒横屏，先大字「舟」再缩回组成「一叶舟」，无字幕。",
  "images": [],
  "max_tokens": 1400,
  "output_format": "json"
}
```

- 将 `system` 和 `prompt` 分别作为该次决策的系统要求和用户输入。各阶段的格式不同。剪辑可能先要求看图登记素材，再要求选择片段或修正切点。
- `images` 按顺序给出本机抽帧图片的绝对路径。若程序无法处理所需图像，应明确退出失败，避免编造观察结果。
- `max_tokens` 是传给模型的生成预算建议。适配器只负责进程通信，不认证模型、计费或 token 用量。
- `output_format` 为 `json` 时，标准输出只写系统要求的一个 JSON 对象。不要输出 Markdown、日志、模型服务包装字段或多行流式事件。下例仅用于检查返回格式，不能作为所有输入的答案。

```json
{
  "width": 1920,
  "height": 1080,
  "fps": 24,
  "scenes": [
    {
      "route": "wordmark",
      "prompt": "先「舟」占满画面，再缩回组成「一叶舟」，靛蓝纸伞",
      "seconds": 7,
      "start": 0,
      "end": 7,
      "speed": 1,
      "transition": "cut",
      "caption": "",
      "en": ""
    }
  ]
}
```

- `output_format` 为 `kav` 时，由适配程序将模型返回的[受限绘图脚本](../scripts/工具/一行视效/creative/forge/language.md)包装成仅含 `source` 字符串的 JSON 对象。后续仍会执行绘图校验。
- 成功返回退出码 0。超时、非零退出码、无效 JSON 或重复字段都会终止本次调用。适配器不自动改用其他模型。

## 验证与隐私

运行 `python3 -IB tests/test_command.py` 可用本地模拟程序测试通信、抽帧路径、脚本输出和错误处理。此测试不调用真实模型。用自己的命令出片后，可核对各阶段的 `output.txt` 与 `provider.json`。后者记录命令类型、可执行文件名、耗时与内容指纹。命令背后的模型没有独立校验，记录中 `model` 为 `null`。

配置的程序以当前用户权限运行，能够读取提示词、原稿、字幕和抽帧图。Rex Video 的此适配器不发网络请求，但不会隔离你配置的程序。只使用自己信任且符合素材授权的命令。不要把凭证放入参数或把私人配置提交到仓库。命令的标准错误不会写入作业，如需排查请在本机单独测试该命令。

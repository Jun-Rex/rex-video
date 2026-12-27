# 让当前 AI 通过 MCP 使用 Rex Video

客户端需要支持本机 MCP stdio。你正在使用的 AI 负责读懂用户需求、编写分镜和选择剪辑点。Rex Video 接收结构化决定，在本机渲染、剪辑并检查导出文件。MCP 模式无需任何指定模型、模型权重或推理服务。

## 在客户端注册本地命令

先按[试跑指南](../QUICKSTART.md)配好本地工具链。使用带有官方 Python MCP 2 SDK 的解释器，已用 SDK 2.3.0 验证。若没有 SDK，也能直接使用 [Skill 和 CLI](../SKILL.md)。

在本机创建一个专用于视频作业的目录。用真实绝对路径替换下列示意值。根据客户端的配置格式，将这段对象加入 MCP 服务器列表。启动器可执行文件位于仓库的 `scripts` 下。

```json
{
  "command": "/path/to/rex-video/scripts/rex-video",
  "args": ["mcp", "--root", "/path/to/jobs"],
  "env": {
    "MCP_PY": "/path/to/mcp-env/bin/python",
    "BRUSH": "/path/to/rex-video/.runtime",
    "PLAYWRIGHT_BROWSERS_PATH": "/path/to/rex-video/.runtime/browsers"
  }
}
```

客户端启动进程的 `PATH` 要能找到渲染环境的 Python、Node.js、ffmpeg 和 ffprobe。客户端若不继承终端环境，可在它的 `env` 或 Rex Video 的本地配置中提供所需路径。服务通过标准输入输出通信。不要把私有路径或密钥提交到仓库。

## 从一句话到生成

用户可以说「七秒横屏，红纸折成小船，向左穿过石桥，不加字幕」。后面的步骤由宿主 AI 完成。

1. 调用 `rex_video_catalog`，传 `{}` 查看场景清单，或传 `{"route":"origami"}` 获取一种场景的说明与示例。
2. 调用 `rex_video_create`。保留用户原话并给出 `decision`。每镜的 `start` 和 `end` 是该生成镜头内的入出点，单位为秒。示例参数如下。

```json
{
  "prompt": "七秒横屏，红纸折成小船，向左穿过石桥，不加字幕",
  "decision": {
    "width": 1920, "height": 1080, "fps": 24,
    "scenes": [
      {
        "route": "origami", "prompt": "红纸折成小船，顺水向左穿过石桥。",
        "seconds": 7, "start": 0, "end": 7, "speed": 1,
        "transition": "cut", "caption": "", "en": ""
      }
    ]
  }
}
```

3. 保存返回的 `job`。调用 `rex_video_status`，只传 `job` 字段及其原值。收到 `running` 就稍后再查，避免重复发起。完成后 `video` 是相对于授权作业根目录的路径。`review` 表示应打开本地回执并核对成片。失败时检查本地的 `launch.json`、`job/rex-video.json` 和 `job/process.log`。

## 剪一条授权原片

只有本机用户在启动参数里追加 `"--input", "/path/to/input.mp4"` 并重新连接后，才提供 `rex_video_edit`。一次仅接受一条普通 MP4 或 MOV。先调用 `rex_video_catalog`，它会额外返回 `input`，包含 `id`、宽高及 `seconds`。**元数据不能用于判断画面内容**。没有足够依据时，请用户指明时间段，勿凭空猜测。

例如从原片第 1 秒剪到第 4 秒。所有 `shots` 使用固定的 `master` 和原片时间轴，结束时间不得超过原片时长。

```json
{
  "prompt": "只要原片第1秒到第4秒，横屏，原声，不加字幕。",
  "decision": {
    "width": 1920, "height": 1080, "fps": 24,
    "shots": [
      {
        "id": "master", "start": 1, "end": 4, "speed": 1,
        "transition": "cut", "caption": "", "en": ""
      }
    ]
  }
}
```

每次剪辑在作业目录中复制整条原片，不带同名字幕。MCP 工具参数不接受文件路径、执行命令、模型配置或任意输出目录。宿主 AI 会看到原始提示、分镜、授权媒体的尺寸时长和工具响应。分享时只取已核对过的成片。需要批量素材、转写或对已有作业进行改剪时，请使用 [CLI](../PORTABLE.md)。

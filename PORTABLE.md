# 让你正在用的 AI 调用 Rex Video

**默认由当前 AI 做导演。** 它理解原句、读素材、做分镜。Rex Video 负责把决定变成画面、声音与时间线。无需另装大模型，也不用填模型厂商的密钥。

## 接入方式

| 当前工具 | 选择 |
| --- | --- |
| 客户端能读 Agent Skills | 将整个仓库放进客户端识别的技能目录，文件夹命名为 `rex-video`，让它加载根目录 [SKILL.md](SKILL.md)，保留 scripts 和 docs。 |
| AI 有终端或本地进程工具 | 在仓库根调用 `./scripts/rex-video` 或 `python3 scripts/rex_video.py`。建议传 JSON，直接读取机器回执。 |
| 客户端支持 MCP stdio | 按 [MCP 接入](docs/mcp.md) 提供本地命令。支持读场景、提交生成或已授权单片的剪辑决定、查询作业。 |
| 只有终端，希望一句话自动完成 | [指定自己的导演命令](docs/director-command.md)，也可直接传已有分镜文件。 |
| 只能聊天，不能运行本地工具 | 让 AI 按下面的格式写分镜，再在有渲染环境的电脑上运行。聊天窗口无法单独访问你的电脑或执行 FFmpeg。 |

## 初次准备

照[试跑说明](QUICKSTART.md)安装所需渲染依赖。使用已配置的环境时直接运行下面的命令。

```sh
./scripts/rex-video config
./scripts/rex-video doctor
./scripts/rex-video catalog
./scripts/rex-video schema
```

`config` 显示配置位置、启用的模式与字段名，不显示命令内容。`doctor` 按功能报告缺项。只剪已有视频不要求 Chromium、Three.js 或语音模型。使用字幕和抽帧板要有 Pillow，生成三维场景还需 Node.js、无界面 Chromium、Three.js 和拟音库。机械与骨牌等场景需要单独的预烘焙数据。无界面 Chromium 用于渲染帧，不需要打开网页。

验证平台为 macOS。普通宿主入口提供 Python 调用方式，其他系统尚未整片验收。Forge 目前需要 macOS 系统沙盒。解压后若可执行位丢失，可用 `chmod +x scripts/rex-video scripts/工具/一行视效/rex-video scripts/工具/一行视效/engine/make` 恢复。

## 自由动画与商业镜头

[行业拍法](references/directions/README.md)与[品牌设计](docs/brand.md)由当前助手按需采用。可使用 `directions`、`--brand`、`--logo`、`--audit-frames` 和[多画幅校样](docs/proof.md)。

[studio](docs/studio.md) 由当前 AI 或用户提供场景数据。支持自包含场景、HTML / JSX 预设、音轨事件和透明导出。无需安装独立导演权重。MCP 的 `rex_video_studio` 支持选择方向、看片和修正。调用前确认客户端有权限读取这些画面。

## 个人设置

不创建配置文件也能使用默认模式。只添加需要的字段。默认位置为 `~/.config/rex-video/config.json`，支持 `XDG_CONFIG_HOME` 和绝对路径 `REX_VIDEO_CONFIG`。环境变量优先。不会从素材目录自动发现命令。

```json
{
  "director": "host",
  "asr": "off"
}
```

| 字段 | 作用 |
| --- | --- |
| `director` | `host` 由当前助手提交决定，`command` 调你信任的程序，`glimmer` 指定旧版 MLX 适配器。 |
| `director_command`、`director_timeout` | 本机命令参数数组、每次调用的超时秒数。详见[收发格式](docs/director-command.md)。 |
| `asr` | `off` 使用现成字幕或不转写，`command` 调自己的识别器，`whisper` 选用内置兼容流程。 |
| `asr_command` | 本机识别器参数数组，Rex Video 追加原片与目标 SRT 的绝对路径。[更换模型、语言与解释器](docs/asr.md)。 |
| `asr_python`、`whisper_dir` | 内置 Whisper 兼容流程的解释器与权重目录。 |
| `brush`、`chrome_path`、`playwright_path`、`playwright_browsers_path` | 分别指向含 node_modules 的目录、浏览器可执行文件、playwright-core 和浏览器缓存目录。 |
| `assets`、`ffmpeg_dir` | 自备烘焙资产根目录，含 ffmpeg 与 ffprobe 的可执行文件目录。 |
| `studio_modules` | JSX 渲染专用的 node_modules 目录，可用 `REX_VIDEO_STUDIO_MODULES` 覆盖，不改变旧版剪辑输出。 |
| `font_zh`、`font_en`、`remotion_modules`、`mcp_python` | 字幕字体、Remotion 运行库和安装了 MCP 2 的解释器。 |

两种命令都只接受本机的可信配置，未配置不会改用其他模型。使用第三方客户端或自选命令时，先确认它如何处理提示、字幕和画面。不要把含凭据或私人路径的配置放进仓库。

## 调用示例

这个例子模拟宿主已经做好分镜。命令行的 `decision` 是宿主给出的数据，用户只需在助手中说出原句。

```sh
./scripts/rex-video run --json-stdin <<'JSON'
{
  "mode":"generate",
  "prompt":"做一条6秒横版片头，先「茶」再归位组成「一盏茶」，不要字幕。",
  "out":"cuts/tea",
  "decision":{"width":1920,"height":1080,"fps":24,"scenes":[
    {"route":"wordmark","prompt":"先「茶」再归位组成「一盏茶」，青绿色纸伞","seconds":6}
  ]}
}
JSON
./scripts/rex-video result cuts/tea
```

如果助手需要先看本地素材，分成两次工具调用。第一次拿素材清单、原片时间和抽帧。第二次传你的 AI 选出的镜头。以下示例假设 input.mp4 长于 5 秒。

```sh
./scripts/rex-video run --mode edit --media ./input.mp4 --split-scenes \
  '剪出原片第 1 到 5 秒，做成竖屏' --out cuts/clip
./scripts/rex-video submit cuts/clip --json-stdin <<'JSON'
{"width":1080,"height":1920,"fps":24,"shots":[{"id":"master","start":1,"end":5}]}
JSON
./scripts/rex-video run --mode revise --previous cuts/clip \
  '加字幕「风从海上来」' --out cuts/clip-v2
./scripts/rex-video submit cuts/clip-v2 --json-stdin <<'JSON'
{"changes":[{"shot":1,"caption":"风从海上来","en":""}]}
JSON
```

`awaiting_decision` 表示等待宿主提交，资料在 `brief`。此时不会在后台自行渲染。提交时只传决策对象。也可用 `--decision 文件.json`。保持素材与字幕不变。输入不支持时解释缺口，不要用别的镜头顶替。若超时，优先用 `result 作业目录` 核对。

`ready` 或 `review` 并且有 `video` 才已导出。检查 `review`、`edit`、`fcpxml` 和可用的 `srt`。工程和本地抽帧可能包含完整原片、字幕和路径，默认仅交付核验过的成片。

## 旧版本机导演

仅在主动选择 `director: glimmer` 时才加载此专用适配器。它保留 Apple Silicon、MLX 和 Muse-Glimmer-1.5-30B-Uncensored-oQ6e 的权重校验，避免把其他模型的结果误记为该模型。沿用旧环境可设置 `REX_VIDEO_DIRECTOR=glimmer`，并提供 `REX_VIDEO_ASSETS` 下的 local.json 或 `REX_VIDEO_MODEL`、`REX_VIDEO_PYTHON`、`REX_VIDEO_MLX`。这些约束只适用于此适配器。先前版本的工程仍可用 `result` 回读，直接回放分镜无需启动它。

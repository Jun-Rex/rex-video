# Rex Video 视频工具 · 源码版

Rex Video提供本地命令、32 类场景的实现、Forge 受限绘图、复核工具和可编辑导出骨架。模型、系统程序、第三方运行库、预先烘焙的大型运行数据和用户素材需由运行环境另行提供。包内没有安装器、云服务凭据、网站或预览页面。解压到支持中文文件名的目录，从包根运行以下命令。

```sh
./scripts/rex-video --help
./scripts/rex-video --list-styles
./scripts/rex-video schema
./scripts/rex-video doctor
```

如果解压器没有保留可执行位，可使用 `chmod +x scripts/rex-video scripts/工具/一行视效/rex-video scripts/工具/一行视效/engine/make` 恢复。未配置本机依赖时，体检可能报告部分功能不可用。

## 运行边界

- 支持本地命令的 AI 宿主可以调用入口。JSON 接口和 MCP 可用性以当前包的实际命令为准。当前生成、审查与部分智能剪辑仍调用 Rex Video 本地推理实现。支持调用的宿主不同于实际运行模型的平台。
- 需要 Bash、Python 3.11 或更新版本和 Node.js 22。视频处理使用本机 ffmpeg、ffprobe。不同功能还需要 NumPy、SciPy、Pillow、Playwright 和 Chromium。配置见下方。本地推理优先读取环境变量。
- BRUSH 指向已有画笔运行库的父目录，下面应有 node_modules/three 和 node_modules/playwright-core。CHROME_PATH 指向本机 Chromium headless shell，PLAYWRIGHT_PATH 可覆盖 Playwright 模块位置。机械、骨牌等需要对应的烘焙资产。Forge 的隔离绘图与部分语音工具依赖 macOS。未验证其他平台整片运行。
- 使用 REX_VIDEO_ASR_PYTHON 与本机现有识别模型时按授权处理音视频。为迁移移除了宿主机远程调度与私人盘符配置。REX_VIDEO_REMOTION_MODULES 可指向已有 Remotion 的 node_modules。默认仅生成编辑骨架并记录依赖，不自动安装或复制机器上的音效库。
- 各模块的适用授权和改动见 [来源清单](scripts/工具/一行视效/来源与许可.md)。保留所有许可和声明。媒体、模型、字体、编辑工程和商业服务分别核权，软件许可不授予他人素材的发布权或外部服务的访问权。依赖版本以本地安装和各自许可证为准。

## 配置本地导演

先用[免模型示例](QUICKSTART.md)准备渲染工具。自然语言生成和选镜另需能导入 `mlx_lm.models.muse_glimmer` 的 MLX Python 环境。当前实现只接受 `Muse-Glimmer-1.5-30B-Uncensored-oQ6e` 主模型，逐项检查架构和权重。测试使用的 mlx_lm 版本为 `0.32.3.dev8+g0d4d3d04f`。普通 Python 环境或其他模型不能直接替换。仓库不提供模型下载、通用云 API 或一键安装模型的脚本。

下方路径供示意。改成现有本机路径，推理目录需要可写，模型目录保留原名。使用 Python 虚拟环境时，把其 bin 目录放到调用进程的 PATH 前面。

```sh
export REX_VIDEO_ASSETS="$HOME/.local/share/rex-video"
mkdir -p "$REX_VIDEO_ASSETS"
export REX_VIDEO_MODEL="/path/to/Muse-Glimmer-1.5-30B-Uncensored-oQ6e"
export REX_VIDEO_PYTHON="/path/to/mlx-env/bin/python3"
export REX_VIDEO_MLX="/path/to/parent-containing-mlx_lm"
./scripts/rex-video doctor
```

入口兼容资源目录中 `local.json` 的旧配置键 `KA_MODEL`、`KA_PYTHON`、`KA_MLX`。可选的 `REX_VIDEO_MODEL_LOCK` 指向同一台机器上多个任务共用的锁文件。请勿将任何私人配置或权重提交到 Git。

## 选用标准输入输出接入

命令行直接使用脚本入口，不需要额外常驻服务。MCP 模式需要已安装官方 Python MCP 2 SDK 的解释器，使用 MCP_PY 指定。运行 `./scripts/rex-video mcp --root "$JOB_ROOT"` 时，JOB_ROOT 必须是当前用户可用、已授权的本地绝对目录。MCP 只向调用方暴露实际工具列表所列的能力。没有 SDK 时仍可使用 CLI。

留意各模块 README 中面向开发的测试命令只适用于源仓。新版打包入口避免捆绑项目测试脚本、其他任务的输入输出和宿主机调度规则。无界面 Chromium 仅供离线帧渲染。

## 让已有 AI 直接调用

只需从本机进程调用。shell 和 Python 客户端也可直接运行，无需常驻进程。

```sh
./scripts/rex-video run --mode generate '横屏七秒，先大字「海」再缩回组成「山海录」，不要字幕。' --out ./cuts/title-01
./scripts/rex-video result ./cuts/title-01
```

```python
import json, subprocess
request = {"mode":"edit", "media":"./input.mp4", "split_scenes":True, "out":"./cuts/cut-01", "prompt":"只剪出灯塔镜头的四秒，竖版，不加字幕。"}
p = subprocess.run(["./scripts/rex-video", "run", "--json-stdin"], input=json.dumps(request), capture_output=True, text=True)
answer = json.loads(p.stdout)
print(answer)
```

如需 MCP，由本机支持 stdio 的宿主运行 `scripts/rex-video mcp --root 绝对作业目录`。可用 `rex_video_create` 生成、`rex_video_status` 查询。另加 `--input 一条绝对路径的原片.mp4` 才开放 `rex_video_edit`，仅接受提示词。每次在作业目录保留一份输入视频副本，不导入同名字幕。返回的相对路径以授权作业根为准。客户端可在超时前保存编号，重新连接后继续查询。无需填写网络地址。宿主能看见提示词和本地工具响应，请自行选择可信的运行环境。

```json
{"command":"/path/to/rex-video/scripts/rex-video","args":["mcp","--root","/path/to/jobs"],"env":{"MCP_PY":"/path/to/python-with-mcp2","REX_VIDEO_ASSETS":"/path/to/rex-video-assets","BRUSH":"/path/to/brush"}}
```

这是进程启动参数示例。不同 AI 主机的配置外层结构与工作区权限不同。包不注册系统服务，不更改 AI 的配置。生成与视觉复核依赖本机 Apple Silicon、MLX 运行环境和 Muse Glimmer 1.5 30B 主权重。本次只验证了已配置的 Mac。可执行 `./scripts/rex-video doctor` 了解每项依赖。现成计划用 `mode=replay` 不启动模型，渲染所需的依赖和素材仍需在本机就绪。

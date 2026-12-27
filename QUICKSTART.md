## 先看一只纸船

在仓库根目录执行。只想检查命令入口时，Bash 和 Python 3.11+ 就够了。

```sh
./scripts/rex-video catalog
./scripts/rex-video schema
```

纸船示例用一份[手写分镜](examples/paper-boat.json)测试本地渲染、拟音、剪辑和导出。它调用预制三维场景，固定折纸动作与运镜，不启动模型，不能用来评价一句话创作。

### 一次性准备

以下命令按 macOS 编写。请先备好 Python 3.11+、Node.js 22、npm、支持 libx264 和 AAC 的 FFmpeg 及 ffprobe。首次获取依赖需要联网。已有对应依赖可直接设置 `BRUSH` 和 `CHROME_PATH`，跳过安装。

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install numpy scipy pillow
export BRUSH="$PWD/.runtime"
mkdir -p "$BRUSH"
npm install --prefix "$BRUSH" --no-save three@0.186.0 playwright-core@1.63.0
export PLAYWRIGHT_BROWSERS_PATH="$BRUSH/browsers"
node "$BRUSH/node_modules/playwright-core/cli.js" install --only-shell chromium
```

### 离线渲染

```sh
. .venv/bin/activate
export BRUSH="$PWD/.runtime"
export PLAYWRIGHT_BROWSERS_PATH="$BRUSH/browsers"
python3 examples/smoke.py --out cuts/boat
```

打开 `cuts/boat/run/render/result/film.mp4`。7 秒横屏，一张白纸折成船，落水后顺流穿过石桥。脚本检查 1920×1080、24 fps、168 帧完整解码和双声道。相邻目录里有 `edit.json` 和 `exchange/timeline.fcpxml`。

想换个画面，把 `examples/paper-boat.json` 里的 `prompt` 改成「春日清晨，一张红纸折成小船，落入溪水，向左穿过石拱桥。」然后用新目录再跑一次。也能直接调用 CLI。

```sh
./scripts/rex-video run --mode replay --plan examples/paper-boat.json --out cuts/boat-spring
./scripts/rex-video result cuts/boat-spring
```

纸色、季节、时段和方向由场景代码识别。换成折鹤等新动作需要其他场景。Pillow 用于字幕和抽帧板。没有字幕的纸船示例不依赖 Pillow、模型权重、外部素材或 Remotion 运行库。每次使用新的输出目录，旧作业可保留对照。

## 回放模型做的片头

[山海录](examples/wordmark.json)来自 Glimmer 30B 的实际分镜输出。下方命令直接读取分镜，省去重新推理。电脑需要能显示中文的字体，例如宋体或 Noto Serif CJK SC。

```sh
./scripts/rex-video run --mode replay --plan examples/wordmark.json --out cuts/title-replay
```

保留两个引号，第一对里放单字，第二对里放含有这个字的片名。比如「舟」和「一叶舟」。文字会按实际字体宽度排布。

## 接入当前 AI

先运行 `./scripts/rex-video config` 和 `./scripts/rex-video doctor`。默认 `director` 是 `host`。把这个仓库交给能运行本地命令的助手，让它读取 [SKILL.md](SKILL.md)。详细步骤见[接入与配置](PORTABLE.md)。

第一次只想从终端模拟一次助手提交，可用已保存的决定。

```sh
./scripts/rex-video run '春天山村，红色蒸汽小火车拖三节车厢向左驶过。7秒横版，不要字幕。' --out cuts/train-host
./scripts/rex-video submit cuts/train-host --decision examples/spring-train.json
```

## 试商业镜头、透明导出和自由动画

当前终端保持前文的环境变量和已激活的 Python 环境。使用其他 AI 客户端，请让它的 PATH 包含这套 Python 解释器和 Node.js。命令 `config` 显示本机配置位置。

```sh
./scripts/rex-video render --preset glass-dashboard --size 960x540 --out cuts/bars
./scripts/rex-video render --preset overlay-sticker --size 720x720 --format mov --fps 60 --seconds 2.2 --out cuts/sticker
```

[更多动效与选版](docs/studio.md) · [可选的 React / Remotion 依赖](docs/studio-jsx.md)

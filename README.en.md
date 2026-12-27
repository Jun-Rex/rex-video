[![Rex Video](docs/rex-video.png)](https://rex.openduckframe.cn/)

[**Rex’s homepage**](https://rex.openduckframe.cn/) · [Visual effects](https://rex.openduckframe.cn/#work/vfx) · [中文](README.md)

# Rex Video

Create a shot from a prompt, cut local footage, and keep an editable timeline. Run it from an AI assistant with local tool access, a terminal, or an MCP stdio client.

## Try the paper boat without a model

![A sheet of paper folds into a boat and floats under a bridge](docs/paper-boat.jpg)

On macOS, start with Python 3.11+, Node 22, npm and FFmpeg with ffprobe, libx264 and AAC. The first setup downloads dependencies.

```sh
git clone https://github.com/Jun-Rex/rex-video.git
cd rex-video
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install numpy scipy
export BRUSH="$PWD/.runtime"
mkdir -p "$BRUSH"
npm install --prefix "$BRUSH" --no-save three@0.186.0 playwright-core@1.63.0
export PLAYWRIGHT_BROWSERS_PATH="$BRUSH/browsers"
node "$BRUSH/node_modules/playwright-core/cli.js" install --only-shell chromium
python3 examples/smoke.py --out cuts/boat
```

Look for `cuts/boat/run/render/result/film.mp4`. The [hand-written plan](examples/paper-boat.json) exercises the renderer, sound and export. The [title plan](examples/wordmark.json) came from a local Glimmer run. Replay it with a Chinese system font installed.

```sh
./scripts/rex-video run --mode replay --plan examples/wordmark.json --out cuts/title
```

## Connect an assistant

Keep [SKILL.md](SKILL.md) and the scripts together. Use `./scripts/rex-video schema` for the JSON contract, `run --json-stdin` to submit a job and `result JOB` to recover its status. See [local setup and MCP](PORTABLE.md) for details. The director currently requires a specific Glimmer 30B model and MLX on Apple Silicon. Weights and large baked assets are separate. Some shots need those assets. Other platforms have not been tested end to end.

Editable projects may include full source clips. Review the exported MP4 before sharing. Keep local job folders private.

Original additions are licensed under [AGPL-3.0-only](LICENSE). See [notices](NOTICE.md) for upstream rights and credits.

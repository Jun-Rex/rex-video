[![Rex Video](docs/rex-video.png)](https://rex.openduckframe.cn/)

[**Rex’s homepage**](https://rex.openduckframe.cn/) · [Visual effects](https://rex.openduckframe.cn/#work/vfx) · [中文](README.md)

# Rex Video

Create a shot from a prompt, cut local footage, and keep an editable timeline. Run it from an AI assistant with local tool access, a terminal, or an MCP stdio client.

## One identity across shots

[Creative directions](references/directions/README.md) offer 24 starting points across 12 topics. Your assistant can adapt or discard them. A [brand file](docs/brand.md) carries colors, local typefaces, an optional logo and motion preferences across shots, with per-shot overrides. The [format proof](docs/proof.md) renders the same frames at multiple sizes. DOM checks flag potential text collisions in rendered frames. They cannot read text painted into a canvas.

![Original seaside scene in landscape and portrait](docs/tide.jpg)

```sh
./scripts/rex-video render examples/tide.js --brand examples/tide.json --size 1280x720 --seconds 7 --fps 24 --out cuts/tide
./scripts/rex-video proof cuts/tide --sizes 1280x720,720x960,720x1280 --out cuts/formats
```

Glass dashboards now show individual values by default. Use `aggregation: "sum"` only for additive quantities, `"latest"` for the last entry or an approved `metric`.

## Custom graphics, previews and transparent output

Your assistant can write a self-contained Canvas, HTML, SVG, Three.js or React/Remotion shot, compare up to four directions, then adjust individual scenes after inspecting rendered frames. The [studio guide](docs/studio.md) covers optional dependencies, beat cues from authorized WAV files and MP4, ProRes 4444, WebM and PNG output at up to 60 fps. After preparing the dependencies below, try the [eclipse scene](examples/eclipse.js).

![Solar eclipse motion study](docs/eclipse.jpg)

```sh
./scripts/rex-video render examples/eclipse.js --size 720x960 --fps 30 --seconds 6 --out cuts/eclipse
```

## Try the paper boat without a model

![A sheet of paper folds into a boat and floats under a bridge](docs/paper-boat.jpg)

On macOS, start with Python 3.11+, Node 22, npm and FFmpeg with ffprobe, libx264 and AAC. The first setup downloads dependencies.

```sh
git clone https://github.com/Jun-Rex/rex-video.git
cd rex-video
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install numpy scipy pillow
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

Keep [SKILL.md](SKILL.md) and the scripts together. Use `./scripts/rex-video schema` for the JSON contract, `run --json-stdin` to submit a job and `result JOB` to recover its status. See [local setup and MCP](PORTABLE.md) for details. By default your current assistant is the director. It submits a decision inline or sends it through `submit JOB --json-stdin` after receiving `awaiting_decision`. No additional LLM, model-specific runtime or API key is required. Optional [external director](docs/director-command.md) and [speech recognition](docs/asr.md) commands are configured independently. Speech recognition is off by default. The old Glimmer adapter is opt-in. Weights and large baked assets are separate. Some shots need those assets. Other platforms have not been tested end to end.

Editable projects may include full source clips. Review the exported MP4 before sharing. Keep local job folders private.

Original additions are licensed under [AGPL-3.0-only](LICENSE). See [notices](NOTICE.md) for upstream rights and credits.

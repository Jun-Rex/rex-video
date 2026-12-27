"""Replay a hand-authored paper boat scene. No model, user media or baked data."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CLI = ROOT / "scripts/rex-video"
PLAN = HERE / "paper-boat.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("cuts/boat"), help="new job directory")
    args = parser.parse_args()
    out = args.out.resolve()
    # Keep this example independent of any previously configured model or asset library.
    env = {k: v for k, v in os.environ.items() if not k.startswith(("KA_", "REX_VIDEO_"))}
    env["KA_ASSETS"] = env["REX_VIDEO_ASSETS"] = str(out / "unused-assets")
    env.setdefault("BRUSH", str(ROOT / ".runtime"))
    print("Replaying examples/paper-boat.json (hand-authored, no inference)", flush=True)
    proc = subprocess.run([CLI, "run", "--mode", "replay", "--plan", PLAN, "--out", out],
                          env=env, stdout=subprocess.PIPE, text=True, encoding="utf-8")
    if proc.returncode:
        sys.exit(proc.stdout.strip() or f"Rex Video exited with status {proc.returncode}")
    result = json.loads(proc.stdout)
    if not result["ok"] or result["mode"] != "replay":
        sys.exit(proc.stdout.strip())
    video = Path(result["video"])
    print(f"Video   {video}\nEdit    {result['edit']}\nFCPXML  {result['fcpxml']}")
    if result["review"]:
        sys.exit("Review requested: " + str(result["review"]))
    report = json.loads((video.parent / "quality.json").read_text(encoding="utf-8"))["clips"][0]
    plan = json.loads(PLAN.read_text(encoding="utf-8"))
    expected = plan["scenes"][0]["seconds"] * plan["fps"]
    stream = report["video"]
    if (not report["complete_decode"] or stream["decoded_frames"] != expected
            or stream["size"] != [plan["width"], plan["height"]]
            or stream["fps"] != plan["fps"] or report["audio"]["channels"] != 2):
        sys.exit("Unexpected video or audio stream. Inspect " + str(video.parent / "quality.json"))
    print(f"Decoded {expected} frames at {stream['fps']:g} fps with stereo audio.")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""将 Rex Video 剪辑结果变成独立的 Remotion 工程。python3 -I export.py RESULT_DIR OUT_DIR"""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
REMOTION = HERE.parents[1] / "Remotion"


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def substitute(path, changes):
    text = path.read_text(encoding="utf-8")
    for old, new in changes:
        if old not in text:
            raise ValueError(f"请核对 Remotion 骨架 {path.name}，找不到 {old}")
        text = text.replace(old, new, 1)
    path.write_text(text, encoding="utf-8")


def inspect(path):
    command = ["ffprobe", "-v", "error", "-show_entries",
               "stream=codec_type,width,height,nb_frames,avg_frame_rate:stream_side_data=rotation",
               "-of", "json", path]
    streams = json.loads(subprocess.check_output(command))["streams"]
    v = next(s for s in streams if s["codec_type"] == "video")
    w, h = v["width"], v["height"]
    if any(s.get("rotation", 0) % 180 for s in v.get("side_data_list", [])):
        w, h = h, w
    return w, h, v, any(s["codec_type"] == "audio" for s in streams)


def inputs(result, edit, explicit):
    # Older runs stored the input list next to the result directory.
    choices = [explicit] if explicit else [result / "sources.json", result.parent / "sources.json"]
    manifest = next((p for p in choices if p.is_file()), None)
    if not manifest:
        if explicit:
            raise FileNotFoundError(explicit)
        return {}, "缺少 sources.json"
    obj = read(manifest)
    clips = obj["clips"] if "clips" in obj else [c for group in obj["pools"] for c in group["clips"]]
    pool = {c["id"]: c for c in clips}
    if len(pool) != len(clips):
        raise ValueError("素材清单编号重复")
    media = {}
    for shot in edit["timeline"]:
        key = shot["id"]
        if key in media:
            continue
        if key not in pool:
            return {}, f"清单缺少素材 {key}"
        src = (manifest.parent / Path(pool[key]["path"]).expanduser()).resolve()
        if not src.is_file():
            return {}, f"找不到原片 {key}"
        w, h, _, audio = inspect(src)
        media[key] = (src, {"path": f"clips/{len(media)+1:03}{src.suffix.lower()}",
                            "width": w, "height": h, "audio": audio})
    return media, ""


def caption_layout(result, edit, cues):
    path = result / "layout.json"
    if not path.is_file():
        return []
    layout = read(path)
    if any(layout[k] != edit[k] for k in ("width", "height", "fps", "frames")):
        raise ValueError("字幕布局与净片画幅或时间不一致")
    layers = layout["layers"]
    if len(layers) != len(cues):
        raise ValueError("字幕布局与字幕条数不一致")
    for i, (layer, cue) in enumerate(zip(layers, cues)):
        x, y, w, h = (layer[k] for k in ("x", "y", "width", "height"))
        if (not layer.get("slot") or not (0 <= x < x+w <= edit["width"] and 0 <= y < y+h <= edit["height"])
                or any(layer[k] != cue[k] for k in ("from_frame", "to_frame"))):
            raise ValueError(f"第 {i+1} 条字幕的布局范围或切点错误")
        layer.update(text=cue["text"], en=cue["en"])
        layer.setdefault("font_px", [round(h*.38), round(h*.25)])
        src = (result / (layer.get("path") or "")).resolve()
        layer["path"] = (src.relative_to(result).as_posix()
                         if src.is_file() and src.is_relative_to(result / "plates") else None)
    return layers


def export(result, out, manifest=None):
    edit = read(result / "edit.json")
    captions = read(result / "captions.json")
    clean = result / "clean.mp4"
    width, height, v, audio = inspect(clean)
    fps, frames = edit["fps"], edit["frames"]
    num, den = map(int, v["avg_frame_rate"].split("/"))
    if ((width, height) != (edit["width"], edit["height"]) or int(v["nb_frames"]) != frames
            or num != fps * den or not edit["timeline"]):
        raise ValueError("净片和镜头表的画幅、帧数或帧率不一致")
    layers = caption_layout(result, edit, captions["cues"])
    media, reason = inputs(result, edit, manifest)
    if any(s.get("transition", "cut") not in ("cut", "fade") for s in edit["timeline"]):
        reason = "保留原剪辑的特殊转场"
    if edit.get("look","none")!="none":
        reason="保留 Rex Video 画面滤镜 "+edit["look"]+"，默认净片模式。切回 clips 可改原镜头，需通过 Rex Video 重新套用滤镜。"
    if edit.get("move","none") != "none" or (result / "reframe.json").exists():
        reason="为保留 Rex Video 转场、取景和调色，默认使用净片。切到 clips 可换素材，效果请用 Rex Video 重合成。"
    if edit.get("reference") or edit.get("broll") or edit.get("frame_style","none")!="none" or edit.get("sync_audio"):
        reason="叠加、版式和外轨用净片保留，修改这些效果请重放 Rex Video 工程。"
    timeline = []
    for i, s in enumerate(edit["timeline"]):
        timeline.append({"key": i, "id": s["id"], "start": s["start"], "speed": s["speed"],
                         "frames": s["to_frame"] - s["from_frame"], "overlap": s["overlap_frames"],
                         "volume": 1})
    if sum(s["frames"]-s["overlap"] for s in timeline) != frames:
        raise ValueError("镜头之间有空洞或重叠区间与帧数不符")
    if out.exists() and (not out.is_dir() or any(out.iterdir())):
        raise FileExistsError(f"输出目录非空，保留已有文件，请换新目录：{out}")
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run([sys.executable, "-I", REMOTION / "新工程.py", out, str(frames / fps)], check=True)
    project = out / "Remotion工程"
    src, public = project / "src", project / "public"
    (public / "clips").mkdir()
    shutil.copy2(clean, public / "clean.mp4")
    for source, item in media.values():
        shutil.copy2(source, public / item["path"])
    write(src / "data" / "edit.json", {"mode": "clean" if reason else "clips", "shots": timeline})
    write(src / "data" / "source.json", {"width": width, "height": height, "fps": fps,
          "frames": frames, "master_audio": audio, "reference": timeline,
          "clips": {str(k): item for k, (_, item) in media.items()}, "timeline": edit["timeline"]})
    write(src / "data" / "captions.json", captions)
    write(src / "data" / "layout.json", {"layers": layers})
    for plate in layers:
        if plate["path"]:
            dest = public / plate["path"]
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(result / plate["path"], dest)
    shutil.copyfile(HERE / "CaptionPlate.jsx", src / "lib" / "CaptionPlate.jsx")
    substitute(src / "Root.jsx", [('width={1920} height={1080}', f'width={{{width}}} height={{{height}}}')])
    substitute(src / "film-config.js", [(f"seconds: {frames / fps:g},", "seconds: duration,"),
                ("fps: 24,", f"fps: {fps},"), ("export const FILM", "import {duration} from './timeline';\nexport const FILM")])
    # Reuse the project's caption styling. Frame boundaries come from the editor, not rounded decimal strings.
    caption_path = src / "lib" / "Captions.jsx"
    text = caption_path.read_text(encoding="utf-8")
    caption_path.write_text("\n".join(line for line in text.splitlines() if not line.startswith("//")) + "\n", encoding="utf-8")
    substitute(caption_path, [
        ("import data from '../data/captions.json';", "import {data} from '../timeline';\nimport {FONT} from './kit';\nimport {CaptionPlate} from './CaptionPlate';\n// 文字和秒数在 src/data/captions.json 修改，镜头重排时跟随 key。"),
        ("if (!cue) return null;", "if (!cue) return null;\n  if (cue.plate) return <CaptionPlate cue={cue}/>;"),
        ("paddingBottom: 80", f"paddingBottom: {round(height*(.15 if width < height else .088))}"),
        ("""fontFamily: '"PingFang SC", sans-serif'""", "fontFamily: FONT, maxWidth: '89%'"),
        ("fontSize: 46", f"fontSize: {round(min(width,height)*46/1080)}"),
        ("fontSize: 30", f"fontSize: {round(min(width,height)*30/1080)}")])
    for source, target in [("timeline.js", "timeline.js"), ("Clip.jsx", "shots/S01.jsx"), ("index.js", "shots/index.js")]:
        shutil.copyfile(HERE / source, src / target)
    shutil.copyfile(HERE / "编辑说明.md", project / "编辑说明.md")
    meta = {"mode": "clean" if reason else "clips", "reason": reason, "shots": len(timeline),
            "slots": [layer["slot"] for layer in layers], "originals": len(media), "frames": frames, "fps": fps, "captions": len(captions["cues"]),
            "width": width, "height": height, "audio": audio, "warnings": edit.get("warnings", [])}
    if (result / "error.json").is_file():
        meta["source_error"] = read(result / "error.json").get("error")
    write(project / "导入记录.json", meta)
    print(json.dumps(dict(project=str(project), **meta), ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("result", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--sources", type=Path, help="给早期未保留清单的运行提供本地素材表")
    args = parser.parse_args()
    try:
        export(args.result.resolve(), args.out.resolve(), args.sources.resolve() if args.sources else None)
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"导入失败：{exc}\n")


if __name__ == "__main__":
    main()

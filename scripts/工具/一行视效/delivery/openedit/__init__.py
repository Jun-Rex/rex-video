"""Rex Video result to an editable Blender VSE project. No rendering and no installation."""
from fractions import Fraction
import json
from pathlib import Path
import os
import re
import runpy
import shutil
import subprocess
import time

HERE = Path(__file__).resolve().parent
EX = runpy.run_path(str(HERE.parent / "exchange.py"))
require, probe = EX["require"], EX["probe"]


def _json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def _srt(text, fps):
    def position(code):
        h, m, s, ms = map(int, re.split(r"[:,.]", code))
        return round(Fraction(((h * 60 + m) * 60 + s) * 1000 + ms, 1000) * fps)

    for block in re.split(r"\n\s*\n", text.strip()) if text.strip() else ():
        _, stamp, words = block.split("\n", 2)
        a, b = stamp.split(" --> ")
        yield dict(from_frame=position(a), to_frame=position(b), text=words, en="")


def _clip_geometry(shot, source, fps):
    """Port of OpenScene timelineClipGeometry.ts, MIT. See LICENSE-OpenScene.
    Use exact seconds for clipDurationMs/sourceTimeMsAt and reconcile to Rex Video frames.
    """
    start = Fraction(str(shot["start"]))
    stop = Fraction(str(shot["end"]))
    speed = Fraction(str(shot.get("speed", 1)))
    duration = (stop - start) / speed
    at = Fraction(shot["frame"], fps)
    def source_time(t):
        return start + (t - at) * speed

    offset = round(source_time(at) * fps)
    audio_end = round(source_time(at + duration) * fps)
    first = round(shot["videoStart"] * source["fps"])
    end = round(shot["videoEnd"] * source["fps"])
    require(first < end, "源片没有可用帧")
    return dict(video=[first, end], audio=[offset, max(offset + 1, audio_end)],
                speed=float(speed), requested_frames=float(duration * fps))


def _source_cues(path, timeline):
    require(path.is_file(), "source_captions=true 缺少 captions.json")
    cues = []
    for row in _json(path)["cues"]:
        i, a, b = row["shot"], row["from_frame"], row["to_frame"]
        require(type(i) is int and 0 <= i < len(timeline), "原字幕的镜头编号越界")
        require(type(a) is int and type(b) is int and
                timeline[i]["from_frame"] <= a < b <= timeline[i]["to_frame"], "原字幕超出所属镜头")
        require(isinstance(row["text"], str) and row["text"].strip(), "原字幕文本为空")
        cues.append(dict(shot=i, source_cue=row.get("source_cue"), from_frame=a, to_frame=b,
                         text=row["text"], en=row.get("en", "")))
    return cues


def _picture_notes(plan, result, clips, reference):
    notes, baked = [], []
    overlaps = sum(bool(c["overlap"]) for c in clips)
    move = plan.get("move", "none")
    if move != "none":
        if overlaps:
            baked.append(f"转场 {move}（{overlaps} 处，编辑轨只保留同长度 CROSS 叠化）")
        else:
            notes.append(f"指定转场 {move} 没有交叠区间，保留硬切。")
    if plan.get("look", "none") != "none":
        baked.append("调色 " + plan["look"])
    report = result / "reframe.json"
    if report.is_file():
        modes = [s["mode"] for s in _json(report)["shots"]]
        holds, follows, fits = (modes.count(x) for x in ("hold", "follow", "fit"))
        notes.append(f"实际取景为定裁 {holds} 镜、跟随 {follows} 镜、保留全景 {fits} 镜，另有同画幅 {modes.count('native')} 镜。")
        if holds or follows:
            baked.append("自动取景的裁切与运动路径")
        if fits:
            baked.append("跨画幅模糊填边")
    elif any(c["mismatched_aspect"] for c in clips):
        baked.append("跨画幅取景与背景填充")
    if (result / "finish.json").exists():
        baked.append("finish 后处理")
    if baked:
        notes.append("、".join(baked) + ("。以上效果仅保留在第 7 轨净片对照，默认关闭。" if reference else "。这些效果未重建，缺少 clean.mp4 对照。"))
    if plan.get("caption_style", "default") != "default":
        notes.append(f"字幕样式 {plan['caption_style']} 的图形装饰不在净片或文字轨中，请看 film.mp4。")
    return notes


def _plan(result, out):
    def relative(p):
        return Path(os.path.relpath(p, out)).as_posix()

    edit, sources = result / "edit.json", result / "sources.json"
    clean, film = result / "clean.mp4", result / "film.mp4"
    master = clean if clean.is_file() else film if film.is_file() else None
    main = probe(master) if master else None
    plan = _json(edit) if edit.exists() else {}
    native = edit.exists() and sources.is_file()
    source_captions = plan.get("source_captions") is True
    captions, srt = result / "captions.json", result / "film.srt"
    reference = relative(clean) if native and clean.is_file() else None
    if main:
        require(not main["vfr"] and not main["rotation"] and not main["origin"], "母版须固定帧率、起点对齐且无旋转矩阵")
        for key in ("width", "height", "fps"):
            require(plan.get(key, main[key]) == main[key], f"剪辑表与母版的 {key} 不符")
    notes, clips, cues, checked = [], [], [], []
    if native:
        schedule_plan = plan
        if source_captions:
            # Original timed captions supersede per-shot titles, including unmatched single-language ones.
            schedule_plan = dict(plan, shots=[dict(s, caption="", en="") for s in plan["shots"]])
        spec, media, shots, messages = EX["schedule"](schedule_plan, _json(sources), result)
        width, height, fps = spec
        checked = EX["sidecars"](edit, plan, shots, fps, messages)
        notes.extend(x for x in messages if not x.startswith(("ITT ", "叠化采用", "保留可调原声"))
                     and "FCPXML" not in x and "主线虚化填边未重建" not in x)
        total = shots[-1]["frame"] + shots[-1]["frames"]
        for i, shot in enumerate(shots):
            src = media[shot["id"]]
            if "timeline" in plan:
                require(plan["timeline"][i].get("transition") == shot["transition"], "主线转场与镜头计划不符")
            require(not src["vfr"] and not src["origin"] and not src["rotation"],
                    "VSE 原片模式要求固定帧率、起点对齐且无旋转矩阵。可另用净片模式。")
            clips.append(dict(id=shot["id"], path=relative(src["path"]), start=shot["frame"],
                              length=shot["frames"], overlap=shot["overlap"], lane=shot["lane"],
                              mismatched_aspect=src["width"] * height != src["height"] * width,
                              has_audio=bool(src["channels"]), **_clip_geometry(shot, src, fps)))
            if not source_captions and shot["caption"]:
                cues.append(dict(from_frame=shot["cueIn"], to_frame=shot["cueOut"],
                                 text=shot["caption"], en=shot["en"], shot=i))
        notes.extend(_picture_notes(plan, result, clips, reference))
        notes.append("原片变速按源帧区间对齐主线帧数，采样或叠化色彩可与 FFmpeg 略有差异。")
    else:
        require(main is not None, "需 edit.json 和 sources.json，或提供 clean.mp4 / film.mp4。")
        fps, width, height = main["fps"], main["width"], main["height"]
        total = round(main["duration"] * fps)
        timeline = plan.get("timeline", [])
        cuts = [s["from_frame"] + (s["overlap_frames"] + 1) // 2 for s in timeline] or [0]
        require(cuts[0] == 0 and plan.get("frames", total) == total, "净片与剪辑表时长不符")
        for i, (a, b) in enumerate(zip(cuts, cuts[1:] + [total])):
            require(0 <= a < b <= total, "净片切点越界")
            clips.append(dict(id=timeline[i]["id"] if timeline else "master", path=relative(master),
                              start=a, length=b-a, overlap=0, lane=1, has_audio=False,
                              video=[a, b], speed=1))
        if not source_captions and captions.exists():
            cues = _json(captions)["cues"]
        elif not source_captions and srt.exists():
            cues = list(_srt(srt.read_text(encoding="utf-8-sig"), fps))
        notes.append("仅平面素材。按叠化中点分段，原始入出点、变速和转场已合并。")
        if master == film:
            notes.append("film.mp4 可能带字，关闭可编字幕轨以避免重复。")
    if source_captions:
        cues = _source_cues(captions, plan["timeline"])
    require(fps in (24, 30), "仅支持 Rex Video 24/30 fps")
    if main:
        require((main["width"], main["height"], main["fps"]) == (width, height, fps)
                and round(main["duration"] * fps) == total, "母版与时间线规格不符")
    master_audio = relative(master) if main and main["channels"] else None
    if any(c["has_audio"] for c in clips):
        notes.append("分镜原声保留裁切与变速，未重建母带增益、限幅和淡变。"
                     + ("默认只听第 1 轨母带。" if master_audio else "无母带，叠化处原声会叠加，须重新混音。"))
    layout = result / "layout.json"
    layers = _json(layout)["layers"] if layout.exists() else []
    last = 0
    for i, cue in enumerate(cues):
        a, b = cue["from_frame"], cue["to_frame"]
        require(0 <= last <= a < b <= total, "字幕重叠或越界")
        last = b
        if i < len(layers):
            layer = layers[i]
            require((a, b) == (layer["from_frame"], layer["to_frame"]), "字幕与版式时序不符")
            cue["layer"] = {k: layer[k] for k in ("x", "y", "width", "height", "font_px", "ink")}
    if cues:
        notes.append("字幕可编辑，有版式记录时按字框定位。字形、换行和遮挡需复看。")
    return dict(mode="native" if native else "flat", width=width, height=height, fps=int(fps),
                frames=total, clips=clips, cues=cues, verified_sidecars=checked, limitations=notes,
                reference=reference, source_captions=source_captions,
                mute_captions=not native and master == film, master_audio=master_audio)


def export(result_dir, out_dir):
    """Create a fresh directory with timeline.blend and a verified JSON receipt."""
    started = time.monotonic()
    result, out = Path(result_dir).resolve(), Path(out_dir).resolve()
    blender = shutil.which(os.getenv("KA_BLENDER", "blender"))
    require(blender, "需要本机 Blender 5.3，可用 KA_BLENDER 指定可执行文件")
    if out.exists():
        raise FileExistsError(f"请使用新目录，已存在 {out}")
    plan = _plan(result, out)
    out.mkdir(parents=True, exist_ok=False)
    (out/"timeline.json").write_text(json.dumps(plan, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    with (out/"blender.log").open("w", encoding="utf-8") as log:
        for stage in ("write", "verify"):
            load = ["--app-template", "Video_Editing"] if stage == "write" else [str(out/"timeline.blend")]
            cmd = [blender, "-b", "--factory-startup", "--offline-mode", "--disable-autoexec", "-t", "1",
                   *load, "--python-exit-code", "1", "-P", str(HERE/"vse.py"), "--", stage]
            run = subprocess.run(cmd, cwd=out, stdout=log, stderr=subprocess.STDOUT, timeout=120)
            require(not run.returncode, f"Blender {stage} 失败，见 {out/'blender.log'}")
    report = _json(out/"verified.json")
    report.update(project="timeline.blend", mode=plan["mode"], seconds=round(time.monotonic()-started, 3),
                  limitations=plan["limitations"], source_captions=plan["source_captions"],
                  cue_count=len(plan["cues"]), clean_reference=plan["reference"])
    (out/"receipt.json").write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    return report

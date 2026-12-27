"""Blender 5.3 background worker. Input is generated locally by openedit."""
import bpy
from collections import Counter
import json
import os
from pathlib import Path
import sys

data = json.loads(Path("timeline.json").read_text(encoding="utf-8"))
scene = bpy.context.scene
editor = scene.sequence_editor_create()
strips = editor.strips
render = scene.render
target = Path("timeline.blend").resolve()


def check(ok, message):
    if not ok:
        raise ValueError(message)


def strip(name, kind, track, start, length, *, path=None, trim=None, words=None, inputs=None):
    left, right = start + 1, start + length + 1
    if writing:
        if kind in ("MOVIE", "SOUND"):
            absolute = str(Path(path).resolve())
            if kind == "MOVIE":
                item = strips.new_movie(name, absolute, track, left, fit_method="FIT")
                item.filepath = "//" + path
            else:
                item = strips.new_sound(name, absolute, track, left)
                item.sound.filepath = "//" + path
            if trim:
                a, b = trim
                item["ka_length_before_trim"] = item.content_duration
                check(0 <= a < b <= item.content_duration + 1, f"{name} 超出源帧数")
                item.content_trim_end = max(0, item.content_duration - b)
                item.content_trim_start = a
                item.content_start = left
                if item.duration != length:
                    item.retiming_keys.add(timeline_frame=item.right_handle)
                    item.retiming_keys[-1].timeline_frame = right
            else:
                item.right_handle = right
        elif kind == "CROSS":
            item = strips.new_effect(name, kind, track, left, input1=inputs[0], input2=inputs[1])
        else:
            item = strips.new_effect(name, kind, track, left, length=length)
            item.text = words
        item.select = False
    else:
        item = strips[name]
    check((item.type, item.channel, item.left_handle, item.right_handle) == (kind, track, left, right),
          f"{name} 轨道或入出点不符，期望 {track}: [{left},{right})，实际 {item.channel}: [{item.left_handle},{item.right_handle})")
    if path:
        saved = item.filepath if kind == "MOVIE" else item.sound.filepath
        check(saved.startswith("//") and Path(saved[2:]).resolve() == Path(path).resolve()
              and Path(path).is_file(), f"{name} 素材路径错误")
    if trim:
        check(item.content_trim_start == trim[0] and item.content_start == left, f"{name} 源片起点有误")
        expected = max(0, item["ka_length_before_trim"] - trim[1])
        check(item.content_trim_end == expected, f"{name} 源片尾点有误")
        if item.retiming_keys:
            check([k.timeline_frame for k in item.retiming_keys] == [left, right], f"{name} 变速端点错误")
        elif kind == "MOVIE":
            check(length == trim[1] - trim[0], f"{name} 变速丢失")
    if inputs:
        check((item.input_1, item.input_2) == inputs, f"{name} 叠化输入错误")
    if words:
        check(item.text == words, f"{name} 字幕不一致")
    return item


def caption(item, cue, i):
    layer = cue.get("layer")
    if layer:
        x0, y0, x1, y1 = layer["ink"][i]
        x = (layer["x"] + (x0 + x1) / 2) / data["width"]
        y = 1 - (layer["y"] + (y0 + y1) / 2) / data["height"]
        size = layer["font_px"][i]
    else:
        x, y = .5, (.18, .12)[i]
        size = min(data["width"], data["height"]) * (.047, .032)[i]
    item.location = (x, y)
    item.font_size = size
    item.use_outline = item.use_shadow = True
    item.outline_width = .055
    item.color = (1, 1, 1, 1) if not i else (.92, .94, .97, 1)
    if not i:
        # Reference a local font only. Do not pack or copy font files.
        font = os.environ.get("KA_FONT_ZH") or "/System/Library/Fonts/STHeiti Medium.ttc"
        if Path(font).is_file():
            item.font = bpy.data.fonts.load(str(Path(font).resolve()), check_existing=True)


def project():
    video = None
    for n, clip in enumerate(data["clips"], 1):
        a, length, lane = clip["start"], clip["length"], clip["lane"]
        previous = video
        video = strip(f"V{n:03}", "MOVIE", 3 + lane, a, length, path=clip["path"], trim=clip["video"])
        if clip["has_audio"]:
            strip(f"A{n:03}", "SOUND", 1 + lane, a, length, path=clip["path"], trim=clip["audio"])
        if clip["overlap"]:
            strip(f"X{n:03}", "CROSS", 6, a, clip["overlap"], inputs=(previous, video))
        if writing:
            video["ka_id"] = str(clip["id"])
            video["ka_speed"] = clip["speed"]
            scene.timeline_markers.new(f"{n:02} {clip['id']}", frame=a+1)
    if data["master_audio"]:
        strip("Rex Video Master", "SOUND", 1, 0, data["frames"], path=data["master_audio"])
    if data["reference"]:
        strip("Rex Video Clean", "MOVIE", 7, 0, data["frames"], path=data["reference"])
    for n, cue in enumerate(data["cues"], 1):
        a, b = cue["from_frame"], cue["to_frame"]
        for i, field in enumerate(("text", "en")):
            if cue.get(field):
                item = strip(f"{('ZH','EN')[i]}{n:03}", "TEXT", 9-i, a, b-a, words=cue[field])
                if writing:
                    caption(item, cue, i)
                    if data["source_captions"]:
                        item["ka_shot"] = cue["shot"]
                        if cue["source_cue"] is not None:
                            item["ka_source_cue"] = cue["source_cue"]
                if data["source_captions"]:
                    check(item.get("ka_shot") == cue["shot"], "原字幕关联镜头不符")
    muted = {7}
    if data["master_audio"]:
        muted.update((2, 3))
    if data["mute_captions"]:
        muted.update((8, 9))
    primary = "原字幕" if data["source_captions"] else "中文"
    for i, name in enumerate(("母带", "原声 A", "原声 B", "原片 A", "原片 B", "叠化", "净片对照", "EN", primary), 1):
        if writing:
            editor.channels[i].name = name
            editor.channels[i].mute = i in muted
        check(editor.channels[i].mute == (i in muted), f"第 {i} 轨开关异常")


writing = sys.argv[-1] == "write"
if writing:
    render.resolution_x, render.resolution_y = data["width"], data["height"]
    render.resolution_percentage, render.fps, render.fps_base = 100, data["fps"], 1.0
    scene.frame_start, scene.frame_end = 1, data["frames"]
    scene.view_settings.view_transform = "Standard"
    render.filepath = "//recut/"
    render.ffmpeg.format, render.ffmpeg.codec = "MPEG4", "H264"
    render.ffmpeg.audio_codec = "AAC" if data["master_audio"] or any(c["has_audio"] for c in data["clips"]) else "NONE"
    render.ffmpeg.audio_mixrate = 48000
    project()
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(target), compress=True, relative_remap=False)
else:
    check(Path(bpy.data.filepath).resolve() == target, "没有重开指定工程")
    check((render.resolution_x, render.resolution_y, render.fps, render.fps_base, scene.frame_start, scene.frame_end)
          == (data["width"], data["height"], data["fps"], 1.0, 1, data["frames"]), "重开后规格不符")
    project()
    check([marker.frame for marker in scene.timeline_markers] == [c["start"] + 1 for c in data["clips"]],
          "镜头标记与入点不符")
    result = dict(blender=bpy.app.version_string, build=bpy.app.build_hash.decode(), reopened=True,
                  fps=render.fps, frames=scene.frame_end, shots=len(data["clips"]),
                  strips=dict(Counter(x.type for x in strips)), markers=len(scene.timeline_markers),
                  retimed_movies=sum(bool(x.retiming_keys) for x in strips if x.type == "MOVIE"))
    Path("verified.json").write_text(json.dumps(result, indent=2)+"\n", encoding="utf-8")

#!/usr/bin/env python3
"""Rex Video plan + local sources -> editable FCPXML 1.9 and caption sidecars."""
import argparse
import datetime as dt
from fractions import Fraction as F
import json
from math import ceil, floor
from pathlib import Path
import shutil
import subprocess
import sys
import time
import urllib.parse
import xml.etree.ElementTree as ET

VERSION = "0.7"
SAMPLING = "nearest-neighbor"
LANGS = {"caption": ("3", "zh-CN"), "en": ("4", "en")}
SUBS = {"zh": ("caption",), "en": ("en",), "bilingual": ("caption", "en")}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def now():
    return dt.datetime.now().astimezone().isoformat(timespec="milliseconds")


def read(p):
    return p.read_text(encoding="utf-8-sig")


def write_json(p, data):
    p.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def number(x):
    return F(str(x)).limit_denominator(1_000_000)


def sec(x):
    require(x.denominator < 2**32 and abs(x.numerator) < 2**63, "FCPXML 时间超出范围")
    return f"{x}s"


def seconds(x, attr):
    value = x.attrib[attr]
    require(value.endswith("s"), f"{attr} 时间单位错误")
    return F(value[:-1])


def clock(t):
    h, ms = divmod(round(1000*t), 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"


def probe(path):
    cmd = ["ffprobe", "-v", "error", "-threads", "1", "-protocol_whitelist", "file",
           "-show_streams", "-show_format", "-of", "json", str(path)]
    data = subprocess.run(cmd, capture_output=True, timeout=20)
    require(not data.returncode, "ffprobe 无法读取本地媒体")
    info = json.loads(data.stdout)
    streams = info["streams"]
    videos = [s for s in streams if s["codec_type"] == "video" and not s["disposition"]["attached_pic"]]
    audios = [s for s in streams if s["codec_type"] == "audio"]
    require(len(videos) == 1 and len(audios) <= 1, "当前只支持单画面和至多一条原音流")
    v = videos[0]
    fps = F(v["avg_frame_rate"])
    require(fps > 0, "视频帧率不可读")
    rotation = next((x["rotation"] for x in v.get("side_data_list",[]) if "rotation" in x), 0)
    require(rotation % 90 == 0, "不支持非直角旋转矩阵")
    width, height = v["width"], v["height"]
    if rotation % 180:
        width, height = height, width
    tb = F(v["time_base"])
    zero = round(F(info["format"].get("start_time","0"))/tb)
    pts = int(v.get("start_pts",zero))
    origin = (pts-zero)*tb
    require(origin >= 0, "容器起始时刻晚于视频首帧")
    duration = int(v["duration_ts"])*F(v["time_base"]) if "duration_ts" in v else F(v["duration"])
    a = audios[0] if audios else {}
    return dict(path=path, width=width, height=height, fps=fps, duration=duration,
                origin=origin, rotation=rotation, timeBase=tb, videoPTS=pts,
                channels=a.get("channels", 0), audioHz=int(a.get("sample_rate", 0)),
                vfr=F(v["r_frame_rate"]) != fps, tc=v.get("tags", {}).get("timecode", ""))


def has_video_pts(src, start, end):
    # VFR holes cannot be inferred from a mean rate. Read local packet timestamps,
    # using absolute PTS and a small extra window for packet reordering.
    base, tb = src["videoPTS"], src["timeBase"]
    lo, hi = start+base*tb, end+base*tb
    interval = f"{floor(lo)}%{ceil(hi)+1}"
    cmd = ["ffprobe","-v","error","-threads","1","-protocol_whitelist","file","-select_streams","v:0",
           "-read_intervals",interval,"-show_entries","packet=pts","-of","json",str(src["path"])]
    result = subprocess.run(cmd,capture_output=True,timeout=20)
    require(not result.returncode, "无法读取变帧率视频时间戳")
    return any(lo <= int(p["pts"])*tb < hi for p in json.loads(result.stdout).get("packets",[]) if "pts" in p)


def source_grid(t, rate):
    # Six-decimal seconds from Rex Video often represent exact source-frame boundaries.
    exact = round(t*rate)/rate
    return exact if abs(exact-t) <= F(1, 1_000_000) else t


def adjacent(a, b):
    return (a["id"] == b["id"] and number(a["end"]) == number(b["start"]) and
            number(a.get("speed",1)) == number(b.get("speed",1)) == 1 and b.get("transition","cut") == "cut")


def audio_runs(shots, media):
    """Keep one continuous source clock through hard splits, with separate editable pieces."""
    i = 0
    while i < len(shots):
        j = i+1
        while j < len(shots) and adjacent(shots[j-1],shots[j]):
            j += 1
        group = shots[i:j]
        if media[group[0]["id"]]["channels"]:
            a, b = group[0]["start"], group[-1]["end"]
            step = (b-a)/sum(s["frames"] for s in group)
            for s in group:
                s["audioStart"] = a+(s["frame"]-group[0]["frame"])*step
                s["audioEnd"] = s["audioStart"]+step*s["frames"]
                s["fadeIn"] = s is group[0]
                s["fadeOut"] = s is group[-1]
        i = j


def schedule(plan, table, base):
    width, height, fps = int(plan.get("width", 1080)), int(plan.get("height", 1920)), number(plan.get("fps", 24))
    require(min(width, height, fps) > 0 and plan["shots"], "空计划或无效规格")
    sources = {}
    entries = table["clips"] if "clips" in table else [x for pool in table["pools"] for x in pool["clips"]]
    for item in entries:
        key = item["id"]
        require((type(key) is int or isinstance(key, str) and key) and key not in sources,
                "素材 id 须为非空字符串或整数，且不能重复")
        sources[key] = item
    media, shots, warnings = {}, [], []
    cursor = assigned = 0
    target = F(0)
    timeline = plan.get("timeline")
    if timeline is not None:
        require(len(timeline) == len(plan["shots"]), "主线镜头数量不匹配")
    for i, shot in enumerate(plan["shots"], 1):
        key = shot["id"]
        require(type(key) in (int, str) and key in sources, f"镜头 {i} 未知素材 id")
        entry = sources[key]
        if key not in media:
            p = (base / Path(entry["path"]).expanduser()).resolve()
            require(p.is_file(), f"镜头 {i} 原片不存在，路径应相对素材表或为绝对路径")
            src = probe(p)
            src["title"] = entry.get("title") or p.stem
            if src["vfr"]:
                warnings.append(f"{key} 平均帧率与标称值不同，需复查变帧率")
            if src["rotation"]:
                warnings.append(f"{key} 按素材旋转矩阵 {src['rotation']}° 记显示尺寸，不附加二次旋转，需核查导入方向")
            if src["origin"]:
                warnings.append(f"{key} 按视频首帧定位，画面和原声均加容器偏移 {sec(src['origin'])}")
            if src["tc"] and src["tc"] != "00:00:00:00":
                warnings.append(f"{key} 内嵌时码未沿用，按媒体相对秒，请复查重联")
            if "duration" in entry and abs(number(entry["duration"])-src["duration"])*src["fps"] > 1:
                warnings.append(f"{key} 素材表时长与媒体相差超过一帧，采用媒体时长")
            media[key] = src
        src = media[key]
        a, b, speed = (number(shot["start"]), number(shot["end"]), number(shot.get("speed", 1)))
        require(F(7, 10) <= speed <= F(3, 2), f"镜头 {i} 速度超界")
        require(0 <= a < b <= src["duration"] + F(1, 1000), f"镜头 {i} 入出点越界")
        if b > src["duration"]:
            warnings.append(f"镜头 {i} 容差内的尾点收至实测媒体末尾")
            b = src["duration"]
        require(b > a, f"镜头 {i} 起点已超过媒体末尾")
        transition = shot.get("transition", "cut")
        require(transition in ("cut", "fade"), f"镜头 {i} 未支持的转场")
        # A compiled edit owns the frame counts. Uncompiled plans use Rex Video cumulative rounding.
        span = (F(str(float(shot["end"])))-F(str(float(shot["start"]))))*fps/F(str(float(shot.get("speed",1))))
        following = plan["shots"][i] if i < len(plan["shots"]) else None
        fading = (i > 1 and transition=="fade") or (following and following.get("transition")=="fade")
        minimum = 3 if fading else 2
        target += span
        joined = ((i > 1 and adjacent(plan["shots"][i-2],shot)) or (following and adjacent(shot,following)))
        if timeline is not None:
            n = timeline[i-1]["frames"]
            require(type(n) is int and n >= minimum and abs(n-span) <= 1, f"镜头 {i} 主线时长与素材范围不符")
        else:
            require(round(span) >= minimum, f"镜头 {i} 未达到最少 {minimum} 帧")
            n = max(minimum, floor(span), min(ceil(span), round(target)-assigned))
            if joined and not src["vfr"] and src["fps"] == fps:
                n = max(minimum, ceil(F(str(shot["end"]))*fps)-ceil(F(str(shot["start"]))*fps))
        assigned += n
        va, vb = a, b
        if src["vfr"]:
            require(has_video_pts(src,a,b), f"镜头 {i} 变帧率区间内无视频时间戳")
        else:
            # PTS before the in-point cannot appear in a cut. For decimal approximations
            # of an exclusive end, ignore a spare last frame if Rex Video trims it at normal speed.
            hz = src["fps"]
            va = ceil(a*hz)/hz
            vb = min(ceil(b*hz)/hz, src["duration"])
            if not joined and speed == 1 and hz == fps and va+n/hz == source_grid(b,hz):
                vb = va+n/hz
        require(va < vb, f"镜头 {i} 区间内无可用源帧")
        overlap = 0
        if shots and transition == "fade":
            overlap = min(round(fps/4), n//3, shots[-1]["frames"]//3)
            require(overlap > 0, f"镜头 {i} 不足以叠化")
        if not overlap:
            transition = "cut"
        lane = 3-shots[-1]["lane"] if overlap else 1
        burned = bool(entry.get("burned_in"))
        captions = {lang: " ".join((shot.get(lang) or "").split()) for lang in LANGS}
        if burned and any(captions.values()):
            warnings.append(f"镜头 {i} 原片已带字，跳过新增字幕")
            captions = dict(caption="", en="")
        require(captions["caption"] or not captions["en"], f"镜头 {i} 的英文译文缺原文")
        if src["width"]*height != src["height"]*width:
            warnings.append(f"镜头 {i} 保留完整画面，主线虚化填边未重建")
        cursor -= overlap
        shots.append(dict(id=key, start=a, end=b, videoStart=va, videoEnd=vb,
                          speed=speed, frame=cursor, frames=n,
                          overlap=overlap, lane=lane, transition=transition, burned=burned, **captions))
        cursor += n
    for i, s in enumerate(shots):
        nxt = shots[i+1] if i+1 < len(shots) else None
        s["tail"] = nxt["overlap"] if nxt else 0
        if s["caption"] or s["en"]:
            s["placement"] = "bottom"
            # Match assemble.py at the first incoming frame with at least 50% opacity.
            s["cueIn"] = s["frame"] + (s["overlap"] if i and shots[i-1]["burned"] else (s["overlap"]+1)//2)
            s["cueOut"] = (nxt["frame"] + (0 if nxt["burned"] else (nxt["overlap"]+1)//2)
                           if nxt else cursor)
    audio_runs(shots, media)
    if "timeline" in plan:
        require(len(plan["timeline"]) == len(shots) and plan.get("frames") == cursor, "主线总帧数或镜数不匹配")
        for i, (s, ref) in enumerate(zip(shots, plan["timeline"]), 1):
            expected = dict(id=s["id"], from_frame=s["frame"], to_frame=s["frame"]+s["frames"],
                            frames=s["frames"], overlap_frames=s["overlap"], burned_in=s["burned"],
                            audio=bool(media[s["id"]]["channels"]))
            for k, v in expected.items():
                require(ref.get(k) == v, f"镜头 {i} 主线字段 {k} 不一致")
            for k in ("start", "end", "speed"):
                require(abs(number(ref[k])-s[k]) <= F(1, 1000), f"镜头 {i} 主线字段 {k} 不一致")
    if any(s["overlap"] for s in shots):
        warnings.append("叠化采用上层透明度和原声淡变，音量曲线与主线 qsin 有差别")
    if any(src["channels"] for src in media.values()):
        warnings.append("保留可调原声，不含主线总线限幅及响度处理")
    return (width, height, fps), media, shots, warnings


def timing(node, a, b, dur, mixed_rate):
    node.set("start", sec(a))
    if mixed_rate:
        ET.SubElement(node, "conform-rate", scaleEnabled="0", frameSampling=SAMPLING)
    if b-a != dur:
        mapping = ET.SubElement(node, "timeMap", frameSampling=SAMPLING, preservesPitch="1")
        for local, source in [(a, a), (a+dur, b)]:
            ET.SubElement(mapping, "timept", time=sec(local), value=sec(source), interp="linear")


def fades(node, tag, left, right):
    if not left and not right:
        return
    param = ET.SubElement(ET.SubElement(node, tag), "param", name="amount")
    if left:
        ET.SubElement(param, "fadeIn", type="linear", duration=sec(left))
    if right:
        ET.SubElement(param, "fadeOut", type="linear", duration=sec(right))


def make_xml(spec, media, shots):
    w, h, fps = spec
    root = ET.Element("fcpxml", version="1.9")
    add = ET.SubElement
    resources = add(root, "resources")
    formats = {}

    def fmt(w, h, rate):
        key = (w, h, rate)
        if key not in formats:
            rid = formats[key] = f"f{len(formats)+1}"
            add(resources, "format", id=rid, width=str(w), height=str(h), frameDuration=sec(1/rate))
        return formats[key]

    pf = fmt(w, h, fps)
    refs = {}
    for i, (key, src) in enumerate(media.items(), 1):
        sf = fmt(src["width"], src["height"], src["fps"])
        ref = f"n{i}" if type(key) is int else f"r{i}"
        refs[key] = (ref, sf)
        asset = add(resources, "asset", id=ref, name=str(key), start="0s", duration=sec(src["duration"]+src["origin"]),
                    hasVideo="1", format=sf, videoSources="1")
        if src["channels"]:
            asset.attrib.update(hasAudio="1", audioSources="1", audioChannels=str(src["channels"]),
                                audioRate=str(src["audioHz"]))
        add(asset, "media-rep", kind="original-media", src=src["path"].as_uri())
    event = add(add(root, "library"), "event", name="Rex Video")
    project = add(event, "project", name="Rex Video · 精剪")
    seq = add(project, "sequence", format=pf, duration=sec(sum(x["frames"]-x["overlap"] for x in shots)/fps),
              tcStart="0s", tcFormat="NDF", audioLayout="stereo", audioRate="48k")
    spine = add(seq, "spine")
    for i, shot in enumerate(shots, 1):
        src = media[shot["id"]]
        ref, sf = refs[shot["id"]]
        a, dur = shot["start"], shot["frames"]/fps
        attrs = dict(ref=ref, duration=sec(dur), format=sf)
        name = f"{i:02} {src['title']}"
        # A gap per cut provides an unretimed local clock. A connected tail can extend
        # across the next cut. Only the upper video fades, avoiding a dip to black.
        gap = add(spine, "gap", name=name, offset=sec(shot["frame"]/fps), start="0s",
                  duration=sec((shot["frames"]-shot["tail"])/fps))
        lane = shot["lane"]
        v = add(gap, "asset-clip", name=name, offset="0s", lane=str(lane),
                srcEnable="video", videoRole="video", **attrs)
        # Retain the requested Rex Video rate separately. Each endpoint and the actual
        # speed on the editor's integer frame grid are recovered from XML timing.
        note = "Rex Video speed=" + str(shot["speed"])
        va, vb = shot["videoStart"], shot["videoEnd"]
        if (a, shot["end"]) != (shot.get("audioStart", va), shot.get("audioEnd", vb)):
            note += f" range={a},{shot['end']}"
        add(v, "note").text = note
        origin = src["origin"]
        timing(v, origin+va, origin+vb, dur, src["fps"] != fps)
        add(v, "adjust-conform", type="fit")
        left, right = shot["overlap"]/fps, shot["tail"]/fps
        if lane == 2:
            fades(v, "adjust-blend", left, right)
        if src["channels"]:
            audio = add(gap, "asset-clip", name=f"{name} · 原声", offset="0s", lane=str(-lane),
                        srcEnable="audio", audioRole="effects", **attrs)
            timing(audio, origin+shot["audioStart"], origin+shot["audioEnd"], dur, src["fps"] != fps)
            fades(audio, "adjust-volume", (left or F(12, 1000)) if shot["fadeIn"] else 0,
                  (right or F(12, 1000)) if shot["fadeOut"] else 0)
        for field, (caplane, language) in LANGS.items():
            if shot[field]:
                cap = add(gap, "caption", lane=caplane, offset=sec((shot["cueIn"]-shot["frame"])/fps),
                          duration=sec((shot["cueOut"]-shot["cueIn"])/fps), start="0s",
                          role=f"Rex Video?captionFormat=ITT.{language}")
                style = f"ts{i}_{caplane}"
                add(add(cap, "text", placement=shot["placement"]), "text-style", ref=style).text = shot[field]
                add(add(cap, "text-style-def", id=style), "text-style", fontColor="1 1 1 1",
                    backgroundColor="0 0 0 0.75")
    ET.indent(root, space="  ")
    return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n' + ET.tostring(root, encoding="unicode") + "\n"


def parse_xml(path, origins=None):
    """Read XML and media clocks. Optional path→offset cache comes from ffprobe."""
    root = ET.parse(path).getroot()
    formats = {f.get("id"): (int(f.get("width")), int(f.get("height")), 1/seconds(f, "frameDuration"))
               for f in root.findall("resources/format")}
    assets = {}
    for asset in root.findall("resources/asset"):
        uri = urllib.parse.urlsplit(asset.find("media-rep").attrib["src"])
        require(uri.scheme == "file" and not uri.netloc, "只支持本地媒体")
        p = Path(urllib.parse.unquote(uri.path))
        require(p.is_file(), "XML 指向离线媒体")
        key = asset.attrib["name"]
        if asset.get("id").startswith("n"):
            key = int(key)
        require(asset.find("media-rep").get("kind") == "original-media", "素材被代理替换")
        require(asset.get("hasVideo") == "1" and seconds(asset,"start") == 0, "素材时基异常")
        require(bool(int(asset.get("hasAudio", "0"))) == bool(int(asset.get("audioChannels","0"))),
                "素材音轨标记不一致")
        if origins is not None:
            require(p in origins, "工程链接到其他素材")
        origin = origins[p] if origins is not None else probe(p)["origin"]
        assets[asset.get("id")] = dict(id=key, path=p, spec=formats[asset.attrib["format"]],
                                      origin=origin, duration=seconds(asset, "duration")-origin, channels=int(asset.get("audioChannels", 0)),
                                      audioHz=int(asset.get("audioRate", 0)))
    seq = root.find(".//project/sequence")
    spec = formats[seq.attrib["format"]]
    fps = spec[2]
    require(seconds(seq, "tcStart") == 0, "时间线起点偏移")
    require(seq.get("audioRate") == "48k" and seq.get("audioLayout") == "stereo", "项目音轨规格改变")
    shots = []
    pos = F(0)
    last_end = 0

    def frame(t):
        require((t*fps).denominator == 1, "出现非整帧时间")
        return int(t*fps)

    def verify_fades(node, tag, expected):
        actual = []
        for child in node.findall(tag+"/param/*"):
            require(child.get("type") == "linear", "淡变曲线被修改")
            actual.append((child.tag, seconds(child, "duration")))
        require(actual == [(k,t) for k,t in zip(("fadeIn","fadeOut"), expected) if t], tag+" 淡变时长不匹配")

    def read_trim(node, asset, dur):
        require(seconds(node, "duration") == dur and formats[node.get("format")] == asset["spec"],
                "素材时长或源规格改变")
        if asset["spec"][2] != fps:
            conform = node.find("conform-rate")
            require(conform is not None and conform.get("scaleEnabled") == "0"
                    and conform.get("frameSampling") == SAMPLING, "混合帧率参数改变")
        start = seconds(node, "start")
        a, b = start, start+dur
        mapping = node.find("timeMap")
        if mapping is not None:
            require(mapping.get("frameSampling") == SAMPLING and mapping.get("preservesPitch") == "1",
                    "取帧策略或变调参数改变")
            pts = mapping.findall("timept")
            require(len(pts) == 2 and all(p.get("interp") == "linear" for p in pts), "非线性变速")
            require([seconds(p, "time") for p in pts] == [start, start+dur], "变速范围不匹配")
            a, b = [seconds(p, "value") for p in pts]
        origin = asset["origin"]
        require(origin <= a < b <= asset["duration"]+origin and start == a, "素材起点改变或变速越界")
        return a-origin, b-origin

    for i, gap in enumerate(seq.find("spine"), 1):
        require(gap.tag == "gap" and gap.get("enabled","1") == "1" and
                seconds(gap, "start") == 0 and seconds(gap, "offset") == pos,
                f"镜头 {i} 主线位置异常")
        vs = gap.findall("asset-clip[@srcEnable='video']")
        require(len(vs) == 1, "画面缺失或重复")
        clip = vs[0]
        dur = seconds(clip, "duration")
        offset = frame(pos)
        pos += seconds(gap, "duration")
        overlap, tail = last_end-offset, offset+frame(dur)-frame(pos)
        require(0 <= overlap < frame(dur) and 0 <= tail < frame(dur), f"镜头 {i} 叠化区间异常")
        lane = int(clip.get("lane"))
        require(seconds(clip, "offset") == 0 and lane in (1,2), "视频位置或轨道错误")
        require(clip.find("adjust-conform").get("type") == "fit", "画幅适配被修改")
        require(clip.get("enabled","1") == "1", "画面已停用")
        verify_fades(clip, "adjust-blend", (overlap/fps, tail/fps) if lane == 2 else (0,0))
        asset = assets[clip.attrib["ref"]]
        rate_note, _, trim_note = clip.findtext("note", "").partition(" range=")
        requested = number(rate_note.removeprefix("Rex Video speed="))
        va, vb = read_trim(clip, asset, dur)
        a, b = (map(F, trim_note.split(",")) if trim_note else (va, vb))
        audios = gap.findall("asset-clip[@srcEnable='audio']")
        require(len(audios) == int(asset["channels"] > 0) and len(gap.findall("asset-clip")) == 1+len(audios),
                f"镜头 {i} 缺音轨或音轨重复")
        track = {}
        for audio in audios:
            require(audio.get("lane") == str(-lane) and audio.get("enabled","1") == "1"
                    and audio.get("ref") == clip.get("ref") and seconds(audio, "offset") == 0, f"镜头 {i} 声画错位")
            aa, ab = read_trim(audio, asset, dur)
            if not trim_note:
                a,b = aa,ab
            fade_in = audio.find("adjust-volume/param/fadeIn") is not None
            fade_out = audio.find("adjust-volume/param/fadeOut") is not None
            verify_fades(audio, "adjust-volume", ((overlap/fps or F(12,1000)) if fade_in else 0,
                                                   (tail/fps or F(12,1000)) if fade_out else 0))
            track = dict(audioStart=aa, audioEnd=ab, audioMapSpeed=(ab-aa)/dur, fadeIn=fade_in, fadeOut=fade_out)
        tick = 1/asset["spec"][2]
        require(0 <= va-a < tick and -F(1,1000000) <= vb-b < tick, f"镜头 {i} 声画入出点错位")
        text = {"caption": "", "en": ""}
        for cap in gap.findall("caption"):
            field = next((k for k,(l,lang) in LANGS.items() if cap.get("lane") == l
                          and cap.get("role", "").endswith("?captionFormat=ITT."+lang)), None)
            require(field and not text[field] and cap.get("enabled","1") == "1", "字幕角色异常")
            cue_in = offset + frame(seconds(cap, "offset"))
            cue_out = cue_in + frame(seconds(cap, "duration"))
            require(text.get("cueIn", cue_in) == cue_in and text.get("cueOut", cue_out) == cue_out,
                    f"镜头 {i} 中英文错位")
            placement = cap.find("text").attrib["placement"]
            require(placement == text.get("placement",placement), "双语位置不一致")
            text.update(cueIn=cue_in, cueOut=cue_out, placement=placement)
            text[field] = "".join((x.text or "") for x in cap.findall("text/text-style"))
        shots.append(dict(id=asset["id"], start=a, end=b, videoStart=va, videoEnd=vb,
                          speed=requested, mapSpeed=(vb-va)/dur, **track, lane=lane, overlap=overlap,
                          frame=offset, frames=frame(dur), tail=tail, transition="fade" if overlap else "cut", **text))
        last_end = offset+frame(dur)
    require(pos == seconds(seq, "duration") and last_end == frame(pos), "总时长不匹配")
    return spec, list(assets.values()), shots


def subtitles(shots, fps, fields):
    blocks = []
    for shot in shots:
        text = "\n".join(shot[k] for k in fields if shot[k])
        if text:
            start = clock(shot["cueIn"]/fps)
            end = clock(shot["cueOut"]/fps)
            blocks.append(f"{len(blocks)+1}\n{start} --> {end}\n{text}\n")
    return "\n".join(blocks)


def check(output, spec, media, shots):
    origins = {s["path"]:s["origin"] for s in media.values()}
    actual, assets, restored = parse_xml(output / "timeline.fcpxml", origins)
    require(actual == spec and len(media) == len(assets) and len(shots) == len(restored), "规格或数量不一致")
    for asset in assets:
        src = media[asset["id"]]
        require(asset["spec"] == (src["width"], src["height"], src["fps"]) and
                all(asset[k] == src[k] for k in ("path","duration","channels","audioHz")), "媒体或格式变化")
    for i, (before, after) in enumerate(zip(shots, restored), 1):
        for k in before:
            if k != "burned":
                require(before[k] == after[k], f"镜头 {i} 回读差异 {k}")
    for name, fields in SUBS.items():
        require(read(output / (name + ".srt")) == subtitles(restored, actual[2], fields), name + ".srt 不一致")
    return restored


def validate_dtd(output, dtd):
    if not dtd:
        dtd = next(Path("/Applications").glob("*.app/Contents/Frameworks/Interchange.framework/Versions/A/Resources/FCPXMLv1_9.dtd"), None)
        if not dtd or not shutil.which("xmllint"):
            return "skipped"
    result = subprocess.run(["xmllint", "--nonet", "--noout", "--dtdvalid", str(dtd),
                             str(output / "timeline.fcpxml")], capture_output=True, text=True)
    require(result.returncode == 0, "DTD 未通过 " + result.stderr.replace(str(output), ".")[:500])
    return "passed"


def sidecars(plan_path, plan, shots, fps, warnings):
    """Use the assembler's independent subtitle clock when working in its result directory."""
    checked = []
    if plan_path.name != "edit.json" or "timeline" not in plan:
        return checked
    captions = plan_path.with_name("captions.json")
    if plan.get("source_captions"):
        # A native Rex Video shot has one bilingual pair. Preserve multi-cue subtitles as a separate track.
        cues=json.loads(read(captions))["cues"]
        layout=json.loads(read(plan_path.with_name("layout.json")))
        layers=layout["layers"]
        require(cues and len(cues)==len(layers) and layout["frames"]==plan["frames"],"原轨字幕布局或总长不符")
        lines=[]
        end=0
        for i,(cue,layer) in enumerate(zip(cues,layers),1):
            a,b=cue["from_frame"],cue["to_frame"]
            shot=shots[cue["shot"]]
            require(shot["frame"]<=a<b<=shot["frame"]+shot["frames"] and end<=a and cue["text"]
                    and (a,b)==(layer["from_frame"],layer["to_frame"]), "原轨字幕越界、叠字或与字板不符")
            lines.append(f"{i}\n{clock(a/fps)} --> {clock(b/fps)}\n{cue['text']}\n")
            end=b
        require(read(plan_path.with_name("film.srt"))=="\n".join(lines),"原轨 SRT 与时间线不一致")
        warnings.append("多条原字幕单独保留于 source.srt，请与 FCPXML 一起导入。")
        return ["captions.json","film.srt","layout.json"]
    if captions.is_file():
        cues = json.loads(read(captions))["cues"]
        expected = [(i, s["cueIn"], s["cueOut"], s["caption"], s["en"])
                    for i,s in enumerate(shots) if s["caption"]]
        actual = [(c["shot"], c["from_frame"], c["to_frame"], c["text"], c["en"]) for c in cues]
        require(actual == expected, "主线 captions.json 与计划不一致")
        checked.append("captions.json")
    srt = plan_path.with_name("film.srt")
    if srt.is_file():
        require(read(srt) == subtitles(shots, fps, SUBS["zh"]), "主线 film.srt 与计划不一致")
        checked.append("film.srt")
    layout = plan_path.with_name("layout.json")
    if layout.is_file():
        info = json.loads(read(layout))
        active = [s for s in shots if s["caption"]]
        require(len(active)==len(info["layers"]) and info["frames"]==plan["frames"] and
                all(info[k]==plan[k] for k in ("width","height","fps")), "主线字幕版式规格不一致")
        for s,layer in zip(active,info["layers"]):
            require((s["cueIn"],s["cueOut"]) == (layer["from_frame"],layer["to_frame"]), "主线字幕版式时序不一致")
            slot = layer["slot"]
            if slot not in ("top","bottom","left","right"):
                slot = "top" if layer["y"]+layer["height"]/2 < info["height"]/2 else "bottom"
            s["placement"] = slot
        if active:
            warnings.append("ITT 保留字幕方位，字形、像素位置及避让区域请在剪辑软件复查")
        checked.append("layout.json")
    qc = plan_path.with_name("qc.json")
    if qc.is_file() and json.loads(read(qc)).get("errors"):
        warnings.append("同目录主线 qc.json 含失败项，交换成功不代表成片验收通过")
    return checked


def export(plan_path, sources_path, output, dtd=None, verify=False):
    started, timer = now(), time.monotonic()
    require(verify or not output.exists(), "输出目录已存在，请使用新目录或 --verify")
    plan, table = json.loads(read(plan_path)), json.loads(read(sources_path))
    spec, media, shots, warnings = schedule(plan, table, sources_path.resolve().parent)
    w, h, fps = spec
    if plan.get('look','none') != 'none':
        warnings.append("FCPXML 按原片重建剪辑，不含 Rex Video 滤镜 "+plan['look']+"。保留色彩请用 clean.mp4。")
    if plan.get('broll') or plan.get('frame_style','none')!='none' or plan.get('sync_audio') or plan.get('reference'):
        warnings.append('分轨交换仅含原剪辑，不含画中画、套版、外部音轨或参考调色。完整效果见 Rex Video 成片。')
    if plan.get('move','none')!='none':warnings.append('FCPXML 特殊过渡按普通叠化还原，完整效果请看 clean.mp4。')
    if plan_path.with_name('reframe.json').exists():warnings.append('FCPXML 保留原画幅，智能取景仅在 Rex Video 合成片。')
    checked = sidecars(plan_path, plan, shots, fps, warnings)
    if not verify:
        xml = make_xml(spec, media, shots)
        output.mkdir(parents=True)
        (output / "timeline.fcpxml").write_text(xml, encoding="utf-8")
        for name, fields in SUBS.items():
            (output / (name + ".srt")).write_text(subtitles(shots, fps, fields), encoding="utf-8")
    if plan.get('source_captions'):
        srt=plan_path.with_name('film.srt')
        if not verify:shutil.copyfile(srt,output/'source.srt')
        require(read(output/'source.srt')==read(srt),'原字幕轨输出不符')
    dtd_status = validate_dtd(output, dtd)
    restored = check(output, spec, media, shots)
    recovered = dict(width=w, height=h, fps=int(fps) if fps.denominator == 1 else str(fps),
                     shots=[{k: float(v) if isinstance(v, F) else v for k,v in r.items()} for r in restored])
    quant = [dict(shot=i, frames=b["frames"], requestedSpeed=float(a["speed"]),
                  effectiveSpeed=float(b["mapSpeed"]),
                  audioSpeed=float(b["audioMapSpeed"]) if b.get("audioMapSpeed") is not None else None,
                  deltaMs=round(1000*float(b["frames"]/fps-(a["end"]-a["start"])/a["speed"]), 6))
             for i,(a,b) in enumerate(zip(shots, restored), 1) if a["speed"] != b["mapSpeed"] or b.get("audioMapSpeed") not in (None, a["speed"])]
    if quant:
        warnings.append("源帧与项目时长量化后实际速度有变化，详见 quantization")
    picture_grid = [dict(shot=i, start=sec(s["start"]), end=sec(s["end"]),
                         videoStart=sec(s["videoStart"]), videoEnd=sec(s["videoEnd"]))
                    for i,s in enumerate(restored,1) if s["start"] != s["videoStart"] or s["end"] != s["videoEnd"]]
    if picture_grid:
        warnings.append("非整帧按源帧区间取画面，原声按秒连续分配，详见 pictureGrid")
    adjustments = [dict(shot=i, field=k, input=float(p[k]), xml=sec(s[k]))
                   for i,(p,s) in enumerate(zip(plan["shots"],shots),1) for k in ("start","end")
                   if F(str(p[k])) != s[k]]
    source_info = [dict(id=k, width=s["width"], height=s["height"], fps=str(s["fps"]),
                        channels=s["channels"], audioHz=s["audioHz"], duration=sec(s["duration"]),
                        rotation=s["rotation"], videoOffset=sec(s["origin"]), variableRate=s["vfr"])
                   for k,s in media.items()]
    audit = dict(version=VERSION, media=source_info, clock="edit.timeline" if "timeline" in plan else "cumulative", checkedSidecars=checked, pictureGrid=picture_grid, sourceTimeAdjustments=adjustments, start=started, end=now(), seconds=round(time.monotonic()-timer, 4),
                 dtd=dtd_status, sampling=SAMPLING, roundtrip="passed", nativeImport="untested", frames=sum(s["frames"]-s["overlap"] for s in shots),
                 overlaps=[s["overlap"] for s in shots], fps=str(fps), assets=len(media), shots=len(shots), audioClips=sum(bool(media[s["id"]]["channels"]) for s in shots),
                 captionCount={k:sum(bool(s[k]) for s in shots) for k in LANGS}, quantization=quant, warnings=warnings)
    if verify:
        require(json.loads(read(output / "roundtrip.json")) == recovered, "回读 JSON 与 XML 不一致")
    else:
        write_json(output / "roundtrip.json", recovered)
        write_json(output / "audit.json", audit)
    return audit


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("plan", type=Path)
    cli.add_argument("sources", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--verify", action="store_true", help="只读核对已有 XML、回读 JSON 和三份 SRT")
    cli.add_argument("--dtd", type=Path, help="本机 Apple FCPXML 1.9 DTD")
    args = cli.parse_args()
    try:
        audit = export(args.plan, args.sources, args.output, args.dtd, args.verify)
        print(json.dumps(audit, ensure_ascii=False))
    except (OSError, ValueError, KeyError, TypeError, AttributeError, ZeroDivisionError, ET.ParseError,
            subprocess.TimeoutExpired) as e:
        print(f"exchange: {e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

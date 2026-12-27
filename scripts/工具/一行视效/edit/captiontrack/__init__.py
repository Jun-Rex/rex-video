"""Map known Chinese SRTs to the compiled Rex Video video clock. No transcript inference."""
from bisect import bisect_right
from fractions import Fraction
import hashlib
from pathlib import Path
import runpy

ROOT = Path(__file__).resolve().parents[2]
SPEECH = runpy.run_path(str(ROOT / "director/remap_captions.py"))["SPEECH"]
CATALOG = runpy.run_path(str(ROOT / "catalog/make_catalog.py"))


def read_tracks(edit, clips):
    """Read each used sidecar exactly once. Only this adapter touches footage directories."""
    tracks = {}
    for shot in edit["timeline"]:
        key = shot["id"]
        if key in tracks or shot.get("burned_in"):
            continue
        clip = clips[key]
        if clip.get("burned_in"):
            tracks[key] = clip
            continue
        if "srt" in clip:  # An optional in-memory transcript, never a filename.
            tracks[key] = clip
            continue
        path = CATALOG["caption_path"](Path(clip["path"]))
        if CATALOG["sidecar"](path):
            tracks[key] = dict(clip, srt=path.read_bytes())
    return tracks


def _load(key, track):
    content = track["srt"]
    if isinstance(content, str):
        content = content.encode("utf-8")
    rows = []
    try:
        parsed = SPEECH["srt"](content.decode("utf-8-sig"))["segments"]
    except ValueError as exc:
        raise ValueError(f"{key} 同名 SRT 无法解析，{exc}") from exc
    for index, (start, end, text) in enumerate(parsed, 1):
        a, b = Fraction(str(start)), Fraction(str(end))
        text = " ".join(text.split())
        if not text or "-->" in text or a >= b or (rows and a < rows[-1][1]):
            raise ValueError(f"{key} 源字幕第 {index} 条缺文本、时间重叠、乱序或缺空行")
        if "duration" in track and end > track["duration"] + .001:
            raise ValueError(f"{key} 源字幕第 {index} 条超出视频时长")
        rows.append((a, b, text))
    return rows, hashlib.sha256(content).hexdigest()


def _clip(a, b, start, end):
    # Adapted from OpenTimelineIO TimeRange::intersects and clamped
    # (Copyright Contributors to the OpenTimelineIO project, Apache-2.0).
    # Rex Video uses exact fractions, clips both endpoints and never extends a sentence.
    if a < end and b > start:
        return max(a, start), min(b, end)
    return None


def _window(i, timeline, burned):
    """Use Rex Video's half-fade switch unless a burned-in neighbour occupies the overlap."""
    row = timeline[i]
    overlap = row["overlap_frames"]
    left = row["from_frame"] + (overlap if i and burned[i-1] else (overlap + 1)//2)
    right = row["to_frame"]
    if i + 1 < len(timeline):
        nxt = timeline[i+1]
        right = nxt["from_frame"] + (0 if burned[i+1] else (nxt["overlap_frames"]+1)//2)
    return left, right


def project(edit, tracks):
    """Pure projection. Use explicit source text/bytes in tracks[id]['srt']; no filesystem reads."""
    # Reuse the same frame validation as director/remap_captions. Its map_cues
    # rejects partial lines and overlaps, which this adapter must instead report.
    SPEECH["timeline_map"](edit)
    fps = edit["fps"]
    timeline = edit["timeline"]
    burned = [bool(s.get("burned_in") or tracks.get(s["id"], {}).get("burned_in")) for s in timeline]
    report = dict(sources={}, missing=[], burned_in=[], partial=[], skipped=[], warnings=[])
    cache, cues = {}, []
    for i, shot in enumerate(timeline):
        key = shot["id"]
        if burned[i]:
            report["burned_in"].append(i)
            continue
        if key not in tracks:
            if key not in report["missing"]:
                report["missing"].append(key)
            continue
        if key not in cache:
            rows, digest = _load(key, tracks[key])
            cache[key] = rows, [r[1] for r in rows]
            report["sources"][key] = dict(count=len(rows), sha256=digest, emitted=0)
        rows, ends = cache[key]
        a, b = (Fraction(str(shot[k])) for k in ("start", "end"))
        ratio = fps / Fraction(str(shot.get("speed", 1)))
        u, v = shot["from_frame"], shot["to_frame"]
        left, right = _window(i, timeline, burned)

        def frame(t):
            # Anchor edges to Rex Video's integer allocation, including cumulative rounding.
            if t == b:
                return v
            return min(v, u + round((t-a)*ratio))

        for j in range(bisect_right(ends, a), len(rows)):
            start, end, text = rows[j]
            if start >= b:
                break
            src = _clip(start, end, a, b)
            raw = (frame(src[0]), frame(src[1]))
            visible = _clip(*raw, left, right)
            ref = dict(id=key, shot=i, source_cue=j+1)
            if raw[0] == raw[1] or not visible:
                reason = "subframe" if raw[0] == raw[1] else "transition"
                report["skipped"].append(dict(**ref, reason=reason))
                continue
            x, y = visible
            if src != (start, end) or visible != raw:
                report["partial"].append(dict(**ref, cut=src != (start, end), transition=visible != raw))
            cues.append(dict(shot=i, source_cue=j+1, text=text, en="",
                             start=x/fps, end=y/fps, from_frame=x, to_frame=y))
            report["sources"][key]["emitted"] += 1

    if report["missing"]:
        report["warnings"].append("缺同名 SRT 的素材保留空轨，" + "、".join(report["missing"]))
    if report["partial"]:
        report["warnings"].append(f"有 {len(report['partial'])} 段原字幕被剪口或叠化裁时，保留整句原文，请听审")
    if report["skipped"]:
        report["warnings"].append(f"有 {len(report['skipped'])} 段原字幕不足一帧或落在叠化让位区")
    if not cues:
        report["warnings"].append("选中区间没有可新增的同名 SRT 字幕")
    return cues, report


def remap(edit, clips):
    """Rex Video compile_edit adapter. With preloaded srt fields the mapping needs no file I/O."""
    return project(edit, read_tracks(edit, clips))

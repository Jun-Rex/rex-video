"""Render Forge's isolated shape stream to a silent H.264 film and a six-frame board."""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path
import re
import runpy
import subprocess
import sys
import time

import numpy as np
from PIL import Image, ImageChops, ImageDraw

_BATCH = 12
_COLOR = re.compile(r"#[0-9a-fA-F]{6}")


def _rgb(value):
    if not isinstance(value, str) or not _COLOR.fullmatch(value):
        raise ValueError("颜色须为 #RRGGBB")
    return tuple(bytes.fromhex(value[1:]))


def _frames(code, count, aspect):
    # Only the audited sibling module is loaded here. The submitted string is
    # opaque to the painter and always goes through the isolated sampler.
    sample = runpy.run_path(str(Path(__file__).with_name("isolate.py")))["sample"]
    for start in range(0, count, _BATCH):
        times = [i / max(1, count - 1) for i in range(start, min(count, start + _BATCH))]
        batch = sample(code, times, aspect)
        if not isinstance(batch, list) or len(batch) != len(times):
            raise ValueError(f"隔离采样帧数不符，起始帧 {start}")
        yield from zip(times, batch)


def _paint(shapes, width, height, bg, scale):
    if not isinstance(shapes, list) or len(shapes) > 1500:
        raise ValueError("隔离采样须为最多 1500 项的图形列表")
    w, h = width * scale, height * scale
    sx, sy = w / 100, h / 100
    short = min(sx, sy)
    image = Image.new("RGB", (w, h), bg)
    pen = ImageDraw.Draw(image, "RGBA")
    # Track the composite of full-canvas rectangles separately. A global tint
    # can otherwise make every pixel differ from the caller's initial bg.
    plate = Image.new("RGB", (1, 1), bg)
    flat_pen = ImageDraw.Draw(plate, "RGBA")
    clipped = outside = transparent = degenerate = 0
    for shape in shapes:
        if not isinstance(shape, list) or not shape:
            raise ValueError("图形须为非空数组")
        kind = shape[0]
        if kind not in ("rect", "circle", "line") or len(shape) != {"rect": 7, "circle": 6, "line": 8}[kind]:
            raise ValueError("图形种类或参数数量错误")
        coords, color, alpha = shape[1:-2], shape[-2], shape[-1]
        if not all(type(n) in (float, int) and math.isfinite(n) for n in (*coords, alpha)):
            raise ValueError("图形参数须为有限数字")
        if not 0 <= alpha <= 1 or not all(-300 <= n <= 400 for n in coords):
            raise ValueError("图形坐标或透明度越界")
        dimensions = coords[4:] if kind == "line" else coords[2:]
        if not all(0 <= n <= 200 for n in dimensions):
            raise ValueError("图形尺寸超出 0–200")
        rgba = (*_rgb(color), round(alpha * 255))
        if rgba[-1] == 0:
            transparent += 1
            continue
        if min(dimensions) == 0:
            degenerate += 1
            continue
        x, y = coords[0] * sx, coords[1] * sy
        if kind == "rect":
            left, top, right, bottom = x, y, x + coords[2] * sx, y + coords[3] * sy
        elif kind == "circle":
            r = coords[2] * short
            left, top, right, bottom = x - r, y - r, x + r, y + r
        else:
            x2, y2 = coords[2] * sx, coords[3] * sy
            r = coords[4] * short / 2
            left, top = min(x, x2) - r, min(y, y2) - r
            right, bottom = max(x, x2) + r, max(y, y2) + r
        # Measure analytic bounds before the rasterizer clips to the canvas.
        if left < -1e-7 or top < -1e-7 or right > w + 1e-7 or bottom > h + 1e-7:
            clipped += 1
        if right <= 0 or bottom <= 0 or left >= w or top >= h:
            outside += 1
            continue
        if kind == "line":
            pen.line((round(x), round(y), round(x2), round(y2)), fill=rgba, width=max(1, round(2 * r)))
        else:
            # Pillow rectangles/ellipses have inclusive right/bottom endpoints.
            box = (round(left), round(top), max(round(left), round(right) - 1),
                   max(round(top), round(bottom) - 1))
            if kind == "circle":
                pen.ellipse(box, fill=rgba)
            else:
                pen.rectangle(box, fill=rgba)
                if box[0] <= 0 and box[1] <= 0 and box[2] >= w - 1 and box[3] >= h - 1:
                    flat_pen.rectangle((0, 0, 0, 0), fill=rgba)
    stats = {"shapes": len(shapes), "out_of_bounds": clipped, "fully_outside_bbox": outside,
             "transparent": transparent, "zero_size": degenerate}
    return image.resize((width, height), Image.Resampling.BOX), stats, plate.getpixel((0, 0))


def _stats(image, previous, bg, plate):
    # Exact RGB comparisons, including color changes with unchanged luminance.
    a = np.asarray(image.convert("RGBA")).view(np.uint32).reshape(-1)
    ref = int.from_bytes(bytes((*bg, 255)), sys.byteorder)
    visible = int(np.count_nonzero(a != ref))
    plate_ref = int.from_bytes(bytes((*plate, 255)), sys.byteorder)
    non_plate = visible if plate_ref == ref else int(np.count_nonzero(a != plate_ref))
    blank = bool(np.all(a == a[0]))
    info = {"blank": blank, "visible_fraction": round(visible / a.size, 9),
            "non_plate_fraction": round(non_plate / a.size, 9),
            "plate": "#%02X%02X%02X" % plate,
            "changed_fraction": None, "mean_abs_rgb_delta": None}
    if previous is not None:
        old, pixels = previous
        changed = int(np.count_nonzero(a != pixels))
        info["changed_fraction"] = round(changed / a.size, 9)
        if changed:
            histogram = ImageChops.difference(image, old).histogram()
            total = sum((index % 256) * n for index, n in enumerate(histogram))
            info["mean_abs_rgb_delta"] = round(total / (3 * a.size), 9)
        else:
            info["mean_abs_rgb_delta"] = 0.0
    return (image, a), info


def _probe(movie, width, height, count, fps):
    raw = subprocess.check_output([
        "ffprobe", "-v", "error", "-count_frames", "-show_entries",
        "stream=codec_type,codec_name,width,height,avg_frame_rate,nb_read_frames,pix_fmt,duration",
        "-of", "json", str(movie),
    ])
    streams = json.loads(raw)["streams"]
    if len(streams) != 1:
        raise RuntimeError("导出须只有一条无声视频流")
    s = streams[0]
    if (s["codec_type"], s["codec_name"], s["width"], s["height"], s["avg_frame_rate"],
        int(s["nb_read_frames"]), s["pix_fmt"]) != ("video", "h264", width, height, f"{fps}/1", count, "yuv420p"):
        raise RuntimeError(f"导出流与预期不符 {s}")
    return s


def _summary(rows):
    visible = [s["visible_fraction"] for s in rows]
    non_plate = [s["non_plate_fraction"] for s in rows]
    diffs = [s["changed_fraction"] for s in rows[1:]]
    steps = max(len(diffs), 1)
    return {
        "blank_frames": sum(s["blank"] for s in rows),
        "background_only_frames": visible.count(0),
        "out_of_bounds_frames": sum(s["out_of_bounds"] > 0 for s in rows),
        "out_of_bounds_shapes": sum(s["out_of_bounds"] for s in rows),
        "shapes": sum(s["shapes"] for s in rows),
        "visible_fraction": {"min": min(visible), "mean": round(sum(visible) / len(visible), 9),
                             "max": max(visible)},
        "non_plate_fraction": {"min": min(non_plate), "mean": round(sum(non_plate) / len(non_plate), 9),
                               "max": max(non_plate)},
        "motion": {
            "changed_frames": sum(v > 0 for v in diffs),
            "changed_fraction_mean": round(sum(diffs) / steps, 9),
            "mean_abs_rgb_delta": round(sum(s["mean_abs_rgb_delta"] for s in rows[1:]) / steps, 9),
        },
    }


def render(code: str, out: Path, width=720, height=1280, seconds=6, fps=24, bg="#101523"):
    """Render into a new directory. Return the same measurements as report.json."""
    start = time.monotonic()
    if not isinstance(code, str) or not code.strip():
        raise ValueError("缺少组件源码")
    if not all(type(v) is int and 2 <= v <= 4096 and v % 2 == 0 for v in (width, height)):
        raise ValueError("H.264 画幅宽高须为 2–4096 的偶数")
    if not .1 <= width / height <= 10:
        raise ValueError("宽高比须为 0.1–10")
    if type(fps) is not int or not 1 <= fps <= 120 or type(seconds) not in (int, float) or not 0 < seconds <= 120:
        raise ValueError("需要正时长及整数帧率")
    count = round(seconds * fps)
    if count < 1 or not math.isclose(seconds * fps, count, abs_tol=1e-7):
        raise ValueError("时长乘帧率须为正整数")
    rgb = _rgb(bg)
    out = Path(out).resolve()
    out.mkdir(parents=True, exist_ok=False)
    partial = out / "incomplete.mp4"
    summary_path = out / "report.json"
    indices = [round(i * (count - 1) / 5) for i in range(6)]
    ratio = min(1, 384 / max(width, height))
    tw, th = max(1, round(width * ratio)), max(1, round(height * ratio))
    board = Image.new("RGB", (tw * 3 + 8, th * 2 + 4), (28, 30, 36))
    scale = 4 if max(width, height) <= 720 else 2
    rows = []
    previous = None
    report = {"width": width, "height": height, "seconds": seconds, "fps": fps, "frames": count,
              "bg": bg, "scale": scale, "preview_frames": indices,
              "code_sha256": hashlib.sha256(code.encode()).hexdigest(),
              "time_domain": "t = frame / (frames - 1), 0 for one frame",
              "measurement": "RGB8 before H.264. Blank = uniform. Visible = RGB differs from bg. "
                             "Non-plate = RGB differs from bg plus all full-canvas rectangles. "
                             "Bounds = geometric boxes of nonzero alpha and size, including stroke width. "
                             "Delta = mean absolute RGB change in 0..255 over successive frames.",
              }
    args = ["ffmpeg", "-hide_banner", "-nostdin", "-v", "error", "-n", "-filter_threads", "2",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-video_size", f"{width}x{height}",
            "-framerate", str(fps), "-i", "pipe:0", "-an", "-vf",
            "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p",
            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
            "-c:v", "libx264", "-threads", "2", "-crf", "15", "-preset", "veryfast",
            "-movflags", "+faststart", str(partial)]
    try:
        with subprocess.Popen(args, stdin=subprocess.PIPE) as encoder:
            for frame, (t, shapes) in enumerate(_frames(code, count, width / height)):
                image, geometry, plate = _paint(shapes, width, height, rgb, scale)
                previous, metrics = _stats(image, previous, rgb, plate)
                rows.append({"frame": frame, "t": round(t, 9), **geometry, **metrics})
                for slot, selected in enumerate(indices):
                    if frame == selected:
                        tile = image.resize((tw, th), Image.Resampling.LANCZOS)
                        board.paste(tile, (slot % 3 * (tw + 4), slot // 3 * (th + 4)))
                encoder.stdin.write(image.tobytes())
        if encoder.returncode:
            raise RuntimeError(f"FFmpeg 编码失败，退出码 {encoder.returncode}")
        stream = _probe(partial, width, height, count, fps)
        board.save(out / "preview.jpg", quality=94, subsampling=0)
        partial.rename(out / "film.mp4")
        report.update(_summary(rows), stream=stream, per_frame=rows, complete=True)
    except Exception as exc:
        report.update(complete=False, rendered_frames=len(rows), error=str(exc))
        raise
    finally:
        report["elapsed"] = round(time.monotonic() - start, 4)
        summary_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report

"""Rex Video 单文件镜头检测。逐帧解码取样，输出源时间，不修改媒体。"""
from bisect import bisect_left
import json
import math
from pathlib import Path
import re
import subprocess
import sys


def _measure(path):
    src = str(Path(path).resolve(strict=True))
    probe = subprocess.check_output([
        "ffprobe", "-v", "error", "-protocol_whitelist", "file", "-select_streams", "v:0",
        "-show_entries", "stream=duration:stream_disposition=attached_pic:format=duration",
        "-of", "json", src])
    info = json.loads(probe)
    if not info["streams"] or info["streams"][0]["disposition"]["attached_pic"]:
        raise ValueError("需要含视频的素材")
    duration = float(info["streams"][0].get("duration") or info["format"]["duration"])
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError("无有效视频时长")

    # One decode. Metadata goes to stderr, tiny RGB thumbnails to stdout.
    # AVTB integer PTS avoids nominal-fps drift and truncated pts_time strings.
    filters = (r"settb=AVTB,setpts=PTS-STARTPTS,scale=128:96:flags=area,format=yuv420p,"
               r"scdet,metadata=print:file=pipe\\:2,scale=12:9:flags=area,format=rgb24")
    result = subprocess.run([
        "ffmpeg", "-nostdin", "-v", "error", "-xerror", "-threads", "2", "-hwaccel", "none",
        "-protocol_whitelist", "file", "-i", src, "-filter_threads", "1", "-map", "0:v:0",
        "-an", "-vf", filters, "-fps_mode", "passthrough", "-threads", "1", "-f", "rawvideo", "-"
    ], check=True, capture_output=True)
    pts = [int(n) / 1e6 for n in re.findall(rb"^frame:\d+\s+pts:\s*(\d+)", result.stderr, re.M)]
    mafd = [float(n) for n in re.findall(rb"^lavfi.scd.mafd=([.\d]+)", result.stderr, re.M)]
    score = [float(n) for n in re.findall(rb"^lavfi.scd.score=([.\d]+)", result.stderr, re.M)]
    size = 12 * 9 * 3
    if not pts or len(pts) != len(mafd) or len(pts) != len(score) or len(result.stdout) != len(pts) * size:
        raise ValueError("分镜特征与解码帧数不一致")
    if any(a >= b for a, b in zip(pts, pts[1:])):
        raise ValueError("源片时间戳未严格递增")
    # VFR edit lists can advertise a shorter video duration than the final PTS.
    # Keep Rex Video's source duration contract and report any frames outside it.
    count = bisect_left(pts, duration)
    rgb = [result.stdout[j:j + size] for j in range(0, count * size, size)]
    return duration, pts[:count], mafd[:count], score[:count], rgb, len(pts) - count


def _difference(a, b):
    return sum(abs(x - y) for x, y in zip(a, b)) / len(a)


# Adapted from PySceneDetect v0.7.4, AdaptiveDetector.process_frame.
# Copyright (C) 2021 Brandon Castellano. BSD-3-Clause, see LICENSE.PySceneDetect.
def _adaptive(values, center, width=2):
    scores = values[center - width:center + width + 1]
    average = sum(v for j, v in enumerate(scores) if j != width) / (2.0 * width)
    return 255.0 if average < .00001 else min(values[center] / average, 255.0)


def _cuts(t, mafd, score, rgb, delta):
    # Keep FFmpeg's luma detail, adding RGB for equal-luma colour changes.
    values = [max(2.56 * y, c) for y, c in zip(mafd, delta)]
    hits = []
    flashes = []
    resume = 0
    for i in range(2, len(t) - 2):
        if i < resume or values[i] < 6:
            continue
        # A short excursion with a return to the same image is a flash.
        # At low frame rates allow up to three frames, capped at 270 ms.
        window = min(.27, max(.17, 3 * (t[i] - t[i - 1]) + .001))
        stop = bisect_left(t, t[i] + window, i + 1)
        back = next((j for j in range(i + 1, stop) if
                     _difference(rgb[i - 1], rgb[j]) < max(2.0, .24 * delta[i])), None)
        if back is not None:
            flashes.append((i, back))
            resume = back + 1
            continue
        ratio = _adaptive(values, i)
        if (ratio >= 3 and values[i] >= 11) or ratio >= 9 or (score[i] >= 10 and ratio >= 1.8):
            hits.append((i, "cut", values[i]))
    return hits, flashes


# Adapted from PySceneDetect ThresholdDetector.process_frame.
# Copyright (C) 2018 Brandon Castellano. BSD-3-Clause, see LICENSE.PySceneDetect.
def _fades(t, rgb):
    means = [sum(p) / len(p) for p in rgb]
    for tones in (means, [255 - m for m in means]):
        out = None
        for i, level in enumerate(tones):
            if level < 12:
                if out is None:
                    out = i
            elif out is not None:
                # A lone dark/white frame is not a dip. Require visible slopes.
                a = bisect_left(t, t[out] - .35)
                b = min(len(t) - 1, bisect_left(t, t[i] + .35))
                if out and min(out - a, b - i) >= 2:
                    left = max(tones[a:out]) - tones[out]
                    right = max(tones[i:b + 1]) - tones[i - 1]
                    if min(left, right) >= 14 and tones[out - 1] < 35 and tones[i] < 35:
                        mid = (t[out] + t[i - 1]) / 2
                        k = min(range(out, i), key=lambda j: (tones[j], abs(t[j] - mid)))
                        yield (k, "fade", min(left, right)), (t[out], t[i])
                out = None


def _dissolves(t, rgb, delta, fades):
    # A sustained blend moves smoothly between two endpoints. Test that the
    # middle frame is close to their mixture and that both flanks are quieter.
    last = -1
    for i, start in enumerate(t):
        if start < last + .07:
            continue
        last = start
        for length in (.3, .5, .8, 1.2, 1.6):
            end = bisect_left(t, start + length)
            if end >= len(t) - 1:
                break
            # A long dip already has a centre; neither ramp makes another shot.
            near = bisect_left(fades, (start - .2,))
            if near < len(fades) and fades[near][1] <= t[end] + .2:
                continue
            changes = delta[i + 1:end + 1]
            total = sum(changes)
            if len(changes) < 5 or total < 24 or max(changes) > 2.5 * total / len(changes):
                continue
            a = bisect_left(t, start - .20)
            b = bisect_left(t, t[end] + .20)
            outside = delta[a + 1:i + 1] + delta[end + 1:b]
            if not outside or sum(outside) / len(outside) > .48 * total / len(changes):
                continue
            distance = _difference(rgb[i], rgb[end])
            if distance < max(23, .78 * total):
                continue
            # Trim static shoulders: split where half of the change occurred.
            distance_so_far = 0.
            k = i
            for step in changes:
                if distance_so_far + step / 2 >= total / 2:
                    break
                k += 1
                distance_so_far += step
            error = sum(abs((x + y) * .5 - z) for x, y, z in zip(rgb[i], rgb[end], rgb[k]))
            if error / len(rgb[k]) < .16 * distance:
                yield k, "dissolve", distance


def analyze(path):
    """Return up to 12 actual shots in source order, in seconds from first frame."""
    duration, t, mafd, score, rgb, ignored = _measure(path)
    delta = [0.] + [_difference(a, b) for a, b in zip(rgb, rgb[1:])]
    hits, flashes = _cuts(t, mafd, score, rgb, delta)
    flash_frames = {k for a, b in flashes for k in range(a, b)}
    fades = [(hit, span) for hit, span in _fades(t, rgb) if hit[0] not in flash_frames]
    hits.extend(hit for hit, _ in fades)
    spans = sorted((end, start) for _, (start, end) in fades)
    hits.extend(_dissolves(t, rgb, delta, spans))
    # Resolve competing detections locally. Do not bridge omitted shots.
    accepted = []
    for i, kind, _ in sorted(hits, key=lambda x: (x[1] == "dissolve", -x[2])):
        if min(t[i], duration - t[i]) + 1e-6 < .4:
            continue
        if all(abs(t[i] - t[k]) + 1e-6 >= .4 for k, _ in accepted):
            accepted.append((i, kind))
    bounds = [(0, "start")] + sorted(accepted)
    times = t + [duration]
    scenes = []
    for (i, kind), (j, _) in zip(bounds, bounds[1:] + [(len(t), None)]):
        start, end = times[i], times[j]
        stable = [t[k] for k in range(i, j) if k not in flash_frames] or [start]
        samples = [min(stable, key=lambda stamp: abs(stamp - (start + (end - start) * q)))
                   for q in (.16, .5, .84)]
        scenes.append(dict(start=start, end=end, kind=kind, sample_at=samples))
    count = len(scenes)
    if count > 12:
        scenes = [scenes[round(n * (count - 1) / 11)] for n in range(12)]
    return dict(duration=duration, scenes=scenes, total_scenes=count, truncated=count > 12,
                ignored_tail_frames=ignored, flashes=[dict(start=t[a], end=t[b]) for a, b in flashes])


if __name__ == "__main__":
    print(json.dumps(analyze(sys.argv[1]), indent=2))

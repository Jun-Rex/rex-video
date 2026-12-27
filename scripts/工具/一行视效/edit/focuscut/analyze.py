"""Measure the three existing storycheck windows. No cuts, captions or model calls."""
import json
import math
from pathlib import Path
import re
import statistics
import subprocess


def _frames(path, stop):
    # Integer microsecond PTS keeps a 24 fps source aligned with windows.py's six decimals.
    # Both metadata writers flush directly. First full-frame, then just the center's YDIF.
    graph = (
        f'settb=AVTB,setpts=PTS-STARTPTS,trim=end={stop:.6f},'
        'scale=96:96:flags=area:out_range=tv,format=yuv420p,'
        'signalstats,metadata=print:file=-:direct=1,crop=64:64,'
        'signalstats,metadata=print:key=lavfi.signalstats.YDIF:file=-:direct=1'
    )
    cmd = ['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-threads', '1',
           '-protocol_whitelist', 'file', '-i', str(path), '-filter_threads', '1',
           '-map', '0:v:0', '-an', '-sn', '-dn', '-vf', graph, '-f', 'null', '-']
    try:
        data = subprocess.run(cmd, capture_output=True, check=True, timeout=18).stdout
    except (OSError, subprocess.SubprocessError) as exc:
        raise ValueError('选段时 FFmpeg 无法取得实帧统计') from exc
    parts = re.split(rb'(?m)^frame:\s*\d+\s+pts:\s*(-?\d+)[^\n]*\n', data)
    if len(parts) < 5 or (len(parts) - 1) % 4:
        raise ValueError('实帧统计缺失')
    frames = []
    for i in range(1, len(parts), 4):
        pts, whole, check, center = parts[i:i+4]
        if pts != check:
            raise ValueError('中心与全幅帧时码不符')
        metrics = dict(re.findall(rb'lavfi\.signalstats\.(\w+)=(\S+)', whole))
        try:
            values = [float(metrics[key]) for key in (b'YAVG', b'YMAX', b'YDIF', b'UDIF', b'VDIF', b'UAVG', b'VAVG')]
            frames.append((int(pts)/1e6, *values, float(center.split(b'=')[1])))
        except (IndexError, KeyError, ValueError) as exc:
            raise ValueError('实帧指标缺失') from exc
    return frames


# Adapted from PySceneDetect v0.7.4 AdaptiveDetector.process_frame.
# Copyright (C) 2021 Brandon Castellano. BSD-3-Clause, see LICENSE.PySceneDetect.
def _isolated(scores):
    """Large single-frame jumps are poor evidence of sustained movement."""
    for i in range(2, len(scores) - 2):
        target_score = scores[i]
        average_window_score = sum(
            score for j, score in enumerate(scores[i-2:i+3]) if j != 2
        ) / 4.0
        adaptive_ratio = 0.0
        if abs(average_window_score) >= 0.00001:
            adaptive_ratio = min(target_score / average_window_score, 255.0)
        elif target_score >= 8.0:
            adaptive_ratio = 255.0
        if adaptive_ratio >= 3.0 and target_score >= 8.0:
            yield i


def _summarize(frames, start, end):
    rows = [f for f in frames if start <= f[0] < end]
    if len(rows) < 3:
        raise ValueError('候选区间不足三帧')
    step = statistics.median(b[0] - a[0] for a, b in zip(rows, rows[1:]))
    if step <= 0 or rows[0][0] - start > 1.6*step or end - rows[-1][0] > 1.6*step:
        raise ValueError('候选区间超出实帧覆盖范围')

    black = sum(row[1] < 19 and row[2] <= 28 for row in rows) / len(rows)
    changes, flashes, centers = [], [], []
    last_jump, last_vector = -1, (0, 0, 0)
    # Exclude the incoming difference at the cut itself.
    for prev, (t, avg, _, y, u, v, ua, va, center) in zip(rows, rows[1:]):
        delta = avg - prev[1]
        vector = (delta, .65 * (ua-prev[6]), .65 * (va-prev[7]))
        if math.hypot(*vector) >= 22:
            if t - last_jump <= .25 and sum(a*b for a, b in zip(vector, last_vector)) < -220:
                flashes.append(t)
            last_jump, last_vector = t, vector
        # Discount global exposure changes. Keep color-only movement visible.
        changes.append(max(0, .4*y + .6*center - abs(delta)*.8) + (u+v)*.11)
        centers.append(center)

    jumps = list(_isolated(changes))
    for i in jumps:
        changes[i] = statistics.median(changes[i-2:i+3])
    still = sum(v < .10 for v in changes) / len(changes)
    avg = statistics.mean(changes)
    width = min(len(changes), max(2, round(.30/step)))
    peaks = [sum(changes[i:i+width]) / width for i in range(len(changes)-width+1)]
    peak = max(peaks)
    peak_time = rows[1 + peaks.index(peak) + width//2][0]
    center_ratio = sum(centers) / max(.001, sum(row[3] for row in rows[1:]))
    n = len(changes)
    thirds = [statistics.mean(changes[i*n//3:(i+1)*n//3] or [0]) for i in range(3)]
    first, middle, last = thirds
    if len(flashes) >= 3:
        label = '反复闪动'
    elif black >= .95:
        label = '近纯黑'
    elif black > .05:
        label = '含黑场'
    elif flashes:
        label = '短时闪变'
    elif still >= .95:
        label = '近静止' if not jumps else '静画突切'
    elif last < .10 and first > .12:
        label = '先动后静'
    elif first < .10 and last > .25:
        label = '先静后动'
    elif middle > 1.5 * max(first, last):
        label = '中段较强'
    elif max(.10, middle*1.6) < min(first, last):
        label = '中段放缓'
    elif first > 1.35 * last:
        label = '前强后缓'
    elif last > 1.35 * first:
        label = '前缓后强'
    else:
        label = '持续微动' if avg < .45 else '持续变化'
    if not flashes and black <= .05 and still < .95 and center_ratio > 1.3:
        label = '中心' + label
    # Favor movement confined to the subject area over a pan or global zoom.
    local_bonus = .8 * max(0, min(1, center_ratio-1)) * min(1, avg)
    score = (.65 * math.log1p(avg) + .35 * math.log1p(peak)
             + local_bonus - .45 * still - 4 * black - min(6, 1.5 * len(flashes)))
    return dict(window=[start, end], frames=len(rows), label=label, score=round(score, 4),
                black_ratio=round(black, 4), still_ratio=round(still, 4),
                flash_reversals=flashes, jumps=[rows[i+1][0] for i in jumps],
                motion=round(avg, 4), center_ratio=round(center_ratio, 3),
                thirds=[round(x, 4) for x in thirds], peak=round(peak, 4),
                peak_s=round(peak_time, 3) if peak >= .1 else None)


def analyze(path, windows):
    """Return advisory measurements only. A failed probe raises ValueError."""
    if not isinstance(path, (str, Path)) or not Path(path).is_file():
        raise ValueError('原片不存在')
    if not isinstance(windows, (list, tuple)) or len(windows) != 3:
        raise ValueError('需要三个等长区间')
    for w in windows:
        if (not isinstance(w, (list, tuple)) or len(w) != 2 or
                not all(type(t) in (int, float) and math.isfinite(t) for t in w) or
                not 0 <= w[0] < w[1]):
            raise ValueError('区间需要非负起时和更晚的止时')
    lengths = [b-a for a, b in windows]
    if max(lengths) - min(lengths) > .000002:
        raise ValueError('区间长度不一致')
    frames = _frames(Path(path).resolve(), max(w[1] for w in windows))
    details = [_summarize(frames, a, b) for a, b in windows]
    best = max(range(3), key=lambda i: details[i]['score'])
    ranked = sorted((d['score'] for d in details), reverse=True)
    gap = round(ranked[0] - ranked[1], 4)
    parts = []
    for i, row in enumerate(details):
        part = f"{i}{row['label']}"
        t = row['peak_s']
        if (t is not None and t < 100 and not row['flash_reversals']
                and row['peak'] > 1.2 * row['motion']):
            part += f'·峰{t:.1f}秒'
        parts.append(part)
    advice = f'动势参考{best}' if gap else '优先项并列'
    brief = '，'.join(parts) + '。' + advice
    return dict(brief=brief, best=best, score_gap=gap, details=details)


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', type=Path)
    parser.add_argument('windows', type=json.loads)
    args = parser.parse_args()
    print(json.dumps(analyze(args.path, args.windows), ensure_ascii=False, indent=2))

"""Snap Rex Video's visual cuts to local WAV events. Invoked only by explicit --sync-audio."""
from bisect import bisect_left
from copy import deepcopy
from fractions import Fraction
import hashlib
import json
import math
from pathlib import Path
import runpy
import subprocess
import sys

HERE = Path(__file__).resolve().parent
overlap_frames = runpy.run_path(str(HERE.parents[1]/'director/budget.py'))['overlap_frames']
MAX_SHIFT_S = .25
MAX_CHANGE = .08


def allocated(span, total, assigned, minimum):
    return max(minimum, math.floor(span), min(math.ceil(span), round(total)-assigned))


def clock(shots, fps):
    """Same cumulative rounding and 50% incoming frame as assemble.compile_edit."""
    assigned = length = previous = 0
    total = Fraction(0)
    result = []
    for i, s in enumerate(shots):
        incoming = i > 0 and s.get('transition') == 'fade'
        outgoing = i+1 < len(shots) and shots[i+1].get('transition') == 'fade'
        minimum = 3 if incoming or outgoing else 2
        begin, end = (Fraction(str(float(s[k]))) for k in ('start','end'))
        rate = Fraction(str(float(s.get('speed', 1))))
        if begin < 0 or end <= begin or not .70 <= float(rate) <= 1.5 or s.get('transition','cut') not in ('cut','fade'):
            raise ValueError(f'第 {i+1} 镜入出点、速度或转场无效')
        span = (end - begin)*fps/rate
        if round(span) < minimum:
            raise ValueError(f'第 {i+1} 镜时长不足')
        total += span
        frames = allocated(span, total, assigned, minimum)
        assigned += frames
        overlap = overlap_frames(fps, previous, frames) if incoming else 0
        length -= overlap
        result.append(dict(frames=frames, cut=length+(overlap+1)//2, overlap=overlap, span=span, minimum=minimum))
        previous = frames
        length += frames
    return result, length


def targets(cuts, anchors, fps):
    """An event may attract only its nearest cut. Prefer a close, strong event."""
    chosen = [None] * len(cuts)
    for event in anchors:
        t = event['t'] * fps
        j = bisect_left(cuts, t)
        if j and (j == len(cuts) or t-cuts[j-1] <= cuts[j]-t):
            j -= 1
        if j >= len(cuts) or abs(t-cuts[j]) > MAX_SHIFT_S*fps:
            continue
        score = event['weight'] - .5*abs(t-cuts[j]) / (MAX_SHIFT_S*fps)
        if not chosen[j] or chosen[j][0] < score:
            chosen[j] = (score, event)
    return [entry[1] if entry else None for entry in chosen]


def optimize(shots, base, events, fps):
    """Dynamic program over boundary offsets. The first and final frames stay fixed."""
    # Keep the exact prefix duration too. A half-frame tie rounds differently
    # when an odd shift changes the parity of the cumulative frame count.
    layers = [{0:(0., None, None, Fraction(0))}]
    assigned = 0
    for i, (shot, seg) in enumerate(zip(shots, base)):
        rate = float(shot.get('speed', 1))
        event = events[i] if i < len(events) else None
        distance = event['t']*fps - base[i+1]['cut'] if event else 0.
        target = round(distance)
        if abs(target) > MAX_SHIFT_S*fps:
            target = math.trunc(distance)
        layer = {}
        for shift in range(min(target, 0), max(target, 0)+1):
            error = abs(distance-shift) * event['weight'] if event else 0.
            for prior, (cost, _, _, prefix) in layers[-1].items():
                delta = shift - prior
                speed = rate
                if delta:
                    # No shortening of short fade handles, or extension of an out-of-policy speed.
                    if not .8 <= rate <= 1.3 or seg['frames']+min(0, delta) < 3*round(fps/4):
                        continue
                    speed = round(rate*float(seg['span']/(seg['span']+delta)), 10)
                    if not .8 <= speed <= 1.3 or abs(speed/rate-1) > MAX_CHANGE+1e-10:
                        continue
                span = seg['span'] if not delta else seg['span'] * Fraction(str(rate)) / Fraction(str(speed))
                if allocated(span, prefix+span, assigned+prior, seg['minimum']) != seg['frames']+delta:
                    continue
                score = cost + error + .1*abs(shift) + .28*((speed/rate-1)/MAX_CHANGE)**2
                if shift not in layer or score < layer[shift][0]:
                    layer[shift] = (score, prior, speed, prefix+span)
        if not layer:
            return deepcopy(shots), [0]*(len(shots)+1)
        layers.append(layer)
        assigned += seg['frames']
    shifts = [0] * (len(shots)+1)
    result = deepcopy(shots)
    for i in reversed(range(len(shots))):
        _, shifts[i], speed, _ = layers[i+1][shifts[i+1]]
        if shifts[i] != shifts[i+1]:
            result[i]['speed'] = speed
    return result, shifts


def align(plan, wav, out_dir):
    """Return a copy of a raw shots plan. Save the acoustic evidence separately."""
    wav = Path(wav).expanduser().resolve(strict=True)
    out = Path(out_dir)/'rhythm.json'
    if out.exists():
        raise FileExistsError(out)
    shots, fps = plan.get('shots'), plan.get('fps', 24)
    if not shots or fps not in (24, 30):
        raise ValueError('卡点需要非空 shots 和 24 或 30 fps')
    if not wav.is_file() or wav.suffix.lower() != '.wav':
        raise ValueError('卡点只接受本地 WAV 文件')
    base, total = clock(shots, fps)
    with wav.open('rb') as f:
        digest = hashlib.file_digest(f, 'sha256').hexdigest()
    cmd = [sys.executable, '-EBP', str(HERE/'detect.py'), str(wav), str(total/fps)]
    probe = subprocess.run(cmd, text=True, capture_output=True)
    if probe.returncode:
        raise ValueError('本地 WAV 分析失败：'+probe.stderr[-600:])
    analysis = json.loads(probe.stdout)
    events = targets([seg['cut'] for seg in base[1:]], analysis['anchors'], fps)
    reason = analysis.get('reason')
    if not any(events):
        reason = reason or ('single_shot' if len(shots)==1 else 'no_nearby_anchor')
    # assemble.py merges adjacent pieces of one continuous take. Without media time
    # bases these joins cannot be retimed safely, even if their nominal rate is one.
    if any(a['id'] == b['id'] and float(a['end']) == float(b['start']) and
           b.get('transition','cut') == 'cut' for a,b in zip(shots, shots[1:])):
        reason = 'continuous_take'
    if not reason:
        revised, shifts = optimize(shots, base, events, fps)
        actual, final = clock(revised, fps)
        if total != final or any((a['cut']+d, a['overlap']) != (b['cut'], b['overlap'])
                                  for a,b,d in zip(base, actual, shifts)):
            reason = 'rounding_would_drift'
        elif not any(shifts):
            reason = 'already_aligned_or_speed_limit'
    if reason:
        actual, final, revised = base, total, deepcopy(shots)
    cuts = []
    for i, event in enumerate(events, 1):
        before, after = base[i]['cut'], actual[i]['cut']
        cut = dict(shot=i+1, before_frame=before, after_frame=after, delta_frames=after-before,
                   overlap_frames=actual[i]['overlap'], anchor=event)
        if event:
            for key, frame in (('before_ms',before), ('after_ms',after)):
                cut[key] = round(abs(frame/fps-event['t'])*1000, 2)
        cuts.append(cut)
    report = dict(version=1, wav_sha256=digest, fps=fps, before_frames=total, after_frames=final,
                  changed=sum(c['delta_frames'] != 0 for c in cuts), reason=reason,
                  max_shift_s=MAX_SHIFT_S, max_relative_speed_change=MAX_CHANGE,
                  speeds_before=[s.get('speed', 1) for s in shots],
                  speeds_after=[s.get('speed', 1) for s in revised], cuts=cuts, analysis=analysis)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open('x', encoding='utf8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2, allow_nan=False)
    return {**plan, 'shots': revised}

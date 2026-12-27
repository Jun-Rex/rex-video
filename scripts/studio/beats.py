"""Offline action timing. Keep the original editor's conservative cut track intact."""
import argparse
import json
import math
from pathlib import Path
import runpy
import subprocess

import numpy as np

_RHYTHM = Path(__file__).resolve().parents[1] / '工具/一行视效/edit/rhythm/detect.py'
rhythm = runpy.run_path(str(_RHYTHM))
marks = rhythm['marks']
SR = marks['SR']


def _candidates(x):
    # Pad the first and last FFT windows, including clips shorter than half a second.
    pad = round(SR * .3)
    y = np.pad(x, pad)
    env = marks['_onset_envelope'](y)
    peaks = np.flatnonzero((env[1:-1] > env[:-2]) & (env[1:-1] >= env[2:]) &
                           (env[1:-1] >= 2.0)) + 1
    # Merge two responses from one transient. This is separate from edit cut spacing.
    found = []
    for peak in peaks:
        # Correct for the FFT lookahead so the 1 ms attack finder does not
        # mistake the previous transient's decay for this trigger.
        t = rhythm['attack'](y, peak / marks['FPS'] + marks['LEAD'] + .020) - pad / SR
        idx = max(0, round(t * SR))
        if idx >= len(x):
            continue
        segment = x[idx:idx+round(.035*SR)]
        level = float(np.sqrt(np.mean(np.square(segment))))
        # Only rescue weaker spectral peaks if the local amplitude jumped.
        if env[peak] < 3:
            previous = y[idx+pad-round(.012*SR):idx+pad]
            if level < 3 * np.sqrt(np.mean(previous * previous)):
                continue
        if level < .001:
            continue
        item = (idx, level, float(env[peak]))
        if found and idx - found[-1][0] < .050 * SR:
            if item[2] > found[-1][2]:
                found[-1] = item
        else:
            found.append(item)
    return found


def _similarity(x, first, second):
    """Compare transient shape over a short lag range, independent of amplitude."""
    # Low-pass to reduce half-sample phase errors after converting to 22050 Hz.
    margin = round(.003 * SR)
    length = min(round(.03 * SR), len(x) - second - margin)
    if length < .01 * SR:
        return 0.
    a = np.convolve(x[first:first+length], [.25, .5, .25], 'valid')
    b = np.convolve(x[second-margin:second+length+margin], [.25, .5, .25], 'valid')
    dot = np.correlate(b, a, 'valid')
    energy = np.r_[0., np.cumsum(b*b)]
    norm = np.sqrt(np.dot(a, a) * np.maximum(0., energy[len(a):] - energy[:-len(a)]))
    return min(1., float(np.max(np.abs(dot) / np.maximum(norm, 1.e-12))))


def _tempo(cues):
    """Only report a stable recurring pulse. Irregular speech need not have a BPM."""
    if len(cues) < 5:
        return None
    times = np.array([v['t'] for v in cues])
    gaps = np.diff(times)
    period = float(np.median(gaps))
    if not .25 <= period <= 1.25:
        return None
    steps = np.maximum(1, np.rint(gaps/period))
    if np.mean(steps == 1) < .75:
        return None
    beats = np.r_[0., np.cumsum(steps)]
    period, start = np.polyfit(beats, times, 1)
    if not .25 <= period <= 1.25:
        return None
    residual = np.abs(times - start - beats * period)
    regularity = float(np.mean(residual < min(.035, .08 * period)))
    if regularity < .8:
        return None
    return dict(bpm=round(float(60/period), 2), first_s=round(max(0., float(start)), 5),
                regularity=round(regularity, 3))


def analyze(x, fps):
    if not x.size or not np.isfinite(x).all():
        raise ValueError('WAV 没有有效的音频采样')
    seconds = x.size / SR
    last = max(0, math.ceil(seconds * fps) - 1)

    def frame(t):
        return min(last, max(0, math.floor(t * fps + .5)))

    original = rhythm['analyze'](x)
    cuts = [dict(c, frame=frame(c['t'])) for c in original['anchors']]
    pauses = [c for c in cuts if c['kind'] == 'pause']
    quiet = original.get('quiet_rms', .0005)
    silences = [dict(start=round(a / SR, 5), end=round(b / SR, 5))
                for a, b in rhythm['quiet_ranges'](x, quiet)]
    strong, echoes = [], []
    if np.max(np.abs(x)) >= .004:
        for idx, level, flux in _candidates(x):
            for prev, before, _ in reversed(strong[-7:]):
                if idx - prev > .34 * SR:
                    continue
                # Equal loudness means a second intentional hit remains actionable.
                if level > .60 * before:
                    continue
                match = _similarity(x, prev, idx)
                if match >= .82:
                    echoes.append(dict(t=round(idx/SR, 5), frame=frame(idx/SR),
                                       parent_t=round(prev/SR, 5), similarity=round(match, 4),
                                       level_ratio=round(level/before, 4)))
                    break
            else:
                strong.append((idx, level, flux))
    reference = max((v[1] for v in strong), default=1.)
    cues = []
    for idx, level, flux in strong:
        weight = .7 * math.sqrt(level / reference) + .3 * min(1., flux / 8)
        cue = dict(t=round(idx / SR, 5), frame=frame(idx / SR), kind='onset',
                   weight=round(weight, 4), level_db=round(20*math.log10(level), 2))
        if cues and cues[-1]['frame'] == cue['frame']:
            if cue['weight'] > cues[-1]['weight']:
                cues[-1] = cue
        else:
            cues.append(cue)
    return dict(analyzed_s=round(seconds, 6), sample_rate=SR, fps=fps, cues=cues,
                cuts=cuts, pauses=pauses, silences=silences, echoes=echoes, tempo=_tempo(cues))


def measure(wav, seconds, fps):
    if not all(math.isfinite(n) and n > 0 for n in (seconds, fps)):
        raise ValueError('时长与帧率必须是正数')
    path = Path(wav).resolve(strict=True)
    if not path.is_file() or path.suffix.lower() != '.wav':
        raise ValueError('需要已授权的本地 WAV 文件')
    data = subprocess.check_output([
        'ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'file',
        '-f', 'wav', '-i', str(path), '-t', f'{seconds:.9f}', '-map', '0:a:0',
        '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'])
    return analyze(np.frombuffer(data, dtype='<f4'), fps)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('wav', type=Path)
    parser.add_argument('duration', type=float)
    parser.add_argument('fps', type=float)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    try:
        report = measure(args.wav, args.duration, args.fps)
        data = json.dumps(report, ensure_ascii=False, allow_nan=False, indent=2)
        with args.output.open('x', encoding='utf-8') as f:
            f.write(data+'\n')
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        parser.error(str(exc))


if __name__ == '__main__':
    main()

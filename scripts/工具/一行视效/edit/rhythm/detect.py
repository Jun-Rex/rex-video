"""Local waveform measurements only. NumPy lives outside Rex Video's isolated main process."""
import json
from pathlib import Path
import runpy
import subprocess
import sys

import numpy as np

marks = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'soundmarks/onset.py'))
SR = marks['SR']


def quiet_ranges(x, threshold, window_ms=180, step_ms=5):
    """Sliding RMS and range merger adapted from pydub.detect_silence (MIT, LICENSE.pydub)."""
    window = round(window_ms * SR / 1000)
    step = round(step_ms * SR / 1000)
    last = len(x) - window
    if last < 0:
        return []
    starts = np.arange(0, last + 1, step)
    if last % step:
        starts = np.append(starts, last)
    energy = np.r_[0., np.cumsum(x * x, dtype=np.float64)]
    quiet = starts[energy[starts + window] - energy[starts] <= threshold**2 * window]
    if not quiet.size:
        return []
    # A break in the scan still belongs to the same pause when windows overlap.
    ranges = []
    first = previous = int(quiet[0])
    for pos in quiet[1:]:
        if pos > previous + window:
            ranges.append((first, previous + window))
            first = int(pos)
        previous = int(pos)
    ranges.append((first, previous + window))
    return ranges


def attack(x, estimate):
    """Localize a sharp attack in 1 ms bins, including the FFT window lookahead."""
    n = round(SR*.001)
    lo = max(0, round((estimate-.020)*SR))
    hi = min(x.size, round((estimate+.065)*SR))
    power = np.mean(x[lo:lo+(hi-lo)//n*n].reshape(-1, n)**2, axis=1)
    peak, bed = float(np.max(power)), float(np.median(power[:10]))
    if peak < 12*bed or not peak:
        return estimate
    start = int(np.argmax(power >= max(.025*peak, 6*bed)))
    return (lo + start*n)/SR


def analyze(x):
    if not np.isfinite(x).all():
        raise ValueError('音频包含非法采样')
    if x.size < SR // 2 or np.max(np.abs(x)) < .004:
        return {'reason': 'short_or_silent', 'anchors': []}
    hop = round(SR * .010)
    rms = np.sqrt(np.mean(x[:len(x)//hop*hop].reshape(-1, hop)**2, axis=1))
    ref = max(.001, float(np.quantile(rms, .90)), float(np.max(rms)) * .1)
    threshold = max(.0005, ref * 10**(-24/20))
    active = max(threshold * 2, .080 * float(np.max(rms)))
    anchors = []
    for a, b in quiet_ranges(x, threshold):
        # Require sustained signal on both sides, rejecting isolated hits and tails.
        before = rms[max(0, (a-SR//2)//hop):a//hop]
        after = rms[(b+hop-1)//hop:(b+SR//2)//hop]
        if min(np.sum(before > active), np.sum(after > active)) < 14:
            continue
        at = (a + b) / 2 if b-a < .8 * SR else b - .10 * SR
        anchors.append(dict(kind='pause', t=round(at/SR, 5), weight=1.,
                            interval=[round(a/SR, 5), round(b/SR, 5)]))
    # Existing Cutscene spectral flux. Keep local peaks across the whole edit,
    # not just the ten largest peaks as in Rex Video's per-source inventory.
    env = marks['_onset_envelope'](x)
    indices = np.flatnonzero((env[1:-1] >= 3.6) & (env[1:-1] > env[:-2]) &
                             (env[1:-1] >= env[2:])) + 1
    occupied = {int(a['t']*5): a['t'] for a in anchors}
    for i in indices[np.argsort(-env[indices], kind='stable')]:
        t = attack(x, float(i / marks['FPS'] + marks['LEAD']))
        cell = int(t*5)
        if any(abs(t-occupied.get(k,-1)) < .18 for k in (cell-1, cell, cell+1)):
            continue
        j = int(t * SR / hop)
        if max(rms[max(0, j-1):j+6]) < max(.001, .12 * ref):
            continue
        anchors.append(dict(kind='onset', t=round(t, 5), weight=round(min(.95, float(env[i])/8), 3),
                            flux=round(float(env[i]), 3)))
        occupied[cell] = t
    return dict(anchors=sorted(anchors, key=lambda a:a['t']), quiet_rms=round(threshold, 7))


def measure(wav, seconds):
    # Explicit local WAV demuxer. Read only the duration that reaches the screen.
    raw = subprocess.check_output(['ffmpeg', '-nostdin', '-v', 'error', '-xerror',
        '-protocol_whitelist', 'file', '-f', 'wav', '-i', wav, '-t', str(seconds),
        '-map', '0:a:0', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'])
    x = np.frombuffer(raw, dtype='<f4')
    return dict(analyzed_s=round(x.size/SR, 6), sample_rate=SR, **analyze(x))


if __name__ == '__main__':
    print(json.dumps(measure(sys.argv[1], float(sys.argv[2])), allow_nan=False))

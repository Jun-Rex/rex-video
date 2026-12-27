"""Spectral flux extracted from Cutscene by Bryce Bailey. MIT, see LICENSE.cutscene."""
import numpy as np
import json
import sys

SR = 22050
HOP = 256
NFFT = 1024
FPS = SR / float(HOP)
LEAD = 0.013

def _onset_envelope(x: np.ndarray) -> np.ndarray:
    """Spectral flux over 32 log-spaced bands, minus its 0.5 s local mean, scaled to unit spread."""
    n = 1 + (len(x) - NFFT) // HOP
    if n < int(FPS * 0.5)+1:
        return np.asarray([])
    window = np.hanning(NFFT).astype(np.float32)
    edges = np.unique(np.round(np.geomspace(2, NFFT // 2, 32)).astype(int))
    view = np.lib.stride_tricks.sliding_window_view(x, NFFT)[::HOP][:n]
    bands = []
    for start in range(0, n, 2000):
        mag = np.abs(np.fft.rfft(view[start : start + 2000] * window, axis=1)).astype(np.float32)
        bands.append(np.log1p(100.0 * np.add.reduceat(mag, edges, axis=1)))
    stacked = np.concatenate(bands, axis=0)
    flux = np.maximum(0.0, np.diff(stacked, axis=0)).sum(axis=1)
    k = max(3, int(FPS * 0.5))
    local = np.convolve(flux, np.ones(k) / k, mode="same")
    env = np.maximum(0.0, flux - local)
    return np.asarray(env / (env.std() + 1e-9), dtype=np.float64)


def accents(x):
    """Local maxima with a refractory interval. No speech or music inference."""
    if not x.size or np.max(np.abs(x))<.004:
        return []
    env=_onset_envelope(x)
    if not env.size:
        return []
    peaks=[]
    for i in np.argsort(-env,kind='stable'):
        if env[i]<3.6 or len(peaks)>=10:break
        t=float(i/FPS+LEAD)
        if any(abs(t-a[0])<.24 for a in peaks):continue
        peaks.append([round(t,3),round(float(env[i]),2)])
    return peaks


if __name__=='__main__':
    print(json.dumps(accents(np.frombuffer(sys.stdin.buffer.read(),dtype='<f4'))))

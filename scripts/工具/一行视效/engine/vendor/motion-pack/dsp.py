"""ANVEAI/motion-pack, 33f36b3f1a3c69a12352cf2a55e29b446cfeb991.
Portions of sfx/mpaudio/dsp.py retained for nonmusical Foley.
Copyright (c) 2026 Anveshana Futurecorp Pvt Ltd (ANVE). MIT, see LICENSE.
Rex Video selects NumPy/SciPy routines only, omitting the JIT and instrument modules.
"""
import numpy as np
from scipy.signal import sosfilt, butter

SR = 48000
TWO_PI = 2.0 * np.pi


def rng(seed):
    return np.random.default_rng(int(seed) & 0x7FFFFFFF)


def t_of(n):
    return np.arange(n) / SR


def ms(x):
    """milliseconds -> samples (int)"""
    return int(round(x * SR / 1000.0))


def sec(x):
    return int(round(x * SR))


def white(n, seed):
    return rng(seed).uniform(-1.0, 1.0, n)


def _colour(n, seed, expo):
    w = rng(seed).standard_normal(n)
    X = np.fft.rfft(w)
    f = np.arange(len(X), dtype=float)
    f[0] = 1.0
    X = X * f ** (-expo)
    X[0] = 0.0
    y = np.fft.irfft(X, n)
    return y / (np.std(y) + 1e-12) * 0.5


def pink(n, seed):
    """1/f noise by FFT shaping (circular, so a loop of length n wraps seamlessly), rms 0.5"""
    return _colour(n, seed, 0.5)


def bp(x, lo, hi, order=2):
    sos = butter(order, [lo / (SR / 2), min(hi, 0.45 * SR) / (SR / 2)], "bandpass", output="sos")
    return sosfilt(sos, x, axis=0)


def env_ad(t, a, tau):
    """sin^2 attack of length a, then exponential decay with time constant tau (functions of time: stateless)"""
    t = np.asarray(t, float)
    return np.where(t < 0, 0.0, np.where(t < a, np.sin(np.pi / 2 * np.clip(t, 0, a) / max(a, 1e-9)) ** 2, np.exp(-np.maximum(t - a, 0) / tau)))


def env_bell(n, peak=0.5, rise=2.0, fall=2.0):
    """skewed bell over n samples: peak position in 0..1, rise/fall powers"""
    u = np.linspace(0, 1, n)
    return np.where(u < peak, (u / max(peak, 1e-6)) ** rise, ((1 - u) / max(1 - peak, 1e-6)) ** fall)


def fade_in(x, n):
    n = min(n, len(x))
    x = x.copy()
    w = np.sin(np.linspace(0, np.pi / 2, n)) ** 2
    x[:n] = x[:n] * (w[:, None] if x.ndim == 2 else w)
    return x


def fade_out(x, n):
    n = min(n, len(x))
    x = x.copy()
    w = np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    x[-n:] = x[-n:] * (w[:, None] if x.ndim == 2 else w)
    return x


def modal(f0, ratios, amps, t60s, n, attack_ms=0.4, phases=None, seed=0):
    """sum of exponentially decaying sines. t60 seconds per mode. attack: short sin^2 ramp (no click)"""
    t = t_of(n)
    y = np.zeros(n)
    r = rng(seed)
    a_n = max(2, ms(attack_ms))
    ramp = np.ones(n)
    ramp[:a_n] = np.sin(np.linspace(0, np.pi / 2, a_n)) ** 2
    for k, (rt, am, d) in enumerate(zip(ratios, amps, t60s)):
        f = f0 * rt
        if f >= 0.46 * SR:
            continue
        ph = (r.random() * TWO_PI) if phases is None else phases[k]
        y += am * np.exp(-6.9078 * t / max(d, 1e-4)) * np.sin(TWO_PI * f * t + ph)
    return y * ramp


def soft_clip(x, drive=1.0):
    return np.tanh(x * drive) / np.tanh(drive)


def pan_st(m, p):
    """equal-power pan; p in -1..1, scalar or array. returns (n,2)"""
    a = (np.clip(np.asarray(p, float), -1, 1) + 1) * np.pi / 4
    return np.stack([m * np.cos(a), m * np.sin(a)], 1)

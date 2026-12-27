"""Offline, seeded, 48 kHz stereo sound design utility. No samples."""
import re
import subprocess
import numpy as np
from scipy.io import wavfile
from scipy import signal

sr = 48000
pi = np.pi


def t(seconds):
    return np.arange(round(sr * seconds))/sr


def smooth(a, b, x):
    u = np.clip((x-a)/(b-a), 0, 1)
    return u*u*(3-2*u)


def bp(x, lo, hi):
    return signal.sosfilt(signal.butter(2, [lo, hi], btype='bandpass', fs=sr, output='sos'), x)


class Field:
    def __init__(self, seed):
        self.rng = np.random.default_rng(seed)
        self.stereo = np.zeros((sr*9, 2))
        self.u = self.rng.uniform

    def noise(self, x, lo, hi):
        raw = bp(self.rng.normal(size=len(x)), lo, hi)
        return raw / np.std(raw)

    def add(self, start, mono, p=0):
        j = round(sr*start)
        out = self.stereo[j:j+len(mono)]
        az = (p+1)*pi/4
        out[:, 0] += (mono*np.cos(az))[:len(out)]
        out[:, 1] += (mono*np.sin(az))[:len(out)]

    def puff(self, start, attack, decay, gain, lo, hi, pos=0, motion=0):
        x = t(attack + decay)
        u = (x-attack)/np.where(x<attack, attack, decay)
        env = np.exp(-5*u*u)*smooth(1,.89,abs(u))
        sweep = np.tanh(3*u)
        v = (.62-.37*sweep)*self.noise(x, lo*1.66, hi*1.38)
        v += (.53+.37*sweep)*self.noise(x, lo, hi)
        self.add(start, gain*v*env, pos+motion*sweep)

    def export(self, filename, wet, decay, room):
        x = t(9)
        for channel in (0, 1):
            r = t(2*decay)
            ir = self.noise(r, 175, room) * np.exp(-r*4/decay) * smooth(.021,.027,r)
            ir *= wet / np.linalg.norm(ir)
            self.stereo[:, channel] += signal.oaconvolve(self.stereo[:,channel],ir)[:len(x)]
        audio = bp(self.stereo.T, 31, 18900).T
        audio *= (smooth(0,.066,x)*smooth(9,8.86,x))[:,None]
        fine = signal.resample_poly(audio, 4, 1, axis=0)
        gain = .135 / np.std(audio)
        # Meter actual PCM with FFmpeg. Modest soft clipping at 4x oversampling.
        for i in range(5):
            shaped = .665 * np.tanh(fine*gain/.665)
            y = np.rint(32767 * signal.resample_poly(shaped,1,4,axis=0)).astype('<i2')
            report = subprocess.run(['ffmpeg','-hide_banner','-f','s16le','-ar','48000','-ac','2',
                '-i','pipe:0','-af','ebur128=peak=true','-f','null','-'],input=y.tobytes(),
                stderr=subprocess.PIPE,check=True).stderr.decode().split('Summary:')[-1]
            lufs = float(re.search(r'I:\s+([-\d.]+) LUFS', report)[1])
            peak = float(re.search(r'Peak:\s+([-\d.]+) dBFS', report)[1])
            if abs(lufs+16) <= .2:
                break
            gain *= 10**((-16-lufs)/20)
        print(filename, report)
        assert abs(lufs+16) <= .7 and peak <= -2.5
        wavfile.write(filename, sr, y)

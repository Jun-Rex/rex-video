"""Night-city Foley. Run python3 -B city.py plan.json output.wav.

Adapted from Jun-Rex/rex-vfx b9b2e0f, window-to-city/source/sound.py,
Copyright (c) 2026 Rex, MIT (see ../city/LICENSE). Seeded wind, hum, filament
contacts, pressure swell, room and skyline reflections. No music or samples.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

rate = 48000
pi = np.pi


def band(x, low, high):
    coeff = signal.butter(2, [low, high], 'bandpass', fs=rate, output='sos')
    return signal.sosfilt(coeff, x, axis=0)


def synth(plan):
    c, seconds = plan['controls'], plan['seconds']
    count = c['count']
    first, full, power = c['hold'], c['full'], c['growth']
    rng = np.random.default_rng(1224)
    n = round(seconds * rate)
    t = np.arange(n) / rate
    u = t / seconds

    def put(buf, at, wave, gain, pan=0):
        j = round(at * rate)
        if j >= n:
            return
        x = wave[:n-j]
        a = (pan+1)*pi/4
        buf[j:j+len(x)] += x[:, None] * (gain * np.array([np.cos(a), np.sin(a)]))

    # The short version has a single reveal and no blackout beats.
    # Event times are the inverse of the same curve used by scene.mjs.
    on = first + (full-first)*(np.arange(count)/max(count-1, 1))**(1/power)
    on[0] = 0
    level = np.searchsorted(on, u, side='right') / count
    near = np.interp(u, [0, first, .23, .34, .405], [1, 1, .33, .06, 0])
    freq = np.fft.rfftfreq(n, 1/rate)

    def bed(spec, seed):
        x = np.random.default_rng(seed).standard_normal((n, 2))
        y = np.fft.irfft(np.fft.rfft(x, axis=0) * spec[:, None], n=n, axis=0)
        return y / np.std(y)

    air = bed((freq > 32)*(freq < 2500)/np.maximum(freq, 32)**1.1, 3)
    glow = bed(np.exp(-(np.log(np.maximum(freq, 1)/2600)/.55)**2), 7)
    hum = np.zeros_like(air)
    for freq0, amplitude in [(50, .8), (100, 1.), (150, .35), (200, .42), (300, .2), (400, .13)]:
        for channel in range(2):
            for d in (-1, 0, 2):
                hz = freq0 + d*(channel+1)*.2
                hum[:, channel] += amplitude/3*np.sin(2*pi*hz*t + rng.uniform(0, 2*pi))
    dry = air * (.017 + .021*(1-near))[:, None]
    dry += hum * (.004*near + .035*level**.8)[:, None] + glow*(.007*level**1.6)[:, None]

    # The visible paws in heroRoom() follow original 24-fps stroke tracks even
    # in 30-fps output. Their amplitudes vanish before the room proxy takes over.
    keys = np.zeros_like(air)
    hands = [[2, 9.5, 17, 24.5, 33, 40.5, 48, 55.5, 84, 91, 99, 106, 113.5],
             [6, 13.5, 21, 29, 36.5, 44.5, 52, 80, 87.5, 95, 102.5, 110, 116.5]]
    for side, taps in enumerate(hands):
        for strike in taps:
            at = strike / 24
            if at >= seconds*.405:
                break
            x = np.arange(round(.065*rate))/rate
            clack = .35*np.sin(2*pi*rng.uniform(900, 1500)*x) + .50*rng.standard_normal(len(x))
            clack *= np.exp(-x*rng.uniform(140, 220))
            clack += .55*np.exp(-x*90)*np.sin(2*pi*rng.uniform(170, 230)*x)
            put(keys, at, clack, rng.uniform(.36, .48), -.26 + side*.25)
    keys = band(keys, 90, 5600)*near[:, None]

    # Retain the original distance-dependent transient and glass decay. Pan
    # models stereo spread, not the exact projected screen coordinate.
    switches = np.zeros_like(air)
    a = np.arange(round(.24*rate))/rate
    for i, q in enumerate(on[1:], 1):
        dist = i/count*.8 + rng.uniform(0, .2)
        gain = (1-.8*dist) * (.94 if i<60 else .54 if i<345 else .34)
        pan = np.clip(rng.normal(0, .18+.5*i/count), -1, 1)*.85
        click = .55*np.exp(-a*420)*rng.standard_normal(len(a))
        click += .8*np.exp(-a*110)*np.sin(2*pi*rng.uniform(240,420)*a*(1-.3*a))
        f = rng.uniform(1500,3900)*(1-.35*dist)
        ring = np.exp(-a*rng.uniform(15,27))*(1-np.exp(-a*900))
        ring *= .12*(np.sin(2*pi*f*a)+.5*np.sin(2*pi*f*2.76*a)*np.exp(-a*20))
        put(switches, q*seconds, click+ring, .23*gain*rng.uniform(.7,1.15), pan)

    v = np.clip((u-.31)/(full-.31), 0, 1)
    fall = np.clip((full+.027-u)/.027, 0, 1)**2
    noise = rng.standard_normal((n, 2))
    swell = np.zeros_like(air)
    for low, high, p in [(90,240,1.6),(240,700,2.6),(700,2200,4.2),(2200,7000,6.5)]:
        swell += .131*band(noise, low, high)*(v**p*fall)[:, None]
    swell += (.095*np.sin(2*pi*np.cumsum(32+26*v**1.5)/rate)*v**2.4*fall)[:, None]
    hit = np.zeros_like(air)
    a = np.arange(round(1.6*rate))/rate
    boom = np.sin(2*pi*np.cumsum(34+(95-34)*np.exp(-a*26))/rate)*np.exp(-a*2.6)
    boom = np.tanh(boom*1.6)/np.tanh(1.6)
    boom += band(rng.standard_normal(len(a)),80,1100)*np.exp(-a*32)*.86
    put(hit, full*seconds, boom, .28 if count>1 else .12)

    def reflections(x, length, decay, lo, hi, delay):
        a = np.arange(round(length*rate))/rate
        ir = rng.standard_normal((len(a),2)) * (np.exp(-a*decay)*(1-np.exp(-a*60)))[:, None]
        ir = band(ir,lo,hi)
        ir = np.pad(ir/np.linalg.norm(ir,axis=0), ((round(delay*rate),0),(0,0)))
        return signal.oaconvolve(x,ir,axes=0)[:n]

    room = reflections(keys,.35,16,200,6000,.004)
    city = reflections(switches*.45+swell*.24+hit*.26,2.8,2,120,4200,.03)
    stereo = dry + keys + .48*room + switches + swell + hit + city
    stereo *= (np.clip(t/.051,0,1)*np.clip((seconds-t)/.33,0,1))[:,None]
    return band(stereo,31,18500)


def master(x, out):
    y = signal.resample_poly(x,4,1,axis=0)
    gain = .13/np.std(x)
    for _ in range(6):
        fine = .655*np.tanh(y*gain/.655)
        pcm = np.rint(32767*signal.resample_poly(fine,1,4,axis=0)).astype('<i2')
        cmd = ['ffmpeg','-hide_banner','-f','s16le','-ar',str(rate),'-ac','2',
               '-i','pipe:0','-af','ebur128=peak=true','-f','null','-']
        report = subprocess.run(cmd,input=pcm.tobytes(),stderr=subprocess.PIPE,check=True).stderr.decode().split('Summary:')[-1]
        lufs = float(re.search(r'I:\s+([-\d.]+) LUFS',report)[1])
        peak = float(re.search(r'Peak:\s+([-\d.]+) dBFS',report)[1])
        if abs(lufs+16) <= .16:
            break
        gain *= 10**((-16-lufs)/20)
    if abs(lufs+16)>.7 or peak> -2.5:
        raise ValueError(report)
    print(f'{out} • {len(pcm)/rate:.3f} s • {lufs} LUFS • {peak} dBTP')
    with out.open('xb') as stream:
        wavfile.write(stream,rate,pcm)


if __name__=='__main__':
    master(synth(json.loads(Path(sys.argv[1]).read_text())),Path(sys.argv[2]))

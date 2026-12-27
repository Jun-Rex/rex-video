"""Seeded, sample-free mechanical Foley. All cues refer to a 9 second timeline.
Run: python3 foley.py track.wav wing 9
Requires numpy and scipy. No synthesizer presets, music or external samples.
"""
import argparse
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

RATE = 48000
FLAPS = (6.42, 7.08, 7.68, 8.18, 8.58)


def band(x, low, high):
    sos = signal.butter(2, [low, high], btype="bandpass", fs=RATE, output="sos")
    return signal.sosfilt(sos, x)


def synth(ending, duration=9.0):
    rng = np.random.default_rng(2082)
    s = duration / 9
    master = np.zeros((round(RATE * duration), 2))
    rand = rng.uniform

    def clock(length):
        # Time positions scale, but the resonances and filter frequencies stay fixed.
        return np.arange(round(length * RATE * s)) / (RATE * s)

    def noise(t, low, high):
        x = band(rng.standard_normal(len(t)), low, high)
        return x / (np.std(x) + 1e-9)

    def put(start, x, pan=0.0):
        i = round(start * s * RATE)
        j = min(len(master), i + len(x))
        if j <= i:
            return
        # Equal-power pan and a fractional millisecond of interaural travel.
        az = (1 + pan) * (np.pi / 4)
        for ch, gain in enumerate((np.cos(az), np.sin(az))):
            wave = gain * x
            if np.isscalar(pan):
                d = round(0.00045 * RATE * max(0., pan * (1 - 2 * ch)))
                if d:
                    wave = np.pad(wave, (d, 0))
            master[i:j, ch] += wave[:j-i]

    def impact(at, weight, size=1):
        t = clock(.62 * size)
        u = t / size
        # Short pressure pulse, downward bending membrane and the case rattling.
        phase = 2*np.pi*s*size*(48*u + 2.1*(1-np.exp(-84*u)))
        x = .64*np.sin(phase)*np.exp(-10*u)
        x += .46*noise(t, 60, 340)*np.exp(-18*u)
        x += .36*noise(t, 640, 7800)*np.exp(-200*u)
        put(at, weight*x*(1-np.exp(-3800*u)))

    def metal(at, volume, pan, size):
        # Inharmonic plate modes excited by a hard strike. Each part differs.
        t = clock(.16*size)
        u = t/size
        x = noise(t, 1050, 12000) * np.exp(-520*u) * .82
        base = rand(620, 1310) / size
        for ratio, damping, amp in ((1, 38, .48), (2.42, 54, .31), (4.79, 96, .21)):
            f = base * ratio * rand(.97, 1.03)
            if f < 15500:
                x += amp*np.sin(2*np.pi*s*f*t)*np.exp(-damping*u)
        put(at, volume*x*(1-np.exp(-8000*u)), pan)

    def gust(at, before, after, amp, low, high, pan=0, sweep=0):
        t = clock(before+after)-before
        w = t / np.where(t < 0, before, after)
        env = np.exp(-5*w*w)*np.clip((1-abs(w)) * 10, 0, 1)
        # The leading edge is brighter as the object approaches the listener.
        a = (1-np.tanh(w*6))*.5
        x = noise(t, low, high)*(.8 - .5*a) + noise(t, 2*low, 1.72*high)*.78*a
        put(at-before, amp*x*env, pan+sweep*np.tanh(w*6))

    # Air in the enclosure. An accelerating electrical build, then a quick vacuum.
    t = clock(9)
    for side in (-.75, .75):
        put(0, .013*noise(t, 98, 520) + .003*noise(t, 1350, 6180), side)
    gust(.94, .94, .057, .23, 46, 209)
    gust(.95, .47, .035, .074, 540, 2650, -.08, .47)
    metal(.19, .11, -.26, 1.7)
    metal(.219, .066, -.23, 1.28)

    # Latches fail, case opens, the smaller loose parts drift past.
    impact(1., 1.04, 1.35)
    metal(1.004, .46, .14, 2.35)
    gust(1.09, .09, .72, .25, 110, 1450, .0, .64)
    for i in range(104):
        u = (i/104)**2
        metal(1.009+1.32*u, rand(.038,.14)*(1-.55*u), rand(-.96,.96), rand(.62,1.72))
    for at, direction in ((1.42, 1), (1.93, -1), (2.33, 1)):
        gust(at, .205, .32, .076, 560, 3840, sweep=.89*direction)

    # Camera threads a gap. Deliberately leave space after the largest pass.
    gust(3.37, 1.07, .38, .31, 58, 430)
    for at, depth, side in ((2.56, .65, -1), (2.88, .81, 1), (3.11, .55, -1),
                            (3.24, .72, 1), (3.36, 1., -1), (3.49, .69, 1)):
        gust(at, .22*depth, .17*depth, .22*depth, 270, 2400, sweep=.97*side)
        metal(at+.02, .13*depth, side*.72, rand(.65,1.8))

    # Increasing density as the pieces lock together, followed by a clean stop.
    for i in range(111):
        u = 1 - (1-i/111)**1.67
        metal(3.76+1.69*u, rand(.04,.15), rand(-.97,.97)*(1-.73*u), rand(.75,2.35))
    for at in (3.81, 4.16, 4.47, 4.73, 4.95, 5.12, 5.25, 5.35, 5.42):
        impact(at, .28, .48)
    gust(5.44, .86, .052, .20, 81, 680)
    impact(5.55, 1., .94)
    metal(5.551, .68, -.2, 2.8)
    metal(5.583, .39, .27, 1.4)
    metal(5.625, .15, .29, 1.18)

    if ending == "wing":
        for i, at in enumerate(FLAPS):
            gain = (.90, 1., .85, .61, .39)[i]
            gust(at, .165, .28, gain*.28, 82, 612)
            for side in (-1, 1):
                gust(at+.013*side, .086, .24, gain*.13, 890, 5640, .50*side, .46*side)
                metal(at-.035+.008*side, gain*.19, .42*side, 1.36)
                gust(at+.19, .07, .124, gain*.063, 500, 3140, .42*side, -.37*side)
        gust(7.78, 1.58, 1.22, .115, 61, 282, sweep=.36)
    elif ending == "launch":
        impact(6.18, .82, 1.5)
        for side in (-.64, .64):
            gust(7.11, 1., 1.89, .31, 35, 237, side)
            gust(7.32, 1.16, 1.68, .15, 375, 2910, side)
        for at in rand(6.22, 7.72, 25):
            impact(at, rand(.035,.125), .48)
    elif ending == "orbit":
        gust(7.42, 1.35, 1.58, .26, 41, 204, sweep=.48)
        for at, side in ((6.55, -1), (7.28, 1), (8.31, -1)):
            gust(at, .47, .74, .123, 260, 1680, sweep=.94*side)
            metal(at+.06, .124, side*.61, 2.38)
    elif ending == "dock":
        gust(6.88, .76, .48, .14, 144, 1020, sweep=-.41)
        impact(7.03, .72, .74)
        for at, side in ((7.032, -.68), (7.089, .62), (7.32, .25)):
            metal(at, .27, side, 1.84)
        gust(7.73, .43, .91, .062, 120, 580)

    # Short, dark diffuse reflections. Leave dynamics intact between set pieces.
    for i in (0, 1):
        r = clock(.71)
        impulse = noise(r, 185, 4200)*np.exp(-9*r)*(r > .023)
        impulse *= .18 / np.linalg.norm(impulse)
        master[:, i] += signal.oaconvolve(master[:, i], impulse)[:len(master)]
    master = signal.sosfilt(signal.butter(2, 29, 'highpass', fs=RATE, output='sos'), master, axis=0)
    master = np.tanh(1.66*master)
    master *= (np.clip(t/.054, 0, 1)*np.clip((9-t)/.32, 0, 1))[:, None]
    peak = np.max(np.abs(signal.resample_poly(master, 4, 1, axis=0)))
    return np.rint(master * (32767*10**(-3.1/20)/peak)).astype(np.int16)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("ending", choices=("wing", "launch", "orbit", "dock"))
    parser.add_argument("duration", type=float, nargs="?", default=9.)
    args = parser.parse_args()
    if not 1 <= args.duration <= 60:
        parser.error("duration must be between 1 and 60 seconds")
    wavfile.write(args.output, RATE, synth(args.ending, args.duration))

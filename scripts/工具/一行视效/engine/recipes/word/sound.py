"""Non-musical foley for the word camera. python3 -B sound.py plan.json output.wav

Adapted modal switches and pass-bys from Jun-Rex/rex-vfx at b9b2e0f,
skills/dive-into-a-word/source/sound.py, MIT © 2026 Rex.
License text in ../../vendor/rex-vfx/LICENSE. No samples or model needed.
"""
import json
from pathlib import Path
import re
import subprocess
import sys

import numpy as np
from scipy import ndimage, signal
from scipy.io import wavfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'sound'))
from field import Field, bp, pi, smooth, sr, t


def contact(s, at, pan, gain, on):
    """Resonating cap, spring and a second stop. '1' seats an extra mass."""
    x = t(.105)
    scale = (1 if on else 1.49) * s.u(.965, 1.04)
    modes = [(186, .023, 1 if on else .22), (433, .013, .7), (1080, .007, .8),
             (2572, .004, .55), (3814, .003, .35)]
    y = sum(a * np.sin(2*pi*f*scale*x + s.u(-pi, pi)) * np.exp(-x/d)
            for f, d, a in modes)
    y /= np.max(np.abs(y))
    edge = s.noise(x, 1350, 5950) * np.exp(-x/.0021)
    env = smooth(0, .00042, x) * smooth(.105, .082, x)
    hit = y + .29*edge
    s.add(at, gain*hit*env, pan)
    s.add(at + s.u(.010, .015), .37*gain*(hit + .26*edge)*env, .91*pan)


def flyby(s, at, width, side, gain):
    """Apparent pitch drops as a copper rib recedes into the outer channel."""
    x = t(11*width) - 5*width
    speed = x / np.hypot(x, width)
    phase = 2*pi*np.cumsum(s.u(195, 311)*(1 - .31*speed))/sr
    tone = np.sin(phase) + .46*np.sin(2.09*phase) + .24*np.sin(4.28*phase)
    near = 1/(1 + (x/width)**2)
    y = .56*tone + .49*s.noise(x, 214, 808)
    y += .27*s.noise(x, 1540, 4710)*near
    s.add(at - 5*width, gain*y*near*np.hanning(len(x)), side*(.54 + .44*speed))


def pressure(s, at, gain, tail):
    """Low pressure change, with chassis resonance audible on small speakers."""
    x = t(5*tail)
    ph = 2*pi*(52*x + 3.45*(1 - np.exp(-28*x)))
    y = np.sin(ph) + .41*np.sin(2.11*ph) + .22*np.sin(3.06*ph)
    y += .65*s.noise(x, 98, 417)*np.exp(-x*18)
    s.add(at, gain*y*smooth(0, .003, x)*np.exp(-x/tail)*smooth(5*tail, 4*tail, x))


def scene(plan):
    length = float(plan['seconds'])
    controls = plan['controls']
    cues = controls['cues']
    pixel, dive, copper, gate, hold = (
        length*cues[key] for key in ('pixel', 'dive', 'copper', 'gate', 'hold'))
    locks = [length*q for q in cues['locks']]
    groups = controls['groups']
    if not (5 <= length <= 12 and 0 < pixel < dive < copper < gate < hold < length
            and gate < locks[0] and locks[-1] < hold and locks == sorted(set(locks))
            and len(locks) == len(groups) and all(re.fullmatch('[01]{8}', g) for g in groups)):
        raise ValueError('Expected 5–12 s, ordered camera cues and a lock per 8-bit group')
    s = Field(675)
    x = t(length)
    s.stereo = np.zeros((len(x), 2))

    # Keep the physical space continuous under the cuts. A short relay on power-up.
    for side in (-.78, .78):
        air = .012*s.noise(x, 73, 255) + .003*s.noise(x, 520, 1630)
        s.add(0, air*(1 + .47*smooth(dive, copper, x))*smooth(length, hold, x), side)
    contact(s, .047, -.11, .28, True)
    pressure(s, .051, .13, .23)
    s.puff(.06, .068, .58, .038, 232, 1420, -.05, .31)
    # The panel's small electrical buzz stretches into the focusing motor.
    z = t(dive)
    focus = smooth(.23*pixel, pixel, z)
    v = np.sin(2*pi*np.cumsum(96 + 111*focus + 5*s.noise(z, 12, 32))/sr)
    hum = .022*np.tanh(2.2*v) + .015*s.noise(z, 370, 537)*focus
    s.add(0, hum*smooth(.06, .17, z)*smooth(pixel+.06, pixel-.014, z))
    s.puff(.14*pixel, .79*pixel, .15*pixel, .076, 58, 349, 0, -.38)
    s.puff(.52*pixel, .46*pixel, .055*pixel, .044, 570, 2160, .03, .58)

    # Focus arrest. Three independent glass contacts and intermittent LED hiss.
    pressure(s, pixel, .142, .086)
    for i, side in enumerate((-.66, 0, .66)):
        at = pixel + i*.108*(dive-pixel)
        z = t(.29)
        y = sum(a*np.sin(2*pi*f*z*s.u(.95, 1.05))*np.exp(-k*z)
                for f, a, k in [(1134, .44, 20), (2676, .8, 27), (5390, .3, 64)])
        y += s.noise(z, 3000, 6570)*np.exp(-246*z)
        s.add(at, .059*y*smooth(0, .00055, z), side)
        z = t(dive-pixel)
        flicker = np.maximum(s.noise(z, 8, 26), 0)
        s.add(pixel, .010*s.noise(z, 2210, 6400)*flicker*np.sin(pi*z/(dive-pixel)), side)

    # A narrow intake into the lens, then a broad crack as the plane is crossed.
    s.puff(pixel, dive-pixel, .043, .074, 122, 643, .05, -.15)
    s.puff((pixel+dive)/2, .49*(dive-pixel), .051, .052, 1440, 3620, -.14, .25)
    pressure(s, dive, .305, .18)
    for side in (-.86, .86):
        s.puff(dive, .023, .34, .052, 390, 2800, .65*side, .25*side)
    for _ in range(26):
        age = s.u(0, 1)**2
        z = t(.052)
        f = s.u(1630, 7500)
        spark = s.noise(z, f, f+480)*smooth(0, .0004, z)*np.exp(-131*z)
        s.add(dive + .29*age, .056*(1-age)*spark, s.u(-.91, .91))

    # A single current rush carries us under ten ribs. Spread the passes out
    # at the far end of the board to follow the braking camera.
    s.puff(dive, copper-dive, gate-copper, .091, 62, 238, 0, -.26)
    s.puff(dive+.04, copper-dive, gate-copper, .037, 338, 1520, .02, .51)
    z = t(gate-dive)
    u = z/(gate-dive)
    ph = 2*pi*np.cumsum(110 + 251*np.sin(pi*u)**1.8 + 7*s.noise(z, 12, 18))/sr
    wire = np.tanh(1.8*np.sin(ph)) + .28*np.sin(3.32*ph)
    s.add(dive, .037*wire*np.sin(pi*u)**.7, .39*np.sin(2*pi*u))
    for i in range(10):
        q = i/10
        at = copper+(gate-copper)*(.73*q+.27*q*q)
        flyby(s, at, (.019+.015*q)*length/9, (-1)**i*s.u(.74, .97), s.u(.088, .12))

    # The socket catches. Each row has a hard mechanical latch at the on-screen
    # marker, then 8 distinct left-to-right switch events before the next row.
    s.puff(copper, .955*(gate-copper), .065, .065, 70, 377, .06, .13)
    pressure(s, gate, .29, .155)
    contact(s, gate, -.08, .35, True)
    s.puff(gate, .018, .27, .073, 210, 891, 0, .56)
    for at, end, bits in zip(locks, locks[1:]+[hold], groups):
        pressure(s, at, .184, .071)
        contact(s, at, 0, .46, True)
        gap = end-at
        for i, bit in enumerate(bits):
            on = bit == '1'
            contact(s, at + gap*(.104+.09*i), (i-3.5)*.19, .34 if on else .17, on)

    # The latches stay closed. Air drains through the housing at the reveal.
    rest = length-hold
    pressure(s, hold, .162, .17)
    for side in (-.68, .68):
        s.puff(hold, rest*.081, rest*.73, .044, 177, 810, .76*side, .18*side)
    # The inside cavity has longer, darker reflections than the glass panel.
    send = s.stereo * (.44 + .56*smooth(dive-.13, dive+.08, x))[:, None]
    for ch in (0, 1):
        z = t(.94)
        ir = s.noise(z, 181, 3680)*smooth(.012, .025, z)*np.exp(-7*z)
        ir *= .165/np.linalg.norm(ir)
        raw = send[:, ch] + .23*send[:, 1-ch]
        s.stereo[:, ch] += signal.oaconvolve(raw, ir)[:len(x)]
    return bp(s.stereo.T, 31, 17200).T * (smooth(0, .023, x)*smooth(length, length-.19, x))[:, None]


def master(mix):
    """Offline stereo-linked look-ahead limiter. Measure delivered PCM, no retiming."""
    peak = np.zeros(len(mix))
    for channel in mix.T:
        high = signal.resample_poly(channel, 4, 1)
        peak = np.maximum(peak, np.abs(high).reshape(-1, 4).max(axis=1))
    # The peak must be included in the entire smoothing window.
    envelope = ndimage.maximum_filter1d(peak, round(sr*.016))
    gain = .112/np.std(mix)
    for _ in range(5):
        limit = np.minimum(gain, .598 / np.maximum(envelope, 1e-8))
        curve = ndimage.uniform_filter1d(limit, round(sr*.012))
        pcm = np.rint(32767*mix*curve[:, None]).astype('<i2')
        stats = subprocess.run(
            ['ffmpeg', '-hide_banner', '-f', 's16le', '-ar', str(sr), '-ac', '2',
             '-i', 'pipe:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
            input=pcm.tobytes(), stderr=subprocess.PIPE, check=True
        ).stderr.decode().split('Summary:')[-1]
        lufs = float(re.search(r'I:\s+([-\d.]+) LUFS', stats)[1])
        tp = float(re.search(r'Peak:\s+([-\d.]+) dBFS', stats)[1])
        if abs(lufs+16) <= .2 and tp <= -2.5:
            print(json.dumps(dict(frames=len(pcm), rate=sr, LUFS=lufs, dBTP=tp)))
            return pcm
        gain *= 10**((-16-lufs)/20)
    raise RuntimeError(f'Audio QC failed: {lufs} LUFS, {tp} dBTP')


if __name__ == '__main__':
    plan = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    wavfile.write(sys.argv[2], sr, master(scene(plan)))

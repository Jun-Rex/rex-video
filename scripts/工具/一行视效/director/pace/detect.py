"""Optional, local PCM16 room-tone filter for speech_cuts' existing quiet gaps."""
import sys
from array import array
from math import sqrt
from statistics import median

try:
    from math import sumprod
except ImportError:  # Python 3.11
    def sumprod(a, b):
        return sum(x*y for x, y in zip(a, b))


VERSION = '1.4'


def _read(pcm, a, b):
    if not 0 <= a < b <= pcm.getnframes():
        raise ValueError('气口采样越界')
    pcm.setpos(a)
    samples = array('h', pcm.readframes(b - a))
    if sys.byteorder != 'little':
        samples.byteswap()
    if len(samples) != (b - a) * pcm.getnchannels():
        raise ValueError('气口 PCM 截断')
    return samples


def _windows(channel, rate, hz=50):
    # Port of auto-editor readChunk (Unlicense, SOURCES.json), scalar channel.
    # Carry the rounding remainder in integer units of 1/hz sample. Fold a
    # short final tail into its predecessor so even the last spike counts.
    pos, remainder = 0, hz // 2
    while pos < len(channel):
        n, remainder = divmod(rate + remainder, hz)
        end = pos + n
        if len(channel) - end < rate // (2 * hz):
            end = len(channel)
        block = channel[pos:end]
        peak = max(max(block), -min(block))
        yield peak, sqrt(sumprod(block, block) / len(block))
        pos = end


def _low_band_surge(channel, rate):
    # Weak vowels buried in broadband hiss may barely affect wideband RMS.
    # Integrate 0.5 ms blocks and compare their energy across 100 ms spans.
    n = round(rate / 2000)
    slow = [sum(channel[i:i+n]) for i in range(0, len(channel) - n + 1, n)]
    levels = sorted(rms for _, rms in _windows(slow, round(rate / n), hz=10))
    return max(levels) > 1.30 * levels[len(levels) // 5]


def _correlation_shift(channel, rate):
    # A soft syllable can raise short-lag covariance even when
    # broadband level remains stable. Compare short sections to the gap itself.
    size = round(.08 * rate)
    samples = list(channel)
    power = sumprod(samples, samples) * size / len(samples)
    for lag in sorted({max(1, round(rate * d)) for d in (.0000625, .000125, .00025)}):
        correlations = []
        for start in range(0, len(samples) - size + 1, size // 2):
            x = samples[start:start+size]
            correlations.append(sumprod(x[lag:], x[:-lag]) / power)
        middle = median(correlations)
        dev = [abs(v - middle) for v in correlations]
        # Median absolute deviation in Gaussian sigma units, with a white-noise floor.
        if max(dev) > 4 * max(1 / sqrt(size), 1.4826 * median(dev)):
            return True
    return False


def _has_tone(channel, rate):
    # A low but steady vowel or hum can have the same RMS as room noise.
    # Probe short lags in 60 ms slices. Any tonal patch vetoes the gap.
    stride = max(1, rate // 8000)
    x = list(channel[::stride])
    size = round(.06 * rate / stride)
    for end in range(size, len(x) + size, size):
        frame = x[max(0, min(end, len(x)) - size):end]
        power = sumprod(frame, frame)
        if power and any(abs(sumprod(frame[lag:], frame[:-lag])) > power * .32
                         for lag in (2, 3, 4, 5, 8, 13, 21, 34, 55)):
            return True
    return False


def _profile(pcm, a, b):
    """Conservative envelope checks run both at discovery and before copying."""
    sr, channels = pcm.getframerate(), pcm.getnchannels()
    if pcm.getsampwidth() != 2 or channels not in (1, 2) or sr < 8000:
        raise ValueError('只接受 8 kHz 以上单、双声道 PCM16')
    if b - a < .6 * sr:
        return None
    guard = round(.05 * sr)
    values = _read(pcm, a - guard, b + guard)
    peak, loudest = 0, 0
    for k in range(channels):
        channel = values[k::channels]
        peaks, levels = zip(*_windows(channel, sr))
        top = max(peaks)
        if not top:
            continue
        floor = sorted(levels)[len(levels) // 5]
        if (floor < 1 or floor > 28 or top > min(184, floor * 6)
                or max(levels) > floor * 1.45 or min(levels) < floor * .65
                or abs(sum(channel)) > len(channel) * floor * .15
                or _has_tone(channel, sr) or _low_band_surge(channel, sr)
                or _correlation_shift(channel, sr)):
            return None
        peak, loudest = max(peak, top), max(loudest, max(levels))
    if not peak:
        return None
    # Only remove unmodified noise between near-zero crossings. Do not
    # crossfade or even touch a single retained sample.
    jump = max(abs(values[(guard - 1)*channels + k] - values[(guard + b-a)*channels + k])
               for k in range(channels))
    if jump > max(6, loudest):
        return None
    return dict(peakPCM16=peak, maxRmsPCM16=round(loudest, 3), seamStepPCM16=jump)


def _crossing(pcm, edge, direction):
    """Move into the allowed region by at most 8 ms. Both channels must cross."""
    count, ch = round(.008 * pcm.getframerate()), pcm.getnchannels()
    start, end = sorted((edge, edge + direction * count))
    buf = _read(pcm, start - 1, end + 1)
    choices = []
    for pos in range(start, end + 1):
        j = (pos - start + 1)*ch
        if all(buf[j+k-ch] * buf[j+k] <= 0 for k in range(ch)):
            choices.append((max(map(abs, buf[j-ch:j+ch])), abs(pos-edge), pos))
    return min(choices)[-1] if choices else None


def _active(pcm, a, b, rms):
    sr, ch = pcm.getframerate(), pcm.getnchannels()
    block = _read(pcm, round(a * sr), round(b * sr))
    threshold = max(240, 12 * rms)
    return any(sum(level >= threshold for _, level in _windows(block[k::ch], sr)) >= 3
               for k in range(ch))


def screen(pcm, cues, events):
    """Enrich eligible nonzero suggestions only. All others retain their original status."""
    sr = pcm.getframerate()
    pairs = {(round(p[1], 9), round(q[0], 9)): (p, q) for p, q in zip(cues, cues[1:])}
    result = []
    for e in events:
        result.append(e)
        if (e['kind'] != 'pause' or e['action'] != 'suggest' or e['reason'] != 'quiet_gap'
                or not 0 < e.get('peakPCM16', 0) <= 184):
            continue
        pair = pairs.get((e['start'], e['end']))
        if pair is None:
            continue
        p, q = pair
        if any(x['kind'] in ('retake', 'correction') and x['start'] < q[1] and x['end'] > p[0]
               for x in events):
            continue
        lo, hi = e['cutSamples']
        if not p[1] + .20 <= lo / sr < hi / sr <= q[0] - .16:
            continue
        a, b = _crossing(pcm, lo, 1), _crossing(pcm, hi, -1)
        if a is None or b is None:
            continue
        stats = _profile(pcm, a, b)
        if not stats:
            continue
        if not (_active(pcm, max(p[0], p[1] - .8), p[1], stats['maxRmsPCM16'])
                and _active(pcm, q[0], min(q[1], q[0] + .8), stats['maxRmsPCM16'])):
            continue
        result[-1] = dict(e, cutSamples=[a, b], cut=[round(a/sr, 9), round(b/sr, 9)],
                          roomTone=stats)
    return result


def verify(pcm, removed, candidates):
    """Recheck selected cuts against freshly recomputed candidates. Count scalar samples."""
    sr = pcm.getframerate()
    allowed = {(round(c['start'] * sr), round(c['end'] * sr)): c for c in candidates}
    count = 0
    for a, b in removed:
        candidate = allowed.get((a, b))
        if candidate is None:
            raise ValueError('气口不在已复核的候选表')
        samples = _read(pcm, a, b)
        nonzero = len(samples) - samples.count(0)
        if 'roomTone' in candidate:
            stats = _profile(pcm, a, b)
            if not stats or stats != candidate['roomTone']:
                raise ValueError('底噪复核失败')
        elif nonzero:
            raise ValueError('拒绝裁去非零采样')
        count += nonzero
    return count

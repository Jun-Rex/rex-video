"""Optional, local Rex Video seam balancing. Never replace a master or modify its sources."""
from array import array
import hashlib
import json
import math
from pathlib import Path
import runpy
import time
from types import SimpleNamespace

# Keep a single implementation of the production meters and encoder for -IB and package use.
qc = SimpleNamespace(**runpy.run_path(str(Path(__file__).resolve().parents[1] / 'mixqc.py')))
RATE = qc.SR
VERSION = '1.2'


def _windows(x, at, ms):
    i = round(at * RATE) * 2
    n = round(ms * RATE / 1000) * 2
    return [qc.db(qc.rms(part)) for part in (x[i-n:i], x[i:i+n])]


def _proposal(x, edge, a, b, next_start):
    """Confirm a persistent difference, not a pause, single attack or caption split."""
    t = edge['at_s']
    result = dict(at_s=t)
    if a['id'] == b['id'] and abs(a['end'] - b['start']) < 1e-6:
        return dict(result, skip='continuous_source')
    if edge['click_risk']:
        return dict(result, skip='inspect_click')
    if edge['near_silence_transition']:
        return dict(result, skip='pause_or_attack')
    if not edge['level_risk']:
        return dict(result, skip='balanced')
    left, right = edge['rms_120ms_dbfs']
    if min(left, right) < -45 or max(left, right) < -30:
        return dict(result, skip='low_energy')
    # Allow space for both neighbours' envelopes and protect fades.
    room = min(t - a['timeline_start'] - a['overlap_frames']/a['fps'], next_start - t)
    if room < .64:
        return dict(result, skip='short_shot')
    wide = result['rms_320ms_dbfs'] = _windows(x, t, 320)
    sign = 1 if right > left else -1
    if (wide[1] - wide[0])*sign < 4:
        return dict(result, skip='brief_change')
    i = round(t*RATE)*2
    n = round(.04*RATE)*2
    pairs = [[qc.db(qc.rms(x[i-(j+1)*n:i-j*n])),
              qc.db(qc.rms(x[i+j*n:i+(j+1)*n]))] for j in range(3)]
    result['paired_40ms_dbfs'] = pairs
    if sum((r-l)*sign > 3 and min(l, r) > -50 for l, r in pairs) < 2:
        return dict(result, skip='isolated_attack')
    # Cap *both* sides, no noise-floor lift and no gain on an entire shot.
    correction = min(12, edge['jump_db'] - 4, abs(wide[1] - wide[0]) + 1)
    if edge['jump_db'] - correction > 8:
        return dict(result, skip='over_correction_budget')
    up = round(correction*.4, 2)
    down = round(up - correction, 2)
    return dict(result, left_db=up if sign > 0 else down,
                right_db=down if sign > 0 else up)


def _apply(x, plans):
    """Stereo-linked raised cosine ramps; unity at the splice and outside ±320 ms."""
    for plan in plans:
        i = round(plan['at_s']*RATE)
        attack, hold, radius = (round(ms*RATE/1000) for ms in (3, 120, 320))
        for j in range(radius):
            phase = min(1, j/attack, (radius-j)/(radius-hold))
            shape = .5 - .5*math.cos(math.pi*phase)
            for p, db in ((2*(i-j-1), plan['left_db']), (2*(i+j), plan['right_db'])):
                gain = 10**(db*shape/20)
                x[p] *= gain
                x[p+1] *= gain


def _short_gap(x, edge, a, b, stop):
    """A brief, rising bed after a sustained sound. Do not bridge attacks or long pauses."""
    if (edge.get('skip') != 'pause_or_attack' or a['speed'] != 1 or b['speed'] != 1
            or a['id'] == b['id'] or a['end']-a['start'] < .64
            or stop-edge['at_s'] < .64):
        return False
    pos, n = round(edge['at_s']*RATE)*2, RATE//25*2
    levels = [qc.db(qc.rms(x[pos+j*n:pos+(j+1)*n])) for j in range(10)]
    if max(levels[:3]) > -55 or min(levels[4:]) < -50 or levels[-1] < -38:
        return False
    # The new sound is already rising gently. Never cover an incoming hit.
    return all(-3 <= b-a <= 9 for a,b in zip(levels[4:],levels[5:])) and max(levels[3:6]) < -30


def _extend_foley(x, edge, shot, path):
    """Opt-in L cut. Use the next contiguous 220 ms of the actual outgoing take."""
    if not path or path.suffix.lower() not in ('.mp4', '.mov') or not path.is_file():
        return 'missing_source'
    info = qc.probe(path)
    if (info['audio_streams'] != 1 or int(info['audio']['channels']) != 2
            or int(info['audio']['sample_rate']) != RATE or abs(info['audio_start_ms']) > 1
            or shot['end'] + .22 > info['duration_s']):
        return 'no_handle'
    raw = qc.run(qc.FF + ['-v','error','-protocol_whitelist','file',
                         '-ss',format(shot['end']-.24,'.9f'),'-t','0.46',
                         '-i',str(qc.local(path)),'-map','0:a:0',*qc.PCM,'pipe:1']).stdout
    clip = array('f', raw)
    ms = RATE//1000
    pos, pivot, tail = round(edge['at_s']*RATE)*2, 240*ms*2, 220*ms*2
    if len(clip) != pivot+tail:
        return 'incomplete_handle'
    # Check identity to the sample before undoing Rex Video's 12 ms end fade.
    if clip[:pivot-40*ms] != x[pos-pivot:pos-40*ms]:
        return 'source_mismatch'
    blocks = [qc.db(qc.rms(clip[k:k+40*ms])) for k in range(0,len(clip),40*ms)]
    if max(blocks)-min(blocks) > 9 or min(blocks) < -36:
        return 'unstable_bed'
    # Cross to un-faded source before the splice, then add its natural release.
    for j in range(-24*ms, 220*ms):
        if j < 0:
            gain = .5-.5*math.cos(math.pi*min(1,(j+24*ms)/(12*ms)))
        else:
            gain = .5+.5*math.cos(math.pi*j/(220*ms))
        for channel in (0,1):
            p = 2*j+channel
            if j < 0:
                x[pos+p] *= 1-gain
            x[pos+p] += gain*clip[pivot+p]
    edge.pop('skip')
    edge.update(mode='foley_tail', source_id=shot['id'], from_s=shot['end'],
                to_s=round(shot['end']+.22,7), matched_ms=220, cosine_release_ms=220,
                bed_range_db=round(max(blocks)-min(blocks),2))
    return None


def _agreement(ref, other, edits=()):
    """Stereo, zero-lag checks. Do not let a stale premaster replace the finished audio."""
    if len(ref) != len(other):
        return dict(ok=False, reason='length')
    n = RATE//10*2
    count, dot_min, lo, hi = 0, 1., math.inf, -math.inf
    for i in range(0, len(ref), n):
        if any(abs(i/(2*RATE)+.05-e['at_s']) < .40 for e in edits):
            continue
        a, b = ref[i:i+n], other[i:i+n]
        aa, bb = math.sumprod(a, a), math.sumprod(b, b)
        if max(aa, bb) < len(a)*10**(-55/10):
            continue
        dot_min = min(dot_min, math.sumprod(a,b)/math.sqrt(max(1e-20, aa*bb)))
        delta = qc.db(math.sqrt(bb/len(a))) - qc.db(math.sqrt(aa/len(a)))
        lo, hi = min(lo, delta), max(hi, delta)
        count += 1
    if not count:
        return dict(ok=False, reason='no_active_reference')
    return dict(ok=dot_min >= .97 and hi-lo <= 1 and max(abs(lo),abs(hi)) <= (1 if edits else 6),
                active_blocks=count, min_cosine=round(dot_min, 5),
                gain_range_db=[round(lo, 2), round(hi, 2)])


def _picture_digest(movie):
    # Track packet data and timestamps without re-rendering or decoding the video.
    data = qc.run(['ffprobe', '-v', 'error', '-protocol_whitelist', 'file', '-select_streams',
                   'v:0', '-show_packets', '-show_data_hash', 'sha256', '-show_entries',
                   'stream=time_base,codec_name,width,height:packet=pts,dts,duration,size,data_hash',
                   '-of', 'json', str(movie)]).stdout
    info = json.loads(data)
    if not info['packets'] or any('data_hash' not in p for p in info['packets']):
        raise ValueError('missing video packet hash')
    return hashlib.sha256(data).hexdigest()


def _evaluate(r, out, report, foley_tail):
    movie = r/'film.mp4'
    info = qc.probe(movie)
    if not info['video']:
        raise ValueError('missing video track')
    if not info['audio']:
        return 'silent', ['no_audio_track']
    if info['audio_streams'] != 1 or int(info['audio']['channels']) > 2:
        return 'review', ['requires_one_stereo_track']
    x = qc.decode(movie, info)
    level = qc.meter(x)
    report['before'] = level
    if level['true_peak_dbtp'] is None or level['true_peak_dbtp'] < -75:
        return 'silent', ['silent_track']
    if int(info['audio']['channels']) != 2:
        return 'review', ['requires_one_stereo_track']
    if abs(info['audio_start_ms']) > 1 or abs(info['audio_end_delta_ms']) > 22:
        return 'review', ['av_stream_mismatch']
    if level['lufs'] is None:
        return 'review', ['unmeasurable_loudness']
    if not (r/'edit.json').is_file():
        return 'review', ['missing_edit']
    shots = qc.read_plan(r/'edit.json')
    if abs(shots[-1]['timeline_end'] - info['duration_s']) > .001:
        return 'review', ['timeline_mismatch']
    hard = [k for k in range(1, len(shots)) if not shots[k]['overlap_frames']]
    cuts = [shots[k]['timeline_start'] for k in hard]
    before = report['before'] = qc.inspect(x, cuts)
    edges = report['decisions'] = []
    for k, edge in zip(hard, before['cuts']):
        stop = shots[k+1]['timeline_start'] if k+1 < len(shots) else shots[k]['timeline_end']
        edges.append(_proposal(x, edge, shots[k-1], shots[k], stop))
    plans = [e for e in edges if 'skip' not in e]
    tails = []
    if foley_tail and (r/'sources.json').is_file():
        for k,edge in zip(hard, edges):
            stop = shots[k+1]['timeline_start'] if k+1 < len(shots) else shots[k]['timeline_end']
            if _short_gap(x, edge, shots[k-1], shots[k], stop):
                tails.append((edge, shots[k-1]))
    if not plans and not tails:
        return ('review', before['warnings']) if before['warnings'] else ('kept', ['no_action_needed'])
    if set(before['warnings']) - {'level_jump', 'review_pause_or_attack'}:
        return 'review', before['warnings']
    report['envelope'] = dict(shape='raised_cosine_db', attack_ms=3, hold_to_ms=120, radius_ms=320)
    report['audio_source'] = 'film.mp4'
    premaster = r/'mix.wav'
    y = None
    if premaster.is_file():
        p = qc.probe(premaster)
        if p['audio'] and int(p['audio']['channels']) == 2 and abs(p['duration_s']-info['duration_s']) < .001:
            wave = qc.decode(premaster, p)
            match = report['premaster_check'] = _agreement(x, wave)
            if match['ok']:
                y = wave
                report['audio_source'] = 'mix.wav'
    if y is None:
        y = x[:]
    _apply(y, plans)
    if tails:
        paths = qc.source_index(r/'sources.json')
        for edge, shot in tails:
            failure = ('no_verified_premaster' if report['audio_source'] != 'mix.wav' else
                       _extend_foley(y, edge, shot, paths.get(shot['id'])))
            if failure:
                edge['tail_skipped'] = failure
            else:
                plans.append(edge)
        if not plans:
            return 'review', before['warnings']
    report['master_attempts'], report['aac_attempts'] = [], []
    y, report['master_gain_db'] = qc.master(y, report['master_attempts'])
    target = out/'mixed.mp4'
    report['selected_aac'] = qc.encode_video(y, target, movie, report['aac_attempts'])
    report['output'] = target.name
    final = qc.probe(target)
    z = qc.decode(target, final)
    after = report['after'] = qc.inspect(z, cuts)
    report['video_digest'] = [_picture_digest(p) for p in (movie, target)]
    report['untouched_regions'] = _agreement(x, z, plans)
    alignment = report['alignment'] = qc.compare(x, z)
    reasons = list(after['warnings'])
    if report['video_digest'][0] != report['video_digest'][1]:
        reasons.append('video_changed')
    if not report['untouched_regions']['ok']:
        reasons.append('unexpected_change_outside_edits')
    if abs(final['audio_start_ms']) > 1 or abs(final['audio_end_delta_ms']) > 22:
        reasons.append('av_stream_mismatch')
    if alignment['state'] != 'matched' or abs(alignment['lag_ms']) > 1:
        reasons.append('alignment_unverified')
    if after['lufs'] is None or abs(after['lufs'] - before['lufs']) > .5:
        reasons.append('loudness_drift')
    for edge, first, last in zip(edges, before['cuts'], after['cuts']):
        if 'skip' not in edge and (last['jump_db'] > 8 or first['jump_db'] - last['jump_db'] < 2):
            reasons.append('insufficient_improvement')
        if 'skip' in edge and min(first['rms_120ms_dbfs']) > -50 and last['jump_db'] > first['jump_db'] + 1:
            reasons.append('other_cut_worsened')
    return ('review', sorted(set(reasons))) if reasons else ('recommended', ['verified_local_improvement'])


def run(result_dir, out_dir, *, foley_tail=False):
    """Inspect a Rex Video result or job root. Write only to a new directory, return JSON data."""
    started = time.monotonic()
    r, out = Path(result_dir).resolve(), Path(out_dir).resolve()
    if not (r/'film.mp4').is_file() and (r/'render/result').is_dir():
        r = r/'render/result'
    out.mkdir(parents=True, exist_ok=False)
    report = dict(version=VERSION, foley_tail=bool(foley_tail), mixqc_version=qc.VERSION, started=qc.now(), output=None,
                  before=None, after=None, recommended=False, meter='ffmpeg ebur128=peak=true')
    try:
        report['status'], report['reasons'] = _evaluate(r, out, report, foley_tail)
        report['recommended'] = report['status'] == 'recommended'
    except (ValueError, KeyError, TypeError, OSError, IndexError, ArithmeticError) as error:
        report.update(status='error', reasons=[str(error) if type(error) is ValueError else type(error).__name__])
    report.update(finished=qc.now(), elapsed_s=round(time.monotonic()-started, 4))
    qc.write_json(out/'report.json', report)
    return report

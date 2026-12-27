#!/usr/bin/env python3
"""Local Rex Video short-film audio QC. Python 3.12+, FFmpeg, ffprobe. Seconds, [start,end)."""
import argparse
import json
import math
import re
import statistics
import subprocess
import sys
import time
from array import array
from datetime import datetime
from fractions import Fraction
from pathlib import Path

VERSION = '3.1'
SR, CH = 48000, 2
PCM = ['-f', 'f32le', '-ar', str(SR), '-ac', '2']
FF = ['ffmpeg', '-hide_banner', '-nostdin', '-n', '-threads', '1',
      '-filter_threads', '1', '-filter_complex_threads', '1']
PEAK = -1.5


def now():
    return datetime.now().astimezone().isoformat(timespec='milliseconds')


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+'\n', 'utf-8')


def run(cmd, data=None):
    # subprocess measures input in bytes. An array of floats has a different len().
    if isinstance(data, array):
        data = memoryview(data).cast("B")
    p = subprocess.run(cmd, input=data, capture_output=True)
    if p.returncode:
        # No personal paths, tags or user content in diagnostics.
        raise ValueError(f'{cmd[0]} failed ({p.returncode})')
    return p


def local(path):
    p = Path(path).resolve()
    if not p.is_file():
        raise ValueError('input must be an existing local file')
    return p


def probe(path):
    cmd = ['ffprobe', '-v', 'error', '-protocol_whitelist', 'file', '-threads', '1',
           '-show_entries', 'stream=codec_type,start_time,duration,codec_name,channels,sample_rate,avg_frame_rate,r_frame_rate,time_base,start_pts,nb_frames:format=duration,start_time',
           '-of', 'json', str(local(path))]
    data = json.loads(run(cmd).stdout)
    tracks = data['streams']
    v = next((s for s in tracks if s['codec_type'] == 'video'), {})
    a = next((s for s in tracks if s['codec_type'] == 'audio'), {})
    dur = float((v or a).get('duration') or data['format'].get('duration', 0))
    if dur <= 0:
        raise ValueError('missing media duration')
    lead = float(a.get('start_time', 0)) - float(v.get('start_time', 0)) if a and v else 0
    end = lead + float(a.get('duration', dur)) - dur if a and v else 0
    delay = 0
    if v and 'start_pts' in v:
        tick = Fraction(v['time_base'])
        container = Fraction(data['format'].get('start_time','0'))
        delay = float((int(v['start_pts'])-round(container/tick))*tick)
    return dict(video=v, audio=a, duration_s=dur, video_delay_s=delay, audio_start_ms=round(lead*1000, 3),
                audio_end_delta_ms=round(end*1000, 3), audio_streams=sum(s['codec_type']=='audio' for s in tracks))


def silence(n):
    return array('f', [0.0]) * (2*n)


def fit(x, n, offset=0):
    # Positive offset delays audio, negative offset trims. All units are stereo frames.
    start = max(-offset, 0)
    pad = min(max(offset, 0), n)
    y = silence(pad) + x[2*start:2*(start+n-pad)]
    y.extend(silence(n-len(y)//2))
    return y


def decode(path, info, shift_ms=0):
    if not info['audio']:
        return silence(round(SR*info['duration_s']))
    raw = run(FF+['-v','error','-protocol_whitelist','file','-i',str(local(path)),
                  '-map','0:a:0', *PCM, 'pipe:1']).stdout
    n = round(SR*info['duration_s'])
    # Do not mistake AAC encoder padding for original audio.
    actual = round(SR*float(info['audio'].get('duration', n/SR)))
    x = array('f', raw[:actual*8])
    return fit(x, n, round((info['audio_start_ms']+shift_ms)*SR/1000))


def process(x, filt):
    return array('f', run(FF+['-v','error',*PCM,'-i','pipe:0','-af',filt,*PCM,'pipe:1'],x).stdout)


def meter(x):
    # Match Rex Video's production ebur128 meter, including gated short-clip behaviour.
    msg = run(FF+['-nostats',*PCM,'-i','pipe:0','-af','ebur128=peak=true:framelog=quiet',
                  '-f','null','-'], x).stderr.decode().split('Summary:')[-1]
    def value(label):
        text = re.search(r'\b'+label+r':\s+(\S+)',msg)
        if not text:
            raise ValueError('missing ebur128 measurement')
        val = float(text[1])
        return val if math.isfinite(val) else None
    peak = value('Peak')
    loudness = value('I')
    return dict(lufs=loudness if loudness is not None and loudness>-70 else None,
                true_peak_dbtp=peak,lra_lu=value('LRA'))


def db(amp):
    return round(20 * math.log10(max(1e-6,amp)), 2)


def rms(x):
    return math.sqrt(math.sumprod(x,x)/max(1,len(x)))


def boundary(x, t):
    i = round(t*SR)*2
    if not 2 <= i <= len(x)-2:
        raise ValueError('cut outside audio duration')
    step = max(abs(x[i+c]-x[i+c-2]) for c in (0,1))
    # Compare to local first differences outside the ±1 ms seam.
    window = x[max(0,i-48):i+48]
    local_peak = max(abs(a-b) for a,b in zip(window,window[2:]))
    spans = [x[max(0,i-1440):max(0,i-96)], x[i+96:i+1440]]
    d = [b-a for y in spans for a,b in zip(y, y[2:])]
    ratio = db(step/max(1e-6,rms(d)))
    left = db(rms(x[max(0,i-11520):i]))
    right = db(rms(x[i:i+11520]))
    return dict(at_s=round(t,7), step_dbfs=db(step), peak_step_1ms_dbfs=db(local_peak), step_over_local_db=ratio,
                rms_120ms_dbfs=[left,right], jump_db=round(abs(right-left),2),
                click_risk=db(step)>-38 and ratio>15,
                level_risk=abs(right-left)>8 and min(left,right)>-55,
                near_silence_transition=min(left,right)<=-55 and max(left,right)>-28)


def inspect(x, cuts):
    edges = [boundary(x,t) for t in cuts]
    result = meter(x)
    warnings = []
    if result['true_peak_dbtp'] is None or result['true_peak_dbtp'] < -75:
        warnings.append('silent')
    elif result['true_peak_dbtp'] > PEAK:
        warnings.append('true_peak')
    if result['lufs'] is None and 'silent' not in warnings:
        warnings.append('unmeasurable_loudness')
    if result['lufs'] is not None and not -17 <= result['lufs'] <= -15:
        warnings.append('loudness')
    if any(e['click_risk'] for e in edges):
        warnings.append('cut_click')
    if any(e['level_risk'] for e in edges):
        warnings.append('level_jump')
    if any(e['near_silence_transition'] for e in edges):
        warnings.append('review_pause_or_attack')
    return dict(**result, duration_s=round(len(x)/(2*SR),7), cuts=edges, warnings=warnings)


def read_plan(path, sources=None):
    """Match Rex Video compile_edit. When supplied, the assembled frame positions take priority."""
    plan = json.loads(local(path).read_text('utf-8-sig'))
    shots = []
    cursor = 0
    fps = plan.get('fps',24)
    if fps not in (24,30):
        raise ValueError('expected Rex Video 24 or 30 fps')
    items = plan.get('timeline',plan.get('shots',[]))
    target,assigned = Fraction(0),0
    pool = source_index(sources) if sources and 'timeline' not in plan else {}
    def adjacent(a,b):
        return (a['id']==b['id'] and float(a['end'])==float(b['start'])
                and float(a.get('speed',1))==float(b.get('speed',1))==1 and b.get('transition','cut')=='cut')
    for k,item in enumerate(items):
        a,b,speed = float(item['start']),float(item['end']),float(item.get('speed',1))
        style = item.get('transition','cut')
        if not (0 <= a < b and .7 <= speed <= 1.5 and style in ('cut','fade')):
            raise ValueError('invalid shot or transition')
        if 'timeline' not in plan:
            span = (Fraction(str(b))-Fraction(str(a)))*fps/Fraction(str(speed))
            needs_fade = (k and style=='fade') or (k+1<len(items) and items[k+1].get('transition')=='fade')
            minimum = 3 if needs_fade else 2
            if round(span)<minimum:
                raise ValueError('shot too short')
            target += span
            frames = max(minimum,math.floor(span),min(math.ceil(span),round(target)-assigned))
            if pool and ((k and adjacent(items[k-1],item)) or
                         (k+1<len(items) and adjacent(item,items[k+1]))):
                v = probe(pool[item['id']])['video']
                if v.get('avg_frame_rate')==v.get('r_frame_rate')==f'{fps}/1':
                    frames = max(minimum,math.ceil(Fraction(str(b))*fps)-math.ceil(Fraction(str(a))*fps))
            assigned += frames
            overlap = min(round(.25*fps),frames//3,shots[-1]['frames']//3) if style=='fade' and shots else 0
        else:
            frames = int(item['frames'])
            overlap = int(item['overlap_frames'])
            if cursor-overlap != item['from_frame'] or item['from_frame']+frames != item['to_frame']:
                raise ValueError('inconsistent Rex Video timeline')
        if frames < 2 or overlap<0 or overlap>min(cursor,frames) or (style=='fade' and shots and not overlap):
            raise ValueError('invalid frames or transition')
        cursor -= overlap
        stop = cursor+frames
        shots.append(dict(id=item['id'], start=a, end=b, speed=speed, transition=style,
                          frames=frames, overlap_frames=overlap, fps=fps,
                          timeline_start=cursor/fps, timeline_end=stop/fps))
        cursor = stop
    if not shots:
        raise ValueError('empty plan')
    return shots


def source_index(sources):
    catalog = json.loads(local(sources).read_text('utf-8-sig'))
    entries = catalog['clips'] if 'clips' in catalog else [c for pool in catalog['pools'] for c in pool['clips']]
    by_id = {c['id']:sources.resolve().parent/Path(c['path']).expanduser() for c in entries}
    if len(by_id) != len(entries):
        raise ValueError('duplicate source id')
    return by_id


def assemble(shots, sources):
    by_id = source_index(sources)
    # Rex Video treats contiguous normal-speed shots of the same take as one sound run.
    # Keep original picture cut positions for QC, but never add a pad at a caption split.
    runs = []
    for sh in shots:
        if (runs and not sh['overlap_frames'] and runs[-1]['id']==sh['id']
                and runs[-1]['end']==sh['start'] and runs[-1]['speed']==sh['speed']==1):
            runs[-1]['end'] = sh['end']
            runs[-1]['frames'] += sh['frames']
            runs[-1]['parts'].append(sh)
        else:
            runs.append(dict(sh,parts=[sh]))
    y = array('f')
    for sh in runs:
        path = by_id[sh['id']]
        meta = probe(path)
        if sh['end'] > meta['duration_s']+.001:
            raise ValueError('source out point beyond media')
        n = sh['frames']*(SR//sh['fps'])
        overlap = sh['overlap_frames']*(SR//sh['fps'])
        for segment in sh['parts']:
            segment['has_audio'] = bool(meta['audio'])
        if meta['audio']:
            if len(sh['parts'])>1:
                original = decode(path,meta)
                for segment in sh['parts'][1:]:
                    segment['uncut_source'] = boundary(original,segment['start'])
            filt = f'aresample={SR}:first_pts=0,aformat=channel_layouts=stereo'
            if sh['speed']!=1:
                filt += f",atempo={sh['speed']}"
            seek = sh['start'] + meta['video_delay_s']
            raw = run(FF+['-v','error','-protocol_whitelist','file','-ss',format(seek,'.9f'),
                          '-t',format(sh['end']-sh['start'],'.9f'),'-i',str(local(path)),
                          '-map','0:a:0','-af',filt,*PCM,'pipe:1']).stdout
            x = array('f',raw)
            sh['parts'][-1]['pad_or_trim_samples'] = n-len(x)//2
            x = fit(x,n)
        else:
            x = silence(n)
        # Equal power dissolve. A hard cut is retained for the before/after control.
        if overlap:
            for j in range(overlap):
                a = math.cos(math.pi*(j+1)/(2*overlap))
                b = math.sin(math.pi*j/(2*overlap))
                for c in (0,1):
                    i = 2*j+c
                    y[i-2*overlap] = y[i-2*overlap]*a+x[i]*b
        y.extend(x[2*overlap:])
    return y


def soften(x, cuts):
    edges = [0]+[round(t*SR) for t in cuts]+[len(x)//2]
    for k,i in enumerate(edges):
        for sign,limit in ((-1,i-edges[max(0,k-1)]),(1,edges[min(k+1,len(edges)-1)]-i)):
            n = min(round(SR*.004),limit//2)
            for j in range(n):
                p = 2*(i+j if sign==1 else i-1-j)
                g = .5-.5*math.cos(math.pi*j/n)
                x[p] *= g
                x[p+1] *= g


def balance(x,cuts):
    # Only the loud side, near a sustained jump. Keep adjacent seams independent.
    edges = [0]+[round(t*SR) for t in cuts]+[len(x)//2]
    gains = []
    for k,t in enumerate(cuts,1):
        m = boundary(x,t)
        i = edges[k]
        left,right = m['rms_120ms_dbfs']
        dl = db(rms(x[2*max(edges[k-1],i-15360):2*i]))
        dr = db(rms(x[2*i:2*min(i+15360,edges[k+1])]))
        g = 0
        if m['level_risk'] and (dl-dr)*(left-right)>0 and abs(dl-dr)>3:
            sign = -1 if left>right else 1
            space = abs(edges[k+sign]-i)//2
            hold = min(round(.12*SR),space//2)
            width = min(round(.36*SR),space)
            g = -min(24,m['jump_db']-4,abs(dl-dr)+1)
            for j in range(width):
                w = max(0,j-hold)/(width-hold)
                v = 10**(g*(.5+.5*math.cos(math.pi*w))/20)
                pos = 2*(i+j if sign==1 else i-1-j)
                x[pos] *= v
                x[pos+1] *= v
        gains.append(dict(at_s=round(t,7),gain_db=round(g,2),side='left' if left>right else 'right'))
    return gains


def master(x,attempts=None):
    """Re-measure limiter output. Keep the best bounded attempt, never feed AAC back."""
    level = meter(x)
    if level['true_peak_dbtp'] is None or level['lufs'] is None:
        return x,0
    gain = min(12,-16-level['lufs'])
    # Short transients lose their body behind a long release. Keep the normal
    # release on dense tracks, and measure all candidates from the same original.
    release = 12 if level['true_peak_dbtp']-level['lufs']>=17 else 50
    best = None
    for _ in range(3):
        if level['true_peak_dbtp']+gain > -2:
            filt = f'aresample=192000,volume={gain}dB,alimiter=limit=0.72:attack=2:release={release}:level=false:latency=1,aresample=48000'
        else:
            filt = f'volume={gain}dB'
        y = fit(process(x,filt),len(x)//2)
        result = meter(y)
        if attempts is not None:
            attempts.append(dict(gain_db=round(gain,2),release_ms=release if 'alimiter' in filt else None,**result))
        if result['lufs'] is None:
            break
        error = -16-result['lufs']
        if best is None or abs(error)<best[0]:
            best = (abs(error), y, round(gain,2))
        if abs(error)<=.7 or gain>=18 or level['lufs']<-35:
            break
        gain = min(18,gain+2.2*error)
    return best[1:] if best else (x,0)


def fingerprint(x, band='highpass=f=90'):
    """2 kHz band-limited waveform, kept in memory. No embeddings or uploads."""
    return array('f',run(FF+['-v','error',*PCM,'-i','pipe:0','-af',band,
                   '-ar','2000','-ac','1','-f','f32le','pipe:1'],x).stdout)


def correlations(a,b):
    """Sliding energy-normalised dot products at every candidate delay."""
    energy = math.sumprod(a,a)
    width = len(a)
    sums = [0.]
    for z in b:
        sums.append(sums[-1]+z*z)
    scores = [math.sumprod(a,b[k:k+width])/math.sqrt(max(1e-16,energy*(sums[k+width]-sums[k])))
              for k in range(len(b)-width+1)]
    peak = max(scores)
    loc = scores.index(peak)
    rival = max(v for k,v in enumerate(scores) if abs(k-loc)>12)
    audible = min(energy,sums[loc+width]-sums[loc])/width>1e-7
    return loc,peak,rival,audible


def reference_anchor(ref, lo, hi, width, radius):
    # Select by reference alone. Repeating low frequencies may be ambiguous.
    i = max(range(lo,hi-width+1,80),key=lambda k:rms(ref[k:k+width]))
    a = tuple(ref[i:i+width])
    _,peak,rival,audible = correlations(a,tuple(ref[i-radius:i+width+radius]))
    return i,(peak-rival if audible else 0.)


def compare(ref, x):
    """Positive lag means audio in x is late relative to a known good same-take reference."""
    reference = ref
    ref = fingerprint(reference)
    observed = fingerprint(x)
    bright_ref = bright_obs = None
    total = min(len(ref),len(observed))
    result = dict(state='uncertain',lag_ms=None,anchors=[])
    radius,width = 800,640  # ±400 ms search, non-overlapping thirds, 320 ms anchors.
    if total < 2*radius+3*width:
        result['reason'] = 'too_short'
        return result
    for j in range(3):
        lo = radius+(total-2*radius)*j//3
        hi = radius+(total-2*radius)*(j+1)//3
        chosen,signal,band = ref,observed,'90 Hz'
        i,margin = reference_anchor(ref,lo,hi,width,radius)
        if margin<.20:
            if bright_ref is None:
                filt = 'highpass=f=500,highpass=f=500'
                bright_ref,bright_obs = fingerprint(reference,filt),fingerprint(x,filt)
            alt,other_margin = reference_anchor(bright_ref,lo,hi,width,radius)
            if other_margin>margin:
                i,margin = alt,other_margin
                chosen,signal,band = bright_ref,bright_obs,'500 Hz x2'
        a = tuple(chosen[i:i+width])
        b = tuple(signal[i-radius:i+radius+width])
        loc,peak,rival,audible = correlations(a,b)
        # Refine the coarse peak within half a 2 kHz sample, using the original stereo.
        centre = (loc-radius)*24
        excerpt = tuple(reference[48*i:48*(i+width)])
        start = (i*24+centre-12)*2
        peak_full,exact = 0.,centre
        if start>=0 and start+len(excerpt)+48<=len(x):
            e = math.sumprod(excerpt,excerpt)
            data = tuple(x[start:start+len(excerpt)+48])
            for delta in range(25):
                other = data[2*delta:2*delta+len(excerpt)]
                score = math.sumprod(excerpt,other)/math.sqrt(max(1e-16,e*math.sumprod(other,other)))
                if score>peak_full:
                    peak_full,exact = score,centre-12+delta
        strong = audible and margin>=.12 and peak_full>=.72 and peak-rival>=.12 and 0<loc<2*radius
        result['anchors'].append(dict(at_s=round(i/2000,4),reference_highpass=band,
            reference_margin=round(margin,4),score=round(peak_full,4),
            coarse_score=round(peak,4),runner_up=round(rival,4),lag_ms=round(exact/48,6) if strong else None))
    lags = [v['lag_ms'] for v in result['anchors'] if v['lag_ms'] is not None]
    if len(lags)<3:
        result['reason'] = 'weak_or_ambiguous'
    elif max(lags)-min(lags)>2:
        result['reason'] = 'inconsistent_lags'
    else:
        result.update(state='matched',lag_ms=statistics.median(lags))
    return result


def alignment_warnings(check):
    if check['state']!='matched':
        return ['unverified_alignment']
    return ['reference_offset'] if abs(check['lag_ms'])>20 else []


def voice_mix(x,path,at,apply):
    """Overlay only a separate voice stem. Inspect relative 250–3500 Hz energy, not ASR."""
    meta = probe(path)
    if not meta['audio'] or not 0<=at<len(x)/(2*SR):
        raise ValueError('invalid narration source or placement')
    voice = decode(path,meta)
    if round(at*SR)*2+len(voice)>len(x)+2*round(.001*SR):
        raise ValueError('voice does not fit the picture')
    level = meter(voice)
    if level['lufs'] is None or level['lufs']<-55:
        raise ValueError('no measurable voice stem')
    gain = max(-18,min(18,-16-level['lufs']))
    voice = fit(process(voice,f'volume={gain}dB'),len(x)//2,round(at*SR))
    def band_levels(track):
        data = process(track,'highpass=f=250,lowpass=f=3500')
        return [db(rms(data[i:i+block])) for i in range(0,len(data),block)]
    block = 2*round(.04*SR)
    levels = band_levels(voice)
    background = band_levels(x)
    active = [i for i,v in enumerate(levels) if v>-42]
    if not active:
        raise ValueError('no usable voice-band windows')
    def metrics(bed):
        margins = sorted(round(levels[i]-bed[i],2) for i in active)
        return dict(mask_risk_windows=sum(m<8 for m in margins),p10_margin_db=margins[len(margins)//10],
                    min_margin_db=min(margins))
    report = dict(voice_at_s=at,voice_gain_db=round(gain,2),voice_lufs=level['lufs'],window_ms=40,
                  active_windows=len(active),before=metrics(background))
    if not apply:
        return report
    control = [0.]*(len(levels)+1)
    for i in active:
        # Gain held across the whole active window. At most 32 dB of ducking.
        g = min(0.,max(-32.,levels[i]-background[i]-10))
        control[i] = min(control[i],g)
        control[i+1] = min(control[i+1],g)
    for i in range(len(control)-2,-1,-1):
        control[i] = min(control[i],control[i+1]+10)  # 40–160 ms lookahead
    for i in range(1,len(control)):
        control[i] = min(control[i],control[i-1]+3)  # up to 440 ms release
    for k,(a,b) in enumerate(zip(control,control[1:])):
        if a==b==0:
            continue
        for j in range(k*block,min((k+1)*block,len(x)),2):
            fraction = (j-k*block)/block
            g = 10**((a+(b-a)*(.5-.5*math.cos(math.pi*fraction)))/20)
            x[j] *= g
            x[j+1] *= g
    report.update(after=metrics(band_levels(x)),max_reduction_db=round(-min(control),2))
    for i,sample in enumerate(voice):
        x[i] += sample
    return report


def save(x, path, movie=None):
    cmd = FF+['-v','error',*PCM,'-i','pipe:0']
    if movie:
        cmd += ['-protocol_whitelist','file','-i',str(local(movie)), '-map','1:v:0','-map','0:a:0',
                '-map_metadata','-1','-c:v','copy','-c:a','aac','-threads:a','1','-b:a','256k']
    else:
        cmd += ['-c:a','pcm_f32le' if path.name=='before.wav' else 'pcm_s24le']
    run(cmd+[str(path.resolve())],x)


def encode_video(x, path, movie, attempts):
    """Check the encoded samples before muxing. Only retry AAC if it actually failed."""
    best = None
    variants = ([],['-aac_ms','0'],['-aac_coder','fast','-aac_ms','0'])
    for index,options in enumerate(variants):
        aac = path.parent/f'audio-{index}.m4a'
        run(FF+['-v','error',*PCM,'-i','pipe:0','-c:a','aac','-threads:a','1',
                '-b:a','256k',*options,str(aac.resolve())],x)
        level = meter(decode(aac,probe(aac)))
        attempts.append(dict(file=aac.name,options=options,**level))
        peak = level['true_peak_dbtp']
        loud = level['lufs']
        cost = (max(0,peak-PEAK) if peak is not None else 100,
                abs(loud+16) if loud is not None else 100)
        if best is None or cost<best[0]:
            best = cost,aac
        if cost[0]==0 and cost[1]<=1:
            break
    run(FF+['-v','error','-protocol_whitelist','file','-i',str(local(movie)),
            '-i',str(best[1].resolve()),'-map','0:v:0','-map','1:a:0',
            '-map_metadata','-1','-c','copy',str(path.resolve())])
    return best[1].name


def execute(args, report):
    inp,out = args.input,args.out
    timeline = inp.suffix.lower() in ('.json','.txt')
    if timeline and (not args.sources or args.plan):
        raise ValueError('timeline mode requires sources and no second plan')
    if args.sources and not timeline and not args.plan:
        raise ValueError('sources requires plan')
    if args.reference and args.sources and not timeline:
        raise ValueError('choose reference or plan plus sources')
    shots = read_plan(inp if timeline else args.plan,args.sources) if timeline or args.plan else []
    cuts = [v['timeline_start'] for v in shots[1:] if not v['overlap_frames']] if shots else args.cuts
    if shots and args.cuts:
        raise ValueError('use either plan or cuts')
    if cuts != sorted(set(cuts)):
        raise ValueError('cuts must be strictly increasing')
    report.update(mode='timeline' if timeline else 'media', shots=shots)
    movie = None
    if timeline:
        x = assemble(shots,args.sources)
        if args.fix:
            save(x,out/'before.wav')
    else:
        meta = report['input_streams'] = probe(inp)
        if not meta['audio']:
            report.update(status='no_audio', before=None)
            if args.fix:
                raise ValueError('source has no audio to fix')
            return
        movie = inp if meta['video'] else None
        if shots:
            diff = meta['duration_s']-shots[-1]['timeline_end']
            report['plan_delta_ms'] = round(diff*1000,3)
            if abs(diff) > .050 and args.fix:
                raise ValueError('plan duration mismatch')
        x = decode(inp,meta)
    before = report['before'] = inspect(x,cuts)
    if not timeline:
        if abs(meta['audio_start_ms'])>20 or abs(meta['audio_end_delta_ms'])>40:
            before['warnings'].append('av_stream_mismatch')
        if abs(report.get('plan_delta_ms',0))>50:
            before['warnings'].append('plan_mismatch')
    ref = None
    if args.reference:
        ref_info = probe(args.reference)
        if not ref_info['audio']:
            raise ValueError('no reference audio')
        ref = decode(args.reference,ref_info)
    elif not timeline and args.sources:
        ref = assemble(shots,args.sources)
    protected = []
    for sh in shots:
        if 'uncut_source' not in sh:
            continue
        orig = sh['uncut_source']
        edge = next(e for e in before['cuts'] if e['at_s']==round(sh['timeline_start'],7))
        a,b = orig['rms_120ms_dbfs']
        c,d = edge['rms_120ms_dbfs']
        edge['uncut_source_delta_db'] = round(b-a,2)
        if abs((b-a)-(d-c))<=1 and not edge['click_risk']:
            protected.append(sh['timeline_start'])
    if protected:
        report['preserved_contiguous_cuts_s'] = protected
    shift = args.shift_ms
    if ref is not None:
        check = report['alignment_before'] = compare(ref,x)
        before['warnings'].extend(alignment_warnings(check))
        if args.align:
            if check['state']!='matched':
                raise ValueError('alignment ambiguous, no correction applied')
            shift = -check['lag_ms']
    elif args.align:
        raise ValueError('align requires a same-take reference')
    if args.fix:
        if not timeline and (meta['audio_streams']>1 or int(meta['audio']['channels'])>2):
            raise ValueError('multiple streams or channels require explicit selection')
        if not abs(shift)*SR/1000 < len(x)//2:
            raise ValueError('shift exceeds duration')
        report['shift_ms'] = shift
        # When the whole encoded track is merely delayed, restore timestamps
        # instead of decoding/re-encoding AAC or trimming a recoverable tail.
        remux = (movie and args.align and shift<0 and not args.voice and not cuts
                 and meta['audio']['codec_name']=='aac' and meta['audio_start_ms']>0
                 and abs(meta['audio_end_delta_ms']+shift)<=1
                 and set(before['warnings']) <= {'av_stream_mismatch','reference_offset'})
        if not remux:
            if shift:
                if not timeline and meta['audio_start_ms']:
                    x = decode(inp,meta,shift)
                else:
                    x = fit(x,len(x)//2,round(shift*SR/1000))
            repair = [t for t in cuts if t not in protected]
            soften(x,repair)
            report['seam_gain'] = balance(x,repair)
    if args.voice:
        v = report['voice_balance'] = voice_mix(x,args.voice,args.voice_at,args.fix)
        if v['before']['mask_risk_windows']:
            before['warnings'].append('potential_masking')
    if args.fix:
        name = 'mixed.mp4' if movie else 'mix.wav'
        if remux:
            report['method'] = 'timestamp_copy'
            src = str(local(movie))
            run(FF+['-v','error','-protocol_whitelist','file','-i',src,
                    '-itsoffset',format(shift/1000,'.9f'),'-protocol_whitelist','file','-i',src,
                    '-map','0:v:0','-map','1:a:0','-map_metadata','-1','-c','copy',
                    '-avoid_negative_ts','disabled',str((out/name).resolve())])
        else:
            report['method'] = 'pcm_mix'
            report['master_attempts'] = []
            x,report['master_gain_db'] = master(x,report['master_attempts'])
            if movie:
                report['aac_attempts'] = []
                report['selected_aac'] = encode_video(x,out/name,movie,report['aac_attempts'])
            else:
                save(x,out/name)
        info = report['output_streams'] = probe(out/name)
        report['output'] = name
        output = decode(out/name,info)
        after = report['after'] = inspect(output,cuts)
        if ref is not None:
            check = report['alignment_after'] = compare(ref,output)
            after['warnings'].extend(alignment_warnings(check))
        if args.voice and v['after']['mask_risk_windows']:
            after['warnings'].append('potential_masking')
        if 'av_stream_mismatch' in before['warnings'] and not shift and ref is None:
            after['warnings'].append('unverified_original_stream_mismatch')
        if abs(info['audio_start_ms'])>20 or abs(info['audio_end_delta_ms'])>40:
            after['warnings'].append('av_stream_mismatch')
    final = report.get('after',before)
    report['status'] = 'review' if final['warnings'] else 'ok'


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('input',type=Path,help='media or Rex Video edit plan JSON')
    p.add_argument('out',type=Path,help='new output directory')
    p.add_argument('--plan',type=Path,help='Rex Video plan, only for a finished media file')
    p.add_argument('--sources',type=Path,help='Rex Video sources JSON, paths relative to JSON')
    p.add_argument('--cuts',nargs='+',default=[],type=float,help='cut times on output timeline, seconds')
    p.add_argument('--fix',action='store_true',help='write a new mix and verify it')
    p.add_argument('--shift-ms',default=0.,type=float,help='manual correction, positive delays audio')
    p.add_argument('--reference',type=Path,help='known-good synchronous audio from the same take')
    p.add_argument('--align',action='store_true',help='correct only a confident reference match')
    p.add_argument('--voice',type=Path,help='separate narration stem, input must be the unvoiced bed')
    p.add_argument('--voice-at',type=float,default=0.,help='placement on picture timeline in seconds')
    p.add_argument('--strict',action='store_true',help='return code 3 for review/no_audio')
    args = p.parse_args()
    if (args.shift_ms or args.align) and not args.fix:
        p.error('--shift-ms and --align require --fix')
    if args.shift_ms and args.align:
        p.error('use one correction method')
    if args.voice_at and not args.voice:
        p.error('--voice-at requires --voice')
    try:
        args.out.mkdir(parents=True,exist_ok=False)
    except OSError:
        p.error('output must be a new writable directory')
    t = time.perf_counter()
    report = dict(version=VERSION,meter='ffmpeg ebur128 peak=true',started=now(),status='error',fix=args.fix)
    try:
        execute(args,report)
    except (ValueError,OSError,KeyError,TypeError,IndexError,OverflowError) as exc:
        report['status'] = 'error'
        report['error'] = str(exc) if type(exc)==ValueError else type(exc).__name__
    report.update(finished=now(),elapsed_s=round(time.perf_counter()-t,4))
    write_json(args.out/'report.json',report)
    print(json.dumps({k:report[k] for k in ('status','error','elapsed_s','output') if k in report}))
    return 2 if report['status']=='error' else 3 if args.strict and report['status']!='ok' else 0


if __name__ == '__main__':
    sys.exit(main())

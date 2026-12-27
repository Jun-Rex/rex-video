#!/usr/bin/env python3
"""Rex Video iris overlay: Python 3 stdlib, C++17, FFmpeg. All timeline ranges are [start, end).
Build an independent lossless RGBA layer, or attach it to a clean CFR cut."""
import json
import os
from pathlib import Path
import subprocess
import time
from fractions import Fraction
from datetime import datetime

HERE = Path(__file__).resolve().parent
FF = ['ffmpeg', '-nostdin', '-n', '-v', 'error', '-xerror',
      '-filter_threads', '1', '-filter_complex_threads', '1']
VERSION = '2.1'


def clock():
    return datetime.now().astimezone().isoformat(timespec='milliseconds')


def write(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False)+'\n',
                    encoding='utf-8')


def probe(path):
    out = subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0',
                                   '-show_streams', '-of', 'json', path])
    v = json.loads(out)['streams'][0]
    if any(s.get('rotation', 0) % 360 for s in v.get('side_data_list', [])):
        raise ValueError('apply requires a normalized clean plate without rotation metadata')
    if (Fraction(v['avg_frame_rate']) != Fraction(v['r_frame_rate'])
            or not v.get('nb_frames') or float(v.get('start_time',0)) != 0):
        raise ValueError('expected frame-counted CFR video starting at zero')
    return dict(width=v['width'], height=v['height'], frames=int(v['nb_frames']),
                fps=float(Fraction(v['avg_frame_rate'])), format=v['pix_fmt'])


def dimensions(w, h, fps):
    if fps not in (24,30) or not (16<=w<=1920 and 16<=h<=1920 and w%2==0 and h%2==0):
        raise ValueError('use 24/30 fps, even dimensions 16..1920')


def window(edit, shot, duration, cut=False):
    """Return the overlay window. shot is a 1-based INCOMING shot number."""
    w,h,fps=edit['width'],edit['height'],int(edit['fps'])
    if fps!=edit['fps']: raise ValueError('non-integral fps')
    dimensions(w,h,fps)
    timeline=edit['timeline']
    if not 2<=shot<=len(timeline):
        raise ValueError('shot must identify an incoming shot (2..N)')
    a,b=timeline[shot-2:shot]
    at=b['from_frame']
    n=round(duration*fps)
    if not 0<=n<=120: raise ValueError('duration outside 0..120 frames')
    left=n//2
    neighbor=timeline[shot].get('overlap_frames',0) if shot<len(timeline) else 0
    first=at-left
    end=first+n
    reason=None
    if cut: reason='disabled'
    elif b.get('transition','cut')!='cut' or b.get('overlap_frames',0) or a['to_frame']!=at:
        reason='not-a-hard-cut'
    elif a.get('burned_in') or b.get('burned_in'): reason='burned-in-caption'
    elif (a.get('id') is not None and a['id']==b.get('id') and 'end' in a and a['end']==b.get('start')
          and a.get('speed',1)==b.get('speed',1)):
        # A cut may only be a new caption on an unbroken source range.
        reason='continuous-source'
    elif n<8 or first < a['from_frame']+a.get('overlap_frames',0) or end>b['to_frame']-neighbor:
        reason='insufficient-handles'
    return dict(version=VERSION,mode=('passthrough' if reason else 'iris'),reason=reason,shot=shot,
                width=w,height=h,fps=fps,cut_frame=at,cut_s=at/fps,from_frame=first,to_frame=end,
                start=first/fps,end=end/fps,frames=n,local_cut=left)


def build(folder):
    src=HERE/'iris.cpp'
    native=folder/'iris-render'
    env=dict(os.environ, TMPDIR=str(folder.resolve()), CLANG_MODULE_CACHE_PATH=str((folder/'clang').resolve()))
    result=subprocess.run([os.getenv('CXX','c++'),'-std=c++17','-O3',str(src),'-o',str(native)],
                          env=env,capture_output=True)
    if result.returncode:raise RuntimeError('C++17 build failed')
    return native.resolve()


def render(data, out, renderer):
    w,h,n,at,s=data['width'],data['height'],data['frames'],data['local_cut'],data['options']
    file=out/'iris.mov'
    cmd=[renderer,w,h,n,at,*s['origin'],*s['target'],s['turn'],s['depth'],
         int(s['palette']=='jade')+2*int(s['hub']),s['blades'],s['samples'],s['shutter'],1]
    # Per-frame diagnostics go to disk so the raw-video pipe cannot block on a full stderr.
    ledger=out/'alpha.jsonl'
    with ledger.open('xb') as err, subprocess.Popen(list(map(str,cmd)),stdout=subprocess.PIPE,stderr=err) as p:
        try:
            r=subprocess.run(FF+['-threads','1','-f','rawvideo','-pixel_format','rgba',
                '-video_size',f'{w}x{h}','-framerate',str(data['fps']),'-i','pipe:0',
                '-c:v','qtrle','-pix_fmt','argb','-threads','1',file],
                stdin=p.stdout,stderr=subprocess.PIPE)
        finally:
            p.stdout.close()
        if p.wait()!=0 or r.returncode!=0:
            raise RuntimeError('renderer or RGBA encoder failed; check alpha.jsonl')
    ledger_data=[json.loads(line) for line in ledger.read_text().splitlines()]
    if (len(ledger_data)!=n or any(v['index']!=i for i,v in enumerate(ledger_data))
            or any(ledger_data[i]['clear']!=w*h for i in (0,n-1))
            or any(ledger_data[i]['opaque']!=w*h for i in (at-1,at))):
        raise RuntimeError('alpha continuity check failed')
    if probe(file)!=dict(width=w,height=h,frames=n,fps=data['fps'],format='argb'):
        raise RuntimeError('invalid mov geometry, fps or pixel format')
    return file


def prepare(edit, shot, out, *, duration=2/3, origin=(.5,.5), target=(.5,.5), turn=75.,
            depth=1., blades=9, palette='indigo', samples=3, shutter=.62,
            cut=False, strict=False, renderer=None, hub=False):
    """Create an isolated new directory. Rendering failures return a passthrough unless strict."""
    data=window(edit,shot,duration,cut)
    if (len(origin)!=2 or len(target)!=2 or any(not 0<=x<=1 for x in (*origin,*target))
        or not -180<=turn<=180 or not .2<=depth<=1.5 or not 0<=shutter<=1
        or blades not in range(6,13) or samples not in range(1,10) or palette not in ('jade','indigo')):
        raise ValueError('unsupported iris options')
    out=Path(out)
    out.mkdir(parents=True,exist_ok=False)
    data.update(started=clock(),options=dict(duration=duration,origin=origin,target=target,
        turn=turn,depth=depth,blades=blades,palette=palette,samples=samples,shutter=shutter,hub=hub))
    start=time.monotonic()
    try:
        if data['mode']=='iris':
            renderer=Path(renderer).resolve() if renderer else build(out)
            data['build_s']=round(time.monotonic()-start,4)
            file=render(data,out,renderer)
            data['layer']=file.name
    except (OSError,RuntimeError,subprocess.SubprocessError,ValueError) as err:
        data.update(mode='passthrough',reason='renderer-failed',error=type(err).__name__)
        if strict: raise
    finally:
        data.update(finished=clock(),elapsed=round(time.monotonic()-start,4))
        write(out/'iris.json',data)
    return data


def attach(args, chain, label, offset, data, out, *, fmt='yuv444'):
    """Append *before* the captions split in assemble.encode, after any master audio input."""
    if data['mode']!='iris':return label,offset
    fps,start,end=data['fps'],data['from_frame'],data['to_frame']
    args+=['-threads','1','-i',Path(out)/data['layer']]
    src=f'[iris{offset}]'
    dst=f'[covered{offset}]'
    chain.append(f'[{offset}:v]settb=1/{fps},setpts=N+{start}{src}')
    chain.append(f"{label}{src}overlay=format={fmt}:alpha=straight:eof_action=pass:"
                 f"repeatlast=0:enable='between(n,{start},{end-1})'{dst}")
    return dst,offset+1

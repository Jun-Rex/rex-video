#!/usr/bin/env python3
"""Rex Video one-pass editor. python3 -I assemble.py PLAN.json SOURCES.json NEW_OUTPUT"""
import argparse
import runpy
import json
import math
from fractions import Fraction
import os
import hashlib
from pathlib import Path
import re
import subprocess
import sys
import time

HERE = Path(__file__).resolve().parent
FF = ['ffmpeg','-nostdin','-hide_banner','-nostats','-v','error','-xerror','-n',
      '-filter_threads','2','-filter_complex_threads','2']
RATE = 48000
overlap_frames = runpy.run_path(str(HERE.parent/'director/budget.py'))['overlap_frames']
layer_tools = runpy.run_path(str(HERE/'layers.py'))
moves = runpy.run_path(str(HERE/'moves/__init__.py'))

def read(file):
    return json.loads(file.read_text(encoding='utf-8-sig'))

def write(file,data):
    file.write_text(json.dumps(data, ensure_ascii=False,indent=2,allow_nan=False)+'\n', encoding='utf8')

def run(command):
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(result.stderr[-3600:] or result.stdout[-3600:] or f'退出码 {result.returncode}')
    return result.stdout

def probe(file):
    raw = json.loads(run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',file]))
    video = next((s for s in raw['streams'] if s['codec_type']=='video'),None)
    if not video: raise ValueError(f'{file.name} 不含视频流')
    audio = next((s for s in raw['streams'] if s['codec_type']=='audio'), None)
    w,h=video['width'],video['height']
    if any(s.get('rotation',0)%180 for s in video.get('side_data_list',[])):
        w,h=h,w
    # Source in/out points are relative to the first displayed video frame.
    tb=Fraction(video['time_base'])
    container_start=Fraction(raw['format'].get('start_time') or '0')
    offset=int(video.get('start_pts',round(container_start/tb)))-round(container_start/tb)
    return {'offset_pts':offset,'time_base':video['time_base'],'frame_rate':video.get('avg_frame_rate'),
            'nominal_rate':video.get('r_frame_rate'),'width':w,'height':h,'duration':float(video.get('duration') or raw['format']['duration']),
            'frames':int(video.get('nb_frames',0)) if str(video.get('nb_frames')).isdigit() else None,
            'audio':bool(audio),'audio_duration':float(audio['duration']) if audio and 'duration' in audio else None}

def stamp(seconds):
    total=round(seconds*1000)
    return f'{total//3600000:02}:{total//60000%60:02}:{total//1000%60:02},{total%1000:03}'

def catalog_of(sources):
    if 'clips' in sources:return sources['clips']
    return [s for group in sources['pools'] for s in group['clips']]

def bounds_pts(clip,start,end):
    tb=Fraction(clip['time_base'])
    base=math.floor(start)
    return tuple(clip['offset_pts']+math.ceil((Fraction(str(t))-base)/tb) for t in (start,end))

def adjacent(left,right):
    return (left['id']==right['id'] and float(left['end'])==float(right['start'])
            and float(left.get('speed',1))==float(right.get('speed',1))==1
            and right.get('transition','cut')=='cut')

def compile_edit(plan,sources,source_dir):
    fps=plan.get('fps',24)
    w,h=plan.get('width',1080),plan.get('height',1920)
    if fps not in (24,30) or (w,h) not in ((1080,1920),(1920,1080),(720,1280),(1280,720)):
        raise ValueError('画布仅支持 1080p 或 720p 横竖屏，帧率为 24 或 30')
    catalog=catalog_of(sources)
    pool={s['id']:s for s in catalog}
    if len(pool)!=len(catalog): raise ValueError('素材编号重复')
    if not plan['shots']: raise ValueError('没有镜头')
    clips,segments,warnings={},[],[]
    length=0
    target=Fraction(0)
    assigned=0
    for i,shot in enumerate(plan['shots']):
        key=shot['id']
        if key not in pool: raise ValueError(f'第 {i+1} 镜找不到素材 {key}')
        source=pool[key]
        if key not in clips:
            path=(source_dir/Path(source['path']).expanduser()).resolve(strict=True)
            clips[key]={**probe(path),'path':str(path),'burned_in':bool(source.get('burned_in'))}
            if plan.get('source_captions') and source.get('srt_path'):
                clips[key]['srt']=(source_dir/source['srt_path']).read_bytes()
                bound=plan.get('talkcuts',{}).get('srt_sha256')
                if bound and hashlib.sha256(clips[key]['srt']).hexdigest()!=bound:
                    raise ValueError('口播的原字幕已更改，请重新审片后选择句组')
        clip=clips[key]
        start=float(shot['start'])
        end=float(shot['end'])
        speed=float(shot.get('speed',1))
        style=shot.get('transition','cut')
        if not (0<=start<end<=clip['duration']+.001):
            raise ValueError(f'{key} 非法源区间 {start}–{end}，实测 {clip["duration"]} 秒')
        rate=clip.get('frame_rate')
        if rate and rate==clip.get('nominal_rate') and rate!='0/0':
            r=Fraction(rate)
            if math.ceil(Fraction(str(start))*r)>=math.ceil(Fraction(str(end))*r):
                raise ValueError(f'{key} 源区间内没有视频帧，请调整切点')
        elif rate:
            # A VFR gap cannot be inferred from the average frame rate. Probe at most one output frame.
            lo,hi=bounds_pts(clip,start,end)
            args=input_args({'timeline':[dict(id=key,start=start,end=end)]},clips,video=True)
            crc=run(FF+args+['-map','0:v:0','-vf',f'trim=start_pts={lo}:end_pts={hi}',
                             '-frames:v','1','-threads','1','-f','framecrc','-'])
            if not any(line and not line.startswith('#') for line in crc.splitlines()):
                raise ValueError(f'{key} 源区间内没有视频帧，请调整切点')
        if not .7<=speed<=1.5 or style not in ('fade','cut'):
            raise ValueError(f'{key} 非法速度 {speed} 或转场 {style}')
        # Round cumulative source time, keeping the local minimum for short clips and fades.
        span=(Fraction(str(end))-Fraction(str(start)))*fps/Fraction(str(speed))
        if round(span)<2: raise ValueError(f'{key} 镜头不足两帧')
        fading=(i>0 and style=='fade') or (i+1<len(plan['shots']) and plan['shots'][i+1].get('transition')=='fade')
        minimum=3 if fading else 2
        if round(span)<minimum: raise ValueError('镜头过短，无法叠化')
        target+=span
        frames=max(minimum,math.floor(span),min(math.ceil(span),round(target)-assigned))
        # A same-rate hard split must preserve the source frame sequence across all the cuts.
        if (clip.get('frame_rate')==clip.get('nominal_rate')==f'{fps}/1'
                and ((i and adjacent(plan['shots'][i-1],shot))
                     or (i+1<len(plan['shots']) and adjacent(shot,plan['shots'][i+1])))):
            frames=max(minimum,math.ceil(Fraction(str(end))*fps)-math.ceil(Fraction(str(start))*fps))
        assigned+=frames
        overlap=0
        if i and style=='fade':
            overlap=overlap_frames(fps,segments[-1]['frames'],frames)
            if not overlap: raise ValueError('镜头过短，无法叠化')
        length-=overlap
        segments.append(dict(id=key,start=start,end=end,speed=speed,transition=style,
                     from_frame=length,to_frame=length+frames,frames=frames,overlap_frames=overlap,
                     audio=clip['audio'],burned_in=clip['burned_in']))
        length+=frames
    cues=[]
    if plan.get('source_captions'):
        plan={**plan,'shots':[dict(s,caption='',en='') for s in plan['shots']]}
    for i,(seg,shot) in enumerate(zip(segments,plan['shots'])):
        zh=' '.join((shot.get('caption') or '').split())
        en=' '.join((shot.get('en') or '').split())
        if seg['burned_in']:
            if zh or en:warnings.append(f'第 {i+1} 镜原片已有字幕，未叠字')
            continue
        if not zh and not en: continue
        if not zh: raise ValueError(f'第 {i+1} 镜只有翻译，缺少原文字幕')
        if len(zh)>19 or len(en)>50: warnings.append(f'第 {i+1} 镜字幕较长，检查手机可读性')
        # Switch on the first frame with at least 50% incoming picture. Protect burned-in text.
        left=seg['from_frame']+(seg['overlap_frames']+1)//2
        if i and segments[i-1]['burned_in']: left=seg['from_frame']+seg['overlap_frames']
        right=seg['to_frame']
        if i+1<len(segments):
            nxt=segments[i+1]
            right=nxt['from_frame']+(0 if nxt['burned_in'] else (nxt['overlap_frames']+1)//2)
        cues.append(dict(start=left/fps,end=right/fps,text=zh,en=en,shot=i,
                         from_frame=left,to_frame=right))
    edit={**plan,'width':w,'height':h,'fps':fps,'frames':length,'duration':round(length/fps,6),
          'timeline':segments,'warnings':warnings}
    if edit.get('source_captions'):
        cues,report=runpy.run_path(str(HERE/'captiontrack/__init__.py'))['remap'](edit,clips)
        if not cues:raise ValueError('原片没有可映射的同名 SRT 字幕，检查是否已压字或区间不符')
        warnings.extend(report['warnings'])
        edit['caption_track']=report
    return edit,clips,cues

def input_args(edit,clips,video=False):
    args=[]
    for s in edit['timeline']:
        # Seek video to a whole second, then trim on the source stream time base.
        clip=clips[s['id']]
        delay=float(clip['offset_pts']*Fraction(clip['time_base']))
        start=math.floor(s['start']) if video else s['start']+delay
        args+=['-threads','2','-ss',format(start,'.9f')]
        # Video is already bounded by trim=end_pts. A second time cut can drop the last legal frame.
        if not video:args+=['-t',format(s['end']-s['start'],'.9f')]
        args+=['-i',clip['path']]
    return args

def graph(edit,clips,audio,cropper=None):
    w,h,fps=edit['width'],edit['height'],edit['fps']
    lines=[]
    for i,s in enumerate(edit['timeline']):
        name=f'p{i}'
        n,o=s['frames'],s['overlap_frames']
        speed=s['speed']
        if audio:
            count=n*(RATE//fps)
            if s['audio']:
                tempo=f',atempo={speed}' if speed!=1 else ''
                feed=f'[{i}:a:0]aresample={RATE}:first_pts=0,aformat=channel_layouts=stereo{tempo},apad'
            else: feed=f'anullsrc=r={RATE}:cl=stereo'
            q=f'{feed},atrim=end_sample={count},asetpts=N/SR/TB'
            if not o:q+=',afade=t=in:d=0.012'
            if i+1==len(edit['timeline']) or not edit['timeline'][i+1]['overlap_frames']:
                q+=f',afade=t=out:st={n/fps-.012:.7f}:d=0.012'
            q+=',aformat=sample_fmts=fltp:channel_layouts=stereo'
        else:
            clip=clips[s['id']]
            lo,hi=bounds_pts(clip,s['start'],s['end'])
            q=(f'[{i}:v:0]trim=start_pts={lo}:end_pts={hi},setpts=(PTS-STARTPTS)/{speed},fps={fps},'
               f'tpad=stop_mode=clone:stop_duration=0.5,trim=end_frame={n},settb=1/{fps},setpts=N')
            part=cropper(i,w,h) if cropper else ''
            if part:q+=part
            elif clip['width']*h==clip['height']*w:
                q+=f',scale={w}:{h}:flags=lanczos'
            else:
                q+=(f',split[b{i}][f{i}];[b{i}]scale={w//4}:{h//4}:force_original_aspect_ratio=increase,'
                    f'crop={w//4}:{h//4},gblur=sigma=13,eq=brightness=-0.15:saturation=0.72,scale={w}:{h}[bg{i}];'
                    f'[f{i}]scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos[fg{i}];'
                    f'[bg{i}][fg{i}]overlay=(W-w)/2:(H-h)/2')
            q+=f',format=yuv444p,setsar=1,settb=1/{fps},setpts=N'
        lines.append(q+f'[{name}]')
        if i:
            if audio:
                op=f'acrossfade=ns={o*(RATE//fps)}:c1=qsin:c2=qsin' if o else 'concat=n=2:v=0:a=1'
                op+=',asetpts=N/SR/TB'
            else:
                effect=moves['xfade'](edit.get('move'),i)
                op=f"xfade=transition={effect}:duration={o/fps:.8f}:offset={s['from_frame']/fps:.8f}" if o else 'concat=n=2:v=1:a=0'
                op+=f',settb=1/{fps},setpts=N'
            lines.append(f'[{last}][{name}]{op}[m{i}]')
            name=f'm{i}'
        last=name
    if not audio and edit.get('look','none')!='none':
        import runpy
        looks=runpy.run_path(str(HERE/'looks/looks.py'))
        if edit['look'] not in looks['LOOKS']:raise ValueError('不支持的画面滤镜')
        lines.append(f'[{last}]'+looks['filters'](edit['look'])+'[graded]')
        last='graded'
    return ';'.join(lines),f'[{last}]'

def meter(path):
    result=subprocess.run(['ffmpeg','-nostdin','-hide_banner','-nostats','-i',path,
       '-vn','-af','ebur128=peak=true','-f','null','-'],capture_output=True,text=True,check=True)
    summary=result.stderr.split('Summary:')[-1]
    def value(pattern):
        v=float(re.search(pattern,summary)[1])
        return v if math.isfinite(v) else None
    return {'lufs':value(r'\bI:\s+(\S+) LUFS'),'peak_dbtp':value(r'\bPeak:\s+(\S+) dBFS')}

def mix(edit,clips,out):
    if not edit.get('sync_audio') and not any(c['audio'] for c in clips.values()):return None,[]
    # Joining contiguous sections of one take must not fade or pad audio at each caption cut.
    runs=[]
    for segment in edit['timeline']:
        if runs and adjacent(runs[-1],segment):
            runs[-1]['end']=segment['end']
            runs[-1]['frames']+=segment['frames']
            runs[-1]['to_frame']=segment['to_frame']
        else:
            runs.append(segment.copy())
    edit={**edit,'timeline':runs}
    raw=out/'mix.wav'
    if edit.get('sync_audio'):
        # Explicit replacement track: no time stretching or mixing dialogue twice.
        duration_samples=edit['frames']*(RATE//edit['fps'])
        run(FF+['-i',edit['sync_audio'],'-vn','-af',f'aresample=48000,aformat=channel_layouts=stereo,apad,atrim=end_sample={duration_samples}','-c:a','pcm_f32le',raw])
    else:
        chain,label=graph(edit,clips,True)
        run(FF+input_args(edit,clips)+['-filter_complex',chain,'-map',label,'-c:a','pcm_f32le',raw])
    level=meter(raw)
    if level['peak_dbtp'] is None:
        if edit.get('sync_audio'):raise ValueError('外轨在成片区间内没有有效声音')
        return None,[level]
    if edit['duration']<.4 or level['lufs'] is None or level['lufs']<=-70:
        raise ValueError('有声片段不足 400 毫秒或未达到响度测量门限，无法按目标响度导出')
    gain=-16-level['lufs']
    attempts=[level]
    ceiling,attack,release=.685,4,65
    for i in range(4):
        wav=out/f'master-{i}.m4a'
        filt=(f'aresample=192000,volume={gain:.3f}dB,alimiter=limit={ceiling:.4f}:attack={attack}:release={release}:'
              'level=false:latency=true,aresample=48000')
        run(FF+['-i',raw,'-af',filt,'-c:a','aac','-b:a','256k',wav])
        result=meter(wav)
        attempts.append({**result,'gain_db':round(gain,3),'limit':ceiling,'release_ms':release})
        if result['lufs'] is None or result['lufs']<=-70:raise ValueError('输出未达到响度测量门限')
        if -17<=result['lufs']<=-15 and result['peak_dbtp']<=-1.5:break
        delta=-16-result['lufs']
        if result['peak_dbtp']>-1.5:
            # AAC may overshoot the PCM ceiling. Do not simultaneously boost an
            # already compliant integrated level while attenuating its peaks.
            ceiling=round(ceiling*10**((-2.2-result['peak_dbtp'])/20),2)
            if -16.5<=result['lufs']<=-15: delta=min(delta,-.1)
            if i>0: attack,release=2,8
        elif delta>2 and i==0:
            # Sparse impacts lose too much body behind a long limiter release.
            ceiling,attack,release=.714,2,4
            delta*=1.4
        gain+=delta
    return wav,attempts

def sample_expression(points):
    # FFmpeg refuses very deep expression trees, even when plenty of RAM remains.
    # Keep samples at the original frames, while bounding depth for long transcripts.
    terms=[f'eq(n,{n})' for n in points]
    while len(terms)>1:
        terms=['('+('+'.join(terms[i:i+8]))+')' for i in range(0,len(terms),8)]
    return terms[0] if terms else '0'


def render_plates(edit,clips,cues,out,cropper=None,layers=None):
    os.environ['KA_CAPTION']=edit.get('caption_style','default')
    command=[sys.executable,'-EBP',HERE/'plates.py',out]
    if edit['width']<=edit['height'] or edit.get('regions'):
        return json.loads(run(command))
    # Sample the CUT timeline, including speed changes and fades. No intermediate encode.
    points=set()
    for c in cues:
        # Judge the shot itself. A transition can otherwise dominate edge density.
        i=c['shot']
        shots=edit['timeline']
        a=shots[i]['from_frame']+shots[i]['overlap_frames']
        b=shots[i+1]['from_frame'] if i+1<len(shots) else c['to_frame']
        if c.get('source_cue'):
            a,b=max(a,c['from_frame']),min(b,c['to_frame'])
            if b<=a:a,b=c['from_frame'],c['to_frame']
        # Sample inside equal time bins, excluding brief edge transitions.
        # Short actions need several observations even when a shot ends on a hold.
        margin=min((b-a)//8,round(edit['fps']/8))
        span=b-a-2*margin
        count=min(span,24,max(7,math.ceil(5*span/edit['fps'])))
        points.update(a+margin+(2*k+1)*span//(2*count) for k in range(count))
    points=sorted(points)
    chain,label=graph(edit,clips,False,cropper=cropper)
    chain,label=layer_tools["attach"](chain,label,layers)
    select=sample_expression(points)
    chain+=f";{label}select='{select}',scale=256:144:flags=area,format=rgb24[scan]"
    sample=subprocess.run(FF+input_args(edit,clips,video=True)+(layers['args'] if layers else [])+['-filter_complex',chain,'-map','[scan]',
        '-fps_mode','passthrough','-threads','1','-f','rawvideo','pipe:1'],capture_output=True)
    if sample.returncode:
        raise RuntimeError(sample.stderr.decode('utf8','replace')[-3600:])
    draw=subprocess.run(command+[json.dumps(points)],input=sample.stdout,capture_output=True)
    if draw.returncode:
        raise RuntimeError(draw.stderr.decode('utf8','replace')[-3600:])
    return json.loads(draw.stdout)


def encode(edit,clips,cues,out,master,plates,cropper=None,layers=None):
    fps=edit['fps']
    args=FF+input_args(edit,clips,video=True)
    vi,label=graph(edit,clips,False,cropper=cropper)
    vi,label=layer_tools['attach'](vi,label,layers)
    if layers:args+=layers['args']
    offset=layers['offset'] if layers else len(edit['timeline'])
    if master:
        args+=['-i',master]; offset+=1
        audio=['-map',f'{offset-1}:a','-c:a','copy']
    else:audio=['-an']
    chain=[vi]
    clean=label
    if cues:
        chain.append(label+'format=yuv420p,split[base][c0]')
        clean='[base]'
        for i,c in enumerate(cues):
            args+=['-threads','1','-i',out/'plates'/f'{i:04}.png']
            chain.append(f"[c{i}][{offset+i}:v]overlay={plates[i]['x']}:{plates[i]['y']}:"
                         f"enable='between(n,{c['from_frame']},{c['to_frame']-1})'[c{i+1}]")
    options=['-r',str(fps),'-fps_mode','cfr','-c:v','libx264','-threads','3','-preset','veryfast',
             '-crf','16','-pix_fmt','yuv420p','-colorspace','bt709','-color_trc','bt709',
             '-color_primaries','bt709','-movflags','+faststart']
    command=args+['-filter_complex',';'.join(chain),'-map',clean]+audio+options+[out/'clean.mp4']
    if cues:
        command+=['-map',f'[c{len(cues)}]']+audio+options+[out/'film.mp4']
    run(command)
    if not cues:os.link(out/'clean.mp4',out/'film.mp4')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ('plan','sources','out'):parser.add_argument(key,type=Path)
    a=parser.parse_args()
    out=a.out.resolve()
    out.mkdir(parents=True,exist_ok=True)
    if any(out.iterdir()):parser.error('请指定不存在或空的输出目录')
    start=time.monotonic()
    marks={}
    try:
        manifest=read(a.sources)
        edit,clips,cues=compile_edit(read(a.plan),manifest,a.sources.resolve().parent)
        if edit.get('move','none') not in ('none',*moves['NAMES']):
            raise ValueError('未知转场')
        if edit.get('reframe','fit') not in ('auto','fit'):
            raise ValueError('未知取景模式')
        if edit.get('caption_style','default') not in runpy.run_path(str(HERE/'captions/__init__.py'))['NAMES']:
            raise ValueError('未知字幕版式')
        layers=layer_tools['prepare'](edit,clips,out)
        cropper=None
        if edit.get('reframe')=='auto' and any(c['width']*edit['height']!=c['height']*edit['width'] for c in clips.values()):
            cropper=runpy.run_path(str(HERE/'reframe/auto.py'))['prepare'](edit,clips,out)
        # Save relative paths so the local project can be moved together.
        catalog=catalog_of(manifest)
        write(out/'sources.json',{'clips':[{**source,'path':os.path.relpath(clips[source['id']]['path'],out)}
            for source in catalog if source['id'] in clips]})
        write(out/'edit.json',edit)
        if edit.get('source_captions'):write(out/'caption_track.json',edit['caption_track'])
        write(out/'captions.json',{'cues':cues})
        srt='\n'.join(f"{i+1}\n{stamp(c['start'])} --> {stamp(c['end'])}\n{c['text']}\n" for i,c in enumerate(cues))
        (out/'film.srt').write_text(srt,encoding='utf8')
        plates=[]
        if cues:
            (out/'plates').mkdir()
            plates=render_plates(edit,clips,cues,out,cropper,layers)
        write(out/'layout.json',dict(width=edit['width'],height=edit['height'],fps=edit['fps'],
                                    frames=edit['frames'],layers=plates))
        marks['prepare_s']=round(time.monotonic()-start,3)
        master,levels=mix(edit,clips,out)
        marks['mix_s']=round(time.monotonic()-start-marks['prepare_s'],3)
        encode(edit,clips,cues,out,master,plates,cropper,layers)
        marks['total_s']=round(time.monotonic()-start,3)
        info={s:probe(out/s) for s in ('film.mp4','clean.mp4')}
        errors=[]
        for name,data in info.items():
            if (data['frames']!=edit['frames'] or abs(data['duration']-edit['duration'])>1/edit['fps']
                or data['width']!=edit['width'] or data['height']!=edit['height']):
                errors.append(name+' 输出尺寸、时长或帧数错误')
            if data['audio']!=bool(master) or master and abs(data['audio_duration']-edit['duration'])>1/edit['fps']:
                errors.append(name+' 音画时长不符')
        if master and not(-17<=levels[-1]['lufs']<=-15 and levels[-1]['peak_dbtp']<=-1.5):errors.append('音轨响度或真峰超标')
        result={'duration':edit['duration'],'frames':edit['frames'],'shots':len(edit['shots']),
                'input_sha256':{'plan':hashlib.sha256(a.plan.read_bytes()).hexdigest(),
                                'sources':hashlib.sha256(a.sources.read_bytes()).hexdigest()},
                'subtitle_count':len(cues),'errors':errors,'warnings':edit['warnings'],
                'audio_levels':levels,'plates':plates,'exports':info,'times':marks}
        write(out/'qc.json',result)
        if errors:raise ValueError('，'.join(errors))
        print(json.dumps({'film':str(out/'film.mp4'),'seconds':edit['duration'],'elapsed':marks['total_s']},ensure_ascii=False))
    except Exception as exc:
        write(out/'error.json',dict(error=str(exc),elapsed=round(time.monotonic()-start,3)))
        raise SystemExit(str(exc)) from exc

if __name__=='__main__':
    main()

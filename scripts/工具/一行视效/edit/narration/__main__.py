"""Rex Video 内部预览。仅新生成程序场景，默认用逐镜授权 WAV，显式 --voice espeak-cmn 试听合成。"""
import argparse
from array import array
import hashlib
import json
import math
import os
from pathlib import Path
import runpy
import subprocess
import sys
import time
import wave

HERE = Path(__file__).resolve().parent
sync_action = runpy.run_path(str(HERE/'action.py'))['choose']
editor = runpy.run_path(str(HERE.parent/'assemble.py'))
catalog = runpy.run_path(str(HERE.parents[1]/'styles/catalog.py'))
FF, RATE = editor['FF'], editor['RATE']
run, read, write, meter = (editor[k] for k in ('run','read','write','meter'))


def digest(file):
    with file.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()


def check(ok,msg):
    if not ok:
        raise ValueError(msg)


def generated(result):
    """Read only Rex Video scene stems. Never use existing video sound, a user clip or an auxiliary track."""
    result = result.resolve(strict=True)
    edit = read(result/'edit.json')
    source = {c['id']:c['path'] for c in read(result/'sources.json')['clips']}
    fps, segments, shots = edit['fps'], edit['timeline'], edit['shots']
    check(not any(edit.get(k) for k in ('sync_audio','source_captions','broll','narration')),
          '只接受新生成的纯程序画面，不叠外轨、实拍或已配音版本')
    check(fps in (24,30) and len(segments)==len(shots) and 1<=len(shots)<=6, '镜头时间线不完整')
    previous, stems, cuts = 0, [], []
    for i,(s,shot) in enumerate(zip(segments,shots),1):
        key = s['id']
        check(key==shot['id']==f'S{i:02}' and not s.get('burned_in'), '仅限 Rex Video 新生成的连续编号场景')
        folder = result.parent/key
        check(not folder.is_symlink() and (result/source[key]).resolve(strict=True)==folder/'film.mp4',
              f'{key} 不是同一次生成的程序镜头')
        scene = read(folder/'plan.json')
        route = scene.get('route','mechanical')
        check(route in catalog['NAMES'] and scene.get('sound') is True, f'{key} 缺少程序拟音记录')
        stem = folder/('foley.wav' if route in catalog['STYLES'] else 'fx.wav')
        check(stem.is_file() and not stem.is_symlink(), f'{key} 原始拟音不存在或不是本地文件')
        stems.append(stem)
        a,b,o = s['from_frame'],s['to_frame'],s['overlap_frames']
        check(all(type(v) is int for v in (a,b,o)) and a==previous-o and b-a==s['frames'] and
              0<=o<=(b-a)//3 and (i>1 or not o) and 0<=s['start']<s['end']<=scene['seconds']+.001
              and .7<=s['speed']<=1.5, f'{key} 非法时间线或源片区间')
        cuts.append(a+(o+1)//2)
        previous = b
    info = editor['probe'](result/'clean.mp4')
    check(previous==info['frames']==edit['frames'] and info['frame_rate']==f'{fps}/1'
          and (info['width'],info['height'])==(edit['width'],edit['height']), '净片与时间线不符')
    return edit,stems,cuts+[previous]


def script_for(edit,cuts,script):
    shots = edit['shots']
    lines = read(script)['shots'] if script else shots
    check(len(lines)==len(shots),'脚本必须逐镜对应，留白请将中英文字段同时留空')
    result = []
    for i,(s,item) in enumerate(zip(shots,lines)):
        check(item['id']==s['id'],'脚本镜号与原片不符')
        zh,en = (' '.join(item.get(k,'').split()) for k in ('caption','en'))
        check(bool(zh)==bool(en) and not any(ord(c)<32 for c in zh+en), f'{s["id"]} 需要配对的中英字幕')
        check(len(zh)<=100 and len(en)<=200, f'{s["id"]} 文本过长，请分句或缩短')
        result.append(dict(id=s['id'],caption=zh,en=en,wav=f'{i+1:02}.wav',from_frame=cuts[i],to_frame=cuts[i+1]))
        if item.get("anchor") is not None:
            result[-1]["anchor"] = item["anchor"]
    return result


def speech_track(lines,folder,out,fps,*,scenes=None,timeline=None,marks=None):
    per = RATE//fps
    pos, cues, timing = 0, [], []
    check(any(line['caption'] for line in lines),'没有可读的分镜文字，可编辑 script.json 后使用 --script')
    with wave.open(str(out/'voice.wav'),'wb') as track:
        track.setparams((1,2,RATE,0,'NONE',''))
        for i,row in enumerate(lines):
            if not row['caption']:
                continue
            file = folder/row['wav']
            check(file.is_file(),f'缺少第 {i+1} 句录音 {file.name}，请指定 --takes 或显式选择 --voice espeak-cmn')
            # Decode the WHOLE recording. No trim, speedup or terminal silence removal.
            data = array('h',subprocess.check_output(FF+['-protocol_whitelist','file','-f','wav','-i',file,
                               '-map','0:a:0','-ar',str(RATE),'-ac','1','-f','s16le','-']))
            a,b = row['from_frame']+2,row['to_frame']-2
            room = (b-a)*per
            check(len(data)<=room, f'{row["id"]} 录音 {len(data)/RATE:.3f} 秒，窗口仅 {room/RATE:.3f} 秒，拒绝截字')
            peak = max(map(abs,data),default=0)
            check(peak>32, f'{row["id"]} 录音为空或接近静音')
            gain = min(27000/peak, 2700/math.sqrt(sum(x*x for x in data)/len(data)))
            alignment = dict(mode="lead",reason="保留原版句首",start_frame=a)
            if scenes:
                alignment=sync_action(row,scenes[i],timeline[i],(marks or {}).get(row["wav"],[]),
                                      fps,len(data),RATE)
                a = alignment["start_frame"]
            start = a*per
            stop = start+len(data)
            track.writeframesraw(bytes(2*(start-pos)))
            track.writeframesraw(array('h',(round(x*gain) for x in data)).tobytes())
            pos = stop
            end = math.ceil(stop/per)
            timing.append(dict(id=row['id'],sha256=digest(file),samples=len(data),gain=round(gain,6),
                               from_sample=start,to_sample=stop,spare_samples=b*per-stop,alignment=alignment))
            cues.append(dict(text=row['caption'],en=row['en'],shot=i,from_frame=a,to_frame=end,start=a/fps,end=end/fps))
        track.writeframesraw(bytes(2*(lines[-1]['to_frame']*per-pos)))
    return cues,timing


def word_duck(timing,bed,voicefile,base,voice_gain):
    """At a synchronized transient, check the voice/foley margin before adding a local dip."""
    words=[t for t in timing if t.get("alignment",{}).get("mode") in ("matched","annotation")]
    if not words:
        return []
    def mono(file):
        return array('f',subprocess.check_output(FF+['-i',file,'-map','0:a:0','-ar',str(RATE),'-ac','1','-f','f32le','-']))
    fx,speech=mono(bed),mono(voicefile)
    result=[]
    for take in words:
        onset=take['from_sample']+take['alignment']['offset_ms']*(RATE//1000)
        start=max(take['from_sample'],onset-round(.04*RATE))
        end=min(take['to_sample'],onset+round(.13*RATE))
        def power(x):
            return 10*math.log10(max(1e-12,sum(v*v for v in x[start:end])/(end-start)))
        margin=power(speech)+voice_gain-power(fx)-base-20*math.log10(.4)
        result.append(dict(id=take['id'],from_sample=start,to_sample=end,margin_db=round(margin,3),
                           gain_db=round(max(-6,min(0,margin-11)),3)))
    return result


def mix_stems(edit,stems,timing,out):
    audio = {**edit,'timeline':[dict(s,audio=True) for s in edit['timeline']]}
    graph,label = editor['graph'](audio,{},True)
    args = []
    for s,stem in zip(audio['timeline'],stems):
        args += ['-ss',str(s['start']),'-t',str(s['end']-s['start']),'-protocol_whitelist','file','-f','wav','-i',stem]
    bed = out/'foley.wav'
    run(FF+args+['-filter_complex',graph,'-map',label,'-c:a','pcm_f32le',bed])
    raw,voice = meter(bed),meter(out/'voice.wav')
    check(raw['lufs'] is not None and raw['lufs']>-70 and voice['lufs'] is not None and voice['lufs']>-70,'声轨缺少有效信号')
    # Smooth 100 ms attack and 350 ms release around the exact samples of each utterance.
    depth='0'
    for t in timing:
        a,b=t['from_sample']/RATE,t['to_sample']/RATE
        depth=f'max({depth},clip((t-{a:.9f}+.1)/.1,0,1)*clip(({b:.9f}+.35-t)/.35,0,1))'
    base = min(0,-30-raw['lufs'])
    ducked = out/'ducked.wav'
    filt=f"asetnsamples=n=240:p=0,volume={base:.5f}dB,volume='1-.6*({depth})':eval=frame"
    focus=word_duck(timing,bed,out/'voice.wav',base,-21-voice["lufs"])
    for item in focus:
        if not item['gain_db']:
            continue
        a,b=item['from_sample']/RATE,item['to_sample']/RATE
        depth=1-10**(item['gain_db']/20)
        filt+=f",volume='1-{depth:.6f}*clip((t-{a:.8f}+.06)/.06,0,1)*clip(({b:.8f}+.16-t)/.16,0,1)':eval=frame"
    run(FF+['-i',bed,'-af',filt,'-c:a','pcm_f32le',ducked])
    pre = out/'premix.wav'
    chain = f'[1:a]pan=stereo|c0=c0|c1=c0,volume={-21-voice["lufs"]:.5f}dB[v];[v][0:a]amix=inputs=2:duration=first:normalize=0[m]'
    run(FF+['-i',ducked,'-i',out/'voice.wav','-filter_complex',chain,'-map','[m]','-c:a','pcm_f32le',pre])
    # Shorter release keeps transient consonants from pulling down the next syllable.
    # Verify the encoded AAC. Fall back to Rex Video's iterative mastering on an outlier.
    master = out/'dialogue.m4a'
    initial = meter(pre)
    gain = -15.2-initial['lufs']
    filt = (f'aresample=192000,volume={gain:.3f}dB,alimiter=limit=.777:attack=2:release=20:'
            'level=false:latency=true,aresample=48000')
    run(FF+['-i',pre,'-af',filt,'-c:a','aac','-b:a','256k',master])
    trial = meter(master)
    levels = [initial,dict(**trial,gain_db=round(gain,3),limit=.777,release_ms=20)]
    if not (-17<=trial['lufs']<=-15 and trial['peak_dbtp']<=-1.5):
        master,retry = editor['mix']({**edit,'sync_audio':str(pre)}, {},out)
        levels.extend(retry)
    write(out/'levels.json',dict(foley=raw,voice_mono=voice,foley_base_gain_db=base,spoken_gain_ratio=.4,word_focus=focus,
                                 ducked=meter(ducked),master_attempts=levels))
    check(master and -17<=levels[-1]['lufs']<=-15 and levels[-1]['peak_dbtp']<=-1.5,'母带响度或真峰不合格')
    return master


def export(result,edit,out,cues,master):
    write(out/'captions.json',dict(cues=cues))
    stamp=editor['stamp']
    srt='\n'.join(f"{i+1}\n{stamp(c['start'])} --> {stamp(c['end'])}\n{c['text']}\n" for i,c in enumerate(cues))
    (out/'film.srt').write_text(srt,encoding='utf8')
    (out/'plates').mkdir()
    os.environ['KA_CAPTION']=edit.get('caption_style','default')
    plates=json.loads(run([sys.executable,'-EBP',HERE.parent/'plates.py',out]))
    write(out/'layout.json',dict(layers=plates))
    args,chain,label = ['-i',result/'clean.mp4','-i',master],[], '[0:v:0]'
    for i,(c,plate) in enumerate(zip(cues,plates)):
        args+=['-i',out/plate['path']]
        chain.append(f"{label}[{i+2}:v]overlay={plate['x']}:{plate['y']}:enable='between(n,{c['from_frame']},{c['to_frame']-1})'[v{i}]")
        label=f'[v{i}]'
    video=out/'film.mp4'
    run(FF+args+['-filter_complex',';'.join(chain),'-map',label,'-map','1:a:0','-map_metadata','-1',
                '-c:v','libx264','-threads','2','-crf','16','-preset','veryfast','-pix_fmt','yuv420p',
                '-c:a','copy','-metadata','comment=Rex Video internal narration preview','-movflags','+faststart',video])
    return video


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('result',type=Path)
    p.add_argument('new_dir',type=Path)
    p.add_argument('--script',type=Path,help='逐镜中英文 script.json')
    p.add_argument('--no-action-sync',action='store_true',help='关闭动作对位，复现原版逐镜开头读句')
    mode=p.add_mutually_exclusive_group()
    mode.add_argument('--takes',type=Path,help='授权的逐句 WAV 目录，默认 RESULT/recordings')
    mode.add_argument('--voice',choices=['espeak-cmn'],help='仅本机普通话机器音技术预览')
    args=p.parse_args()
    result,out=args.result.resolve(),args.new_dir.resolve()
    if out==result or result in out.parents or out.exists():
        p.error('请在原片目录之外新建独立输出目录')
    out.mkdir(parents=True)
    t=time.monotonic()
    try:
        edit,stems,cuts=generated(result)
        lines=script_for(edit,cuts,args.script)
        write(out/'script.json',dict(shots=lines))
        folder=args.takes or result/'recordings'
        engine=dict(engine='external-wav')
        if args.voice:
            folder=out/'takes'
            folder.mkdir()
            r=subprocess.run([sys.executable,'-IB',HERE/'cmn.py',folder],capture_output=True,text=True,
                            input=json.dumps([row['caption'] for row in lines],ensure_ascii=False))
            check(not r.returncode,r.stderr[-500:])
            engine=json.loads(r.stdout)
        write(out/'voice.json',engine)
        scenes=None if args.no_action_sync else [read(result.parent/r['id']/'plan.json') for r in lines]
        cues,timing=speech_track(lines,folder,out,edit['fps'],scenes=scenes,timeline=edit['timeline'],
                                marks=engine.get('word_events'))
        write(out/'timing.json',dict(rate=RATE,segments=timing))
        view={**edit,'narration':engine['engine'],'shots':[dict(s,caption=row['caption'],en=row['en'])
                    for s,row in zip(edit['shots'],lines)]}
        write(out/'edit.json',view)
        master=mix_stems(view,stems,timing,out)
        video=export(result,view,out,cues,master)
        info=editor['probe'](video)
        levels=meter(video)
        check(info['frames']==edit['frames'] and info['frame_rate']==f"{edit['fps']}/1" and info['audio']
              and (info['width'],info['height'])==(edit['width'],edit['height'])
              and abs(info['audio_duration']-edit['frames']/edit['fps'])<=1/edit['fps'],'输出音画时钟不符')
        check(-17<=levels['lufs']<=-15 and levels['peak_dbtp']<=-1.5,'成片响度或真峰未通过')
        report=dict(preview_only=True,engine=engine['engine'],elapsed_s=round(time.monotonic()-t,3),
                    inputs=dict(clean=digest(result/'clean.mp4'),edit=digest(result/'edit.json'),foley=list(map(digest,stems))),
                    output=digest(video),probe=info,levels=levels,caption_count=len(cues),cut_frames=cuts,
                    aligned=sum(t['alignment']['mode']!='lead' for t in timing),
                    timestamps_valid=all(c['from_frame']*RATE//edit['fps']==u['from_sample'] and
                                         0<=c['to_frame']*RATE//edit['fps']-u['to_sample']<RATE//edit['fps']
                                         for c,u in zip(cues,timing)),errors=[])
        check(report['timestamps_valid'],'字幕与录音时间不符')
        write(out/'qc.json',report)
        print(json.dumps(dict(film=str(video),**levels),ensure_ascii=False))
    except Exception as exc:
        write(out/'error.json',dict(error=str(exc),elapsed_s=round(time.monotonic()-t,3)))
        raise SystemExit(str(exc)) from exc


if __name__=='__main__':
    main()

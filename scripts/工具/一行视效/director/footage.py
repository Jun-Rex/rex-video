"""Prepare shot-indexed source records. Preserve original source clocks and captions."""
from pathlib import Path
import copy
import json
import runpy
import subprocess

ROOT=Path(__file__).resolve().parents[1]
def module(relative):
    return runpy.run_path(str(ROOT/relative))

def save(path,data):
    path.write_text(json.dumps(data,indent=2,ensure_ascii=False,allow_nan=False))

def discover(path,out,prompt,split_scenes=False):
    catalog=module('catalog/make_catalog.py')
    listing=out/'catalog.json'
    if path.is_dir():
        images={'.jpg','.jpeg','.png','.webp'}
        if any(p.suffix.lower() in images and p.is_file() and not p.is_symlink() for p in path.iterdir()):
            paths=module('catalog/photo/__init__.py')['prepare'](path,out/'photos',prompt)
            save(listing,catalog['catalog'](paths))
        else:
            save(listing,catalog['catalog'](path))
    elif path.suffix.lower() in ('.mov','.mp4'):
        if not split_scenes:
            save(listing,catalog['catalog']([path]))
        else:
            detection=module('catalog/multicut/__init__.py')['analyze'](path)
            save(out/'detected.json',detection)
            spec=module('edit/assemble.py')['probe'](path)
            clips=[]
            for i,s in enumerate(detection['scenes']):
                length=round(s['end']-s['start'],6)
                key=f'take{i+1:02}'
                clips.append(dict(id=key,title=key,path=str(path),width=spec['width'],height=spec['height'],
                                  duration=length,offset=s['start'],origin_duration=spec['duration'],audio=spec['audio'],
                                  sample_at=s['sample_at'],event_source='signals'))
            save(listing,dict(clips=clips))
    else:return path
    return listing


def original_clock(plan,clips,out):
    """A single input with multiple virtual takes maps back to one real video."""
    pool={s['id']:s for s in clips}
    compiled=copy.deepcopy(plan)
    for shot in compiled['shots']:
        asset=pool[shot['id']]
        for key in ('start','end'):
            shot[key]=round(shot[key]+asset['offset'],6)
        shot['id']='master'
    first=clips[0]
    source=out/'master.json'
    save(source,dict(clips=[dict(id='master',path=first['path'],duration=first['origin_duration'],title='长片原轨')]))
    return compiled,source


def time_options(data, prompt, span, keep):
    """Present feasible phrase sets. The model still decides which story to keep."""
    import itertools, math, re
    if not span or not keep:return []
    groups=data['groups']
    m=re.search(r'([1-9一二三四五六七八九两])(?:个)?(?:表达完整的|完整的?)?(?:句组|段话)',prompt)
    count=len(keep)
    if m:
        value=m[1].replace('两','二')
        count=int(value) if value.isdigit() else '一二三四五六七八九'.index(value)+1
    if not 0<count<=len(groups) or math.comb(len(groups),count)>50000:return []
    goal=(span[0]+span[1])/2
    candidates=[]
    for combo in itertools.combinations(groups,count):
        seconds=sum(g['seconds'] for g in combo)
        if not span[0]-1e-5<=seconds<=span[1]+1e-5:continue
        ids=[g['id'] for g in combo]
        candidates.append((len(set(keep)-set(ids)),abs(seconds-goal),ids,round(seconds,3)))
    return [dict(keep=g,seconds=t) for _,_,g,t in sorted(candidates)[:12]]


def speech_plan(video,srt_path,out,prompt,infer,span,timer):
    talk=module('director/talkcuts/__init__.py')
    staging=out/'speech-cuts'
    data=talk['prepare'](video,srt_path,staging)
    system=(ROOT/'director/talkcuts/system.txt').read_text()+json.dumps(data,ensure_ascii=False)
    for attempt in ('model','revision'):
        job=out/attempt
        infer(job,prompt,system)
        raw=(job/'output.txt').read_text()
        try:
            plan,src=talk['compile_plan'](video,srt_path,raw,prepared=staging)
        except (ValueError,KeyError,TypeError) as exc:
            save(job/'preflight.json',dict(blocking=True,feedback=str(exc)))
            if attempt=='revision':raise
            system+=' 请纠正上一次输出：'+raw+'。问题：'+str(exc)
            continue
        timing=timer['check'](plan,span)
        save(job/'timing.json',timing)
        save(job/'preflight.json',dict(blocking=False,issues=[]))
        if timing['within_budget'] or attempt=='revision':break
        system+=f" 上一版 {raw} 时长 {timing['estimated_s']} 秒。优先保全句子，重选接近 {span} 秒的组合。"
        feasible=time_options(data,prompt,span,json.loads(raw).get('keep'))
        if feasible:
            save(job/'time-options.json',feasible)
            system+=' 计时器提供以下达标的完整句组候选。请对照原文选其中语义最连贯的一组，只输出 keep 数组和 tighten:true，勿返回秒数。'+json.dumps(feasible)
    save(out/'talk-sources.json',src)
    return job,plan,out/'talk-sources.json'


def recut(previous,prompt,out,infer):
    api=module('director/recut/__init__.py')
    system,message=api['prepare'](previous,prompt)
    for attempt in ('model','revision'):
        job=out/attempt
        infer(job,message,system)
        raw=(job/'output.txt').read_text()
        try:
            plan,source=api['apply'](previous,raw,prompt=prompt)
        except (ValueError,KeyError,TypeError) as exc:
            save(job/'preflight.json',dict(blocking=True,feedback=str(exc)))
            if attempt=='revision':raise
            system+=' 上一次请求未通过：'+str(exc)+'。请纠正后只给 JSON。'
            continue
        save(job/'preflight.json',dict(blocking=False,issues=[]))
        return job,plan,source


def batch_describe(source,folder):
    """Keep each original row. Never let the visual model replace the transcript."""
    folder.mkdir()
    api=module('catalog/shortlist/__init__.py')
    clips=json.loads(source.read_text())['clips']
    readings=[]
    for i,group in enumerate(api['batches'](clips)):
        part=folder/f'part-{i+1:02}'
        file=part.with_suffix('.json')
        save(file,{'clips':group})
        subprocess.run(['python3','-IB',ROOT/'catalog/describe.py',file,part],check=True)
        readings.append(json.loads((part/'described.json').read_text())['clips'])
    joined=api['merge'](clips,readings)
    save(folder/'described.json',{'clips':joined})
    save(folder/'receipt.json',dict(groups=len(readings),originals=len(clips)))
    return joined


def illustrate(folder,plan,source,text,out,infer):
    api=module('director/insert/__init__.py')
    out.mkdir()
    if folder.is_dir():
        refs=discover(folder,out,text)
        root=folder
        assets=json.loads(refs.read_text())['clips']
        if any(c.get('event_source')=='signals' for c in assets):
            subprocess.run(['python3','-IB',ROOT/'catalog/describe.py',refs,out/'inventory'],check=True)
            refs=out/'inventory/described.json'
    else:
        refs=folder
        root=None
    ctx=api['prepare'](refs,plan,source,text,root=root)
    save(out/'context.json',ctx)
    if not ctx['slots'] or not ctx['assets']:
        save(out/'status.json',dict(note='无合适的插镜候选，保留原轨'))
        return None
    job=out/'model'
    infer(job,ctx['message'],ctx['system'])
    result=api['compile_layers'](ctx,(job/'output.txt').read_text())
    file=out/'inserts.json'
    save(file,result)
    return str(file) if result['layers'] else None

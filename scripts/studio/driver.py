"""Offline frame jobs. Data describes every scene. The current AI owns creative decisions."""
import copy
import hashlib
import json
import math
import os
from pathlib import Path
import re
import runpy
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
BRAND = runpy.run_path(str(HERE/'brand.py'))
GUIDES = runpy.run_path(str(HERE/'directions.py'))
KINDS = ('preset', 'html', 'svg', 'canvas', 'three', 'jsx')
FORMATS = ('mp4', 'mov', 'webm', 'png')
FIELDS = {'width','height','fps','format','background','preview'}
SCENE_FIELDS = {'brand','kind','preset','source','seconds','props'}


def modules():
    for name in ('presets', 'community'):
        module = runpy.run_path(str(HERE / name / '__init__.py'))
        yield name, module


def catalog():
    return {key: dict(value, backend='jsx' if name=='community' else 'html')
            for name, module in modules() for key, value in module['catalog']().items()}


def describe(prompt=''):
    return dict(kinds=KINDS, formats=FORMATS, presets=catalog(),
                directions=GUIDES['catalog'](),suggestions=GUIDES['suggest'](prompt),
                brand='Optional brand {name,colors,fonts,motion,logo,tokens}. Layer project, variant, scene. Use false to opt out.',
                inspection='audit_frames adds zero-based frame numbers to visual review. DOM layout checked for every rendered frame.',
                scene='Choose kind + source or kind=preset + preset + props. Set seconds per scene.',
                timing='Render(ctx) uses local frame, time, progress, width, height, duration, fps, props, cues, pulse.',
                output='Even width/height 64..4096, <=9437184 pixels, 1..60 fps. Use preview:true or variants to review first.',
                select='Submit a NEW studio job with previous and decision {select:id,patches:[{scene:0,props:{...}}]}.',
                docs='docs/studio.md')


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def save(path,value):
    path.write_text(json.dumps(value,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding='utf-8')


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def check(obj, keys):
    if not isinstance(obj,dict) or set(obj)-keys:
        raise ValueError('需要 JSON 对象，仅支持 '+', '.join(sorted(keys)))


def normalize(raw):
    check(raw,FIELDS | {'scenes','variants','brand','audit_frames'})
    out=dict(width=1280,height=720,fps=30,format='mp4',background='#10131a',preview=False)
    out.update(copy.deepcopy(raw))
    w,h,fps=out['width'],out['height'],out['fps']
    if any(type(x)!=int or x%2 or not 64<=x<=4096 for x in (w,h)) or w*h>9437184:
        raise ValueError('请使用 64–4096 的偶数宽高，总像素不超过 9437184')
    if type(fps)!=int or not 1<=fps<=60:
        raise ValueError('fps 需要 1 至 60 的整数')
    if out['format'] not in FORMATS or not re.fullmatch('#[a-fA-F0-9]{6}',out['background']):
        raise ValueError('format 支持 mp4、mov、webm、png，background 为 #RRGGBB')
    if type(out['preview'])!=bool or ('scenes' in raw)==('variants' in raw):
        raise ValueError('请提供 scenes 或 variants 二选一，preview 需要布尔值')
    if 'variants' in raw:
        if not isinstance(raw['variants'],list) or not 2<=len(raw['variants'])<=4:
            raise ValueError('variants 支持 2 到 4 个候选')
        out['preview']=True
    if 'brand' in out:
        out['brand']=BRAND['layer'](out['brand'])
    requested=out.get('audit_frames',[])
    if not isinstance(requested,list) or any(type(i)!=int or i<0 for i in requested):
        raise ValueError('audit_frames 需要非负整数数组，帧号从 0 开始')
    versions=options(out)
    ids=set()
    for opt in versions:
        check(opt,{'id','scenes','brand'})
        if 'brand' in opt:
            opt['brand']=BRAND['layer'](opt['brand'])
        name=opt.get('id','')
        if not re.fullmatch('[a-zA-Z][a-zA-Z0-9_-]{0,31}',name) or name.casefold() in ids:
            raise ValueError('候选 ID 应以字母开头且不重复，限 32 位英文、数字、下划线或连字符')
        ids.add(name.casefold())
        scenes=opt.get('scenes')
        if not isinstance(scenes,list) or not 1<=len(scenes)<=64:
            raise ValueError('每个方向需要 1–64 个镜头')
        for scene in scenes:
            check(scene,SCENE_FIELDS)
            if 'brand' in scene:
                scene['brand']=BRAND['layer'](scene['brand'])
            kind=scene.get('kind')
            if kind not in KINDS or not isinstance(scene.get('props',{}),dict):
                raise ValueError('未知镜头类型或 props 不是对象')
            secs=scene.get('seconds')
            if type(secs) not in (int,float) or not .1<=secs<=120:
                raise ValueError('每个镜头需给出 seconds，范围 0.1 至 120')
            k='preset' if kind=='preset' else 'source'
            if ('source' in scene)==('preset' in scene) or not isinstance(scene.get(k),str) or not scene[k].strip():
                raise ValueError('请给出 '+k+'，预设和源码不能混用')
            if k=='preset' and scene[k] not in catalog():
                raise ValueError('未知预设 '+scene[k]+'，请运行 catalog')
        total=offsets(scenes,fps)[-1]
        if requested and max(requested)>=total:
            raise ValueError(f'audit_frames 超过 {name} 的最后一帧 {total-1}')
    return out


def options(plan):
    if 'variants' in plan:
        return plan['variants']
    return [dict(id='main',scenes=plan['scenes'])]


def offsets(scenes,fps):
    # Quantize cumulative time, not each clip in isolation.
    total=0
    result=[0]
    for scene in scenes:
        total+=scene['seconds']
        n=math.floor(total*fps+0.5)
        if n<=result[-1] or total>600:
            raise ValueError('每镜至少一帧，成片最多 600 秒')
        result.append(n)
    return result


def resolve(spec,identity=None):
    if spec['kind']!='preset':
        return dict(kind=spec['kind'],source=spec['source'],props=spec.get('props',{}))
    for name,mod in modules():
        if spec['preset'] in mod['catalog']():
            props=BRAND['prepare'](spec,identity,'html' if name=='presets' else 'jsx')
            return mod['build'](spec['preset'],props)
    raise ValueError('没有此预设')


def select(plan,decision):
    check(decision,FIELDS | {'select','patches','reason','append','brand','audit_frames'})
    key=decision.get('select','main')
    choice=next((o for o in options(plan) if o['id']==key),None)
    if not choice:
        raise ValueError('选择的 id 不在原作业中')
    updated={k:decision.get(k,plan[k]) for k in FIELDS}
    updated['preview']=decision.get('preview',False)
    updated['scenes']=copy.deepcopy(choice['scenes'])
    if any('brand' in layer for layer in (plan,choice,decision)):
        updated['brand']=BRAND['merge'](*(layer.get('brand',{}) for layer in (plan,choice,decision)))
    if 'audit_frames' in decision:
        updated['audit_frames']=decision['audit_frames']
    patches=decision.get('patches',[])
    if not isinstance(patches,list):
        raise ValueError('patches 必须是数组')
    for patch in patches:
        check(patch,SCENE_FIELDS | {'scene'})
        i=patch.get('scene')
        if type(i)!=int or not 0<=i<len(updated['scenes']):
            raise ValueError('scene 从 0 开始编号，不能超出原场景')
        dst=updated['scenes'][i]
        if 'source' in patch:
            dst.pop('preset',None)
        if 'preset' in patch:
            dst.pop('source',None)
        for k in patch.keys()-{'scene'}:
            if k=='brand' and patch[k] is not False:
                dst[k]=BRAND['merge'](dst.get(k,{}),patch[k])
            elif k=='props':
                if not isinstance(patch[k],dict):
                    raise ValueError('props 必须是对象')
                dst[k]={**dst.get(k,{}),**patch[k]}
            else:
                dst[k]=patch[k]
    if 'append' in decision:
        if not isinstance(decision['append'],list):
            raise ValueError('append 需要镜头数组')
        updated['scenes'].extend(decision['append'])
    result=normalize(updated)
    if 'audit_frames' not in decision and plan.get('audit_frames'):
        # Keep a manual checkpoint on the same object and phase after a retime.
        old=offsets(choice['scenes'],plan['fps'])
        new=offsets(result['scenes'],result['fps'])
        restored=set()
        for frame in plan['audit_frames']:
            i=next(i for i in range(len(old)-1) if frame<old[i+1])
            phase=(frame-old[i])/max(1,old[i+1]-old[i]-1)
            restored.add(new[i]+round(phase*(new[i+1]-new[i]-1)))
        result['audit_frames']=sorted(restored)
    return result


def sample(total):
    return sorted({round((total-1)*j/5) for j in range(6)})


def call(cmd,log,timeout,env=None):
    with log.open('w',encoding='utf-8') as f:
        process=subprocess.run(cmd,stdin=subprocess.DEVNULL,stdout=f,stderr=subprocess.STDOUT,timeout=timeout,env=env)
    if process.returncode:
        msg=log.read_text(encoding='utf-8',errors='replace').strip()[-600:]
        raise RuntimeError(f'{log.name} · {msg or "执行失败"}')


def render(option,plan,folder,global_frames,cues):
    fps=plan['fps']
    timeline=offsets(option['scenes'],fps)
    folder.mkdir()
    wanted=set(sample(timeline[-1]))|set(plan.get('audit_frames',[]))
    for start,end in zip(timeline,timeline[1:]):
        wanted.update((start,(start+end-1)//2,end-1))
    snapshots=[]
    issues=[]
    scenes=[]
    for i,scene in enumerate(option['scenes']):
        start,end=timeline[i:i+2]
        frames=sorted(k-start for k in wanted if start<=k<end) if plan['preview'] else list(range(end-start))
        identity=BRAND['resolved'](plan.get('brand',{}),option.get('brand',{}),scene.get('brand',{}))
        spec=resolve(scene,identity)
        if (scene.get('preset')=='glass-dashboard' and not spec['props'].get('metric')
                and len(spec['props']['items'])>1):
            issues.append(dict(code='metric_detail_only',severity='note',frame=start,end=end-1,scene=i,
                variant=option['id'],message='没有汇总口径，已保留各项原值。'))
        spec['brand']=identity
        scenes.append(dict(index=i,start=start,end_exclusive=end,kind=scene['kind'],
                           preset=scene.get('preset'),brand=BRAND['visible_summary'](identity),
                           overrides=sorted((scene.get('props') or {}).keys())))
        if spec['kind']=='jsx' and not (os.getenv('REX_VIDEO_STUDIO_MODULES') or os.getenv('REX_VIDEO_REMOTION_MODULES') or os.getenv('KA_REMOTION_MODULES') or os.getenv('BRUSH')):
            raise ValueError('JSX 需要本机已安装的 React 和 Remotion，见 docs/studio-jsx.md')
        local=[dict(c,global_t=c['t'],global_frame=c['frame'],frame=c['frame']-start,t=c['t']-start/fps)
               for c in cues if start-fps<=c['frame']<end]
        spec.update(width=plan['width'],height=plan['height'],seconds=(end-start)/fps,fps=fps,cues=local,
                    frames=frames+[frames[0]])
        prefix=f'scene-{i:02d}'
        path=folder/(prefix+'.json')
        save(path,spec)
        free=shutil.disk_usage(folder).free
        if free<64*1024*1024+len(frames)*1024:
            raise ValueError('目标磁盘剩余空间不足')
        with tempfile.TemporaryDirectory(dir=folder) as temp:
            # Node receives only rendering settings. User code runs in an offline, isolated browser.
            env={k:v for k,v in os.environ.items() if k in (
                'HOME','PATH','TMPDIR','TEMP','TMP','LANG','LC_ALL','SystemRoot','WINDIR',
                'PLAYWRIGHT_PATH','CHROME_PATH','PLAYWRIGHT_BROWSERS_PATH','BRUSH',
                'REX_VIDEO_STUDIO_MODULES','REX_VIDEO_REMOTION_MODULES','KA_REMOTION_MODULES','DISPLAY','XDG_RUNTIME_DIR')}
            call(['node',HERE/'render.mjs',path,temp],folder/(prefix+'.log'),45+len(frames)*3,env)
            layout=read(Path(temp)/'layout.json')
            save(folder/(prefix+'-layout.json'),layout)
            scenes[-1]['checked']=layout['checked']
            for issue in layout['issues']:
                a=start+issue['frame']
                b=start+issue.get('end',issue['frame'])
                issues.append(dict(issue,variant=option['id'],frame=a,end=b,scene=i))
                # Make short incidents visible to the host without retaining the full sequence.
                if len(issues)<=24:
                    wanted.update((a,b,(a+b)//2))
            for index in frames:
                png=Path(temp)/f'{index:06d}.png'
                number=index+start
                if number in wanted:
                    screen=folder/f'{number:06d}.png'
                    if global_frames is None:
                        png.rename(screen)
                    else:
                        shutil.copyfile(png,screen)
                    snapshots.append(dict(frame=number,scene=i,path=str(screen)))
                if global_frames is not None:
                    png.rename(global_frames/f'{number:06d}.png')
    return dict(id=option['id'],frames=snapshots,cuts=timeline[1:-1],frame_count=timeline[-1],layout_issues=issues,scenes=scenes)


def load_parent(job):
    old=read(job/'rex-video.json')
    project=job/'project.json'
    if (not old.get('ok') or old.get('mode')!='studio' or old.get('job')!=str(job)
            or old.get('project_sha256')!=digest(project)):
        raise ValueError('原作业未完成、已移动或计划已变，请用原始目录或重新提交计划')
    return old,normalize(read(project))


def audio_brief(job,wav):
    wav=Path(wav)
    dest=job/'audio-brief.json'
    call([sys.executable,'-EBP',HERE/'beats.py',wav,'600','60',dest],job/'audio-brief.log',180)
    data=read(dest)
    return dict(path=str(dest),sha256=digest(wav),analyzed_s=data['analyzed_s'],tempo=data['tempo'],
                action_times=[cue['t'] for cue in data['cues'][:80]],
                cut_times=[anchor['t'] for anchor in data['cuts'][:80]],
                pauses=data['pauses'][:30])


def produce(req,job):
    decision=req['decision']
    previous=req.get('previous')
    wav=req.get('audio')
    if previous:
        old,original=load_parent(Path(previous))
        plan=select(original,decision)
        if old.get('audio'):
            wav=wav or read(Path(previous)/'request.json').get('audio')
            if not wav or digest(Path(wav))!=old['audio_sha256']:
                raise ValueError('原音轨已变，换音请新建作业')
            if not req.get('audio'):
                save(job/'request.json',dict(req,audio=wav))
    else:
        plan=normalize(decision)
    save(job/'project.json',plan)
    run=job/'run'
    run.mkdir()
    versions=options(plan)
    response=dict(director='host',project=str(job/'project.json'),project_sha256=digest(job/'project.json'),
                  width=plan['width'],height=plan['height'],fps=plan['fps'],format=plan['format'],
                  audio=bool(wav),ids=[v['id'] for v in versions])
    if previous:
        response.update(selected=decision.get('select','main'),previous=previous)
    fps=plan['fps']
    longest=max(offsets(v['scenes'],fps)[-1] for v in versions)
    cues=[]
    if wav:
        audio=Path(wav)
        if audio.suffix.lower()!='.wav' or not audio.is_file():
            raise ValueError('请提供有权使用的本地 WAV 文件')
        response['audio_sha256']=digest(audio)
        if req.get('prepared_audio') and req['prepared_audio']!=response['audio_sha256']:
            raise ValueError('分析后音轨已变，请重新分析')
        call([sys.executable,'-EBP',HERE/'beats.py',audio,str(longest/fps),str(fps),run/'beats.json'],run/'beats.log',180)
        cues=read(run/'beats.json')['cues']
        response['beats']=str(run/'beats.json')
    review=run/'review'
    review.mkdir()
    with tempfile.TemporaryDirectory(dir=run) as temp:
        frames=None
        if not plan['preview']:
            if plan['format']=='png':
                frames=run/'frames'
                frames.mkdir()
            else:
                frames=Path(temp)
        galleries=[render(v,plan,run/('variant-'+v['id']),frames,cues) for v in versions]
        save(run/'design.json',dict(variants=[{'id':v['id'],'scenes':v['scenes']} for v in galleries]))
        response['design']=str(run/'design.json')
        save(run/'frames.json',dict(width=plan['width'],height=plan['height'],fps=fps,variants=galleries))
        call([sys.executable,'-EBP',HERE/'review.py',run/'frames.json',review],run/'review.log',180)
        report=read(review/'report.json')
        board=review/'board.jpg'
        response.update(board=str(board),board_sha256=digest(board),report=str(review/'report.json'),
                        review=report['issues'])
        response['sheet_hashes']={p.name:digest(p) for p in sorted(review.glob('*.jpg'))}
        if (review/'seams.jpg').is_file():
            response['seams']=str(review/'seams.jpg')
        if plan['preview']:
            return dict(response,state='awaiting_selection')
        out=run/'result'
        out.mkdir()
        if wav and digest(Path(wav))!=response['audio_sha256']:
            raise ValueError('渲染期间原音轨已变')
        encoded=runpy.run_path(str(HERE/'encode.py'))['encode'](
            frames,out,dict(plan,frame_count=longest,audio=wav))
        response['review'].extend(encoded.get('review',[]))
        master=Path(encoded['master'])
        response.update(video=encoded['video'],master=str(master),seconds=longest/fps,
                        frame_count=longest,sha256=digest(Path(encoded['video'])),
                        encoding=str(out/'encode.json'))
        if master.is_file():
            response['master_sha256']=digest(master)
        else:
            save(run/'png-hashes.json',[digest(master/f'{i:06d}.png') for i in range(longest)])
        state='review' if any(not isinstance(i,dict) or i.get('severity')!='note' for i in response['review']) else 'ready'
        return dict(response,state=state)


def verify(job,state):
    for name,expected in state.get('sheet_hashes',{}).items():
        path=(job/'run/review'/name).resolve()
        if not path.is_relative_to(job/'run/review') or digest(path)!=expected:
            raise ValueError('抽帧对照已变动，请核对素材')

    for key,sha in [('project','project_sha256'),('board','board_sha256'),('video','sha256'),('master','master_sha256')]:
        if key not in state:
            continue
        p=Path(state[key]).resolve()
        if not p.is_relative_to(job):
            raise ValueError('输出位于作业范围外')
        if key=='master' and state.get('format')=='png':
            hashes=read(job/'run/png-hashes.json')
            if len(hashes)!=state['frame_count'] or any(
                    digest(p/f'{i:06d}.png')!=value for i,value in enumerate(hashes)):
                raise ValueError('PNG 序列已变动')
        elif digest(p)!=state[sha]:
            raise ValueError(key+' 已变动，请检查文件')
    return state

"""Headless UTF-8 interface for AI hosts. No server, credentials or browser UI."""
import argparse,contextlib,hashlib,json,os,re,runpy,subprocess,sys,time
from pathlib import Path
ROOT=Path(__file__).resolve().parent
STUDIO=ROOT.parents[1]/'studio'/'driver.py'
MODES=('studio','auto','generate','edit','revise','forge','replay')
FILE_ARGS={'audio':'--audio','media':'--media','previous':'--revise','plan':'--replay','texture':'--texture','approved_script':'--approved-script','reuse_transcript':'--reuse-transcript','illustrate':'--illustrate'}
BOOL_ARGS=('split_scenes','source_captions','talk','transcribe','blender','match_mix')
FIELDS={'brand','audit_frames','director','decision','prompt','out','mode','word_captions',*FILE_ARGS,*BOOL_ARGS}
VERSION='rex-video/1'
def read(path):
    return json.loads(path.read_text(encoding='utf-8'))
def write(path,data):
    temp=path.with_suffix('.tmp')
    temp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    os.replace(temp,path)
def response(ok,state,**obj):
    return dict(protocol=VERSION,ok=ok,state=state,**obj)
def emit(data):
    print(json.dumps(data,ensure_ascii=False,separators=(',',':')),flush=True)
def schema():
    s={'type':'string','minLength':1}
    props=dict(director={'const':'host'},decision={'type':'object','description':'Host scenes, shots, changes or a restricted drawing source. Omit to request a brief.'},prompt={**s,'maxLength':4000},out={**s,'description':'New local output directory'},mode={'enum':MODES},
               word_captions={'enum':['highlight','karaoke','simple']})
    props.update(brand={'type':'object','description':'Optional Studio identity, no file paths'},
                 audit_frames={'type':'array','items':{'type':'integer','minimum':0}})
    props.update({k:s for k in FILE_ARGS})
    props.update({k:{'type':'boolean'}for k in BOOL_ARGS})
    return dict(protocol=VERSION,studio=runpy.run_path(str(STUDIO))['describe'](),tool='rex_video',description='Create a local video or edit authorized footage with one prompt. Does not publish.',
        inputSchema=dict(type='object',properties=props,required=['out'],additionalProperties=False,
            allOf=[{'if':{'required':['mode'],'properties':{'mode':{'const':m}}},'then':{'required':[k]}} for m,k in [('edit','media'),('revise','previous'),('replay','plan')]]+
            [{'if':{'not':{'required':['mode'],'properties':{'mode':{'const':'replay'}}}},'then':{'required':['prompt']}}]),
        outputSchema=dict(type='object',required=['protocol','ok','state'],properties=dict(protocol={'const':VERSION},ok={'type':'boolean'},state={'enum':['ready','review','awaiting_selection','awaiting_decision','running','failed','invalid','unavailable']},job=s,video=s,review={'type':'array'},error=s)),
        invocation=['rex-video','run','--json-stdin'])
def nonempty(r,k):
    return isinstance(r.get(k),str) and r[k].strip() and '\0' not in r[k]
def normalize(r):
    if not isinstance(r,dict):raise ValueError('输入应为单个 JSON 对象')
    if set(r)-FIELDS:raise ValueError('未知参数 '+', '.join(sorted(set(r)-FIELDS)))
    for key in r:
        if key=='decision':
            if not isinstance(r[key],dict) or not r[key]:raise ValueError('decision 应为非空 JSON 对象')
            json.dumps(r[key],allow_nan=False)
        elif key=='brand':
            if not isinstance(r[key],dict):raise ValueError('brand 需要对象')
        elif key=='audit_frames':
            if not isinstance(r[key],list) or any(type(i)!=int or i<0 for i in r[key]):
                raise ValueError('audit_frames 需要从 0 开始的整数数组')
        elif key=='director':
            if r[key]!='host':raise ValueError('请求只能选择 host，其他导演由本机设置决定')
        elif key in BOOL_ARGS:
            if type(r[key]) is not bool:raise ValueError(key+' 需要布尔值')
        elif not nonempty(r,key):raise ValueError(key+' 需要非空字符串')
    mode=r.get('mode') or ('studio' if {'brand','audit_frames'} & r.keys() else 'revise' if 'previous' in r else 'edit' if 'media' in r else 'generate' if 'texture' in r else 'auto')
    if mode not in MODES:raise ValueError('不支持的调用类型')
    if mode in ('auto','generate','forge') and re.search(r'(?:从|只用|只剪|请把|把|拿|使用)(?:我(?:的|给的)?|这段|这条|给定的|所给的|已拍好的)?(?:原片|原视频|拍摄素材|素材文件夹|原素材|已有素材)(?:中|里|剪|的镜头|拼|选|截|取|切)',r.get('prompt','')):
        raise ValueError('要求从原片选段，请在 edit 模式明确指定 media，不能用新生成画面代替')
    if 'prompt' in r and len(r['prompt'])>4000:raise ValueError('原句过长')
    if not nonempty(r,'out'):raise ValueError('需要新目录 out')
    if mode!='replay' and not nonempty(r,'prompt'):raise ValueError('需要 1 至 4000 字符的原句')
    if 'word_captions'in r and r['word_captions'] not in ('highlight','simple','karaoke'):raise ValueError('逐词字幕模式无效')
    required={'revise':'previous','edit':'media','replay':'plan'}.get(mode)
    if required and required not in r:raise ValueError(mode+' 需要 '+required)
    allowed=dict(studio={'audio','previous','brand','audit_frames'},auto=set(),forge=set(),generate={'texture','blender','match_mix'},edit={'media','illustrate','word_captions','approved_script','reuse_transcript',*BOOL_ARGS},revise={'previous','blender','match_mix'},replay={'plan','media','blender','source_captions','match_mix'})
    extra=set(r)-{'mode','out','prompt','director','decision'}-allowed[mode]
    if extra:raise ValueError(mode+' 不适用 '+', '.join(sorted(extra)))
    if mode=='replay' and {'prompt','decision','director'} & r.keys():raise ValueError('重放只读计划，改片使用 revise')
    opts=[]
    for key,flag in FILE_ARGS.items():
        if key in r:
            path=Path(r[key]).expanduser().resolve(strict=True)
            if mode!='studio' and key=='previous' and (path/'rex-video.json').is_file():
                prior=result(path)
                if not prior['ok'] or not prior.get('edit'):raise ValueError('复用目标没有可重剪的时间线')
                path=Path(prior['edit']).parents[2]
            opts.extend((flag,str(path)))
    if 'word_captions'in r:opts.extend(('--word-captions',r['word_captions']))
    opts.extend('--'+k.replace('_','-') for k in BOOL_ARGS if r.get(k))
    return mode,opts
def detect(folder):
    # Resolve nested auto decisions without trusting arbitrary paths in an old receipt.
    for _ in range(2):
        info=read(folder/'receipt.json')
        if info.get('job') not in ('generated','catalogue'):return folder
        folder=folder/info['job']
    return folder
def result(job):
    job=job.resolve()
    status=job/'rex-video.json'
    status_data=read(status) if status.is_file() else {}
    folder=job/'run' if status_data else job
    if status_data and status_data.get('state') in ('failed','running','awaiting_decision'):
        if status_data['state']=='running':
            try:os.kill(status_data['pid'],0)
            except ProcessLookupError:return response(False,'failed',job=str(job),error='执行进程已退出，未收到终态回执')
        return status_data
    if status_data.get('mode')=='studio':
        return runpy.run_path(str(STUDIO))['verify'](job,status_data)
    receipt=folder/'receipt.json'
    if not receipt.is_file():return response(False,'unavailable',job=str(job),error='尚无任务回执')
    info=read(receipt)
    if not info.get('file'):
        why=info.get('unsupported') or info.get('detail',{}) or info.get('failed')
        if isinstance(why,dict):why=why.get('feedback') or why.get('issues')
        return response(False,'failed',job=str(job),receipt=str(receipt),error=str(why or '未导出影片'),code=info.get('code') or 'no_export')
    video=(folder/info['file']).resolve()
    if not video.is_relative_to(folder.resolve()) or not video.is_file() or not video.stat().st_size:
        return response(False,'failed',job=str(job),error='回执指向的影片不在作业目录或不存在')
    hashes=info.get('sha256',{})
    expected=hashes.get(info['file']) if isinstance(hashes,dict) else hashes
    with video.open('rb') as f:digest=hashlib.file_digest(f,'sha256').hexdigest()
    if (expected or info.get('film_sha256')) not in (None,digest):return response(False,'failed',job=str(job),error='影片已变动，不能复用原回执')
    selected=detect(folder)
    review=list(info.get('review',[]))
    if info.get('within_budget') is False:review.append('成片时长超出用户预算')
    if selected!=folder:
        for item in read(selected/'receipt.json').get('review',[]):
            if item not in review:review.append(item)
    for item in status_data.get('review',[]):
        if item not in review:review.append(item)
    res=selected/'render/result'
    extras={}
    for label,path in [('edit',res/'edit.json'),('fcpxml',res/'exchange/timeline.fcpxml'),('srt',res/'film.srt'),('word_video',selected/'words/film.mp4'),('blender',selected/'blender/timeline.blend'),('remotion',selected/'render/editable/Remotion工程/编辑说明.md')]:
        if path.is_file() and path.stat().st_size:extras[label]=str(path)
    if (selected/'attempts.json').is_file():
        label=read(selected/'receipt.json')['selected']
        if label not in ('model','redraw','repair','host'):raise ValueError('未知组件来源')
        program=selected/label/'source.kav'
        if program.is_file():extras['component']=str(program)
        review.append('二维程序动画，无声。请核对动作和构图。')
    duration=subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',video],text=True).strip()
    if status_data.get('director'):extras['director']=status_data['director']
    return response(True,'review' if review else 'ready',job=str(job),mode=status_data.get('mode',info.get('mode')),seconds=round(float(duration),6),video=str(video),receipt=str(receipt),sha256=digest,review=review,**extras)
def run(r, pending=None):
    mode,opts=normalize(r)
    job=Path(r['out']).expanduser().resolve()
    provider=('replay' if mode=='replay' else 'host' if 'decision' in r
              else r.get('director',os.getenv('REX_VIDEO_DIRECTOR','host')))
    target=job/'run'
    status=job/'rex-video.json'
    r=dict(r,mode=mode,out=str(job))
    for key in FILE_ARGS.keys() & r.keys():
        r[key]=str(Path(r[key]).expanduser().resolve(strict=True))
    if provider not in ('host','glimmer','command','replay'):
        raise ValueError('未知的导演配置')
    if provider=='host' and r.get('illustrate'):
        raise ValueError('宿主剪辑请把插镜与原片放在同一授权目录，按 clips 编号编排')
    if pending is None:
        job.mkdir(parents=True,exist_ok=False)
        write(job/'request.json',r)
        write(status,response(False,'running',mode=mode,job=str(job),pid=os.getpid()))
    if mode=='studio':
        start=time.monotonic()
        if pending and (job/'decision.json').exists():raise ValueError('本作业已提交，请先查询 result')
        try:
            driver=runpy.run_path(str(STUDIO))
            if r.get('decision'):
                d=dict(r['decision'])
                if 'brand' in r:
                    d['brand']=driver['BRAND']['merge'](d.get('brand',{}),r['brand'])
                if 'audit_frames' in r:d['audit_frames']=r['audit_frames']
                r=dict(r,decision=d)
            if not r.get('decision'):
                state=response(True,'awaiting_decision',job=str(job),mode=mode,director='host',
                    brief=dict(driver['describe'](r['prompt']),prompt=r['prompt']),next=['rex-video','submit',str(job),'--json-stdin'])
                if 'brand' in r:
                    api=driver['BRAND']
                    state['identity']=api['visible_summary'](api['resolved'](r['brand']))
                if 'audit_frames' in r:state['audit_frames']=r['audit_frames']
                if r.get('audio'):
                    state['audio_brief']=driver['audio_brief'](job,r['audio'])
                if r.get('previous'):
                    _,prior=driver['load_parent'](Path(r['previous']))
                    state['ids']=[v['id'] for v in driver['options'](prior)]
            else:
                with (job/'decision.json').open('x',encoding='utf-8') as f:
                    json.dump(r['decision'],f,ensure_ascii=False,indent=2,allow_nan=False)
                write(status,response(False,'running',mode=mode,job=str(job),pid=os.getpid()))
                if pending and pending.get('audio_brief'):
                    r['prepared_audio']=pending['audio_brief']['sha256']
                values=driver['produce'](r,job)
                state=response(True,job=str(job),mode=mode,**values)
        except FileExistsError as exc:
            if exc.filename==str(job/'decision.json'):raise ValueError('已有一次提交，请用 result 查询')
            state=response(False,'failed',job=str(job),mode=mode,error='同名作业文件已存在')
        except (ValueError,TypeError,KeyError,IndexError,RuntimeError,OverflowError,ImportError,OSError,subprocess.SubprocessError) as exc:
            state=response(False,'failed',job=str(job),mode=mode,error=str(exc))
        state['elapsed']=round(time.monotonic()-start,3)
        write(status,state)
        return state
    if provider=='host':
        api=runpy.run_path(str(ROOT/'host_plan.py'))
        if pending is None:
            try:
                with (job/'prepare.log').open('x') as log,contextlib.redirect_stdout(log):
                    guide=api['brief'](r,job)
                    suggestions=runpy.run_path(str(STUDIO.with_name('directions.py')))['suggest'](r['prompt'])
                    if suggestions:guide['suggestions']=suggestions
            except (OSError,ValueError,TypeError,KeyError,RuntimeError,OverflowError,subprocess.SubprocessError) as exc:
                state=response(False,'failed',job=str(job),mode=mode,director=provider,error=str(exc))
                write(status,state)
                return state
            pending=response(True,'awaiting_decision',job=str(job),mode=mode,director=provider,
                             brief=guide,next=['rex-video','submit',str(job),'--json-stdin'])
            write(status,pending)
        else:
            guide=pending['brief']
        if 'decision' not in r:
            return pending
        plan,media=api['compile_plan'](r,guide)
        # Only one submission can start a render for this job.
        with (job/'decision.json').open('x',encoding='utf-8') as f:
            json.dump(r['decision'],f,ensure_ascii=False,indent=2,allow_nan=False)
        cmd=api['command'](job,r,guide,plan,media)
    else:
        cmd=[sys.executable,'-IB',ROOT/'director_main.py']
        if mode in ('auto','forge'):
            cmd=[sys.executable,'-EBP' if mode=='forge' else '-IB',
                 ROOT/'creative'/('auto.py' if mode=='auto' else 'forge_run.py')]
        cmd.extend(['--out',str(target),*opts])
        if 'prompt' in r:cmd.extend(['--',r['prompt']])
    write(status,response(False,'running',mode=mode,job=str(job),director=provider,pid=os.getpid()))
    try:
        with (job/'process.log').open('x') as log, contextlib.ExitStack() as scope:
            if provider=='glimmer' and mode not in ('auto','forge'):
                import fcntl
                runtime=Path(os.environ.get('KA_ASSETS',Path.home()/'.local/share/rex-video'))
                if not runtime.is_dir():raise ValueError('本地运行环境未找到，请先执行 rex-video doctor')
                lock=scope.enter_context(Path(os.environ.get('KA_MODEL_LOCK',runtime/'director.lock')).open('a'))
                fcntl.flock(lock,fcntl.LOCK_EX)
            start=time.monotonic()
            proc=subprocess.run(cmd,stdout=log,stderr=subprocess.STDOUT,stdin=subprocess.DEVNULL,
                                env=dict(os.environ,REX_VIDEO_DIRECTOR=provider))
        if proc.returncode:
            err=result(target) if (target/'receipt.json').exists() else {}
            msg=err.get('error') or (job/'process.log').read_text(errors='replace').strip().split('\n')[-1][:320] or '未收到最终回执'
            state=response(False,'failed',job=str(job),mode=mode,error=msg,code=err.get('code','engine'),log=str(job/'process.log'))
        else:
            state=result(target);state.update(job=str(job),mode=mode)
            if provider=='host' and guide.get('review') and state['ok']:
                state['review'].extend(x for x in guide['review'] if x not in state['review'])
                state['state']='review'
        state['elapsed']=round(time.monotonic()-start,3)
    except (OSError,ValueError,KeyError,subprocess.SubprocessError) as exc:
        state=response(False,'failed',job=str(job),mode=mode,error=str(exc))
    state['director']=provider
    write(status,state);return state


def submit(job,decision):
    job=job.expanduser().resolve(strict=True)
    pending=read(job/'rex-video.json')
    if pending.get('state')!='awaiting_decision' or pending.get('job')!=str(job):
        raise ValueError('这个作业不在等待决策，请用 result 查看进度或选择新目录')
    request=read(job/'request.json')
    if request.get('out')!=str(job):raise ValueError('作业路径已改变')
    return run(dict(request,decision=decision,director='host'),pending)


def strict(pairs):
    d={}
    for k,v in pairs:
        if k in d:raise ValueError('重复字段 '+k)
        d[k]=v
    return d
class Parser(argparse.ArgumentParser):
    def error(self,msg):raise ValueError(msg)
def brand_flags(parser):
    parser.add_argument('--brand',type=Path,help='本地品牌 JSON 或设计令牌文件')
    parser.add_argument('--logo',type=Path,help='已经授权的 PNG、WebP 或 JPEG 文件')
    parser.add_argument('--audit-frames',help='额外检查的帧号，英文逗号分隔')


def apply_brand(args,decision):
    brand=args.pop('brand',None)
    logo=args.pop('logo',None)
    audit=args.pop('audit_frames',None)
    if brand or logo:
        import base64
        data=json.loads(brand.read_text(encoding='utf-8-sig'),object_pairs_hook=strict) if brand else {}
        if not isinstance(data,dict):raise ValueError('--brand 应为 JSON 对象')
        if '$schema' in data or 'color' in data or 'semantic' in data:
            data={'tokens':data}
        if logo:
            ext={'.png':'png','.jpg':'jpeg','.jpeg':'jpeg','.webp':'webp'}.get(logo.suffix.lower())
            if not ext or logo.stat().st_size>2250000:raise ValueError('标志需要不超过 2.25 MB 的 PNG、JPEG 或 WebP')
            prev=data.get('logo') or {}
            data['logo']=dict(prev,src='data:image/'+ext+';base64,'+base64.b64encode(logo.read_bytes()).decode('ascii'))
        merge=runpy.run_path(str(STUDIO))['BRAND']['merge']
        decision['brand']=merge(decision.get('brand',{}),data)
    if audit:
        decision['audit_frames']=[int(f) for f in audit.split(',')]


def render_args(args):
    p=Parser(prog='rex-video render',description='渲染本地自包含场景或参数化预设')
    group=p.add_mutually_exclusive_group(required=True)
    group.add_argument('source',type=Path,nargs='?')
    group.add_argument('--preset')
    p.add_argument('--kind',choices=['html','svg','canvas','three','jsx'])
    p.add_argument('--size',default='1280x720')
    p.add_argument('--fps',type=int,default=30)
    p.add_argument('--seconds',type=float,default=5)
    p.add_argument('--format',choices=['mp4','png','webm','mov'],default='mp4')
    p.add_argument('--background',default='#10131a')
    p.add_argument('--audio',type=Path)
    brand_flags(p)
    p.add_argument('--props',type=Path)
    p.add_argument('--preview',action='store_true')
    p.add_argument('--out',required=True)
    a=p.parse_args(args)
    if not re.fullmatch(r'\d+[xX×]\d+',a.size):
        raise ValueError('--size 示例 1080x1440')
    width,height=map(int,re.split('[xX×]',a.size))
    if a.preset:
        if a.kind:raise ValueError('--preset 不与 --kind 同用')
        scene={'kind':'preset','preset':a.preset}
        if not a.props:
            info=runpy.run_path(str(STUDIO))['catalog']().get(a.preset)
            if not info:raise ValueError('预设不存在，请查看 catalog')
            scene['props']=info['example']
    else:
        kind=a.kind or {'.html':'html','.htm':'html','.svg':'svg','.js':'canvas',
                        '.tsx':'jsx','.jsx':'jsx'}.get(a.source.suffix.lower())
        if not kind:raise ValueError('无法从文件名识别场景，使用 --kind')
        scene=dict(kind=kind,source=a.source.read_text(encoding='utf-8-sig'))
    if a.props:
        scene['props']=json.loads(a.props.read_text(encoding='utf-8'),object_pairs_hook=strict)
    decision=dict(width=width,height=height,fps=a.fps,format=a.format,preview=a.preview,
                  background=a.background,scenes=[dict(scene,seconds=a.seconds)])
    if a.preset and not a.props and (a.brand or a.logo):
        for k in ('accent','colors','highlight'):
            scene['props'].pop(k,None)
    apply_brand(vars(a).copy(),decision)
    spec=dict(mode='studio',director='host',prompt='本地预设 '+a.preset if a.preset else '本地场景 '+a.source.name,
              decision=decision,out=a.out)
    if a.audio:spec['audio']=str(a.audio)
    return spec


def main():
    cmd,*args=sys.argv[1:]
    if cmd=='catalog':
        registry=runpy.run_path(str(ROOT/'styles/catalog.py'))
        emit(dict(protocol=VERSION,studio=runpy.run_path(str(STUDIO))['describe'](),routes=[dict(id=k,name=v,example=registry['STYLES'].get(k,{}).get('example')) for k,v in registry['NAMES'].items()]))
        return 0
    if cmd=='schema':emit(schema());return 0
    if cmd=='doctor':
        data=runpy.run_path(str(ROOT/'doctor.py'))['doctor'](ROOT)
        emit(data);return 0 if data.get('ok',False) else 1
    p=Parser(prog='rex-video '+cmd)
    if cmd=='directions':
        p.add_argument('prompt',nargs='?')
        p.add_argument('--id')
        arg=p.parse_args(args)
        guide=runpy.run_path(str(STUDIO))['GUIDES']
        info=guide['detail'](arg.id) if arg.id else {}
        if arg.id and not info:raise ValueError('未找到该行业，运行 directions 查看编号')
        emit(dict(protocol=VERSION,directions=guide['catalog'](),suggestions=guide['suggest'](arg.prompt or ''),detail=info))
        return 0
    if cmd=='proof':
        p.add_argument('job',type=Path)
        p.add_argument('--out',type=Path,required=True)
        p.add_argument('--sizes',default='1280x720,720x960,540x960')
        a=p.parse_args(args)
        state=runpy.run_path(str(STUDIO.with_name('proof.py')))['proof'](a.job,a.sizes,a.out)
    elif cmd=='render':
        state=run(render_args(args))
    elif cmd=='submit':
        p.add_argument('job',type=Path)
        group=p.add_mutually_exclusive_group(required=True)
        group.add_argument('--json-stdin',action='store_true')
        group.add_argument('--decision',type=Path)
        a=p.parse_args(args)
        state=submit(a.job,json.load(sys.stdin,object_pairs_hook=strict) if a.json_stdin else json.loads(a.decision.read_text(encoding='utf-8'),object_pairs_hook=strict))
    elif cmd=='result':
        p.add_argument('job',type=Path)
        state=result(p.parse_args(args).job)
    else:
        p.add_argument('prompt',nargs='?')
        p.add_argument('--json-stdin',action='store_true')
        brand_flags(p)
        p.add_argument('--mode',choices=MODES)
        p.add_argument('--director',choices=['host'])
        p.add_argument('--decision',type=Path,help='当前 AI 给出的分镜或剪辑表 JSON 文件')
        for k in [*FILE_ARGS,'out','word_captions']:p.add_argument('--'+k.replace('_','-'))
        for k in BOOL_ARGS:p.add_argument('--'+k.replace('_','-'),action='store_true',default=None)
        a=vars(p.parse_args(args));use_json=a.pop('json_stdin')
        a={k:v for k,v in a.items() if v is not None}
        if use_json:
            mode=a.pop('mode',None)
            if a:raise ValueError('--json-stdin 只能搭配 --mode')
            a=json.load(sys.stdin,object_pairs_hook=strict)
            if mode:
                if not isinstance(a,dict) or a.get('mode',mode)!=mode:raise ValueError('两处 mode 不一致')
                a['mode']=mode
        elif 'decision' in a:
            a['decision']=json.loads(a['decision'].read_text(encoding='utf-8'),object_pairs_hook=strict)
        if not use_json and any(k in a for k in ('brand','logo','audit_frames')):
            if a.setdefault('mode','studio')!='studio':
                raise ValueError('用 --mode studio 搭配品牌或额外抽帧')
            settings={}
            apply_brand(a,settings)
            a.update(settings)
        state=run(a)
    emit(state)
    return 0 if state['ok'] else 3 if state['state']=='running' else 1
if __name__=='__main__':
    try:sys.exit(main())
    except (ValueError,TypeError,OSError,KeyError,RuntimeError,OverflowError,subprocess.SubprocessError) as exc:
        emit(response(False,'invalid',error=str(exc)));sys.exit(2)

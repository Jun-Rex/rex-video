"""One-line procedural commission, isolated renderer, visual review, and private local registry."""
from pathlib import Path
import runpy,time,json,hashlib,argparse,sys,shutil,re
ROOT=Path(__file__).resolve().parent
ask=runpy.run_path(str(ROOT/'forge_prompt.py'))
write=ask['api']['write']
def sha(s):return hashlib.sha256(s.encode()).hexdigest()
def validate(code,job,w,h,seconds):
    try:draw=runpy.run_path(str(ROOT/'forge/paint.py'))['render']
    except ModuleNotFoundError as exc:
        if exc.name not in ('numpy','PIL'):raise
        raise ValueError('Forge 渲染需要在当前 Python 环境准备 NumPy 与 Pillow') from exc
    report=draw(code,job,width=w,height=h,seconds=seconds)
    if report['blank_frames']>report['frames']*.15 or report['motion']['changed_frames']<.4*report['frames']:
        raise ValueError('空帧过多或运动不足，请让主体持续可见并有明确运动')
    if report['code_sha256']!=sha(code):raise ValueError('程序版本已变化')
    return {k:v for k,v in report.items() if k!='per_frame'}
def check_source(answer):
    if re.search('https?://|copyright|SPDX|©|sourceMappingURL',answer,re.I):
        raise ValueError('发现来源或权利标记，需要另审')
def rights_record(code,source,**details):
    return dict(source=source,**details,sha256=sha(code),external_assets=[],
                permissions='仅检查绘图指令与来源记录，成片使用权须另行确认。',
                checks=['provenance','closed drawing language','no external assets','runtime sandbox','all frames decoded','motion'])
def audit(stage,code):
    # Retain provenance of prior attempts. Never label a command response as verified weights.
    if not (stage/'elapsed.json').exists():raise ValueError('来源记录缺失')
    m=json.loads((stage/'elapsed.json').read_text())
    answer=(stage/'output.txt').read_bytes().decode('utf-8')
    if sha(answer)!=m.get('sha256'):raise ValueError('导演答复摘要不符')
    provider=m.get('provider','glimmer')
    if provider=='command' and m.get('ok') is True:
        rights=rights_record(code,'configured command',provider=provider)
    elif provider=='glimmer' and m.get('model')=='Muse-Glimmer-1.5-30B-Uncensored-oQ6e':
        rights=rights_record(code,'local model',provider=provider,model=m['model'])
    else:raise ValueError('实际模型回执不符')
    parsed=answer.strip()
    if parsed.startswith('```') and parsed.endswith('```'):parsed='\n'.join(parsed.splitlines()[1:-1])
    if code!=parsed+'\n':raise ValueError('源文件不匹配')
    check_source(answer)
    return rights
def make(d,prompt,seconds,vertical,library=None,prior=None,review=True):
    start=time.monotonic();d.mkdir(parents=True)
    w,h=(720,1280) if vertical else (1280,720)
    stages=[]
    def save():write(d/'attempts.json',stages)
    previous=''
    for i in range(2):
        name=('model','repair')[i]
        if not i and prior:
            stage=prior.resolve();code=(stage/'source.kav').read_text()
            if prompt!=(stage/'prompt.txt').read_text():raise ValueError('重用首答需同一原句')
        else:
            stage=d/name;code=ask['write_code'](stage,prompt,previous)+'\n'
        item=dict(stage=name,source=str(stage),code=sha(code));stages.append(item);save()
        try:report=validate(code,d/(name+'-film'),w,h,seconds);rights=audit(stage,code)
        except (ValueError,RuntimeError) as ex:
            item.update(error=str(ex));save()
            if i:raise
            previous='\n初次程序如下。\n'+code+'\n渲染或审核未通过：'+str(ex)[:490]+'。完整重写，保持原要求。';continue
        item.update(accepted=True);save();break
    chosen=(name,code,report,rights)
    if review:
        critique="""你是动画审片师，图为同一条片子的六个时间点。只给 JSON 对象，字段 observation 写可见的构图、主体、背景、运动证据，不可臆造图外内容，improve 写是否有实质问题需要再绘制（布尔），direction 写一条直接可执行的具体改进建议，控制在120字。对照原始需求，不必追求写实。"""
        raw=ask['api']['ask'](d/'critique',prompt,critique,[d/(name+'-film')/'preview.jpg'],460)
        try:
            note=json.loads(raw);write(d/'visual.json',note)
            if note['improve'] is True and note['direction']:
                stage=d/'redraw'
                new=ask['write_code'](stage,prompt,'\n你最初写的程序是\n'+code+'\n六帧实画面和审片意见已附：'+raw+'。保留优点，按照具体意见调整。只给完整脚本。',[d/(name+'-film')/'preview.jpg'])+'\n'
                item=dict(stage='redraw',source=str(stage),code=sha(new));stages.append(item);save()
                rc=validate(new,d/'redraw-film',w,h,seconds);ok=audit(stage,new)
                item.update(accepted=True);save()
                vote=ask['api']['ask'](d/'choice',prompt,'图一和图二各展示一个版本的六帧抽样。逐项看主体、构图、动作、提示词对应和穿帮，选择效果更好的版本，不能因顺序偏袒版本。仅返回 JSON 对象，pick 数值 1 或 2，reason 简短说明。',[d/(name+'-film')/'preview.jpg',d/'redraw-film/preview.jpg'],450)
                pref=json.loads(vote);write(d/'pick.json',pref)
                if pref['pick']==2:chosen=('redraw',new,rc,ok)
        except (ValueError,TypeError,RuntimeError,KeyError) as ex:
            stages.append(dict(stage='review',error=str(ex)));save()
    name,code,report,rights=chosen
    digest=sha(code);film=d/(name+'-film')/'film.mp4'
    receipt=dict(prompt=prompt,selected=name,file=str(film.relative_to(d)),engine='Rex Video Forge',width=w,height=h,seconds=seconds,elapsed=round(time.monotonic()-start,3),reused=bool(prior),rights=rights,film_sha256=hashlib.sha256(film.read_bytes()).hexdigest())
    write(d/'receipt.json',receipt)
    if library:
        target=library/digest
        if not target.exists():
            target.mkdir(parents=True)
            (target/'source.kav').write_text(code)
            write(target/'manifest.json',dict(**receipt,job=str(d.resolve())))
            shutil.copyfile(film.parent/'preview.jpg',target/'preview.jpg')
        elif sha((target/'source.kav').read_text())!=digest:raise ValueError('本地库中有不同版本，拒绝覆盖')
    print(film)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('prompt',nargs='?');p.add_argument('--out',type=Path,required=True);p.add_argument('--prior',type=Path)
    p.add_argument('--seconds',type=int,choices=range(3,13));p.add_argument('--wide',action='store_true');p.add_argument('--library',type=Path)
    p.add_argument('--reuse',type=Path);p.add_argument('--no-review',action='store_true');a=p.parse_args()
    if a.reuse:
        info=json.loads((a.reuse/'manifest.json').read_text())
        code=(a.reuse/'source.kav').read_text()
        if sha(code)!=info['rights']['sha256']:raise ValueError('已入库组件发生变化')
        wide=a.wide or info['width']>info['height']
        validate(code,a.out,1280 if wide else 720,720 if wide else 1280,a.seconds or info['seconds']);print(a.out/'film.mp4')
    else:
        text=a.prompt or (a.prior/'prompt.txt').read_text() if a.prior else a.prompt
        if not text:p.error('请写一句中文提示')
        g=re.search(r'(1[0-2]|[3-9三四五六七八九十])\s*秒',text)
        seconds=6 if not g else int(g[1]) if g[1].isdigit() else '零一二三四五六七八九十'.index(g[1])
        make(a.out,text,a.seconds or seconds,not a.wide and not re.search('横[版屏]|16:9',text),a.library,a.prior,not a.no_review)

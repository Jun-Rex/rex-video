"""Visual critique of an actual Rex Video sculpt render. All proposals are bounded data patches."""
import argparse,copy,hashlib,json,math,os,runpy,subprocess,time
from pathlib import Path
HERE=Path(__file__).resolve().parents[1]
local=runpy.run_path(str(HERE/'local.py'))
write=local['write']
def contact(film,target):
    n=int(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=nb_frames','-of','csv=p=0',film]).split(b',')[0])
    selected='+'.join(f'eq(n\\,{round((n-1)*k/5)})' for k in range(6))
    subprocess.run(['ffmpeg','-nostdin','-v','error','-threads','2','-i',film,'-vf',f'select={selected},scale=334:-2,tile=3x2:padding=3:color=gray','-frames:v','1','-q:v','1',target],check=True)
def patch(plan,reply):
    out=copy.deepcopy(plan)
    spec=out['scenes'][0]['prompt']
    ids={v[0]:v for v in spec['parts']}
    if not isinstance(reply,dict) or set(reply)-{'observation','parts','move','cam'}:raise ValueError('只给 observation,parts,move,cam')
    if not isinstance(reply.get('observation'),str):raise ValueError('缺少观察')
    def vector(a,n,limit):
        if not isinstance(a,list) or len(a)!=n or not all(type(q) in (int,float) and math.isfinite(q) and abs(q)<=limit for q in a):raise ValueError('数值向量越界')
        return a
    for uid,values in reply.get('parts',{}).items():
        if uid not in ids or not isinstance(values,dict):raise ValueError('未知部件')
        item=ids[uid]
        for key,v in values.items():
            i={'size':3,'pos':4,'rot':6}[key]
            if i==6 and len(item)==5:item.append('clay')
            if i==6 and len(item)==6:item.append([0,0,0])
            if i==3 and any(x<=0 for x in v):raise ValueError('尺寸须大于零')
            item[i]=vector(v,3,360 if i==6 else 20)
    for row in reply.get('move',[]):
        target=next((r for r in spec.get('move',[]) if r[:2]==row[:2]),None)
        if not target:raise ValueError('不能添加新轨道')
        target[2:]=vector(row[2:],len(target)-2,720)
    if 'cam' in reply:spec['cam']=vector(reply['cam'],4,180)
    if spec==plan['scenes'][0]['prompt']:raise ValueError('未建议有效参数变更')
    return out
def render(ka,out,plan):
    write(out/'decision.json',plan)
    with (out/'render.log').open('x') as log:
        subprocess.run([ka/'rex-video','--replay',out/'decision.json','--out',out/'job'],stdout=log,stderr=subprocess.STDOUT,check=True)
    contact(out/'job/render/result/film.mp4',out/'frames.jpg')
def run(old,output):
    t=time.monotonic()
    ka=Path(os.environ.get('KA_ENGINE_ROOT',HERE.parent))
    old=old.resolve()
    meta=json.loads((old/'receipt.json').read_text())
    base=old/meta['decision']
    plan=json.loads((base/'output.txt').read_text())
    if len(plan['scenes'])!=1 or plan['scenes'][0]['route']!='sculpt':raise ValueError('仅支持本机生成的单个 sculpt 镜头')
    source=(base/'prompt.txt').read_text()
    shot=plan['scenes'][0];spec=shot['prompt']
    if isinstance(spec,str):spec=json.loads(spec);shot['prompt']=spec
    output.mkdir(parents=True,exist_ok=True)
    spec['fit']=False
    before=output/'before'
    if (before/'job/receipt.json').exists():
        if json.loads((before/'decision.json').read_text())!=plan:raise ValueError('输入不同，请新建目录')
        if (output/'model').exists():raise FileExistsError('已有模型回答，请新建目录')
        contact(before/'job/render/result/film.mp4',before/'frames.jpg')
    else:
        before.mkdir()
        render(ka,before,plan)
    prompt='原始需求：'+source+'\n当前场景：'+json.dumps(spec,ensure_ascii=False,separators=(',',':'))+'\n请对照图中六帧从左至右、从上至下检查最明显的画面或组装缺陷。保留原设计和动作，做必要的参数修复。'
    system="""你是三维动画质检师。请先看真实六帧，再结合尺寸核对相交、悬空、遮挡、错轴、动作与构图。仅用下列 JSON 字段回答。observation 填看到的具体证据和问题，parts 填对象，键为现有 id，值为含 pos、size、rot 中需要更改字段的对象，数值向量 [x,y,z]。move 可省，若改已存在的移动轨道要复用原格式和关键帧数量，可选 cam 数组。其余顶层字段禁止。只写需修改部分，别新增部件或轨道，颜色材质保持不变。position 是中心点，size 全宽高深。注意相邻件需要贴合，运动期间也不能与外壳相撞，保证主要部件可见。\n"""+(ka/'styles/sculpt/director.txt').read_text().split('cam=')[-1]
    for stage in ('model','revision'):
        raw=local['ask'](output/stage,prompt,system,[before/'frames.jpg'],1100)
        try:reply=json.loads(raw);edited=patch(plan,reply)
        except (ValueError,KeyError,TypeError) as exc:
            write(output/stage/'error.json',dict(reason=str(exc)))
            if stage=='revision':raise
            system+=' 上次提议不合法，问题是'+str(exc)+'。请精简并更正。';continue
        after=output/'after';after.mkdir()
        render(ka,after,edited)
        def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
        a,b=(sha(o/'job/render/S01/capture/scene.mjs') for o in (before,after))
        if a!=b:raise ValueError('两次渲染器版本不一致')
        write(output/'review.json',dict(input=source,answer=stage,same_engine_sha256=a,auto_fit=False,seconds=time.monotonic()-t,observation=reply['observation']))
        return
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('job',type=Path);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    run(a.job,a.out)

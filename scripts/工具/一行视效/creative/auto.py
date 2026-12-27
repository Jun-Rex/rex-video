"""Try the local scene library. Ask the configured director to inspect actual frames before accepting the result."""
import argparse,contextlib,hashlib,json,os,runpy,subprocess,sys,time
from pathlib import Path

here=Path(__file__).resolve().parent
local=runpy.run_path(str(here/'local.py'))
contact=runpy.run_path(str(here/'review/revise.py'))['contact']
write=local['write']

def run():
    ka=Path(os.environ.get('KA_ENGINE_ROOT',here.parent))
    p=argparse.ArgumentParser(description='在本机检查现有场景出片效果。若主体和必要动作缺失，则尝试编写新的二维程序。')
    p.add_argument('prompt')
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--library',type=Path)
    a=p.parse_args()
    provider=os.environ.get('REX_VIDEO_DIRECTOR','host')
    if provider not in ('command','glimmer'):
        p.error('宿主模式请通过 rex-video run 提交 decision')
    d=a.out.resolve();d.mkdir(parents=True)
    t=time.monotonic()
    env=os.environ.copy()
    with contextlib.ExitStack() as stack:
        if provider=='glimmer':
            import fcntl
            home=Path(env.get('KA_ASSETS',Path.home()/'.local/share/rex-video'))
            lock=Path(env.get('KA_MODEL_LOCK',home/'director.lock'))
            f=stack.enter_context(lock.open('a'))
            fcntl.flock(f,fcntl.LOCK_EX)
        attempt=subprocess.run([ka/'rex-video','--out',d/'catalogue','--',a.prompt])
    def result(folder):
        info=json.loads((d/folder/'receipt.json').read_text())
        src=d/folder/info['file']
        if not src.is_file():raise ValueError('未导出影片')
        return src
    def record(folder,review):
        src=result(folder)
        write(d/'receipt.json',dict(route='scene' if folder=='catalogue' else 'forge',job=folder,
              elapsed=round(time.monotonic()-t,3),prompt=a.prompt,file=str(src.relative_to(d)),review=review,
              sha256=hashlib.sha256(src.read_bytes()).hexdigest()))
        print(src)
    r=d/'catalogue/receipt.json'
    if not r.exists():raise SystemExit(attempt.returncode or 1)
    original=json.loads(r.read_text())
    if not attempt.returncode:
        contact(result('catalogue'),d/'catalogue.jpg')
        check='看图判断本次成片是否拍到了原句要求。附图为按时间排序的六帧，从左至右、从上至下。只输出 JSON，visible 写真实可见的主体数量与动作证据，missing 写明确漏掉的主体或动作，没漏就写空字符串。retry 用布尔值，若主要主体、造型或运动明显不符，且可用点线面二维绘图实现，填 true。仅配色、机位、风格差异或无法仅凭抽帧确定时不要重绘。'
        raw=local['ask'](d/'inspection',a.prompt,check,[d/'catalogue.jpg'],450)
        try:
            verdict=json.loads(raw)
            if not isinstance(verdict.get('retry'),bool):raise ValueError()
        except (ValueError,AttributeError):record('catalogue',['看图答复不完整，须人工核片']);return
        write(d/'inspection.json',verdict)
        if not verdict['retry']:record('catalogue',original.get('review',[])+([verdict['missing']] if verdict.get('missing') else []));return
    elif original.get('code')!='model_unsupported':
        raise SystemExit(attempt.returncode)
    print('转用隔离绘图脚本，输出无声二维动画。',flush=True)
    cmd=[sys.executable,'-EBP',here/'forge_run.py','--out',d/'generated','--library',a.library or d/'library','--',a.prompt]
    before=time.monotonic()
    trial=subprocess.run(cmd,env=env)
    if trial.returncode:
        if not attempt.returncode:record('catalogue',['实帧复核未通过，绘图脚本也未成功。原片仅供查错']);return
        raise SystemExit(trial.returncode)
    if attempt.returncode:record('generated',['未覆盖的内容由自编二维程序近似实现，需审片']);return
    contact(result('generated'),d/'generated.jpg')
    judge='图一和图二各有同题影片的六帧，顺序均从左至右、从上至下。请就按原句复现场景和动作的贴合程度，比较两片，给出 JSON 对象。pick 选择较符合要求的版本编号 1 或 2；reason 给画面证据；limits 写胜出片仍有哪些明显缺项。'
    answer=local['ask'](d/'judge',a.prompt,judge,[d/'catalogue.jpg',d/'generated.jpg'],450)
    try:
        choice=json.loads(answer)
        if choice.get('pick') not in (1,2):raise ValueError()
    except (ValueError,AttributeError):
        record('catalogue',['对照结论无效，请人工比较两片']);return
    write(d/'comparison.json',choice)
    record('generated' if choice['pick']==2 else 'catalogue',[choice.get('limits') or '已按六帧对照选片，仍需连续观看'])
if __name__=='__main__':run()

"""Dispatch an optional director. Host mode has no implicit model or fallback."""
import datetime,os,time,json,runpy,shutil,hashlib
from pathlib import Path
def write(path,value):path.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
def ask(folder,prompt,system,images=(),limit=1400,*,output_format="json"):
    folder=Path(folder).resolve()
    base=Path(os.environ.get('KA_ENGINE_ROOT',Path(__file__).resolve().parents[1]))
    provider=os.environ.get('REX_VIDEO_DIRECTOR','host')
    if provider=='command':
        adapter=runpy.run_path(str(base/'director/command.py'))
        return adapter['ask'](folder,prompt,system,images,limit,output_format=output_format)
    if provider!='glimmer':
        raise ValueError('请由宿主 AI 提交 decision，或在本地明确配置一个导演命令')
    import fcntl
    ka=runpy.run_path(str(base/'director_main.py'))
    folder.parent.mkdir(parents=True,exist_ok=True)
    if folder.exists():raise FileExistsError(folder)
    ka['prep'](folder,prompt,system)
    if not os.getenv('KA_MODEL_LOCK'):
        lock=Path(os.environ.get('KA_ASSETS',Path.home()/'.local/share/rex-video'))/'director.lock'
    else:lock=Path(os.environ['KA_MODEL_LOCK'])
    with lock.open('a') as stream:
        fcntl.flock(stream,fcntl.LOCK_EX)
        t=time.monotonic()
        stamp=dict(start=datetime.datetime.now().astimezone().isoformat())
        runtime=ka['environment'](folder)
        if Path(os.environ['KA_MODEL']).name!='Muse-Glimmer-1.5-30B-Uncensored-oQ6e':raise ValueError('仅使用本机 Muse Glimmer 1.5 主模型')
        req=json.loads((folder/'request.json').read_text())
        req['max_tokens']=limit
        if images:
            boards=folder.parent/'boards'
            boards.mkdir(exist_ok=True)
            names=[]
            for i,img in enumerate(images,1):
                img=Path(img)
                name=f'{folder.name}-{i}{img.suffix}'
                if (boards/name).exists():raise FileExistsError(name)
                shutil.copyfile(img,boards/name)
                names.append(name)
            req.update(boards=names)
            req['messages'][1]['content']=[dict(type='text',text=prompt)]+[dict(type='image') for _ in names]
        write(folder/'request.json',req)
        try:
            ka['generate'](folder,runtime)
            answer=(folder/'output.txt').read_text()
            meta=json.loads((folder/'weights.json').read_text())
            if meta['model']!=Path(os.environ['KA_MODEL']).name:raise ValueError('推理权重与指定模型不符')
            stamp.update(model=meta['model'],sha256=hashlib.sha256(answer.encode()).hexdigest(),usage=json.loads((folder/'response.json').read_text())['usage'])
            return answer
        finally:
            write(folder/'elapsed.json',dict(**stamp,elapsed=round(time.monotonic()-t,3)))

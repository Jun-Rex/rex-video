"""Offline, non-mutating Rex Video capability probes. The inspector itself uses only Python's standard library."""
import json
import os
from pathlib import Path
import platform
import re
import runpy
import subprocess
import sys
import time

MODEL = 'Muse-Glimmer-1.5-30B-Uncensored-oQ6e'
ARCH = 'MuseGlimmerForConditionalGeneration'
HOME = Path.home()
ERRORS = (OSError, ValueError, KeyError, IndexError, AttributeError, TypeError, RuntimeError, OverflowError)


def _local(value):
    """Only inspect the current account's home, shared installations and explicit local resources."""
    if not value or not isinstance(value, (str, Path)):
        return None
    s = str(value)
    if s.startswith(('//','\\\\','~')) or '://' in s or '\0' in s:
        return None
    def allowed(p):
        private = p.parts[1:2] in [('Users',),('home',),('root',)] or p.parts[1:4]==('private','var','root')
        return not private or p.is_relative_to(HOME) or p.is_relative_to(HOME.parent / 'Shared')
    try:
        original = Path(os.path.abspath(s))
        if not allowed(original): return None
        # Resolve components one at a time to reject a link into a different account.
        pending = list(original.parts[1:])
        here = Path(original.anchor)
        hops = 0
        while pending:
            here /= pending.pop(0)
            if not here.is_symlink(): continue
            hops += 1
            if hops > 40: return None
            target = Path(os.path.abspath(here.parent / os.readlink(here)))
            if not allowed(target): return None
            pending = list(target.parts[1:]) + pending
            here = Path(target.anchor)
        return original
    except ERRORS:
        return None


def _file(value):
    p = _local(value)
    try: return bool(p and p.is_file() and p.stat().st_size and os.access(p, os.R_OK))
    except OSError: return False


def _json(path):
    if not _file(path): return {}
    try:
        data=json.loads(path.read_text(encoding='utf-8'))
        return data if isinstance(data,dict) else {}
    except ERRORS: return {}


def _cmd(args, *, data=b'', env=None, timeout=5):
    """Never forward untrusted stderr, user strings or local paths to the calling agent."""
    if not args[0]: return b''
    clean={k:v for k,v in os.environ.items() if k in ('HOME','PATH','TMPDIR','LANG','LC_ALL','SYSTEMROOT','SystemRoot')}
    clean.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',PYTHONDONTWRITEBYTECODE='1',OPENBLAS_NUM_THREADS='1',OMP_NUM_THREADS='1')
    if env: clean.update(env)
    try:
        p=subprocess.run(args,input=data,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                         cwd=HOME,env=clean,timeout=timeout)
        return p.stdout if p.returncode==0 else b''
    except (OSError,subprocess.TimeoutExpired,ValueError): return b''


def _obj(args, **kw):
    try: result=json.loads(_cmd(args,**kw))
    except ERRORS: return {}
    return result if isinstance(result,dict) else {}


def _binary(name):
    if not isinstance(name,str) or not name: return None
    if os.sep in name: return _local(name)
    for folder in os.get_exec_path():
        p=_local(Path(folder)/name)
        if p and p.is_file() and os.access(p,os.X_OK):return p
    return None


def _configured_command(root,role):
    """Use the adapter's own validation without running the user's process."""
    try:
        if role=='director':
            argv,_=runpy.run_path(str(root/'director/command.py'))['_settings']()
        else:
            argv=runpy.run_path(str(root/'catalog/transcriber/transcribe.py'))['command_argv']()
        exe=_binary(argv[0])
        return bool(exe and exe.is_file() and os.access(exe,os.X_OK))
    except ERRORS:
        return False


def _weights(path):
    """Verify config, index, tensor headers and expected file sizes. Never import a model."""
    if not path or path.resolve().name!=MODEL:return False,'未指定预期的 Glimmer 主模型',{}
    cfg=_json(path/'config.json')
    if cfg.get('architectures')!=[ARCH] or cfg.get('text_config',{}).get('num_hidden_layers')!=52:
        return False,'架构或文本层数不符',{}
    mapping=_json(path/'model.safetensors.index.json').get('weight_map',{})
    lang=[k for k in mapping if k.startswith('language_model.')]
    if (len(lang)!=1463 or any('expert' in k or 'router' in k for k in mapping)
        or not all(f'language_model.model.layers.{i}.mlp.{p}_proj.weight' in mapping
                   for i in range(52) for p in ('gate','up','down'))):
        return False,'稠密文本网络索引不完整或架构不符',{}
    shards=set(mapping.values())
    totals={'architecture':ARCH,'text_layers':52,'language_tensors':len(lang),'shards':len(shards)}
    if len(shards)!=6:return False,'预期 6 个权重分片',totals
    for name in shards:
        if not isinstance(name,str) or not re.fullmatch(r'model-\d{5}-of-00006\.safetensors',name):
            return False,'分片命名异常',totals
        f=path/name
        if not _file(f):return False,'缺少可读取的权重分片',totals
        with f.open('rb') as stream:
            length=int.from_bytes(stream.read(8),'little')
            if not 1<=length<=16*1024**2:return False,'分片头尺寸异常',totals
            header=json.loads(stream.read(length))
        header.pop('__metadata__',None)
        if set(header)!={k for k,v in mapping.items() if v==name}:
            return False,'分片头与索引不一致',totals
        end=0
        for a,b in sorted(v['data_offsets'] for v in header.values()):
            if a!=end or b<=a:return False,'分片张量位置不连续',totals
            end=b
        if length+8+end!=f.stat().st_size:return False,'分片数据长度与文件大小不符',totals
    if not all(_file(path/k) for k in ('tokenizer.json','tokenizer_config.json','chat_template.jinja')):
        return False,'缺少本地分词器或对话模板',totals
    totals['vision_tensors']=len(mapping)-len(lang)
    return True,'配置、索引、六个分片头和尺寸一致，未加载权重',totals


_PY_CHECK = """
import io,json,sys
d={'version':list(sys.version_info[:3])}
try:
 import numpy as np
 d['numpy']=int(np.arange(5).sum())==10
 if not sys.flags.isolated:
  from scipy.io import wavfile
  from scipy import signal
  w=io.BytesIO();wavfile.write(w,48000,np.zeros(4,dtype=np.float32));d['scipy']=w.getvalue()[:4]==b'RIFF'
except Exception:pass
try:
 from PIL import Image,ImageDraw,ImageFont
 im=Image.new('RGB',(4,4),'black');ImageDraw.Draw(im).point((0,0),fill='white')
 b=io.BytesIO();im.save(b,'JPEG');b.seek(0);d['pillow']=Image.open(b).size==(4,4)
except Exception:pass
print(json.dumps(d))
"""

_MLX_CHECK = """
import sys,json,importlib.machinery as m
def found(key):
    roots=None
    for section in key.split('.'):
        result=m.PathFinder.find_spec(section,roots)
        if result is None:return False
        roots=result.submodule_search_locations
    return True
checks=['mlx.core','mlx.nn','mlx_lm.models.muse_glimmer','mlx_lm.generate','transformers','tokenizers','safetensors','numpy','PIL.Image']
print(json.dumps({'version':list(sys.version_info[:3]),'missing':[k for k in checks if not found(k)]}))
"""

_BROWSER_CHECK = """
const [pw,executable] = process.argv.slice(1);
const result={};
(async()=>{
 let browser;
 try{
   const chromium=require(pw).chromium;
   result.playwright=typeof chromium?.launch==='function';
   if(!result.playwright || !executable)return;
   const args=['--disable-background-networking','--disable-component-update','--disable-sync',
     '--host-resolver-rules=MAP * ~NOTFOUND','--use-angle=swiftshader','--enable-webgl'];
   browser=await chromium.launch({executablePath:executable,headless:true,timeout:6000,args});
   result.chromium=true;
   const ctx=await browser.newContext({offline:true,serviceWorkers:'block'});
   await ctx.route('**/*',r=>r.abort());
   const page=await ctx.newPage();
   result.webgl=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=1;canvas.height=1;
      const gl=canvas.getContext('webgl2');if(!gl)return false;
      const pixel=new Uint8Array(4);gl.clearColor(1,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      return pixel[0]===255&&pixel[1]===0&&pixel[3]===255;
   });
 }catch{}finally{
   if(browser)await browser.close().catch(()=>{});
   process.stdout.write(JSON.stringify(result));
 }
})();
"""

_VOICE_HOST = """
import json,sys,runpy,os
h=runpy.run_path(sys.argv[1])
print(json.dumps({'vm':bool(h.get('ON_VM')),'python':str(os.getenv('REX_VIDEO_ASR_PYTHON') or os.getenv('KA_ASR_PYTHON') or h.get('VOICE_PY') or sys.executable),'hub':str(h.get('HF_HUB',''))}))
"""
_VOICE_DEPS = """
import importlib.util
print(all(importlib.util.find_spec(key) for key in ('faster_whisper','ctranslate2','numpy','onnxruntime')))
"""
_SAMPLE = """
import runpy,sys
sample=runpy.run_path(sys.argv[1])['sample']
out=sample("circle(10+20*t,50,2,'#42D9E2',0.8)",[0.,1.],1.)
if [row[0][1] for row in out]==[10,30]:print('ok')
"""

def _chrome(packaged):
    if os.getenv('CHROME_PATH'):return _local(os.environ['CHROME_PATH'])
    folders=[HOME/'Library/Caches/ms-playwright']
    if packaged:
        folders=[os.getenv('PLAYWRIGHT_BROWSERS_PATH'),*folders,HOME/'.cache/ms-playwright']
    for val in folders:
        base=_local(val)
        if not base: continue
        for suffix in (['chrome-headless-shell','headless_shell'] if packaged else ['chrome-headless-shell']):
            hits=sorted(base.glob('chromium_headless_shell-*/*/'+suffix))
            if packaged:hits=[p for p in hits if _local(p) and os.access(p,os.X_OK)]
            if hits:return _local(hits[-1])
    return _binary('chrome-headless-shell') if packaged else None


def doctor(root: Path) -> dict:
    """Check CLI prerequisites. The caller owns stdout and the exit code."""
    start=time.monotonic()
    root=_local(root)
    if not root or not root.is_dir():
        return {'schema':'rex-video.doctor.v1','ok':False,'checks':{},'capabilities':{},'error':'Rex Video 工具根目录不可用'}
    packaged=root.parent.parent.name=='scripts'
    provider=os.getenv('REX_VIDEO_DIRECTOR','host')
    asr=os.getenv('REX_VIDEO_ASR','off')
    expected=HOME/'.local/share/rex-video'
    runtime=_local(os.getenv('KA_ASSETS',str(expected)))
    settings=runtime/'local.json' if runtime else None
    cfg=_json(settings) if provider=='glimmer' else {}
    checks={}
    def mark(key,ok,yes,no,**evidence):
        checks[key]={'ok':bool(ok),'detail':yes if ok else no,**evidence}
    def has(base,*paths):
        return base is not None and all(_file(base/p) for p in paths)
    def setting(key,fallback=None):
        return os.environ.get(key,cfg.get(key,fallback))

    python=_binary(sys.executable);node=_binary('node');ffmpeg=_binary('ffmpeg');ffprobe=_binary('ffprobe')
    deps=_obj([python,'-IB','-c',"import json,sys;print(json.dumps({'version':list(sys.version_info[:3])}))"])
    forge_deps=_obj([python,'-EBP','-c',_PY_CHECK])
    def py_version(value):
        v=value.get('version')
        return v if isinstance(v,list) and len(v)==3 and all(type(x)==int for x in v) else []
    version=py_version(deps)
    mark('python',version>=[3,11],'Python 隔离模式正常','需要可运行的 Python 3.11 或以上',version=version)
    mark('pillow',forge_deps.get('pillow'),'Pillow 内存编解码通过','当前绘图解释器不能用 Pillow 读写 JPEG')
    mark('numpy',forge_deps.get('numpy'),'绘图与拟音解释器的 NumPy 数组计算通过','绘图与拟音解释器缺少可用 NumPy')
    mark('scipy',forge_deps.get('scipy'),'SciPy 信号库导入并写入内存 WAV','拟音解释器缺少可用 SciPy')
    node_test=_obj([node,'--input-type=module','-e',
        "import {parseArgs} from 'node:util';console.log(JSON.stringify({ok:typeof parseArgs==='function'&&typeof import.meta.dirname==='string',major:+process.versions.node.split('.')[0]}))"])
    mark('node',node_test.get('ok'),'Node 模块与场景接口可用','需要带 import.meta.dirname 的 Node 运行时',major=node_test.get('major') if type(node_test.get('major'))==int else None)
    cli_files=has(root,'agent_cli.py','director_main.py','styles/catalog.py','director/budget.py')
    listed=cli_files and _cmd([python,'-IB',root/'director_main.py','--list-styles'])
    mark('cli',listed and b'mechanical' in listed,'实际读取本地场景清单','检查 Rex Video 入口、执行权限和基础模块')
    host=has(root.parent,'流程脚本/宿主机.py')
    mark('host',host,'运行时适配文件存在','缺少同级流程脚本中的宿主机适配')
    mark('host_files',has(root,'host_inventory.py'),'支持宿主读取素材清单与修改作业','缺少宿主素材清单模块')
    mark('edit_files',has(root,'edit/assemble.py','edit/plates.py','delivery/exchange.py','delivery/review_output.py','delivery/quality.py'),
         '剪辑与交换模块在位','缺少剪辑、质检或交换模块')

    for key,exe in [('ffmpeg',ffmpeg),('ffprobe',ffprobe)]:
        line=_cmd([exe,'-version']).split(b'\n',1)[0]
        m=re.match(key.encode()+rb' version ([a-zA-Z0-9.+-]+)',line)
        mark(key,m,'版本命令可执行','缺少可运行的 '+key,version=m.group(1).decode() if m else None)
    encoded=_cmd([ffmpeg,'-nostdin','-v','error','-threads','1','-filter_threads','1',
        '-f','lavfi','-i','color=black:s=32x32:r=24:d=0.125','-f','lavfi','-i','anullsrc=r=48000:cl=stereo:d=0.125',
        '-c:v','libx264','-threads','1','-c:a','aac','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'])
    streams=_obj([ffprobe,'-v','error','-count_frames','-show_streams','-of','json','pipe:0'],data=encoded).get('streams',[]) if encoded else []
    mark('mp4',any(s.get('codec_name')=='h264' and s.get('nb_read_frames')=='3' for s in streams)
        and any(s.get('codec_name')=='aac' and s.get('nb_read_frames','0').isdigit() and int(s['nb_read_frames'])>0 for s in streams),
        '内存 MP4 实编并读回 H.264 三帧及 AAC','核对 libx264、AAC、lavfi、MP4 和 ffprobe')
    filters=set(re.findall(rb'^\s*\S+\s+(\w+)\s+',_cmd([ffmpeg,'-hide_banner','-filters']),re.M))
    missing=[k for k in ('trim','atrim','fps','scale','overlay','concat','atempo','apad','aresample','ebur128','xfade','acrossfade') if k.encode() not in filters]
    mark('edit_filters',not missing,'常用剪辑滤镜已列出','FFmpeg 缺少剪辑滤镜或无法查询',missing=missing)

    brush=_local(os.getenv('BRUSH',runtime.parent/'画笔' if runtime else None))
    pw=_local(os.getenv('PLAYWRIGHT_PATH',brush/'node_modules/playwright-core' if brush else None))
    browser=_chrome(packaged)
    configured=bool(browser and _file(browser) and os.access(browser,os.X_OK))
    mark('browser_config',configured,
         '环境入口可解析浏览器设置','请指定 CHROME_PATH 或配置 Playwright 的无头浏览器')
    browser_result={}
    if pw and (_file(pw) or has(pw,'package.json')):
        browser_result=_obj([node,'-e',_BROWSER_CHECK,pw,browser if configured else ''],timeout=12)
    mark('playwright',browser_result.get('playwright'),'Playwright 的 Chromium API 可导入','设置 PLAYWRIGHT_PATH 指向 playwright-core')
    mark('chromium',browser_result.get('chromium'),'独立无头浏览器已启动并关闭','核对 CHROME_PATH、Playwright 与本地浏览器可执行性')
    mark('webgl2',browser_result.get('webgl'),'离线 WebGL2 单像素绘制和读回通过','未完成 WebGL2 读回，不代表硬件 GPU 性能')
    three=brush/'node_modules/three' if brush else None
    paths=('build/three.module.js','build/three.core.js','examples/jsm/environments/RoomEnvironment.js','examples/jsm/geometries/RoundedBoxGeometry.js')
    probe="import{pathToFileURL}from'node:url';const [a,b,c,d]=await Promise.all(process.argv.slice(1).map(f=>import(pathToFileURL(f))));if(a.Scene&&b.Vector3&&c.RoomEnvironment&&d.RoundedBoxGeometry)console.log('ok')"
    three_ok=has(three,*paths) and _cmd([node,'--input-type=module','-e',probe,*[three/p for p in paths]]).strip()==b'ok'
    mark('three',three_ok,'Three.js 引擎及内置环境和几何模块可导入','核对 BRUSH 下的 Three.js 及配套模块')
    engine=_local(os.getenv('KA_ENGINE',root/'engine'))
    mark('render_files',has(engine,'studio/render.mjs','resources.mjs','studio/kit.js','vendor/motlab/lookdev3d.js',
         'vendor/motion-pack/cam3d.js','vendor/motion-pack/ease.js') and has(root,'styles/foley.py','styles/scene.mjs','engine/vendor/motion-pack/dsp.py'),
         '场景渲染与拟音文件存在','缺少本机场景引擎、拟音或配套脚本')
    mark('rex_assets',has(runtime,'assets/rex.json','assets/poses.bin'),'Rex 两个资源文件非空','缺 Rex 专用模型或姿态资源，其他场景单独判断')
    mark('domino',has(runtime,'recipes/domino/scene.mjs') and has(engine,'recipes/domino/template.mjs.in'),
         '骨牌数据与模板存在','骨牌场景缺少烘焙数据或模板')

    motion=root.parent/'Remotion'
    modules=_local(os.getenv('KA_REMOTION_MODULES',motion/'运行环境/node_modules') if packaged else HOME/'Workspace/remotion/node_modules')
    mark('remotion_files',has(motion,'新工程.py','工程骨架/src/Root.jsx','工程骨架/src/Film.jsx','工程骨架/src/film-config.js',
         '工程骨架/src/shots/index.js','工程骨架/package.json','运行环境/package.json') and has(root,'remotion/export.py','remotion/CaptionPlate.jsx'),
         '可编辑工程导出脚本与骨架在位','缺少同级 Remotion 骨架或导出脚本')
    mark('remotion_modules',has(modules,'remotion/package.json','react/package.json','react-dom/package.json'),
         '本机 Remotion 核心依赖清单存在，未预览','缺少本机 Remotion 预览依赖')
    mark('remotion_export',bool((packaged and not os.getenv('KA_REMOTION_MODULES')) or
         (has(modules,'remotion/package.json') if packaged else modules and modules.is_dir())),
         '独立包允许仅交付源码' if packaged and not os.getenv('KA_REMOTION_MODULES') else '满足本机工程创建器的依赖位置检查',
         '工程创建器找不到共享依赖，检查 KA_REMOTION_MODULES 或本机 Remotion 目录')
    fonts={k:v for k,v in os.environ.items() if k.startswith('KA_FONT_')}
    safe_fonts=all(v.isdigit() if k.endswith('_INDEX') else _file(v) for k,v in fonts.items())
    read_font="import runpy,sys;d=runpy.run_path(sys.argv[1]);print(all(d['present'](k,c) for k,c in [('zh','中'),('en','K')]))"
    font_ok=safe_fonts and has(root,'edit/plates.py') and _cmd([python,'-EBP','-c',read_font,root/'edit/plates.py'],env=fonts).strip()==b'True'
    mark('fonts',font_ok,'字幕模块可读取中英文字形','检查中英文字体及 KA_FONT_ZH、KA_FONT_EN')

    # Only the opt-in local adapter needs MLX, weights, a writable asset folder and a lock.
    mark('director_mode',provider in ('host','command','glimmer'),
         {'host':'当前 AI 宿主提供计划，无需本地模型','command':'用户配置的独立命令负责决策',
          'glimmer':'选用了本地 Glimmer 适配器'}.get(provider),'REX_VIDEO_DIRECTOR 可选 host、command、glimmer')
    if provider=='command':
        mark('director_command',_configured_command(root,'director'),
             '已定位导演命令，未执行。需自行确认模型是否支持图片',
             '检查 REX_VIDEO_DIRECTOR_COMMAND 参数数组、可执行文件和 REX_VIDEO_DIRECTOR_TIMEOUT 超时秒数')
    if provider=='glimmer':
        if settings and (settings.is_symlink() or settings.exists()):
            settings_ok=bool(cfg) and all(isinstance(cfg[k],str) for k in ('KA_PYTHON','KA_MODEL','KA_MLX') if k in cfg)
        else: settings_ok=runtime is not None
        mark('config',settings_ok,'local.json 可读' if cfg else '未提供 local.json，按环境变量独立检查',
             '本地配置不可读或字段格式不正确')
        lock=_local(os.getenv('KA_MODEL_LOCK',runtime/'director.lock' if runtime else None))
        lock_ok=bool(lock and ((lock.is_file() and os.access(lock,os.W_OK)) or
                             (not lock.exists() and lock.parent.is_dir() and os.access(lock.parent,os.W_OK))))
        mark('runtime',runtime and runtime.is_dir() and lock_ok,'运行目录与调度锁位置可用，未加锁','检查 KA_ASSETS 目录和 KA_MODEL_LOCK 写权限')
        model=_local(setting('KA_MODEL'))
        try: weights_ok,detail,evidence=_weights(model)
        except ERRORS: weights_ok,detail,evidence=False,'配置、索引或分片头不可读',{}
        mark('glimmer',weights_ok,detail,detail,**evidence)
        mlx=_local(setting('KA_MLX',runtime/'mlx' if runtime else None))
        py_model=_binary(setting('KA_PYTHON'))
        dep_probe=_obj([py_model,'-B','-P','-c',_MLX_CHECK],env={'PYTHONPATH':str(mlx)}) if py_model and mlx else {}
        raw_missing=dep_probe.get('missing')
        missing=[n for n in ('mlx.core','mlx.nn','mlx_lm.models.muse_glimmer','mlx_lm.generate','transformers','tokenizers','safetensors','numpy','PIL.Image') if isinstance(raw_missing,list) and n in raw_missing]
        text_ok=bool(py_version(dep_probe)) and raw_missing==missing and not set(missing)-{'PIL.Image','numpy'}
        mark('inference_python',text_ok,'推理解释器可执行，文本依赖可定位，未导入 MLX 或启动模型',
             '核对 KA_PYTHON、KA_MLX 与 Glimmer 模型适配模块',missing=missing,version=py_version(dep_probe))
        mark('inference_files',has(root,'director/infer.py') and platform.system()=='Darwin' and platform.machine()=='arm64',
             '本机为原生 Apple 芯片环境且推理脚本在位','本机 Glimmer 流程要求 Apple 芯片、原生 Python 及 MLX 支持')
        mark('vision',text_ok and not missing and weights_ok and evidence.get('vision_tensors')==809 and
             has(root,'director/visual_input.py','director/vision.py') and has(model,'processor_config.json'),
             '视觉张量索引、预处理和读图依赖在位，未推理','检查主模型视觉分片、处理配置与推理环境中的 Pillow 和 NumPy')

    else:
        mark('glimmer',False,None,'未选用本地 Glimmer，跳过权重和 MLX 检查',skipped=True)
        mark('vision',False,None,'未选用本地视觉模型，宿主或外部命令的看图能力需由调用方确认',skipped=True)

    forge=root/'creative/forge'
    mark('forge_files',has(forge,'paint.py','worker.py','language.py','isolate.py') and
         has(root,'creative/forge_run.py','creative/forge_prompt.py','creative/local.py','creative/host_forge.py'),
         'Forge 解释器和绘图模块在位','缺少 Forge 绘制或解释器模块')
    sandbox_ok=has(forge,'isolate.py') and not (forge/'isolate.py').is_symlink() and _cmd(
        [python,'-IB','-c',_SAMPLE,forge/'isolate.py'],timeout=15).strip()==b'ok'
    mark('sandbox',sandbox_ok,'Forge 受限解释器双时刻采样通过','需可运行的 macOS 沙箱及受限解释器，不回退到非隔离执行')
    mark('auto_files',has(root,'creative/auto.py','creative/review/revise.py','creative/local.py'),
         '自动对照与审片脚本在位','自动对照脚本或审片模块缺失')

    # Optional source-audio transcription. Never import Whisper or open model weights.
    mark('asr_mode',asr in ('command','whisper'),
         '已选择自动转写','未启用自动转写，可直接提供同名 SRT' if asr=='off' else 'REX_VIDEO_ASR 可选 off、command、whisper')
    if asr=='command':
        mark('asr_command',_configured_command(root,'asr'),
             '已定位转写命令，未执行或传递音视频','REX_VIDEO_ASR_COMMAND 应为 JSON 参数数组，第一项为可执行文件的绝对路径')
    if asr=='whisper':
        extra={'REX_VIDEO_ASR_PYTHON','KA_ASR_PYTHON','HF_HUB_CACHE'}
        voice=_obj([python,'-IB','-c',_VOICE_HOST,root.parent/'流程脚本/宿主机.py'],
                   env={k:v for k,v in os.environ.items() if k in extra}) if host else {}
        voice_py=_binary(voice.get('python'))
        hub=_local(voice.get('hub'))
        spec=_json(root/'catalog/transcriber/SOURCES.json').get('weights') or {}
        default_whisper=hub/('models--'+spec['model'].replace('/','--'))/'snapshots'/spec['revision'] if hub and 'model' in spec and 'revision' in spec else None
        whisper_path=os.getenv('REX_VIDEO_WHISPER_DIR') or os.getenv('KA_WHISPER_DIR') or default_whisper
        whisper=_local(os.path.expanduser(whisper_path)) if whisper_path else None
        voice_ok=bool(voice_py and not voice.get('vm') and _cmd([voice_py,'-IB','-c',_VOICE_DEPS]).strip()==b'True')
        files=spec.get('sha256') or {}
        mark('whisper',voice_ok and bool(files) and has(whisper,*files) and has(root,'catalog/transcriber/recognize.py'),
             '离线转写依赖与本地快照文件在位，未加载或重算大文件摘要',
             '可选转写缺少 Python 依赖、Whisper 本地快照或宿主机环境')
    else:
        mark('whisper',False,None,'未选用 Whisper，跳过解释器与本地快照检查',skipped=True)

    if asr=='whisper' or (asr=='command' and platform.system()=='Darwin'):
        asr_sandbox=platform.system()=='Darwin' and _cmd(['/usr/bin/sandbox-exec','-p','(version 1)(allow default)(deny network*)','/bin/echo','ok']).strip()==b'ok'
        mark('asr_sandbox',asr_sandbox,'禁网配置启动最小命令通过','转写所需禁网配置不能启动')

    caps={}
    def capability(key,required,optional=()):
        required=list(dict.fromkeys(required))
        optional=[item for item in dict.fromkeys(optional) if item not in required]
        missing=[item for item in required if not checks[item]['ok']]
        caps[key]={'ok':not missing,'required':required,'missing':missing,'optional':optional,
                   'optional_missing':[item for item in optional if not checks[item]['ok']]}
    basic=['cli','python']
    media=basic+['ffmpeg','ffprobe','mp4','numpy']
    common=basic+['host']
    glimmer=['glimmer','config','runtime','inference_files','inference_python'] if provider=='glimmer' else ['glimmer']
    director=common+['director_mode']+({'command':['director_command'],'glimmer':glimmer}.get(provider,[]))
    voice=['asr_mode']+({'command':['asr_command'],'whisper':['whisper']}.get(asr,[]))
    if 'asr_sandbox' in checks:voice.append('asr_sandbox')
    # External hosts decide how to inspect frames. Do not claim their vision has been tested.
    vision=['vision'] if provider=='glimmer' else []
    cut=common+media+['edit_filters','edit_files','remotion_files','remotion_export']
    scene=cut+['browser_config','node','playwright','chromium','webgl2','three','render_files','scipy']
    forge_base=media+['forge_files','sandbox','pillow']
    captions=['pillow','fonts','remotion_modules']
    editor=director+cut+(['host_files'] if provider=='host' else [])
    extras=captions+['rex_assets','domino']
    capability('cli',basic)
    capability('host_plan',basic)
    capability('glimmer',glimmer,['vision'])
    capability('director',director)
    capability('asr',voice)
    capability('render_replay',scene,extras)
    capability('render',scene,extras)
    capability('edit_replay',cut,captions)
    capability('generate',director+scene,extras)
    capability('edit',editor,captions+vision+voice)
    capability('revise',editor,captions)
    capability('transcribe',editor+voice,captions)
    capability('edit_unlabelled',editor+vision+['pillow'],captions)
    capability('captions',cut+['pillow','fonts'])
    capability('frame_boards',media+['pillow','host_files'])
    capability('forge_sample',basic+['forge_files','sandbox'])
    capability('forge',forge_base+director+vision)
    capability('auto',director+scene+vision+['auto_files'],extras+['sandbox','forge_files'])
    capability('auto_with_forge',director+scene+forge_base+vision+['auto_files'],extras)
    studio=root.parents[1]/'studio'
    mark('studio_files',has(studio,'driver.py','render.mjs','encode.py','review.py','beats.py','motion/spring.js',
         'community/__init__.py','presets/__init__.py'),'可读取帧渲染、编码、检查及预设模块','未找到完整 studio 模块')
    jsx_pkgs=('react','react-dom','remotion','@remotion/player','@babel/parser','esbuild')
    jsx_ready=False
    for directory in [_local(os.getenv('REX_VIDEO_STUDIO_MODULES')),modules,brush/'node_modules' if brush else None]:
        if directory and has(directory,*(name+'/package.json' for name in jsx_pkgs)):
            v=_json(directory/'remotion/package.json').get('version')
            jsx_ready=bool(v and _json(directory/'@remotion/player/package.json').get('version')==v)
            if jsx_ready:break
    mark('studio_jsx',jsx_ready,'JSX 运行库在位，Remotion 与播放器版本一致','检查 REX_VIDEO_REMOTION_MODULES 和 JSX 依赖')
    layers=media+['studio_files','node','playwright','chromium','pillow']
    encoders=_cmd([ffmpeg,'-hide_banner','-encoders'])
    for key,codec in [('mov','prores_ks'),('webm','libvpx-vp9')]:
        mark('alpha_'+key,codec.encode() in encoders,codec+' 在位','FFmpeg 缺少 '+codec)
        capability('studio_'+key,layers+['alpha_'+key])
    capability('studio',layers,['studio_jsx','webgl2','three','alpha_mov','alpha_webm'])
    capability('studio_three',layers+['webgl2','three'])
    capability('studio_react',layers+['studio_jsx'])
    ok=caps['director']['ok'] and any(caps[k]['ok'] for k in ('generate','edit','forge','studio'))
    return {'schema':'rex-video.doctor.v1','ok':ok,'layout':'portable' if packaged else 'media',
            'director':provider if checks['director_mode']['ok'] else 'invalid',
            'asr':asr if asr in ('off','whisper','command') else 'invalid',
            'checks':checks,'capabilities':caps,'duration_ms':round((time.monotonic()-start)*1000),
            'scope':'ok 表示生成、剪辑或 Forge 至少一项的先决检查通过。未执行模型、用户命令或正式渲染。宿主或命令能否看图需另行确认。'}


if __name__=='__main__':
    report=doctor(Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parent)
    print(json.dumps(report,ensure_ascii=False,allow_nan=False))
    raise SystemExit(0 if report['ok'] else 1)

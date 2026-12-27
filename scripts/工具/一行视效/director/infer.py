"""Local MLX text tower only. No endpoint, fallback, assistant or executable output."""
import sys,os,json,time,hashlib,datetime,platform,re,struct
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",TOKENIZERS_PARALLELISM="false")
start=time.monotonic()
dir=Path(sys.argv[1]).resolve()
def log(**x):
    row=dict(at=datetime.datetime.now().astimezone().isoformat(),seconds=round(time.monotonic()-start,3),pid=os.getpid(),**x)
    print(json.dumps(row,ensure_ascii=False),flush=True)
    with open(dir/'inference.jsonl','a') as fo:print(json.dumps(row,ensure_ascii=False),file=fo)
def dump(p,obj):p.write_text(json.dumps(obj,ensure_ascii=False,indent=2))
def read(p):return json.loads(p.read_text())
src=Path(os.environ['KA_MODEL']).resolve(strict=True)
cfg=read(src/'config.json')
assert src.name=='Muse-Glimmer-1.5-30B-Uncensored-oQ6e' and cfg['architectures']==['MuseGlimmerForConditionalGeneration']
assert cfg['text_config']['num_hidden_layers']==52
index=read(src/'model.safetensors.index.json')['weight_map']
text={k:v for k,v in index.items() if k.startswith('language_model.')}
assert len(text)==1463 and not any('experts' in k or 'router' in k for k in index)
for layer in range(52):
 for proj in ['gate_proj','up_proj','down_proj']:
  assert f'language_model.model.layers.{layer}.mlp.{proj}.weight' in text
log(model=str(src),language_tensors=len(text),python=sys.version.split()[0])
import mlx.core as mx
import mlx.nn as nn
import mlx_lm
from mlx_lm.models.muse_glimmer import Model, ModelArgs
from mlx_lm.generate import generate_step
from transformers import AutoTokenizer
from mlx.utils import tree_flatten
mx.set_cache_limit(160*1024**2)
mx.set_wired_limit(8*1024**3)
mx.set_memory_limit(26*1024**3)
features=None
if read(dir/'request.json').get('boards'):
 import runpy,gc
 visual=runpy.run_path(str(Path(__file__).with_name('visual_input.py')))
 paths=[dir.parent/'boards'/name for name in read(dir/'request.json')['boards']]
 features,trace=visual['encode_boards'](src,paths)
 dump(dir/'vision.json',trace)
 log(vision_boards=trace['boards'],vision_peak_GiB=mx.get_peak_memory()/2**30)
 gc.collect()
 mx.clear_cache()
 log(after_vision_GiB=mx.get_active_memory()/2**30)
tokenizer=AutoTokenizer.from_pretrained(str(src),local_files_only=True,trust_remote_code=False)
args=ModelArgs.from_dict(cfg)
model=Model(args)
info=[]
weights={}
for wf in sorted(set(index.values())):
 p=src/wf
 with p.open('rb') as stream:
  header=stream.read(struct.unpack('<Q',stream.read(8))[0])
 keys={k for k,v in text.items() if v==wf}
 assert keys.issubset(json.loads(header))
 info.append(dict(shard=wf,size=p.stat().st_size,header_sha256=hashlib.sha256(header).hexdigest(),language_tensors=len(keys)))
 if not keys:continue
 shard=mx.load(str(p))
 weights.update({k.removeprefix('language_model.'):shard[k] for k in keys})
 del shard
 log(**info[-1])
q=cfg['quantization']
def predicate(path,mod):
 if path+'.scales' not in weights:return False
 return q.get('language_model.'+path,True)
nn.quantize(model,group_size=q['group_size'],bits=q['bits'],mode=q['mode'],class_predicate=predicate)
model.load_weights(list(weights.items()),strict=True);del weights
model.eval()
for layer in model.layers:mx.eval(layer.parameters())
mx.eval(model.parameters())
loaded={k:tuple(v.shape) for k,v in tree_flatten(model.parameters())}
assert set(loaded)=={k.removeprefix('language_model.') for k in text}
meta=dict(model=src.name,path=str(src),pid=os.getpid(),engine='mlx_lm '+mlx_lm.__version__,backend=Model.__module__,modelClass=cfg['architectures'],num_hidden_layers=len(model.layers),dense=True,draft=None,vision=bool(features),network=False,files=info,parameter_shapes=loaded,config_sha256=hashlib.sha256((src/'config.json').read_bytes()).hexdigest(),peakGiB=mx.get_peak_memory()/2**30)
dump(dir/'weights.json',meta);log(loaded=len(loaded),gpu_GiB=mx.get_active_memory()/2**30)
def run(job):
 req=read(job/'request.json')
 prompt=tokenizer.apply_chat_template(req['messages'],tokenize=False,add_generation_prompt=True,reasoning_effort='low')
 if prompt.rstrip().endswith('<|start|>assistant'):prompt=prompt.rstrip()+' to=user<|message|>'
 if features:prompt=visual['expand'](prompt,features)
 (job/'formatted.txt').write_text(prompt)
 ids=tokenizer.encode(prompt,add_special_tokens=False);out=[]
 log(task=job.name,inputTokens=len(ids))
 cache=None
 if features:
  cache=visual['prefill'](model,ids,features,cfg['image_token_id'])
  log(prefilled=len(ids)-1,image_patches=ids.count(cfg['image_token_id']))
 for token,_ in generate_step(mx.array(ids[-1:] if features else ids),model,prompt_cache=cache,max_tokens=req.get('max_tokens',1200),prefill_step_size=128):
  if token in {200001,200008,tokenizer.eos_token_id}:break
  out.append(token)
  if len(out)%128==1:log(progress=len(out))
 response=tokenizer.decode(out,skip_special_tokens=False)
 (job/'output.txt').write_text(response)
 dump(job/'response.json',dict(model=src.name,choices=[{'message':{'role':'assistant','content':response}}],usage=dict(prompt_tokens=len(ids),completion_tokens=len(out))))
 log(done=job.name,tokens=len(out),peakGiB=mx.get_peak_memory()/2**30)
for target in sys.argv[2:]:run(Path(target).resolve())

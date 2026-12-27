"""Muse Glimmer 图像预填充，语言塔继续使用已核验的 MLX-LM 权重。"""
from pathlib import Path
import hashlib
import runpy
import mlx.core as mx
from PIL import Image

def encode_boards(model_dir, paths):
    encoder=runpy.run_path(str(Path(__file__).with_name('vision.py')))
    images=[Image.open(p).convert('RGB') for p in paths]
    features,info=encoder['encode'](model_dir,images)
    assert len(features)==len(paths)
    for feature in features:
        assert feature.ndim==2 and feature.shape[1]==6656
        mx.eval(feature)
    return features,dict(encoder=info,boards=[
        dict(name=p.name,sha256=hashlib.sha256(p.read_bytes()).hexdigest(),tokens=x.shape[0])
        for p,x in zip(paths,features)])

def expand(prompt,features):
    pieces=prompt.split('<|patch|>')
    if len(pieces)!=len(features)+1:raise ValueError('图像与占位符数量不符')
    return pieces[0]+''.join('<|image_start|>'+'<|patch|>'*x.shape[0]+'<|image_end|>'+part
                             for x,part in zip(features,pieces[1:]))

def prefill(model,ids,features,patch_id):
    # 先正常归一化文本，再按顺序填入已归一化的视觉投影，最后一个文字 token 留给 generate_step。
    patches=[i for i,t in enumerate(ids) if t==patch_id]
    visual=mx.concatenate(features,axis=0)
    if len(patches)!=visual.shape[0] or ids[-1]==patch_id:raise ValueError('视觉特征数量错误')
    core=model.model
    hidden=mx.fast.rms_norm(core.embed_tokens(mx.array(ids[:-1])),None,core.embed_eps)
    hidden[mx.array(patches)]=visual.astype(hidden.dtype)
    mx.eval(hidden)
    cache=model.make_cache()
    for start in range(0,len(ids)-1,128):
        h=hidden[None,start:start+128,:]
        masks=core._masks(h,cache)
        for layer,c,mask in zip(core.layers,cache,masks):
            h=layer(h,mask,c)
        mx.eval([c.state for c in cache])
        mx.clear_cache()
    return cache

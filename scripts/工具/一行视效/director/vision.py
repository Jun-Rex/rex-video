"""Offline Muse Glimmer vision tower, dense BF16 tensors only. No LM or processor imports."""
import hashlib
import json
import math
import os
import time
from pathlib import Path
from itertools import product
from PIL import Image
import numpy as np
import mlx.core as mx
import mlx.nn as nn

PREFIXES = ('vision_tower.', 'vision_adapter.', 'vision_projection.')


def _pixels(image, budget=1000):
    width,height=image.size
    ratio=width/height
    h=min(height/28,math.sqrt(budget/ratio))
    w=h*ratio
    choices=[(y,x) for y,x in product({math.floor(h),math.ceil(h)},{math.floor(w),math.ceil(w)}) if y>0 and x>0 and x*y<=budget]
    if not choices:
        raise ValueError('Unsupported aspect ratio')
    y,x=min(choices,key=lambda z:(abs(z[0]/z[1]-height/width),-z[0]*z[1]))
    image=image.convert('RGB').resize((x*28,y*28),Image.Resampling.LANCZOS)
    raw=np.asarray(image,dtype=np.float32).transpose(2,0,1)
    raw=(raw*np.float32(1/255)-np.float32(.5))*np.float32(2)
    H,W=2*y,2*x
    grid=raw.reshape(3,H,14,W,14).transpose(1,3,0,2,4)
    p=np.repeat(grid[:,:,None],2,axis=2).reshape(H*W,1176)
    return p,H,W


def _headers(src):
    cfg=json.loads((src/'config.json').read_text())
    if (cfg['architectures']!=['MuseGlimmerForConditionalGeneration'] or cfg['vision_config']['num_hidden_layers']!=50
        or cfg['text_config']['hidden_size']!=6656 or cfg['image_token_id']!=200092):
        raise ValueError('Unexpected Muse Glimmer architecture')
    index=json.loads((src/'model.safetensors.index.json').read_text())['weight_map']
    names={k:v for k,v in index.items() if k.startswith(PREFIXES)}
    if len(names)!=809:raise ValueError('Expected 809 vision tensors')
    files=[]
    for s in sorted(set(names.values())):
        path=(src/s).resolve()
        if path.parent!=src or path.suffix!='.safetensors':raise ValueError('Unexpected shard location')
        with path.open('rb') as f:
            n=int.from_bytes(f.read(8),'little')
            if not 0<n<10000000:raise ValueError('Unexpected header')
            header=f.read(n)
        keys={k:v for k,v in json.loads(header).items() if k.startswith(PREFIXES)}
        if set(keys)!={k for k,v in names.items() if v==s} or not all(v['dtype']=='BF16' for v in keys.values()):
            raise ValueError('Inconsistent vision keys or dtype')
        files.append(dict(file=s,header_sha256=hashlib.sha256(header).hexdigest(),tensors=len(keys),
                          bytes=sum(v['data_offsets'][1]-v['data_offsets'][0] for v in keys.values())))
    return cfg,files


def _position(table,H,W,side):
    # Position-table interpolation uses swapped image axes in mlx-vlm 0.8.4.
    row,col=np.indices((W,H),dtype=np.float32).reshape(2,-1)
    row=(row+.5)*(side/W)-.5
    col=(col+.5)*(side/H)-.5
    terms=[]
    for di,dj in product(range(2),repeat=2):
        i=np.floor(row).astype(np.int32)+di
        j=np.floor(col).astype(np.int32)+dj
        valid=(i>=0)&(j>=0)&(i<side)&(j<side)
        wt=((1-np.abs(row-i))*(1-np.abs(col-j))*valid).astype(np.float32)
        idx=np.clip(i,0,side-1)*side+np.clip(j,0,side-1)
        terms.append(table[mx.array(idx)]*mx.array(wt)[:,None])
    return mx.sum(mx.stack(terms),axis=0).astype(table.dtype)


def _forward(raw,H,W,weights,cfg):
    c=cfg['vision_config']
    dim=c['hidden_size'];heads=c['num_attention_heads'];d=dim//heads
    side=c['pos_emb_height']
    vt='vision_tower.'
    def norm(x,name):
        return mx.fast.layer_norm(x,weights[name+'.weight'],weights[name+'.bias'],c['layer_norm_eps'])
    def fc(x,name,bias=True):
        mat=weights[name+'.weight']
        return mx.addmm(weights[name+'.bias'],x,mat.T) if bias else x @ mat.T
    table=weights[vt+'patch_embedder.position_embedding_table.weight']
    x=fc(mx.array(raw,dtype=table.dtype),vt+'patch_embedder.patch_embedding',False)
    x=norm(x+_position(table,H,W,side),vt+'ln_pre')
    layout=np.arange(H*W,dtype=np.int32).reshape(H,W)
    pieces=[layout[i:i+side,j:j+side].ravel() for i in range(0,H,side) for j in range(0,W,side)]
    order=np.concatenate(pieces)
    cuts=np.cumsum([len(piece) for piece in pieces])[:-1].tolist()
    x=x[mx.array(order)]
    coords=mx.array(np.stack([order%W+1,order//W+1],axis=1),dtype=mx.float32)
    freq=mx.arange(0,d//2,2,dtype=mx.float32)/(d//2)
    inv=1./(float(c['rope_parameters']['rope_theta'])**freq)
    angle=(coords[:,:,None]*inv).reshape(H*W,-1)
    theta=mx.concatenate([angle,angle],axis=-1)[None,None,:,:]
    sin,cos=mx.sin(theta),mx.cos(theta)
    def rotate(t):
        t32=t.astype(mx.float32)
        rot=mx.concatenate([-t32[...,d//2:],t32[...,:d//2]],axis=-1)
        return (t32*cos+rot*sin).astype(t.dtype)
    def attend(q,k,v):
        if d==96:
            padding=[(0,0)]*3+[(0,32)]
            q,k,v=(mx.pad(t,padding) for t in (q,k,v))
        return mx.fast.scaled_dot_product_attention(q,k,v,scale=d**-.5)[...,:d]
    for i,kind in enumerate(c['layer_types']):
        stem=f'{vt}layers.{i}.'
        z=norm(x,stem+'norm1')
        def project(name):
            return fc(z,stem+'attn.'+name+'_proj').reshape(1,H*W,heads,d).transpose(0,2,1,3)
        q,k,v=rotate(project('q')),rotate(project('k')),project('v')
        if kind=='window_attention' and cuts:
            blocks=zip(*(mx.split(t,cuts,axis=2) for t in (q,k,v)))
            y=mx.concatenate([attend(*part) for part in blocks],axis=2)
        else:
            y=attend(q,k,v)
        x=x+fc(y.transpose(0,2,1,3).reshape(H*W,dim),stem+'attn.proj')
        x=x+fc(nn.gelu(fc(norm(x,stem+'norm2'),stem+'mlp.fc1')),stem+'mlp.fc2')
        if i%4==3:mx.eval(x)
    x=norm(x[mx.array(np.argsort(order).astype(np.int32))],vt+'ln_post')
    x=x.reshape(H//2,2,W//2,2,dim).transpose(0,2,4,1,3).reshape(H*W//4,dim*4)
    for name in ('vision_adapter.fc1','vision_adapter.fc2'):
        x=nn.gelu(fc(x,name,False))
    x=fc(x,'vision_projection',False)
    return mx.fast.rms_norm(x,None,cfg['text_config']['rms_norm_eps'])


def encode(src:Path, images:list[Image.Image]):
    """Return (list of [tokens,6656] already RMS-normalized MLX arrays, JSON evidence)."""
    started=time.monotonic()
    src=Path(src).resolve()
    if not images:raise ValueError('No input images')
    cfg,files=_headers(src)
    w={}
    for file in files:
        # mx.load with a file path is lazy. Never evaluate the text arrays in a mixed shard.
        params={k:v for k,v in mx.load(str(src/file['file'])).items() if k.startswith(PREFIXES)}
        if len(params)!=file['tensors'] or sum(v.nbytes for v in params.values())!=file['bytes']:
            raise ValueError('Loaded vision data differ from safetensor metadata')
        mx.eval(params)
        w.update(params)
    info=dict(shards=files,model=src.name,pid=os.getpid(),vision_tensors=len(w),mlx=mx.__version__,
              vision_bytes=sum(v.nbytes for v in w.values()),load_seconds=round(time.monotonic()-started,4),
              image_token_id=cfg['image_token_id'],perception_emb_norm=True,pages=[])
    features=[]
    for im in images:
        tick=time.monotonic()
        pixel,H,W=_pixels(im)
        f=_forward(pixel,H,W,w,cfg)
        mx.eval(f)
        if f.shape!=(H*W//4,6656) or not mx.isfinite(f).all().item():raise ValueError('Invalid image embedding')
        features.append(f)
        info['pages'].append(dict(source_size=list(im.size),grid_thw=[1,H,W],tokens=f.shape[0],shape=list(f.shape),
                                  pixel_sha256=hashlib.sha256(pixel.tobytes()).hexdigest(),
                                  rms=float(mx.sqrt(mx.mean(f.astype(mx.float32)**2)).item()),
                                  seconds=round(time.monotonic()-tick,4)))
    del w,params
    mx.clear_cache()
    info['elapsed']=round(time.monotonic()-started,4)
    return features,info

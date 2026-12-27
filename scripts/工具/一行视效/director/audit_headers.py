"""Inspect safetensors metadata only, counting logical network parameters."""
from pathlib import Path
import argparse,collections,math,json,hashlib
def audit(path):
    model=json.loads((path/'config.json').read_text())
    cfg=model['text_config']
    index=json.loads((path/'model.safetensors.index.json').read_text())['weight_map']
    quant=model['quantization']
    names=sorted(set(index.values()))
    counts=collections.Counter()
    bits=collections.Counter()
    metadata={}
    shards=[]
    for key in names:
        p=path/key
        with p.open('rb') as f:
            h=f.read(int.from_bytes(f.read(8),'little'))
        part=json.loads(h)
        part.pop('__metadata__',None)
        assert all(index[k]==key for k in part)
        metadata.update(part)
        assert max(v['data_offsets'][1] for v in part.values())+8+len(h)==p.stat().st_size
        shards.append({'file':key,'size':p.stat().st_size,'header_sha256':hashlib.sha256(h).hexdigest(),
                       'text_tensors':sum(k.startswith('language_model.') for k in part)})
    assert set(metadata)==set(index)
    for key,meta in metadata.items():
        group=key.split('.')[0]
        if meta['dtype']=='U32':
            assert key.endswith('.weight')
            stem=key[:-7]
            cfg_q=quant.get(stem,quant)
            b=cfg_q['bits']
            rows,packed=meta['shape']
            cols,rem=divmod(packed*32,b)
            assert not rem and cols%cfg_q['group_size']==0
            for tail in ['.scales','.biases']:
                assert metadata[stem+tail]['shape']==[rows,cols//cfg_q['group_size']]
            counts[group]+=rows*cols
            bits[b]+=1
        elif key.endswith(('.scales','.biases')):
            assert metadata[key.rsplit('.',1)[0]+'.weight']['dtype']=='U32'
        else:
            assert meta['dtype']=='BF16'
            counts[group]+=math.prod(meta['shape'])
    dense=0
    for i in range(cfg['num_hidden_layers']):
        stem=f'language_model.model.layers.{i}.mlp.'
        for n,rows,cols in [('up',cfg['intermediate_size'],cfg['hidden_size']),
                            ('gate',cfg['intermediate_size'],cfg['hidden_size']),
                            ('down',cfg['hidden_size'],cfg['intermediate_size'])]:
            key=stem+n+'_proj'
            w=metadata[key+'.weight']
            assert w['shape']==[rows,cols*quant.get(key,quant)['bits']//32]
        dense+=1
    forbidden=[key for key in metadata if 'expert' in key or 'router' in key]
    assert not forbidden and dense==52 and model['architectures']==['MuseGlimmerForConditionalGeneration']
    return {'directory_name':path.name,'architecture':model['architectures'],'text_model':cfg['model_type'],
            'num_hidden_layers':dense,'all_mlp_projection_dimensions_verified':True,
            'router_or_expert_keys':forbidden,'parameters':counts,'total_parameters':sum(counts.values()),
            'quantized_matrix_count_by_bits':bits,'num_tensors':len(metadata),'shards':shards,
            'evidence_scope':'Only index and headers, not content digests or runtime evidence'}
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--model',type=Path,required=True)
    print(json.dumps(audit(p.parse_args().model),indent=2,ensure_ascii=False))

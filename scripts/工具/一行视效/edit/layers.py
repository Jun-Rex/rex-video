"""Compose material on the picture pass. No access to source audio from auxiliary layers."""
from pathlib import Path
import json
import runpy
import subprocess
import sys

HERE=Path(__file__).resolve().parent


def prepare(edit,clips,out):
    args=[]
    chain=[]
    index=len(edit['timeline'])
    label='[picture]'
    if edit.get('broll'):
        overlay=runpy.run_path(str(HERE/'broll/__init__.py'))['build'](edit,clips,edit['broll'],out)
        args.extend(overlay['args'])
        index+=overlay['count']
        chain.append(overlay['filter'].replace('[brbase]',label))
        label=overlay['label']
    if edit.get('reference'):
        profile=runpy.run_path(str(HERE/'reference/__init__.py'))['prepare'](edit,clips,edit['reference'],out)
        chain.append(label+profile['filter']+'[matched]')
        label='[matched]'
    if 'regions' in edit:
        edit['regions']=[r for r in edit['regions'] if r.get('owner')!='brandkit']
    style=edit.get('frame_style')
    if style and style!='none':
        folder=out/'brandkit'
        spec=dict(width=edit['width'],height=edit['height'],style=style,title=edit.get('frame_title',''),credit=edit.get('frame_credit',''))
        file=out/'brand.json'
        file.write_text(json.dumps(spec,ensure_ascii=False,indent=2))
        subprocess.run([sys.executable,'-EBP',HERE/'brandkit/render.py',file,folder],check=True)
        layout=json.loads((folder/'layout.json').read_text())
        x,y,w,h=layout['video']
        args.extend(['-threads','1','-i',folder/'plate.png'])
        chain.append(f"{label}scale={w}:{h}:flags=lanczos,pad={edit['width']}:{edit['height']}:{x}:{y},setsar=1[framed]")
        chain.append(f'[framed][{index}:v]overlay=format=yuv444:repeatlast=1[art]')
        index+=1
        label='[art]'
        edit.setdefault('regions',[]).extend(dict(r,owner='brandkit') for r in layout.get('protected_regions',[]))
    return dict(args=args,chain=';'.join(chain),end=label,offset=index)


def attach(graph,label,layers):
    if not layers or not layers['chain']:return graph,label
    return graph+';'+layers['chain'].replace('[picture]',label),layers['end']

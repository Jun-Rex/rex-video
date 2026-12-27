"""Rebuild the reusable street layout directly from Jun-Rex/rex-vfx@b9b2e0f.
python3 -B extract.py /path/to/rex-vfx fresh.mjs
No C++ extension or personal records are read. Uses numpy and scipy.
"""
from pathlib import Path
import os, sys, types, json
import numpy as np

source = Path(sys.argv[1])/'skills/window-to-city/source'
target = Path(sys.argv[2])
sys.dont_write_bytecode = True
sys.path.insert(0,str(source.resolve()))
# city.py only needs timeline when rendering. Its real importer reads user data.
sys.modules['timeline'] = types.ModuleType('timeline')
import city,kit
orig = kit.house
records = []

def collect(k,F,w,d,nf,st,rng,lod=1,gnd=True,*args,**kw):
    tag = k.tag+1
    H = nf*st['fh']+(3.5 if gnd else 0.)
    h = orig(k,F,w,d,nf,st,rng,lod,gnd,*args,**kw)
    records.append([tag,*F,w,d,H,st['wall'],st['tile'],int(st['arch']),h-H])
    return h

city.house = kit.house = collect
k,_ = city.geometry(seed=7)
wc,wa,wh,wt = k.windows()
retained = 0
# Local x, height, width and height come from the actual Kit.win records.
for row in records:
    tag,x,y,z,a,w,d,H,*_=row
    local=(wc-[x,y,z])@np.array([[np.cos(a),-np.sin(a),0.],[np.sin(a),np.cos(a),0.],[0.,0.,1.]])
    sel=(wt[:,1]==tag)&(wt[:,0]!=2)&(abs(wa-a)<.001)&(local[:,2]<H)&(local[:,2]>0)&(abs(local[:,1])<.4)
    windows=np.stack([local[:,0],local[:,2],wh[:,0]*2,wh[:,1]*2],axis=-1)[sel]
    retained+=len(windows)
    row.append(windows.round(4).tolist())
for row in records:
    for j,v in enumerate(row[:-1]):
        row[j]=round(float(v),5)
track = [list(city.cam_raw(f).round(6))for f in range(0,289,2)]
colors = np.round(city.M.arr()['base'].astype(float),4).tolist()
def assignment(name,values):
    return 'const '+name+'=[\n'+',\n'.join(json.dumps(v,separators=(',',':'))for v in values)+'\n];\n'

script='// Generated layout from Rex window-to-city (MIT). See extract.py.\n'+assignment('BUILDINGS',records)+assignment('ROUTE',track)+assignment('PALETTE',colors)
prefix=Path(__file__).with_name('scene.mjs').read_text().split('// Generated layout from Rex window-to-city (MIT).')[0]
with target.open('x') as destination:
    destination.write(prefix+script)
print(len(records),'houses', len(wc),'original window holes',retained,'front panes',len(track),'camera samples',len(script),'bytes')

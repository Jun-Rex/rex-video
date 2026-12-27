"""Rebuild the offline trajectory bank. Runtime studio needs no physics engine."""
from pathlib import Path
import json,subprocess,sys,math
HERE=Path(__file__).resolve().parent
out=Path(sys.argv[1]);out.mkdir()
cfg=json.loads((HERE/'settings.json').read_text())
fps=30;seconds=9;bank={};report=[]
def cues_for(s,step):
 h=s['p']['hz'];factor=h/(step*fps);n=s['p']['count'];cues=[]
 def add(kind,t,name,**kw):
  v=t*factor
  cues.append(dict(event=kind,sourceSeconds=round(t,7),videoSeconds=round(v,6),frameNearest=int(v*fps+.5),name=name,**kw))
 for event in s['events']:
  a,b=event['a'],event['b']
  name='池底接触' if b==-2 else f"{f'骨牌{a}' if a else '玻璃珠'} → 骨牌{b}"
  add('basin' if b==-2 else 'tile',event['time'],name,a=a,b=b,firstStepNormalNs=event['impulse'])
 for event in s['immersions']:
  add('water',event['time'],f"骨牌{event['id']} → 浅水",centerVelocityMps=event['v'])
 hit=next(x['videoSeconds'] for x in cues if x['event']=='water')
 for t in [7.12,7.18,7.21,7.26,7.39,7.45,7.54,7.6,7.61,7.65]:
  add('lens',(hit+t-6.56)/factor,'镜头水滴 · 特效')
 cues.sort(key=lambda c:c['videoSeconds'])
 if [c['b'] for c in cues if c['event']=='tile']!=list(range(1,n+1)):raise ValueError('chain order')
 if [c['id'] for c in s['immersions']]!=[n]:raise ValueError('immersion')
 return dict(fps=fps,duration=9,engineHz=h,simulatedStepsPerFrame=step,slowMotionFactor=factor,cues=cues)
for count in range(4,17):
 job=out/f'n{count}';job.mkdir()
 settings=dict(cfg,count=count,duration=max(1.1,.65+.044*count))
 if count==11:settings['duration']=cfg['duration']
 (job/'input.json').write_text(json.dumps(settings))
 with (job/'sim.log').open('w') as log:
  subprocess.run(['node',str(HERE/'simulate.mjs'),str(job/'sim'),str(job/'input.json')],stdout=log,stderr=log,check=True)
 s=json.loads((job/'sim/summary.json').read_text())
 if not s['immersions']:print('FAIL',count,'no splash');continue
 hz=s['p']['hz'];t=s['immersions'][0]['time']; step=round(hz*t/200)
 try:events=cues_for(s,step)
 except ValueError as e:print('FAIL',count,str(e),flush=True);continue
 poses=json.loads((job/'sim/steps.json').read_text())
 if step*(fps*seconds-1)>=len(poses):print('FAIL',count,'short trace');continue
 x=[[ [round(c,8) for c in body[:7]] for body in poses[f*step] ] for f in range(fps*seconds)]
 times=[c['videoSeconds'] for c in events['cues'] if c['event']=='tile']
 hit=next(c['videoSeconds']for c in events['cues'] if c['event']=='water')
 land=poses[step*(fps*seconds-1)][-1][0]
 d=max(v['depth'] for k,v in s['maxDepth'].items() if '-' not in k)
 info=dict(count=count,hz=hz,step=step,first=times[0],last=times[-1],splash=hit,dominoMaxDepthMm=d*30,land=land)
 print(info,flush=True);report.append(info)
 (out/f'events-{count}.json').write_text(json.dumps(events,ensure_ascii=False,indent=2)+'\n')
 bank[count]=dict(p=s['p'],land=land,hit=hit,times=times,fps=fps,poses=x)
(out/'summary.json').write_text(json.dumps(report,indent=2)+'\n')
(out/'bank.json').write_text(json.dumps(bank,separators=(',',':')))
if (HERE/'template.mjs.in').is_file():
 template=(HERE/'template.mjs.in').read_text()
 (out/'scene.mjs').write_text(template.replace('/* DATA */', json.dumps(bank,separators=(',',':'))))

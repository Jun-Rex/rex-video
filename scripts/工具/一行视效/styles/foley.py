"""Offline action sounds from noise, transient impacts and short resonances."""
from pathlib import Path
import sys, json, runpy
import numpy as np
from scipy.io import wavfile

fx=runpy.run_path(str(Path(__file__).resolve().parents[1]/'engine/vendor/motion-pack/dsp.py'))
rate=fx['SR']
sec=fx['sec']

def compose(plan):
    if plan['route']=='vectorstage':
        return runpy.run_path(str(Path(__file__).with_name('vector_foley.py')))['compose'](
            plan, fx, Path(__file__).resolve().parent)
    length=plan['seconds']
    n=sec(length)
    mix=np.zeros((n,2))
    route=plan['route']
    cues=[]

    def add(x,at,gain,pan=0):
        start=sec(at)
        size=min(n-start,len(x))
        if size<=0:return
        y=fx['pan_st'](x,pan)
        mix[start:start+size]+=gain*y[:size]

    def wash(u,duration,low,high,gain,pan=0,ambient=False):
        m=sec(duration)
        x=fx['bp'](fx['pink'](m,51+len(cues)),low,high)
        x/=max(.0001,np.std(x))
        env=(.73+.14*np.sin(np.arange(m)*3/rate)) if ambient else fx['env_bell'](m,.59,1.35,1.8)
        add(x*env,u*length,gain,pan)
        cues.append([round(u*length,3),'air',low,high])

    def knock(u,freq,level,pan=0):
        m=sec(.28)
        x=fx['modal'](freq,[1,1.48,2.86,4.17],[1,.4,.26,.09],[.14,.079,.05,.038],m,seed=len(cues))
        x+=fx['white'](m,len(cues))*fx['env_ad'](fx['t_of'](m),.0009,.006)*.34
        add(x,u*length,level,pan)
        cues.append([round(u*length,3),'contact',freq])

    marks=[e['start']/length for e in plan.get('events',[]) if isinstance(e,dict) and 'start' in e]
    if route=='jewel':
        wash(0,length,650,2600,.009,0,True)
        wash(.12,length*.55,145,880,.055,-.36)
        wash(.37,length*.5,1050,3900,.021,.42)
        knock(.824,2490,.071,.29)
    elif route=='atlas' and plan.get('controls',{}).get('mode')=='earth':
        wash(0,length,65,280,.04,0,True)
        for pan,at in [(-.6,.06),(.1,.26),(.65,.46)]:
            wash(at,length*.5,120,800,.085,pan)
    elif route=='atlas':
        wash(0,length,65,280,.04,0,True)
        for pan,at in [(-.73,.06),(.10,.27),(.69,.47)]:
            wash(at,length*.48,120,890,.115,pan)
        for at in [.12,.865]:knock(at,970,.14,at-.5)
    elif route=='drive':
        # Tire noise with a second car sweeping past. A chirped motor layer follows acceleration.
        wash(0,length,75,360,.067,0,True)
        wash(0,length,335,3500,.028,0,True)
        t=np.arange(n)/n
        speed=54+52*t-18*(t>.49)+10*np.sin(t*4.2)
        phase=np.cumsum(2*np.pi*speed/rate)
        for i in [1,2,4,7]:
            add(np.sin(i*phase)*(.055+.04*t)/np.sqrt(i),0,1)
        wash(.18,length*.52,81,1180,.12,-.72)
        wash(.36,length*.51,91,1600,.09,.58)
    elif route=='island':
        # Keep the waterfall audible between assembly impacts and across mid-action edits.
        for pan in (-.42,.42):
            wash(0,length,180,1130,.022,pan,True)
            wash(0,length,1700,4800,.009,pan,True)
        for i,u in enumerate(marks):
            knock(u,302+((i*181)%390),.19,.31*(-1)**i)
            wash(max(0,u-.046),.075*length,185,1660,.021,.25*(-1)**i)
    elif route=='coast':
        storm='暴雨' in plan['prompt']
        wash(0,length,64,370,.085,0,True)
        for pan in (-.6,.6):
            wash(0,length,940,7200,.036 if storm else .009,pan,True)
        for i,u in enumerate(marks or [.21,.62]):
            wash(max(0,u-.22),length*.43,85,950,.14,.44*(-1)**i)
            wash(max(0,u-.1),length*.35,490,4800,.045,-.48*(-1)**i)
    elif route=='sketch':
        for j,at in enumerate(marks or [.04,.28,.53,.79]):
            for i in range(4):
                wash(at+.11*i/length,.106,1700,6600,.075,.18*(-1)**j)
            knock(at,496,.11)
    elif route=='terminal':
        for i,u in enumerate(marks):
            knock(u,280+i%4*43,.14+.053*(i%3==2),.19*(-1)**i)
            knock(u+.038/length,459,.037)
        wash(.05,length*.78,180,790,.005)
    elif route=='origami':
        # The first six events come from the same creases as the mesh.
        for j,u in enumerate(marks[:6]):
            pan=.24*(-1)**j
            wash(u,.24,1350,6900,.075,pan)
            wash(u+.06/length,.083,2600,8900,.045,-pan)
        if len(marks)>=7:
            splash=marks[6]
            wash(splash-.03,length*(1-splash+.03),320,2800,.056,.06)
            wash(splash,.23,110,1260,.135,-.08)
            for j in range(6):
                wash(splash+j*.045/length,.075,1900,6100,.073-.007*j,(-1)**j*.23)
            for i,u in enumerate(marks[7:]):
                wash(max(0,u-.07),.13*length,100,830,.054,(-1)**i*.33)
    elif route=='papercut':
        for i,at in enumerate([.03,.16,.27,.46,.66,.79]):
            wash(at,.22+.16*(i%3),880,5100,.064,.41*(-1)**i)
            wash(at,.37,140,960,.059)
            knock(at+.012,433,.055)
    elif route=='liquid':
        for i,at in enumerate(marks or [.13,.32,.62,.79]):
            wash(max(0,at-.1),length*.22,140,1290,.07,.46*(-1)**i)
            for j in range(6):
                knock(at+.019*j/length,875+(((i+j)*163)%834),.078/(1+j*.31),.56*(-1)**j)
    elif route=='toon':
        wash(0,length,260,1640,.011,0,True)
        for i,u in enumerate(marks or [.14,.31,.47,.63,.80]):
            wash(max(0,u-.048),length*.104,395,1860,.053)
            knock(u,334+134*(i%2),.135)
    elif route=='ink':
        # The wide water shot needs a quiet bed with irregular ripples, not a periodic swell.
        r=fx['rng'](245)
        for pan in [-.7,.7]:
            surf=fx['bp'](fx['pink'](n,72 if pan>0 else 93),290,1600)
            ripple=np.interp(np.linspace(0,1,n),np.linspace(0,1,39),r.uniform(.32,1,39))
            add(surf*ripple,0,.21,pan)
        wash(0,length,95,270,.027,.22,True)
        wash(.12,length*.73,650,2200,.018,-.12)
        for u in [.13,.38,.68,.91]:
            # A short splash and inharmonic droplets as the blade leaves the water.
            wash(max(0,u-.026),.38,750,3750,.031,-.35)
            for i in range(10):
                dt=float(r.uniform(0,.23))
                x=fx['modal'](r.uniform(540,1360),[1,2.71],[1,.09],[.061,.014],sec(.09),seed=i)
                add(x,u*length+dt,.05*(1-dt*2),r.uniform(-.53,.53))
                cues.append([round(u*length+dt,4),'droplet'])
    elif route in ('retro','diorama'):
        wash(0,length,180,1700,.047,0,True)
        wash(0,length,48,220,.055,0,True)
        for i,u in enumerate(np.arange(.03,.97,.36/length)):
            k=.28*(1-.65*u)
            knock(u,128+7*(i%3),k,1.15*u-.55)
            knock(u+.087/length,190,k*.7,1.15*u-.55)
    elif route=='cosmos':
        wash(0,length,39,144,.10,0,True)
        wash(.04,length*.86,79,470,.19,-.24)
        wash(.32,length*.68,180,2250,.10,.43)
    elif route=='product':
        wash(.03,length*.27,160,1750,.075)
        wash(.245,length*.29,50,500,.13)
        for i in range(5):
            knock(.32+.038*i,375-i*16,.21)
            knock(.64+.037*i,200+i*35,.31)
        wash(.54,length*.3,300,3400,.08)
        knock(.835,937,.15)
    elif route=='kinetic':
        c=plan['controls']
        count=max(1,len(c['text']))
        for a,b in ((.04,.28),(.27,.44),(.64,.80)):
            wash(a-.035,(b-a+.08)*length,125,1850,.05)
            for i in range(min(count,12)):
                u=a+(b-a)*i/min(count,12)
                knock(u,490+54*(i%3),.16 if a>.05 else .26,(i/count-.5)*.75)
    elif route=='data':
        wash(.24,.42*length,170,1170,.07)
        for i in range(len(plan['controls']['original'])):
            knock(.595+.03*i,508+33*(i%2),.23)
        knock(.096,310,.22)
    else:
        marks=marks or [.09,.23,.4,.56,.74,.86]
        for i,u in enumerate(marks):
            knock(u,315+(i%3)*135,.17 if i%2 else .24,.31*(-1)**i)
            wash(max(0,u-.05),.08*length,185,1650,.025,.25*(-1)**i)
    mix=fx['fade_out'](fx['fade_in'](mix,sec(.018)),sec(.09))
    x=fx['soft_clip'](mix/(np.sqrt(np.mean(mix**2))+.00001)*.195,1.05)
    return (x/np.max(np.abs(x))*19100).astype(np.int16),cues

if __name__=='__main__':
    folder=Path(sys.argv[1])
    data,events=compose(json.loads((folder/'plan.json').read_text()))
    wavfile.write(folder/'foley.wav',rate,data)
    (folder/'foley.json').write_text(json.dumps(events,indent=2))

"""Rex Video vectorstage: trajectory-locked procedural effects. No recordings or instruments."""
from pathlib import Path
import json
import subprocess
import numpy as np

# Reuse the renderer's own path, absolute-time easing, safe margins and hit geometry.
# All director data passes via stdin. Module paths are resolved by Rex Video, not by the plan.
_SAMPLE = """
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
const {describe,timeline}=await import(pathToFileURL(process.argv[1]));
const {E,spring}=await import(pathToFileURL(process.argv[2]));
const plan=JSON.parse(readFileSync(0,'utf8'));
const {width,height,seconds,fps}=plan;
const {actors,world}=describe(plan.prompt,seconds);
const track=timeline(actors,width,height,E,spring,seconds);
const n=seconds*fps;
const frames=Array.from({length:n+1},(_,i)=>track.sample(i/n).map(a=>[a.x,a.y,a.angle,a.p]));
const strikes=track.strikes.map(({a,b,u,edge})=>[a.i,b.i,u,edge[0]]);
process.stdout.write(JSON.stringify({actors,world,frames,strikes}));
"""


def sample(plan, styles):
    styles = Path(styles).resolve()
    fields = {k: plan[k] for k in ('prompt', 'width', 'height', 'seconds', 'fps')}
    proc = subprocess.run(['node', '--input-type=module', '-e', _SAMPLE,
                           str(styles/'vectorstage/scene.mjs'),
                           str(styles.parent/'engine/vendor/motion-pack/ease.js')],
                          input=json.dumps(fields, allow_nan=False), capture_output=True,
                          text=True, check=True)
    return json.loads(proc.stdout)


def compose(plan, fx, styles):
    """Return Rex Video-compatible PCM16 stereo and traceable, nonmusical cues."""
    rate, sec = fx['SR'], fx['sec']
    duration = plan['seconds']
    w, h = plan['width'], plan['height']
    timeline = sample(plan, styles)
    frames = np.asarray(timeline['frames'], dtype=float)
    actors = timeline['actors']
    times = np.arange(len(frames)) / plan['fps']
    n = sec(duration)
    t = np.arange(n)/rate
    mix = np.zeros((n, 2))
    cues = []
    rng = np.random.default_rng(int(plan.get('seed', 73)))

    def band(size, low, high):
        s = fx['bp'](rng.standard_normal(size), low, high)
        return s / (np.std(s) + 1e-8)

    def expand(a):
        return np.interp(t, times, a)

    def add(samples, gain, pan, at=0.0):
        start = sec(at)
        m = min(len(samples), n-start)
        if m > 0:
            mix[start:start+m] += fx['pan_st'](samples*gain, pan)[:m]

    def body(at, pan, gain, duration, band1, band2, label, i):
        # Soft, damped pressure wave and much shorter broadband surface contact.
        m = sec(duration)
        if m < 16 or at >= plan['seconds']:
            return
        z = np.arange(m)/rate
        low = band(m, *band1)*fx['env_ad'](z, .004, duration*.23)
        edge = band(m, *band2)*fx['env_ad'](z, .0008, duration*.053)
        add((low + .72*edge)*np.minimum(1, (m-np.arange(m))/(.015*rate)), gain, pan, at)
        cues.append([round(float(at), 4), label, i, round(float(pan), 3)])

    for i,a in enumerate(actors):
        name = a['id']
        start, end = duration*a['start']/100, duration*a['end']/100
        span = end-start
        x,y,angle,_ = frames[:, i, :].T
        speed = np.hypot(np.gradient(x,times),np.gradient(y,times))/min(w,h)
        spin = np.abs(np.gradient(angle,times))
        pos = .84 * (2*x/w-1)
        pan = expand(pos)
        size = np.sqrt(a['size']/23)
        weight = .74+.26*size
        movement = 1-np.exp(-6.0*speed-.28*spin)
        # Interpolating between actual frame samples softens onsets and releases.
        active = expand(movement)
        if not any(s[1]==i for s in timeline['strikes']):
            active *= np.clip((t-start)/.026,0,1)*np.clip((end-t)/.048,0,1)
        focus = np.exp(-4*pan**2)
        translate = np.ptp(x) + np.ptp(y)
        if np.max(movement) > .001:
            category = name.split('-')[0]
            if category in ('car','truck','bus','van','motorbike','train','tram','moped','scooter'):
                kind = 'road'
                # A speed-varying rough combustion pulse train, not a pitched oscillator.
                v = expand(1-np.exp(-6*speed))
                rough = np.interp(t,np.linspace(0,duration,int(duration*17)),rng.uniform(-1,1,int(duration*17)))
                rate_curve = 36+78*v+2.7*rough
                crank = np.cumsum(rate_curve)/rate
                pulses = np.diff(np.floor(crank),prepend=0)
                cylinder = np.array([1.0,.43,.77,.57])
                pulses *= cylinder[np.floor(crank).astype(int)%4] * rng.uniform(.87,1.13,n)
                engine = fx['bp'](pulses, 52, 420)
                engine /= np.std(engine)+1e-8
                roll = band(n,85,380)*(.51+.12*rough) + band(n,610,1870)*(.15+.04*rough)
                # Cabin vibration follows crank rotation and a short axle echo.
                valve = fx['bp'](np.roll(pulses, sec(.0041)), 390, 1060)
                valve /= np.std(valve)+1e-8
                road = engine*.86+valve*.15+roll*.82
                add(road,.090*active*(.83+.22*focus)*weight,pan)
                # Uneven road joints measured in distance, not a tempo grid.
                travelled = np.cumsum(np.hypot(np.diff(x,prepend=x[0]),np.diff(y,prepend=y[0])))
                gap = rng.uniform(.066,.14)*min(w,h)
                while gap < travelled[-1]:
                    tick = float(np.interp(gap, travelled, times))
                    body(tick, np.interp(tick,times,pos), .073, .16, (74,186),(440,1180),'road-joint',i)
                    gap += rng.uniform(.093,.18)*min(w,h)
            elif category in ('plane','rocket','helicopter','drone','satellite'):
                kind = 'flyby'
                # Broadband turbine and turbulence. Their maxima follow the closest pass.
                toward = expand(np.tanh(-np.gradient(np.abs(x-w/2), times)/w*7))
                wind = band(n,90,590)*.68 + band(n,550,1510)*(.20+.14*focus)
                hiss = band(n,1780,4850)*(.12+.05*toward)
                # Turbine texture: filtered noise through a continuously varying
                # delay. The pitch slope follows approach and receding velocity.
                flutter = band(n,360,1830)
                delay = .0018+.00046*np.tanh(5*expand((x/w-.5)*np.sign(np.gradient(x))))
                rotor = flutter.copy()
                for echo in (1,2,3):
                    rotor += .73**echo*np.interp(t-echo*delay,t,flutter)
                add(wind+hiss+.15*rotor,.078*active*(.22+1.30*focus**2)*weight,pan)
            elif category in ('cloud','wind','leaf','feather','bird'):
                kind = 'rustle'
                add(.66*band(n,310,1230)+.34*band(n,1450,3200),.032*active,pan)
            else:
                kind = 'spin' if np.ptp(angle)>.5 and translate<min(w,h)*.1 else 'sweep'
                airy = .69*band(n,118,462) + .40*band(n,491,1410) + .09*band(n,2020,3870)
                if kind=='spin':
                    # Damp the broad hiss between the actual teeth.
                    airy *= .38+.29*np.abs(np.sin(3*expand(angle)))
                add(airy,.061*weight*active*(.54+.56*focus),pan)
            if name in ('cog','settings','fan','disc','gear') and np.ptp(angle)>.6:
                travel=np.cumsum(np.abs(np.diff(angle,prepend=angle[0])))
                for mark in np.arange(np.pi/6,travel[-1],np.pi/6):
                    tick=float(np.interp(mark,travel,times))
                    body(tick,np.interp(tick,times,pos),.035,.077,(170,420),(1340,3030),'tooth',i)
            indices = np.flatnonzero(active>.001)
            cues.append([round(float(t[indices[0]]),4),kind,i,
                         round(float(t[indices[-1]]),4),
                         [round(float(pos[0]),3),round(float(pos[-1]),3)],
                         round(float(np.max(speed)),4)])
        if name in ('cloud-rain','cloud-rain-wind','cloud-drizzle','cloud-hail','cloud-snow'):
            # Corresponds to continuously animated particles in the weather renderer.
            add(band(n,750,4150),.009 if name!='cloud-snow' else .003,pan)
            for tick in rng.uniform(.04,duration-.05,int(duration*4)):
                body(float(tick),np.interp(tick,times,pos),.014,.068,(760,1500),(2350,4500),'weather',i)
        if a.get('hit') is None and a['motion'] in ('jump','bounce'):
            points = [.88] if a['motion']=='jump' else [.49,.77,.92,1]
            for j, frac in enumerate(points):
                tick = start+span*frac
                body(tick,np.interp(tick,times,pos),.19*.75**j,.23,(77,220),(540,1600),'land',i)
        if 'link' in a:
            # Three particles travel the link. Pulse arrivals follow the renderer phase.
            peer = frames[:,a['link']]
            distances = np.hypot(x-peer[:,0],y-peer[:,1])
            threshold = min(w,h)*.0046*(a['size']+actors[a['link']]['size'])+20
            count = (.4+duration*.26)*3
            for j in range(1,int(count)+1):
                tick = start+span*j/count
                if np.interp(tick,times,distances) <= threshold:
                    continue
                target = np.interp(tick,times,.84*(2*peer[:,0]/w-1))
                body(tick,target,.031,.088,(420,970),(1900,3200),'link',i)

    for i,other,u,x in timeline['strikes']:
        tick = duration*u
        pos = .84*(2*x/w-1)
        body(tick,pos,.12,.185,(104,328),(760,3540),'impact',i)
        body(tick+.042,pos*.78,.044,.14,(210,510),(1320,2450),'recoil',other)

    mix=fx['fade_out'](fx['fade_in'](mix,sec(.025)),sec(.073))
    # Preserve actual held silence. No generic sound bed, floor or invented beat.
    peak = np.max(np.abs(mix))
    if peak>0:
        scale = min(3.0,.135/(np.sqrt(np.mean(mix**2))+1e-8))
        mix=np.tanh(mix*scale)
        mix*=.67/max(.40,np.max(np.abs(mix)))
    return np.round(mix*32767).astype(np.int16),sorted(cues,key=lambda c:c[0])

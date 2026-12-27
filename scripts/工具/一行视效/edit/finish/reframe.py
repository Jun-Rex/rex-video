"""Rex Video smart portrait framing, from the local v3.4 tracker. Uses the main Rex Video timeline."""
from fractions import Fraction
import math
import statistics
import subprocess

VERSION = "3.4"
SW, SH = 224, 126

def video_range(clip, s):
    """Match Rex Video's whole-second seek and trim on source PTS, relative to first video frame."""
    tb=Fraction(clip['time_base'])
    offset=clip['offset_pts']
    base=math.floor(s['start'])
    lo,hi=[offset+math.ceil((Fraction(str(t))-base)/tb) for t in (s['start'],s['end'])]
    return base,lo,hi

def sample(clip, s, fps, *, step=2):
    """Read small luma samples on the same local frame clock as Rex Video, after retiming."""
    # finish v3.4 samples at 12/15 Hz. Auto framing can request every output frame.
    n=s['frames']
    indices=sorted(set(range(0,n,step)) | {n-1})
    base,lo,hi=video_range(clip,s)
    chain=(f"trim=start_pts={lo}:end_pts={hi},setpts=(PTS-STARTPTS)/{s['speed']},fps={fps},tpad=stop_mode=clone:stop_duration=0.5,"
           f"trim=end_frame={n},select='not(mod(n,{step}))+eq(n,{n-1})',"
           f"scale={SW}:{SH}:flags=area,format=gray")
    args=['ffmpeg','-nostdin','-v','error','-xerror','-filter_threads','1','-threads','1',
          '-ss',format(base,'.9f'),'-i',clip['path'],
          '-map','0:v:0','-an','-sn','-vf',chain,'-fps_mode','passthrough',
          '-threads','1','-pix_fmt','gray','-f','rawvideo','pipe:1']
    data=subprocess.check_output(args,stderr=subprocess.PIPE)
    size=SW*SH
    if len(data)!=size*len(indices):
        raise ValueError("sample count mismatch")
    return indices,[data[i:i+size] for i in range(0,len(data),size)]

def interval(weights, q=.03):
    threshold=sum(weights)*q
    total=0
    for i,w in enumerate(weights):
        total+=w
        if total>threshold: break
    total=0
    for j in reversed(range(len(weights))):
        total+=weights[j]
        if total>threshold: break
    return i,j+1

def measure(a,b):
    """Central 94 percent of non-trivial luma changes. Coordinates in sample pixels."""
    xs,ys = [0]*SW,[0]*SH
    for i,(u,v) in enumerate(zip(a,b)):
        d=abs(u-v)
        if d>=18:
            weight=min(70,d-12)
            xs[i%SW]+=weight
            ys[i//SW]+=weight
    if sum(xs)<200:
        return None
    l,r=interval(xs)
    t,bottom=interval(ys)
    return l,t,r,bottom

def detail(a, *, full_height=False):
    """A narrow high-contrast region can survive a pause. Also flag possible baked text."""
    xs,ys=[0]*SW,[0]*SH
    bands={}
    for y in (range(SH) if full_height else range(13,SH-4)):
        line=a[y*SW:(y+1)*SW]
        edges=[x for x in range(1,SW) if abs(line[x]-line[x-1])>42]
        if y>=83 and len(edges)>=12:
            strokes=[x for x in edges if max(line[x],line[x-1])>=153 and min(line[x],line[x-1])<=120]
            if len(strokes)>=6 and strokes[-1]-strokes[0]>=30:
                bands[y]={(x,line[x]>line[x-1]) for x in strokes}
        if full_height or y<115:
            ys[y]=len(edges)
            for x in edges:
                xs[x]+=1
    box=None
    if sum(xs)>=38:
        l,r=interval(xs)
        t,b=interval(ys)
        if b-t>=5 and r-l<=SW*.66:
            box=l,t,r,b
    return box,bands

def possible_text(stats):
    # Persistent rows of light/dark strokes, independent of foreground motion.
    gap=min(2,len(stats)-1)
    for (_,a),(_,b) in zip(stats,stats[gap:]):
        common=sorted(y for y in a.keys() & b.keys()
                      if len(a[y]&b[y])>=.72*max(len(a[y]),len(b[y])))
        if any(y-x<=3 for x,y in zip(common,common[2:])):
            return True
    return False

def clamp(x,lo,hi):
    return min(max(x,lo),hi)

def trajectory(frames, boxes, width, height, fps, ratio, captions):
    """Fit one zoom per shot. Avoid tracking noise, wide action or sustained loss."""
    def fit(reason):
        return dict(mode='fit',reason=reason)
    valid=[i for i,b in enumerate(boxes) if b]
    if not valid:
        return fit('no_signal')
    known=[frames[i] for i in valid]
    if max([known[0], frames[-1]-known[-1]]+[b-a for a,b in zip(known,known[1:])]) > fps*.65:
        return fit('signal_lost')
    limits=[]
    for i in valid:
        l,t,r,b=boxes[i]
        limits.append((max(0,l/SW-.065),min(1,r/SW+.065),t/SH,b/SH))
    cover=height*ratio/width
    if cover>=1 or width%2 or height%2:
        return fit('source_geometry')
    f=max([cover]+[r-l for l,r,t,b in limits])
    # Prefer one slightly wider locked composition to correcting minor drift.
    union=max(r for l,r,t,b in limits)-min(l for l,r,t,b in limits)
    if f<union<=min(.82,f*1.10):
        f=union
    # Keep the operation above the entire caption plate, including on fades.
    if captions and any(.5+(b-.45)*cover/f>.765 for l,r,t,b in limits):
        f=max(f,cover/.51)
    if f>.82:
        return fit('wide_action')
    cw=math.ceil(f*width/2)*2
    f=cw/width
    lo=max([0]+[r-f for l,r,_,_ in limits])
    hi=min([1-f]+[l for l,r,_,_ in limits])
    mids=[(l+r-f)/2 for l,r,_,_ in limits]
    if lo<=hi:
        x=clamp(statistics.median(mids),lo,hi)
        path=[(0,round(width*x/2)*2)]
        mode='hold'
    else:
        # Offline smoothing on both sides avoids a delayed pan at the end of a move.
        path=[]
        pad=math.ceil(fps*.52)
        for i,(l,r,_,_) in enumerate(limits):
            local=range(max(0,i-pad),min(len(mids),i+pad+1))
            weights=[max(0,1-abs(known[i]-known[j])/(fps*.52)) for j in local]
            aim=sum(w*mids[j] for w,j in zip(weights,local))/sum(weights)
            x=clamp(aim,max(0,r-f),min(1-f,l))
            path.append((known[i],round(width*x/2)*2))
        if any(abs(y-x)*fps>(j-i)*width*.52 for (i,x),(j,y) in zip(path,path[1:])):
            return fit('abrupt_move')
        # Drop redundant collinear points without changing a single interpolated frame.
        compact=[]
        for j,y in path:
            if len(compact)>1:
                (a,u),(b,v)=compact[-2:]
                if (v-u)*(j-b)==(y-v)*(b-a):
                    compact.pop()
            compact.append((j,y))
        path=compact
        mode='follow'
    return dict(mode=mode,reason='motion',crop_width=cw,path=path)

def analyze(clip,s,shot,edit):
    w,h=clip['width'],clip['height']
    W,H=edit['width'],edit['height']
    head=dict(id=s['id'],source_size=[w,h],frames=s['frames'],from_frame=s['from_frame'],
              to_frame=s['to_frame'],overlap_frames=s['overlap_frames'])
    if w*H==h*W:
        return dict(head,mode='native',reason='same_aspect')
    if w*H<h*W or W>=H:
        return dict(head,mode='fit',reason='preserve_horizontal')
    if clip.get('burned_in') or s.get('burned_in'):
        return dict(head,mode='fit',reason='burned_in')
    frames,data=sample(clip,s,edit['fps'])
    stats=[detail(a) for a in data]
    if possible_text(stats):
        return dict(head,mode='fit',reason='possible_text')
    boxes=[measure(a,b) for a,b in zip(data,data[1:])]
    boxes.insert(0,boxes[0])
    assisted=any(not m and info[0] for m,info in zip(boxes,stats))
    boxes=[m or info[0] for m,info in zip(boxes,stats)]
    track=trajectory(frames,boxes,w,h,edit['fps'],W/H,bool(shot.get('caption')))
    if assisted and track['mode']!='fit':
        track['reason']='edge_support'
    return dict(head,**track,samples=list(zip(frames,boxes)))

def build(edit,clips):
    """Analyze once immediately after compile_edit. No paths, caption text or audio copied."""
    tracks=[]
    timeline=edit['timeline']
    for i,(s,shot) in enumerate(zip(timeline,edit['shots'],strict=True)):
        # Rex Video switches captions at the dissolve midpoint. Neighbors can overlap this picture.
        carry=(i>0 and s['overlap_frames'] and edit['shots'][i-1].get('caption'))
        lead=(i+1<len(timeline) and timeline[i+1]['overlap_frames'] and edit['shots'][i+1].get('caption'))
        if carry or lead:
            shot=dict(shot,caption=True)
        tracks.append(analyze(clips[s['id']],s,shot,edit))
    return dict(version=VERSION,width=edit['width'],height=edit['height'],fps=edit['fps'],
                frames=edit['frames'],sample_size=[SW,SH],shots=tracks)

def expression(path):
    if len(path)==1:
        return str(path[0][1])
    if len(path)==2:
        (i,x),(j,y)=path
        if x==y: return str(x)
        return f"({x}+({y-x})*clip((n-{i})/{j-i},0,1))"
    m=len(path)//2
    return f"if(lt(n,{path[m][0]}),{expression(path[:m+1])},{expression(path[m:])})"

def crop_filter(shot,w,h):
    """Append after Rex Video fps / trim / setpts=N. Empty string means preserve original graph."""
    if shot['mode'] not in ('hold','follow'):
        return ''
    pos=expression(shot['path'])
    move=f"'2*round(({pos})/2)'"
    if shot.get('axis')=='y':
        ch=shot['crop_height']
        x,y=min(w,round(h*shot['source_size'][0]/ch/2)*2),h
        if w-x<=2: x=w
        crop=f'crop=iw:{ch}:0:{move}'
    else:
        cw=shot['crop_width']
        x,y=w,min(h,round(w*shot['source_size'][1]/cw/2)*2)
        if h-y<=2: y=h
        crop=f'crop={cw}:ih:{move}:0'
    crop+=f',scale={x}:{y}:flags=lanczos'
    if (x,y)==(w,h):
        return ','+crop
    # Reuse Rex Video's blurred background under a larger foreground, avoiding black bands.
    i=int(shot.get('from_frame',0))
    return (f",split[rfb{i}][rff{i}];[rfb{i}]scale={w//4}:{h//4}:force_original_aspect_ratio=increase,"
            f"crop={w//4}:{h//4},gblur=sigma=13,eq=brightness=-0.15:saturation=0.72,scale={w}:{h}[rfbg{i}];"
            f"[rff{i}]{crop}[rffg{i}];[rfbg{i}][rffg{i}]overlay=(W-w)/2:(H-h)/2")

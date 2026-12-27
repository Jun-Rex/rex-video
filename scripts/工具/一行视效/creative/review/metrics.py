"""Offline frame evidence. Never treat pixel motion as proof of a particular action."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import statistics
import subprocess


def _digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def _basis(video):
    # Rex Video preserves the renderer's spec next to the source shot, not a whole montage.
    folder = video.parent / 'capture'
    if not (folder/'job.json').is_file() and (video.parent/'job.json').is_file():
        folder = video.parent
    if not (folder/'job.json').is_file() or not (folder/'scene.mjs').is_file():
        return None
    job = json.loads((folder/'job.json').read_text())
    hashes = dict(job.get('hashes', {}))
    hashes.pop('audio', None)
    if hashes.get('/scene.mjs') != _digest(folder/'scene.mjs'):
        raise ValueError('场景源码与本次渲染记录不一致')
    return {**{k:job[k] for k in ('seconds','width','height','fps','seed')}, 'hashes':hashes}


def _run(command):
    result = subprocess.run(command, capture_output=True, timeout=90)
    if result.returncode:
        raise ValueError(result.stderr.decode(errors='replace')[:320] or '无法解码视频')
    return result.stdout


def _normalize(region):
    x0, y0, x1, y1 = region
    if not (0 <= x0 < x1 <= 1 and 0 <= y0 < y1 <= 1):
        raise ValueError('ROI 须按归一化的左上、右下坐标给出')
    return list(region)


def _frames(video, count, max_side):
    # One pass. Read exact decoded frame numbers, including both endpoints.
    if not video.is_file() or video.suffix.lower() not in {'.mp4','.mov','.m4v'}:
        raise ValueError('需本地 MOV 或 MP4')
    inp = ['-v','error','-protocol_whitelist','file,pipe','-f','mov']
    stream = json.loads(_run(['ffprobe',*inp,'-select_streams','v:0','-show_entries',
                  'stream=width,height,nb_frames,avg_frame_rate','-of','json',str(video)]))['streams'][0]
    n = int(stream.get('nb_frames', 0))
    if not 2 <= count <= 120 or n < 2 or not 32 <= max_side <= 640:
        raise ValueError('需多帧导出，采样数 2 至 120，长边 32 至 640')
    count = min(n, count)
    frames = [round(j*(n-1)/(count-1)) for j in range(count)]
    w0, h0 = stream['width'], stream['height']
    scale = min(1, max_side / max(w0, h0))
    w,h = max(2,round(w0*scale)),max(2,round(h0*scale))
    choose = '+'.join(f'eq(n,{i})' for i in frames)
    vf = f"select='{choose}',scale={w}:{h}:flags=area,format=rgb24"
    data = _run(['ffmpeg',*inp,'-nostdin','-threads','1','-noautorotate','-i',str(video),
                 '-an','-dn','-sn','-filter_threads','1','-vf',vf,'-fps_mode','passthrough',
                 '-threads','1','-f','rawvideo','pipe:1'])
    size = 3*w*h
    if len(data) != count*size:
        raise ValueError('实际抽帧数与源文件记录不一致')
    return stream, w, h, [(idx, data[j*size:(j+1)*size]) for j,idx in enumerate(frames)]


def analyze(samples, width, height, *, roi=(0,0,1,1), color=None, tolerance=45, safe=.03):
    """Measure clipped RGB samples. Boxes are half-open, in whole-frame coordinates."""
    region = _normalize(roi)
    if not 0 <= safe <= .25 or not 0 < tolerance <= 442:
        raise ValueError('安全边或色距非法')
    if color is not None and (len(color)!=3 or not all(type(k) is int and 0<=k<=255 for k in color)):
        raise ValueError('色标需要三个 0 至 255 的整数')
    x0,y0,x1,y1 = [round(v*dim) for v,dim in zip(region,(width,height,width,height))]
    total = (x1-x0)*(y1-y0)
    if total <= 0:
        raise ValueError('ROI 小于取样像素')
    previous, previous_index = None, -1
    rows = []
    for index, buf in samples:
        if index <= previous_index or len(buf)!=3*width*height:
            raise ValueError('帧序或 RGB 尺寸不一致')
        xmin, xmax, ymin, ymax = width, -1, height, -1
        matched = sx = sy = changed = distance = 0
        for y in range(y0,y1):
            for x in range(x0,x1):
                i=3*(y*width+x)
                r,g,b=buf[i:i+3]
                if previous is not None:
                    d=abs(r-previous[i])+abs(g-previous[i+1])+abs(b-previous[i+2])
                    distance+=d
                    changed+=d >= 3*12
                if color is not None:
                    hit=(r-color[0])**2+(g-color[1])**2+(b-color[2])**2<=tolerance**2
                else:
                    # No semantic mask: detect local contrast, not a guessed subject.
                    j=i+(3 if x+1<width else -3)
                    k=i+(3*width if y+1<height else -3*width)
                    hit=max(abs(r-buf[j]),abs(g-buf[j+1]),abs(b-buf[j+2]),
                            abs(r-buf[k]),abs(g-buf[k+1]),abs(b-buf[k+2]))>=24
                if hit:
                    matched+=1
                    sx+=x
                    sy+=y
                    xmin,xmax=min(xmin,x),max(xmax,x)
                    ymin,ymax=min(ymin,y),max(ymax,y)
        row=dict(frame=index, hits=matched, hit_fraction=round(matched/total,7))
        # Suppress tiny colour noise when assessing visibility and edge risk.
        row['visible']=matched>=max(4,math.ceil(total*.0002))
        if row['visible']:
            row.update(box=[xmin,ymin,xmax+1,ymax+1],
                       center=[round((sx/matched+.5)/width,5),round((sy/matched+.5)/height,5)])
            margin=min(xmin/width,ymin/height,(width-xmax-1)/width,(height-ymax-1)/height)
            row.update(margin=round(margin,5),touch=margin==0,near_edge=margin<safe)
        if previous is not None:
            row.update(rgb_mae=round(distance/(3*total),5),motion_fraction=round(changed/total,6))
        rows.append(row)
        previous,previous_index=buf,index
    if len(rows)<2:
        raise ValueError('至少需两帧')
    summary=dict(samples=len(rows),visible=sum(x['visible'] for x in rows),
                 near_edge=sum(bool(x.get('near_edge')) for x in rows),
                 touching=sum(bool(x.get('touch')) for x in rows),
                 median_hit_fraction=statistics.median(x['hit_fraction'] for x in rows),
                 median_rgb_mae=statistics.median(x['rgb_mae'] for x in rows[1:]),
                 median_motion_fraction=statistics.median(x['motion_fraction'] for x in rows[1:]))
    return dict(settings=dict(width=width,height=height,roi=region,color=color,
                              tolerance=tolerance,safe=safe),summary=summary,rows=rows)


def _boundary(data, labels, key, w, h):
    """Median observed RGB difference across a projected part boundary."""
    values=[]
    for p,label in enumerate(labels):
        if label!=key:
            continue
        y,x=divmod(p,w)
        for dx,dy in ((2,0),(-2,0),(0,2),(0,-2)):
            if not (0<=x+dx<w and 0<=y+dy<h):
                continue
            other=p+dx+dy*w
            if labels[other]!=label:
                values.append(sum(abs(data[3*p+j]-data[3*other+j]) for j in range(3))/3)
    return dict(edges=len(values),median_mae=round(statistics.median(values),2) if values else None)


def _range(numbers):
    return {key:round(op(numbers),6) for key,op in (
        ('min',min),('max',max),('median',statistics.median))}


def _summarize(rows, parts, gaps):
    """Projected part visibility, motion and signed separation of world-space bounds."""
    view=dict(frames=len(rows),parts={},gaps={})
    view['clipped_frames']=sum(any(v['clip'] for v in row['parts'].values()) for row in rows)
    keys=rows[0]['parts']
    requested=set(parts) | {k for a,b,_ in gaps for k in (a,b)}
    if not requested.issubset(keys):
        raise ValueError('所选部件不在场景内')
    for key in (parts or keys):
        samples=[row['parts'][key] for row in rows]
        centers=[[(a+b)/2 for a,b in zip(s['lo'],s['hi'])] for s in samples]
        extent=[[b-a for a,b in zip(s['lo'],s['hi'])] for s in samples]
        view['parts'][key]=dict(
            visible_frames=sum(s['visible']>=4 for s in samples),
            pixels=_range([s['visible'] for s in samples]),
            ratio_in_frame=_range([s['ratio'] or 0 for s in samples]),
            bounds_center_travel_xyz=[round(max(xs)-min(xs),6) for xs in zip(*centers)],
            extent_xyz=[_range(ns) for ns in zip(*extent)],
            taller_than_wide=sum(y>x for x,y,_ in extent),
            clipped_frames=sum(s['clip'] for s in samples))
    for a,b,axis in gaps:
        if axis not in ('x','y','z'):
            raise ValueError('间隙轴须为 x、y 或 z')
        i='xyz'.index(axis)
        values=[row['parts'][a]['lo'][i]-row['parts'][b]['hi'][i] for row in rows]
        view['gaps'][f'{a}-{b}:{axis}']=dict(
            positive=sum(v>.01 for v in values),negative=sum(v<-.01 for v in values),
            first=round(values[0],6),last=round(values[-1],6),**_range(values))
    return view


def _geometry(path,engine,frames,w,h,stream,parts,gaps):
    import base64
    folder=path.parent
    if (folder/'capture').is_dir():
        folder=folder/'capture'
    meta=json.loads((folder/'job.json').read_text())
    if (int(stream['nb_frames'])!=meta['seconds']*meta['fps']
            or (stream['width'],stream['height'])!=(meta['width'],meta['height'])):
        raise ValueError('片段与其场景记录的帧数或画幅不同')
    raw=json.loads(_run(['node',Path(__file__).with_name('geometry.mjs'),folder,engine,
                         ','.join(str(f) for f,_ in frames)]))
    if (w,h)!=(raw['width'],raw['height']):
        raise ValueError('几何投影和实帧采样尺寸不同')
    report=_summarize(raw['rows'],parts,gaps)
    report.update(fixes=raw['fixes'],projection_size=[w,h])
    order=raw['order']
    boundaries={key:[] for key in report['parts']}
    for f,rgb in frames:
        labels=base64.b64decode(raw['masks'][str(f)],validate=True)
        if len(labels)!=w*h:
            raise ValueError('部件掩码与实际取样尺寸不符')
        for key in boundaries:
            boundaries[key].append(dict(frame=f,**_boundary(rgb,labels,order.index(key)+1,w,h)))
    for key,values in boundaries.items():
        report['parts'][key].update(boundaries=values,boundary_samples=sum(
            r['edges']>=8 and r['median_mae']>=12 for r in values))
    return report


def measure(video, *, count=15, max_side=256, engine_root=None, parts=(), gaps=(), **options):
    """Read local constant-frame-rate Rex Video output. No writes or network access."""
    path=Path(video).resolve()
    if (parts or gaps) and not engine_root:
        raise ValueError('部件与间隙测量需要指定 --engine-root')
    stream,w,h,samples=_frames(path,count,384 if engine_root else max_side)
    result=dict(video_sha256=_digest(path),stream=stream,basis=_basis(path),
                **analyze(samples,w,h,**options))
    if engine_root:
        if not result['basis']:
            raise ValueError('需要原始渲染镜头和对应的 capture')
        result['geometry']=_geometry(path,engine_root,samples,w,h,stream,parts,gaps)
    return result


def compare(before, after, **options):
    """Compare at identical frame numbers. Only verified renderer pairs are labelled same-basis."""
    reports=[measure(video,**options) for video in (before,after)]
    a,b=reports
    if a['stream']!=b['stream'] or a['settings']!=b['settings']:
        raise ValueError('两条片的分辨率、帧率、帧数和采样设置须一致')
    if a['basis'] and b['basis'] and a['basis']!=b['basis']:
        raise ValueError('渲染引擎、种子或场景版本不同，拒绝归入同源对照')
    delta={k:round(b['summary'][k]-v,7) for k,v in a['summary'].items() if k!='samples'}
    return dict(same_render_basis=bool(a['basis'] and b['basis']),delta=delta,before=a,after=b)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('before')
    p.add_argument('after',nargs='?')
    p.add_argument('--count',type=int,default=15)
    p.add_argument('--max-side',type=int,default=256)
    p.add_argument('--roi',type=float,nargs=4,default=[0,0,1,1])
    p.add_argument('--color',type=int,nargs=3)
    p.add_argument('--tolerance',type=int,default=45)
    p.add_argument('--safe',type=float,default=.03)
    p.add_argument('--engine-root',help='指定已核验的 Rex Video 引擎根目录，另做 sculpt 全帧几何检测')
    p.add_argument('--part',dest='parts',action='append',default=[])
    p.add_argument('--gap',dest='gaps',action='append',nargs=3,metavar=('A','B','AXIS'),default=[])
    opt=vars(p.parse_args())
    inputs=[opt.pop('before'),opt.pop('after')]
    output=compare(*inputs,**opt) if inputs[1] else measure(inputs[0],**opt)
    print(json.dumps(output,ensure_ascii=False,indent=2))

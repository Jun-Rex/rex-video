"""Compare the same Studio frames at several real output sizes, without rewriting the source."""
import json
from pathlib import Path
import re
import runpy
import sys

HERE = Path(__file__).resolve().parent
DRIVER = runpy.run_path(str(HERE / 'driver.py'))
read, save = DRIVER['read'], DRIVER['save']


def dimensions(value):
    sizes = []
    for part in value.split(','):
        m = re.fullmatch(r'\s*([0-9]+)\s*[xX×]\s*([0-9]+)\s*', part)
        if not m:
            raise ValueError('尺寸用英文逗号分隔，例如 1280x720,720x960,540x960')
        size = tuple(map(int, m.groups()))
        if size in sizes:
            raise ValueError('尺寸不能重复')
        sizes.append(size)
    if len(sizes) < 2:
        raise ValueError('对照至少需要两种尺寸')
    return sizes


def choose_rows(frames, scenes, fps):
    """Prefer the same mid-shot frame in each shot, then fill the sheet with time samples."""
    offsets = DRIVER['offsets'](scenes, fps)
    centers = [(a+b-1)//2 for a,b in zip(offsets, offsets[1:])]
    keys = sorted(frames)
    if not keys:
        raise ValueError('各尺寸没有共同帧')
    if len(centers) > 6:
        centers = [centers[round(i*(len(centers)-1)/5)] for i in range(6)]
    selected = {min(keys,key=lambda k:abs(k-n)) for n in centers}
    while len(selected) < min(6,len(keys)):
        selected.add(max(keys,key=lambda k:min(abs(k-n) for n in selected)))
    return sorted(selected)


def proof(job: Path, sizes: str, out: Path) -> dict:
    job = Path(job).expanduser().resolve(strict=True)
    out = Path(out).expanduser().resolve()
    parent, plan = DRIVER['load_parent'](job)
    if 'variants' in plan:
        raise ValueError('请先用 select 选定设计，传入选版后作业的根目录')
    if out.is_relative_to(job):
        raise ValueError('请在原作业外指定新的校样目录')
    boxes = dimensions(sizes)
    for width,height in boxes:
        DRIVER['normalize'](dict(plan,width=width,height=height,preview=True))
    if parent.get('audio'):
        wav = Path(read(job/'request.json').get('audio',''))
        if not wav.is_file() or DRIVER['digest'](wav) != parent['audio_sha256']:
            raise ValueError('原作业 WAV 缺失或已变动，请核对原始音轨')
    run = runpy.run_path(str(HERE.parent/'工具/一行视效/agent_cli.py'))['run']
    out.mkdir(parents=True,exist_ok=False)
    entries,issues = {},[]
    frame_maps = []
    for width,height in boxes:
        key = f'{width}x{height}'
        child = out/key
        decision = dict(select='main',width=width,height=height,preview=True)
        if 'audit_frames' in plan:
            decision['audit_frames'] = plan['audit_frames']
        state = run(dict(mode='studio',director='host',previous=str(job),out=str(child),
                         prompt='多画幅校样 '+key,decision=decision))
        if not state['ok'] or state['state']!='awaiting_selection':
            raise ValueError(f'{key} 校样失败，请检查 {child}，'+state.get('error','没有可比较的帧'))
        variant = read(child/'run/frames.json')['variants'][0]
        frame_maps.append({f['frame']:f for f in variant['frames']})
        entries[key] = dict(job=str(child),board=state['board'],report=state['report'],
                            issue_count=len(state['review']))
        issues.extend(dict(issue,size=key) for issue in state['review'])
    available = set.intersection(*(set(frames) for frames in frame_maps))
    keys = choose_rows(available,plan['scenes'],plan['fps'])
    rows = [dict(frame=k,scene=frame_maps[0][k]['scene'],paths=[m[k]['path'] for m in frame_maps])
            for k in keys]
    spec = dict(fps=plan['fps'],sizes=boxes,rows=rows)
    save(out/'frames.json',spec)
    DRIVER['call']([sys.executable,'-EBP',HERE/'proof.py',out],out/'proof.log',120)
    board = out/'proof.jpg'
    data = dict(protocol='rex-video/1',ok=True,state='review',mode='proof',job=str(out),
                previous=str(job),project_sha256=parent['project_sha256'],
                board=str(board),board_sha256=DRIVER['digest'](board),report=str(out/'proof.json'),
                fps=plan['fps'],frames=keys,sizes=entries,review=issues,
                scope='同一行对应相同全片帧号，各尺寸独立渲染并等比展示。核对圆形、标志、文字换行与留白。有意变形由创作者判断。每个尺寸另有完整预览抽帧。')
    save(out/'proof.json',data)
    return data


def draw(out):
    # Run under the same interpreter flags as Studio review so user site Pillow is visible.
    from PIL import Image, ImageDraw
    review = runpy.run_path(str(HERE/'review.py'))
    font, checker = review['font'], review['checker']
    data = read(out/'frames.json')
    sizes,rows = data['sizes'],data['rows']
    pad, gap, left, top = 32, 18, 135, 112
    # A common height makes shapes comparable. Downsample exceptionally wide inputs to fit.
    height = max(120,min(370,int(1850/sum(w/h for w,h in sizes))))
    widths = [max(124,min(850,round(height*w/h))) for w,h in sizes]
    canvas_w = max(590,left+sum(widths)+(len(sizes)-1)*gap+pad)
    canvas_h = top+len(rows)*(height+gap)-gap+pad
    sheet = Image.new('RGB',(canvas_w,canvas_h),'#101419')
    pen = ImageDraw.Draw(sheet)
    pen.text((pad,26),'Rex Video    /    Format proof',font=font(25,True),fill='#eeeef6',anchor='lt')
    pen.text((canvas_w-pad,30),f"{data['fps']} fps",font=font(17),fill='#b0bdd0',anchor='rt')
    x=left
    for index,(w,h) in enumerate(sizes):
        cell=widths[index]
        pen.text((x+cell//2,78),f'{w} × {h}',font=font(17,True),fill='#72e2c8',anchor='mt')
        for line,row in enumerate(rows):
            y=top+line*(height+gap)
            if index==0:
                frame=row['frame']
                pen.text((pad,y+height//2-22),f'F{frame}',font=font(18,True),fill='#eeeef6',anchor='lt')
                pen.text((pad,y+height//2+6),f"{frame/data['fps']:.2f}s",font=font(16),fill='#b0bdd0',anchor='lt')
            with Image.open(row['paths'][index],formats=['PNG']) as image:
                if image.size!=(w,h):
                    raise ValueError('抽帧尺寸与渲染目标不一致')
                scale=min(cell/w,height/h)
                thumb=image.convert('RGBA').resize((max(1,round(w*scale)),max(1,round(h*scale))),
                                                    Image.Resampling.LANCZOS)
            plate=Image.alpha_composite(checker(thumb.size).convert('RGBA'),thumb)
            sheet.paste(plate,(x+(cell-thumb.width)//2,y+(height-thumb.height)//2))
        x+=cell+gap
    sheet.save(out/'proof.jpg',quality=92,subsampling=0)


if __name__=='__main__':
    draw(Path(sys.argv[1]))

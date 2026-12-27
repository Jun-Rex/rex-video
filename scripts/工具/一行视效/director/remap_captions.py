"""Project complete SRT cues into a speech_cuts advisory map or compiled Rex Video edit.
No language rewriting. Partial or overlapping captions require a new split or a review.
"""
import argparse
import json
import re
import runpy
from pathlib import Path

SPEECH = runpy.run_path(str(Path(__file__).resolve().with_name('speech_cuts.py')))


def map_cues(rows, decision, clip_id):
    if 'timeline' in decision:
        decision = SPEECH['timeline_map'](decision)
    regions = [(i, item) for i, item in enumerate(decision['mapping']) if item['id'] == clip_id]
    if not regions:
        raise ValueError('素材 ID 没有对应镜头')
    projected, retained = [], set()
    previous = 0
    for index, (start, end, _) in enumerate(rows, 1):
        SPEECH['span'](start, end)
        if start < previous:
            raise ValueError('源字幕有重叠或乱序')
        previous = end
        for shot, region in regions:
            a,b = SPEECH['span'](region['start'], region['end'])
            if end <= a or start >= b:
                continue
            if start < a or end > b:
                raise ValueError(f'第 {index} 条字幕跨越镜头边界，请先按原话拆句')
            out_a,out_b = SPEECH['span'](region['outStart'],region['outEnd'])
            speed = SPEECH['seconds'](region.get('speed', 1))
            if not .7 <= speed <= 1.5:
                raise ValueError('镜头速度越界')
            # Bound the final cue to the compiled frame duration when the shot rounded down.
            left = round(out_a+(start-a)/speed,9)
            right = min(out_b,round(out_a+(end-a)/speed,9))
            if round(left*1000) >= round(right*1000):
                raise ValueError(f'第 {index} 条字幕取整后无有效时长')
            projected.append(dict(sourceCue=index, shot=shot, start=start, end=end, outStart=left, outEnd=right))
            retained.add(index)
    projected.sort(key=lambda m:m['outStart'])
    if any(x['outEnd']>y['outStart'] for x,y in zip(projected,projected[1:])):
        raise ValueError('叠化使字幕同时出现，请单独确认交接时间')
    if not projected:
        raise ValueError('没找到完整可映射字幕')
    return dict(id=clip_id,sourceCount=len(rows),skipped=sorted(set(range(1,len(rows)+1))-retained),
                cues=projected)


def stamp(t):
    ms=round(t*1000)
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'


def remap(text, decision, clip_id):
    rows = SPEECH['srt'](text)['segments']
    blocks = re.split(r'\n[ \t]*\n+',text.replace('\r\n','\n').replace('\r','\n').strip())
    bodies=[]
    for block in blocks:
        lines=block.splitlines()
        bodies.append('\n'.join(lines[2 if lines[0].strip().isdigit() else 1:]))
    result=map_cues(rows,decision,clip_id)
    payload='\n\n'.join(
        f'{i}\n{stamp(c["outStart"])} --> {stamp(c["outEnd"])}\n{bodies[c["sourceCue"]-1]}'
        for i,c in enumerate(result['cues'],1))+'\n'
    return result,payload


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('input',type=Path)
    p.add_argument('decision',type=Path)
    p.add_argument('--id',required=True)
    p.add_argument('--srt',type=Path,help='optional new, local SRT file')
    args=p.parse_args()
    try:
        data=json.loads(args.decision.read_text(encoding='utf-8-sig'))
        result,srt=remap(args.input.read_text(encoding='utf-8-sig'),data,args.id)
        if args.srt:
            with args.srt.open('x',encoding='utf-8') as f:
                f.write(srt)
        print(json.dumps(result,ensure_ascii=False,indent=2))
    except OSError as exc:
        p.error(exc.strerror)
    except (KeyError,ValueError,TypeError) as exc:
        p.error(f'无法按给定时码重排字幕，{exc}')


if __name__=='__main__':
    main()

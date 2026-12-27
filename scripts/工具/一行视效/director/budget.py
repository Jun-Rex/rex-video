"""Check the requested running time. Never choose sources or cut frames here."""
from fractions import Fraction
import math
import re


def number(s):
    if s[0].isdigit():return float(s)
    units='零一二三四五六七八九'
    s=s.replace('两','二')
    if '十' in s:
        a,b=s.split('十',1)
        return (units.index(a) if a else 1)*10+(units.index(b) if b else 0)
    return units.index(s)

def target(text):
    """Prefer an explicit total over edit points and per-shot durations."""
    n=r'(?:\d+(?:\.\d+)?|[零一二三四五六七八九两十]+)'
    duration=re.compile(r'(?P<lo>'+n+r')\s*(?:秒?\s*(?:到|至|[-–~])\s*(?P<hi>'+n+r')\s*)?秒(?!针)(?P<half>半?)')
    candidates=[]
    for match in duration.finditer(text):
        before=text[:match.start()].rstrip()
        after=text[match.end():].lstrip()
        explicit=re.search(r'(?:总片长|总长|片长|时长|视频|成片|整条|全片|剪成|控制在)(?:为|是|在|约|大概|差不多|\s)*$',before)
        if not explicit and (re.search(r'(?:第|开头|结尾|末尾|最后|每个镜头|每镜|每隔|每段|停顿|前|后|留白|从)$',before)
                             or re.match(r'(?:钟)?(?:切一次|换一次|停顿|留白)',after)):
            continue
        lo=number(match['lo'])+(.5 if match['half'] else 0)
        if match['hi']:
            bounds=[lo,number(match['hi'])]
        else:
            approx=re.search(r'(?:约|大概|差不多)$',before) or re.match(r'(?:钟)?左右',after)
            margin=lo*.1 if approx else 0
            bounds=[round(lo-margin,3),round(lo+margin,3)]
        candidates.append((bool(explicit),bounds))
    return max(candidates,key=lambda x:x[0])[1] if candidates else None

def overlap_frames(fps, previous_frames, frames):
    """Rex Video fade length on the output clock, only for a non-initial fade."""
    return min(round(fps / 4), previous_frames // 3, frames // 3)


def _estimate(items, fps):
    # Mirror compile_edit's cumulative rounding, including short fade handles.
    # Raw plans have no source time base. Same-file contiguous, frame-aligned
    # joins can still differ by a frame when media is probed. QC owns the file.
    target = Fraction(0)
    assigned = previous = overlap = 0
    for i, shot in enumerate(items):
        start, end = (Fraction(str(shot[key])) for key in ('start', 'end'))
        span = (end - start) * fps / Fraction(str(shot.get('speed', 1)))
        incoming = i > 0 and shot.get('transition') == 'fade'
        outgoing = i+1 < len(items) and items[i+1].get('transition') == 'fade'
        minimum = 3 if incoming or outgoing else 2
        target += span
        frames = max(minimum, math.floor(span), min(math.ceil(span), round(target)-assigned))
        if incoming:
            overlap += overlap_frames(fps, previous, frames)
        assigned += frames
        previous = frames
    return assigned - overlap, overlap


def check(plan, span):
    items = plan.get('scenes') or plan.get('shots') or []
    fps = plan.get('fps', 24)
    frames, overlap = _estimate(items, fps)
    within = not span or Fraction(str(span[0]))*fps - 1 <= frames <= Fraction(str(span[1]))*fps + 1
    return {'requested_range_s': span, 'estimated_s': round(frames/fps, 4),
            'estimated_frames': frames, 'overlap_frames': overlap, 'within_budget': within}


def feedback(plan, span, timing):
    """Offer a checked speed suggestion. Only the director can change the plan."""
    if not span or timing['within_budget'] or not span[1]:
        return ''
    if any(s['end'] != s['seconds'] for s in plan.get('scenes', [])):
        return ''
    items = plan.get('scenes') or plan.get('shots') or []
    if not items:
        return ''
    fps = plan.get('fps', 24)
    span_s = sum(span)/2
    diff = timing['estimated_s'] - span_s
    note = f" 预计比目标中值{'长' if diff>0 else '短'} {abs(diff):.3f} 秒。请勿原样返回。"
    # The overlap may shrink or grow after a speed change. Recheck on the
    # same integer clock and never suggest a list which misses the target.
    overlap = timing['overlap_frames']/fps
    raw = sum((s['end']-s['start'])/s.get('speed', 1) for s in items)
    for _ in range(4):
        ratio = raw/(span_s+overlap)
        speeds = [round(min(1.30, max(.80, ratio*s.get('speed', 1))), 3) for s in items]
        proposal = [dict(s, speed=v) for s, v in zip(items, speeds)]
        trial = check({'shots': proposal, 'fps': fps}, span)
        if trial['within_budget']:
            note += f" 计算器提示：保留各入出点时可将各段 speed 依次设为 {speeds}，约 {trial['estimated_s']:.3f} 秒。由你决定是否采用或调整镜头长度。"
            break
        revised = trial['overlap_frames']/fps
        if revised == overlap:
            break
        overlap = revised
    if any(s.get('route') == 'city' for s in items):
        note += ' 城市渲染只支持夜景，字幕需匹配，不要写成白天。'
    return note

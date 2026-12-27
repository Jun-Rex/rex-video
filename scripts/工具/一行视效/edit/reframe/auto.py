"""Offline, shot-local framing for Rex Video. Run after compile_edit and before caption placement."""
import json
import math
from pathlib import Path
import runpy
import subprocess

RF = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'finish/reframe.py'))
SW, SH = RF['SW'], RF['SH']
VERSION = '4.0'
MAX_FRAMES = 900


def simplify(path, tolerance):
    """Adapted from simplify-js 1.2.4 by Vladimir Agafonkin (BSD-2-Clause, LICENSE.simplify-js).

    Douglas-Peucker with a stack. Measure error at identical frame numbers so that
    a fast pan cannot hide large pixel errors behind a small perpendicular error.
    """
    if len(path) < 3:
        return path
    last = len(path)-1
    keep = {0, last}
    todo = [(0, last)]
    while todo:
        a, b = todo.pop()
        i, x = path[a]
        j, y = path[b]
        high = tolerance
        pivot = None
        for k in range(a+1, b):
            n, actual = path[k]
            delta = abs(actual - (x + (y-x)*(n-i)/(j-i)))
            if delta > high:
                pivot, high = k, delta
        if pivot is not None:
            keep.add(pivot)
            if pivot-a > 1:
                todo.append((a, pivot))
            if b-pivot > 1:
                todo.append((pivot, b))
    return [path[k] for k in sorted(keep)]


def positions(path, count):
    """Evaluate the same even-pixel coordinates as the FFmpeg crop expression."""
    k = 0
    for n in range(count):
        while k+1 < len(path) and path[k+1][0] <= n:
            k += 1
        i, x = path[k]
        if n > i and k+1 < len(path):
            j, y = path[k+1]
            x += (y-x)*(n-i)/(j-i)
        yield 2*math.floor(x/2 + .5)


def swap(box):
    """Use the v3.4 horizontal solver on the vertical axis, preserving original samples."""
    if not box:
        return None
    l, t, r, b = box
    return t*SW/SH, l*SH/SW, b*SW/SH, r*SH/SW


def gentle_lock(data, w, h, ratio, reason):
    """Try a restrained central crop when diffuse motion obscures a sharp subject."""
    # Keep the whole source height inside the middle 46% of the output. This
    # leaves at least 4% clear above the portrait subtitle plate on both fades.
    minimum = max(1/1.44, h*ratio/(w*.46))
    if minimum > 1/1.20:
        return None
    lo, hi = SW, 0
    strong = 0
    total = [0]*SW
    for frame in data:
        # Five-column density rejects isolated sparks and smooth fog. Keep the
        # union of every dense cluster, even if it appears for only one frame.
        hist = [0]*SW
        for i in range(SW, len(frame)-SW):
            x = i%SW
            if x == 0 or x == SW-1:
                continue
            v = frame[i]
            lap = abs(4*v-frame[i-1]-frame[i+1]-frame[i-SW]-frame[i+SW])
            if lap >= 144:
                hist[x] += 1
                total[x] += 1
            if reason == 'possible_text' and max(abs(v-frame[i-1]),abs(v-frame[i-SW])) >= 32:
                # For suspected hard text keep ALL contrasting strokes, even
                # single-pixel ones. An explicit burned_in never reaches here.
                lo, hi = min(lo,x), max(hi,x+1)
        dense = [x for x in range(2,SW-2) if sum(hist[x-2:x+3]) >= 8]
        if dense:
            lo, hi = min(lo,dense[0]-2), max(hi,dense[-1]+3)
            strong += sum(hist) >= 50
        if hi-lo > .75*SW:
            return None
    if strong < len(data)*.55 or not (lo < SW/2 < hi):
        return None
    # One box for the full shot, with at least 5% padding on either side.
    fraction = max(minimum, (hi-lo)/SW+.1)
    center = (hi+lo)/(2*SW)
    if fraction > 1/1.20 or abs(center-.5) > .08:
        return None
    width = math.ceil(w*fraction/2)*2
    x = 2*round((w*center-width/2)/2)
    if not 0 <= x <= w-width:
        return None
    # A scattered interface can have no dense edge cluster yet lose many small
    # details along the sides. Keep at least 98% of the high-frequency samples.
    start, stop = math.ceil(x*SW/w), math.floor((x+width)*SW/w)
    retained = sum(total[start:stop])/sum(total)
    if retained < .98:
        return None
    return dict(mode='hold', axis='x', reason='detail_lock', initial_reason=reason,
                detail_retained=round(retained,5),
                detail_range=[lo,hi], detailed_frames=strong, crop_width=width, path=[(0,x)])


def track(clip, segment, edit, caption):
    W, H = edit['width'], edit['height']
    w, h = clip['width'], clip['height']
    fps = edit['fps']
    vertical = w*H < h*W
    size, cross, ratio = (h, w, H/W) if vertical else (w, h, W/H)
    frames, data = RF['sample'](clip, segment, fps, step=1)
    def fallback(reason):
        if not vertical and W < H:
            locked = gentle_lock(data,w,h,ratio,reason)
            if locked:
                return locked
        return dict(mode='fit', reason=reason)
    stats = [RF['detail'](frame, full_height=vertical) for frame in data]
    # Preserve v3.4's four-frame time baseline even at full sampling density.
    # The two phases also catch captions starting on odd-numbered frames.
    if any(RF['possible_text'](stats[k::2]) for k in (0,1)):
        return fallback('possible_text')
    # Two-frame differencing keeps slowly moving details visible. Include both
    # phases plus an explicit first pair so a one-frame jump is not skipped.
    changes = [RF['measure'](data[0],data[1])]*2
    changes.extend(RF['measure'](a,b) for a,b in zip(data, data[2:]))
    boxes = [change or detail[0] for change, detail in zip(changes, stats)]
    detected = sum(bool(b) for b in boxes)
    evidence = dict(samples=list(zip(frames, boxes)), detected=detected,
                    motion=sum(bool(c) for c in changes))
    def fit(reason):
        return dict(evidence, mode='fit', reason=reason)
    if detected < .65*len(frames):
        return fit('sparse_signal' if detected else 'no_signal')
    aligned = [swap(b) for b in boxes] if vertical else boxes
    result = RF['trajectory'](frames, aligned, size, cross, fps, ratio,
                              caption and not vertical)
    if result['mode'] == 'fit':
        if result['reason'] == 'wide_action':
            return dict(evidence, **fallback('wide_action'))
        return fit(result['reason'])
    extent = result['crop_width']
    path = simplify(result['path'], max(1, .004*size))
    if len(path) > 96:
        return fit('unstable_path')
    # Verify the simplified, even-rounded path. No clipping of observed targets.
    for pos, box in zip(positions(path, len(frames)), aligned):
        if not box:
            continue
        left, top, right, bottom = box
        if pos > size*left/SW or pos+extent < size*right/SW:
            return fit('unsafe_path')
        if caption:
            # Landscape plates can be moved to top or bottom. Portrait uses bottom.
            if vertical:
                a, b = (size*left/SW-pos)/extent, (size*right/SW-pos)/extent
            else:
                scale = cross*ratio/extent
                a, b = .5+(top/SH-.5)*scale, .5+(bottom/SH-.5)*scale
            if (W>H and a < .23) or b > .76:
                return fit('caption_margin')
    if detected > evidence['motion']:
        result['reason'] = 'edge_support'
    if vertical:
        result['crop_height'] = result.pop('crop_width')
    result['path'] = path
    return dict(evidence, **result, axis='y' if vertical else 'x')


def analyze(i, edit, clips):
    shots, timeline = edit['shots'], edit['timeline']
    s, shot = timeline[i], shots[i]
    clip = clips[s['id']]
    w, h = clip['width'], clip['height']
    W, H = edit['width'], edit['height']
    head = {k:s[k] for k in ('id','start','end','frames','from_frame','to_frame','overlap_frames','speed')}
    head['source_size'] = [w,h]
    def fit(reason):
        return dict(head, mode='fit', reason=reason)
    if w*H == h*W:
        return dict(head, mode='native', reason='same_aspect')
    if edit.get('reframe','auto') != 'auto' or shot.get('reframe','auto') != 'auto':
        return fit('preserve')
    if s.get('burned_in') or clip.get('burned_in'):
        return fit('burned_in')
    if w%2 or h%2 or min(w,h) < 64:
        return fit('source_geometry')
    if not 6 <= s['frames'] <= MAX_FRAMES:
        return fit('sample_budget')
    if any(r.get('from_frame',0) < s['to_frame'] and s['from_frame'] < r.get('to_frame',math.inf)
           for r in edit.get('regions') or []):
        return fit('protected_region')
    # Source SRT remapping deliberately clears per-shot caption strings.
    caption = bool(edit.get('source_captions') or shot.get('caption'))
    for j in (i-1,i+1):
        if not 0 <= j < len(timeline):
            continue
        a, b = timeline[min(i,j)], timeline[max(i,j)]
        if b['overlap_frames']:
            caption = caption or bool(shots[j].get('caption'))
        elif a['id']==b['id'] and a['end']==b['start']:
            # Avoid a zoom/pan jump at a caption break in the same take.
            return fit('continuous_source')
    try:
        return dict(head, **track(clip,s,edit,caption))
    except (subprocess.SubprocessError, OSError, ValueError) as exc:
        # Probe failure is recoverable here. The main encoder still checks every clip.
        return dict(fit('sampling_failed'), error=type(exc).__name__)


def build(edit, clips):
    if len(edit['shots']) != len(edit['timeline']):
        raise ValueError('取景需要与镜头数量一致的已编译时间线')
    return dict(version=VERSION, tracker=RF['VERSION'], width=edit['width'], height=edit['height'],
                frames=edit['frames'], fps=edit['fps'], sample_size=[SW,SH],
                shots=[analyze(i, edit, clips) for i in range(len(edit['timeline']))])


def prepare(edit, clips, out):
    """Return graph(cropper=...) for BOTH placement and encoding. Save only evidence."""
    report = build(edit, clips)
    with (Path(out)/'reframe.json').open('x', encoding='utf8') as stream:
        json.dump(report,stream,ensure_ascii=False,allow_nan=False,separators=(',',':'))
        stream.write('\n')
    def cropper(i, w, h):
        return RF['crop_filter'](report['shots'][i], w, h)
    return cropper

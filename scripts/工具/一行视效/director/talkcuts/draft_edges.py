"""Optional ASR timing experiment. Only pads premature cue ends up to a verified digital-zero run."""
from pathlib import Path
import json
import math
import re

VERSION = '0.2'


def _attached(levels, at, stop):
    # Require an unbroken speech tail from 30 ms before the original end.
    # A fresh onset after ANY quiet bin is ambiguous. Keep the conservative decision.
    if at < 3 or stop <= at:
        return False
    active = [peak>184 or rms>28 for peak,rms in levels[at-3:stop]]
    last = max((i for i,on in enumerate(active) if on),default=-1)
    return last >= 3 and len(active)-1-last <= 4 and all(active[:last+1])


def _propose(api, rows, duration, levels, crossings):
    hz = api['HZ']
    if hz != 100:
        raise ValueError('该版本依赖每声道 10 毫秒 PCM 检测窗')
    candidate = api['_silent_ranges'](levels)
    # A non-zero sample on either channel makes the 10 ms bin ineligible.
    zeros = api['_silent_ranges']([(999 if peak else 0, 0) for peak,_ in levels],length=65)
    checked = []
    for i, (_,a,text) in enumerate(rows):
        b = rows[i+1][0] if i+1<len(rows) else duration
        if b-a < .65 or api['LINK'].search(text.strip()):
            continue
        if api['_gap'](a,b,candidate,api['FPS'],crossings):
            continue
        # Require a single exact-zero corridor continuing through the next original
        # start. Never cover over a second sound or create an intra-cue boundary.
        eligible = [(x,y) for x,y in zeros if a < x/hz <= a+.35+1e-9 and
                    y/hz >= b and b-x/hz >= .65-1e-9]
        if len(eligible)!=1:
            continue
        x,y=eligible[0]
        if not _attached(levels, math.floor(a*hz+1e-8),x):
            continue
        stamp = x/hz
        cut = api['_gap'](stamp,b,candidate,api['FPS'],crossings,
                          bool(api['CORE']['EMOTION'].search(text)))
        if not cut or not (stamp+.125 <= cut[0]/api['FPS'] <= cut[1]/api['FPS'] <= b-.125):
            continue
        checked.append(dict(cue=i+1, original_end=a, estimated_end=stamp,
                            extension_ms=round((stamp-a)*1000), next_start=b,
                            zero_seconds=[stamp,y/hz], cut_frames=list(cut)))
    return checked


def estimate(api,video,srt,out_dir):
    """api is the runpy namespace for director/talkcuts/__init__.py. No model calls."""
    video,srt,out=Path(video),Path(srt),Path(out_dir)
    meta = json.loads(srt.with_name('meta.json').read_text())
    digest = api['SPEECH']['digest']
    word_file = srt.with_name('transcript.json')
    if (meta.get('reviewed') is not False or meta.get('stage')!='complete' or
            meta.get('time_origin')!='video' or meta.get('source_sha256') != digest(video) or
            meta.get('srt_sha256') != digest(srt) or meta.get('json_sha256') != digest(word_file)):
        raise ValueError('仅限源文件和字幕摘要一致、未审校、同视频时钟的本地转写稿')
    raw = srt.read_bytes()
    source = raw.decode('utf-8')
    rows = api['CORE']['srt'](source.lstrip(chr(0xfeff)))['segments']
    clip = api['EDITOR']['probe'](video)
    api['CORE']['parse']({'segments':rows},clip['duration'])
    levels,crossings = api['_levels'](video,clip)
    changes = _propose(api,rows,min(clip['duration'],len(levels)/api['HZ']),levels,crossings)
    transcript = json.loads(word_file.read_text())
    words = [w for seg in transcript['segs'] for w in seg['w']]
    silent_words = []
    for i, (start,end,_) in enumerate(words,1):
        first = math.floor(start*api['HZ']+1e-8)
        last = math.ceil(end*api['HZ']-1e-8)
        if 0<=first<last<=len(levels) and not any(p for p,r in levels[first:last]):
            silent_words.append(i)
    ends={c['cue']:c['estimated_end'] for c in changes}
    lines = source.splitlines(keepends=True)
    count=0
    for i,line in enumerate(lines):
        if '-->' not in line:
            continue
        count+=1
        if count in ends:
            lines[i]=re.sub(r'(?<=--> )\d+:\d\d:\d\d[,.]\d{3}',api['EDITOR']['stamp'](ends[count]),line)
    result=''.join(lines)
    new = api['CORE']['srt'](result.lstrip(chr(0xfeff)))['segments']
    if count != len(rows) or new != [[a,ends.get(i,b),t] for i,(a,b,t) in enumerate(rows,1)]:
        raise ValueError('只允许延长已核准的右边界，不能改动其他时码和文字')
    out.mkdir(parents=True,exist_ok=False)
    report=dict(version=VERSION,reviewed=False,word_times_changed=False,word_times_verified=False,
                start_times_changed=False,transcript_rewritten=False,
                warning='仅供预剪，原 ASR 文字及词时码仍待逐句听校，不可据此认定逐词准确。',
                original_srt_sha256=meta['srt_sha256'],source_sha256=meta['source_sha256'],
                original_word_json_sha256=meta['json_sha256'],cue_count=len(rows),changes=changes,
                words=len(words),full_zero_word_ids=silent_words)
    path=out/'estimated.srt'
    with path.open('xb') as f:
        f.write(result.encode('utf-8'))
    report['estimated_srt_sha256']=digest(path)
    api['SPEECH']['save'](out/'alignment.json',report)
    return path

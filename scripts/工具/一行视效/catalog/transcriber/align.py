#!/usr/bin/env python3
"""仅从已核准全文校正一份 Rex Video 原始转写，不读音频，不改剪辑，不调用模型。"""
from pathlib import Path
from fractions import Fraction
from collections import Counter
from hashlib import sha256
import argparse
import json
import math
import re
import unicodedata


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(p):
    return sha256(p.read_bytes()).hexdigest()


def load(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def write(p, obj):
    with p.open('x', encoding='utf-8') as f:
        if isinstance(obj, str):
            f.write(obj)
        else:
            json.dump(obj, f, ensure_ascii=False, allow_nan=False, indent=2)
            f.write('\n')


def significant(text):
    """Return normalized comparison units pointing to literal display characters."""
    for pos, ch in enumerate(text):
        for char in unicodedata.normalize('NFKC', ch).casefold():
            if char.isalnum() or char in '%+−-' or (
                    char == '.' and 0 < pos < len(text)-1
                    and text[pos-1].isdigit() and text[pos+1].isdigit()):
                yield pos, char


def key(text):
    return ''.join(char for _, char in significant(text))


def seconds(stamp):
    m = re.fullmatch(r'(\d+):([0-5]\d):([0-5]\d)[,.](\d{3})', stamp)
    require(m, '字幕时间格式错误')
    h, m, s, ms = map(int, m.groups())
    return h * 3600 + m * 60 + s + ms / 1000


def stamp(t):
    ms = round(t * 1000)
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'


def srt(rows):
    return '\n'.join(f"{i}\n{stamp(r['s'])} --> {stamp(r['e'])}\n{r['t']}\n"
                     for i, r in enumerate(rows, 1))


def approved_rows(path, dur):
    text = path.read_text(encoding='utf-8-sig').strip()
    require(text and '\0' not in text, '核准稿为空或非 UTF-8 文本')
    if path.suffix.lower() == '.srt':
        result, prev = [], 0
        for n, block in enumerate(re.split(r'\n[ \t]*\n+', text), 1):
            lines = block.splitlines()
            if lines[0].isdigit():
                lines = lines[1:]
            require(len(lines) >= 2 and lines[0].count('-->') == 1, f'字幕 {n} 缺时间或正文')
            s, e = [seconds(v.strip()) for v in lines[0].split('-->')]
            require(prev <= s < e <= dur + .0005, f'字幕 {n} 重叠、乱序或越界')
            prev = e
            result.append(dict(s=s, e=e, t='\n'.join(lines[1:]).strip()))
    else:
        require(path.suffix.lower() == '.txt' and '-->' not in text, '只接受 UTF-8 .srt 或 .txt')
        result = [dict(t=line.strip()) for line in re.split(r'\n+|(?<=[。！？!?])', text) if line.strip()]
    require(all(key(x['t']) and '-->' not in x['t'] for x in result), '含没有可映射正文的句段')
    return result


def check_source(doc):
    dur = doc['dur']
    require(math.isfinite(dur) and dur > 0, '无效录音时长')
    words = []
    prev = prev_seg = 0
    for i, r in enumerate(doc['segs'], 1):
        require(prev_seg <= r['s'] < r['e'] <= dur + .0005, f'原句 {i} 时码错误')
        prev_seg = r['e']
        require(key(r['t']) == key(''.join(w[2] for w in r['w'])), f'原句 {i} 正文与词表不符')
        require(bool(r['w']), '缺少原始词时')
        for j, (a,b,t) in enumerate(r['w']):
            require(prev <= a < b <= dur + .0005 and key(t), f'原句 {i} 词 {j+1} 时间或文字不确定')
            require(a >= r['s']-.001 and b <= r['e']+.001, f'原句 {i} 词越过句界')
            prev = b
            probs = r.get('probabilities')
            words.append(dict(s=a, e=b, t=t, seg=i, p=probs[j] if probs else None))
    require(words, '原始转写为空')
    return words


def distance(source, script):
    """Minimum unit-cost alignment. Retain one trace byte per cell, not candidate text."""
    n, m = len(source), len(script)
    require(n*m <= 12_000_000, '超过短片校稿规模，请按录制单元分别对齐')
    prev, trace = list(range(m+1)), [bytearray([2]) * (m+1)]
    for i, char in enumerate(source, 1):
        row, direction = [i], bytearray(m+1)
        direction[0] = 1
        for j, target in enumerate(script, 1):
            same = prev[j-1] + (char != target)
            best = min(same, prev[j]+1, row[-1]+1)
            direction[j] = 0 if best == same else (1 if prev[j]+1 == best else 2)
            row.append(best)
        trace.append(direction)
        prev = row
    i, j, pairs = n, m, []
    while i or j:
        step = trace[i][j]
        if step == 0:
            i, j = i-1, j-1
            pairs.append((i,j,'equal' if source[i] == script[j] else 'replace'))
        elif step == 1:
            i -= 1
            pairs.append((i,None,'removed'))
        else:
            j -= 1
            pairs.append((None,j,'added'))
    return list(reversed(pairs))


def group_words(text, source, mapped, chars, line):
    """Never manufacture a separate timestamp for a missing letter or inserted character."""
    ids = [m[0] for m in mapped]
    for i, idx in enumerate(ids):
        if idx is None:
            ids[i] = ids[i-1] if i else ids[i+1]
    groups = []
    for i, idx in enumerate(ids):
        if i and idx == ids[i-1]:
            continue
        at = chars[i][0] if i else 0
        if groups:
            groups[-1]['end'] = at
        groups.append(dict(start=at, end=len(text), index=idx))
    # Never split an English name/acronym such as an ASR token pair inside one word.
    merged = []
    for g in groups:
        at = g['start']
        if at and re.fullmatch('[A-Za-z0-9]{2}', text[at-1:at+1]):
            merged[-1]['end'] = g['end']
            merged[-1]['last'] = g['index']
        else:
            merged.append(dict(g,last=g['index']))
    blocks = []
    for g in merged:
        literal = text[g['start']:g['end']]
        raw = source[g['index']:g['last']+1]
        first, last = raw[0]['s'], raw[-1]['e']
        reasons = []
        if key(literal) != key(''.join(w['t'] for w in raw)):
            reasons.append('校字借用原词区间')
        if any(w['p'] is not None and w['p'] < .7 for w in raw):
            reasons.append('原词低置信')
        if first < line['s'] or last > line['e']:
            reasons.append('原词跨核准句界')
        if any(y['s']-x['e'] > .001 for x,y in zip(raw,raw[1:])):
            reasons.append('词内有停顿')
        blocks.append(dict(t=literal, src=[g['index']+1,g['last']+1], raw=[first,last],
                           s=max(line['s'],first), e=min(line['e'],last), reasons=reasons))
    # Absorb out-of-window words in an adjacent group. Keep raw bounds for auditing.
    while len(blocks)>1 and blocks[0]['e']-blocks[0]['s'] < .04:
        x = blocks.pop(0)
        y = blocks[0]
        y.update(t=x['t']+y['t'],s=x['s'],src=[x['src'][0],y['src'][1]],raw=[x['raw'][0],y['raw'][1]],
                 reasons=list(dict.fromkeys(x['reasons']+y['reasons']+['句首合组'])))
    while len(blocks)>1 and blocks[-1]['e']-blocks[-1]['s'] < .04:
        x = blocks.pop()
        y = blocks[-1]
        y.update(t=y['t']+x['t'],e=x['e'],src=[y['src'][0],x['src'][1]],raw=[y['raw'][0],x['raw'][1]],
                 reasons=list(dict.fromkeys(y['reasons']+x['reasons']+['句尾合组'])))
    for b in blocks:
        require(b['s']<b['e'], '核准句与原始词没有时间交集')
        b['timing'] = 'estimated' if b['reasons'] else 'transcript'
    require(''.join(b['t'] for b in blocks)==text, '分组损坏原稿')
    return blocks


def match(doc, refs, report):
    words = check_source(doc)
    aa = [(i,c) for i,w in enumerate(words) for c in key(w['t'])]
    bb = [(i,c) for i,r in enumerate(refs) for c in key(r['t'])]
    a, b = [''.join(c for _,c in seq) for seq in (aa,bb)]
    pairs = distance(a,b)
    # A punctuation-free paragraph may span long silences and unrelated cuts.
    # Split only on ASR segment boundaries. Nothing in the source can supply text.
    if len(refs)==1 and 's' not in refs[0] and len(doc['segs'])>1:
        text=refs[0]['t']
        offsets=list(significant(text))
        edges=[0]
        last_seg=None
        for i,j,_ in pairs:
            if i is None or j is None:
                continue
            sid=words[aa[i][0]]['seg']
            if last_seg is not None and sid!=last_seg and offsets[j][0]>edges[-1]:
                edges.append(offsets[j][0])
            last_seg=sid
        edges.append(len(text))
        refs[:]=[dict(t=text[begin:end].strip()) for begin,end in zip(edges,edges[1:])]
        bb=[(i,c) for i,r in enumerate(refs) for c in key(r['t'])]
        require(''.join(c for _,c in bb)==b,'纯文本切句造成正文变化')
    counted = Counter(k for _,_,k in pairs)
    report['coverage'] = dict(asr_chars=len(a), approved_chars=len(b), counts=dict(counted),
        exact_asr=round(counted['equal']/len(a),6), exact_approved=round(counted['equal']/len(b),6),
        paired_approved=round(1-counted['added']/len(b),6))
    mapped = [[] for _ in refs]
    correct_source = Counter()
    errors = []
    if counted['equal'] < .80 * max(len(a),len(b)):
        errors.append('全文双向匹配不足 80%')
    if counted['removed']:
        errors.append('核准稿缺少原声识别字符，不能删字或删句')
    run = 0
    for i,j,k in pairs:
        run = 0 if k=='equal' else run+1
        if run > 3:
            errors.append('存在连续四字以上差异')
        wi = aa[i][0] if i is not None else None
        if k=='equal':
            correct_source[words[wi]['seg']] += 1
        if j is not None:
            mapped[bb[j][0]].append((wi,k))
        if k!='equal':
            report['changes'].append(dict(op=k,asr=a[i] if i is not None else None,
                approved=b[j] if j is not None else None,asr_word=wi+1 if wi is not None else None,
                approved_cue=bb[j][0]+1 if j is not None else None))
    for i,row in enumerate(doc['segs'],1):
        if correct_source[i] < .5*len(key(row['t'])):
            errors.append(f'原句 {i} 缺失或改动过多')
    prev = -1
    for n,(r,pairs) in enumerate(zip(refs,mapped),1):
        ids = sorted({idx for idx,_ in pairs if idx is not None})
        exact = sum(k=='equal' for _,k in pairs)
        stat = dict(cue=n, approved=r['t'], asr=''.join(words[i]['t'] for i in ids),
                    asr_segments=sorted({words[i]['seg'] for i in ids}),
                    exact_chars=exact,approved_chars=len(pairs),exact_ratio=round(exact/len(pairs),6))
        report['cues'].append(stat)
        if not ids:
            errors.append(f'核准句 {n} 完全没有原词依据')
            continue
        if ids[0] <= prev:
            errors.append(f'核准句 {n} 拆开一个原始词')
        prev = ids[-1]
        extra = [i for i,(idx,_) in enumerate(pairs) if idx is None]
        if extra and (len(extra)>1 or extra[0] in (0,len(pairs)-1) or len(pairs)<5):
            errors.append(f'核准句 {n} 有新增内容')
        if len(pairs)>1 and exact < .5*len(pairs):
            errors.append(f'核准句 {n} 锚点不足')
        first,last = words[ids[0]]['s'],words[ids[-1]]['e']
        if 's' not in r:
            r.update(s=first,e=last)
        stat.update(asr_span=[first,last],display_span=[r['s'],r['e']])
        if max(abs(first-r['s']),abs(last-r['e']))>.85 or min(last,r['e'])<=max(first,r['s']):
            errors.append(f'核准句 {n} 时间与原音轨不符')
    require(not errors, '、'.join(dict.fromkeys(errors)))
    output, anchors = [],[]
    for line,matches,row in zip(refs,mapped,report['cues']):
        blocks=group_words(line['t'],words,matches,list(significant(line['t'])),line)
        row['groups']=blocks
        ww=[[b['s'],b['e'],b['t']] for b in blocks]
        output.append(dict(**line,w=ww,word_timing=[b['timing'] for b in blocks]))
        confirmed=[w for w,b in zip(ww,blocks) if b['timing']=='transcript']
        if confirmed:
            anchors.append(dict(s=confirmed[0][0],e=confirmed[-1][1],t=''.join(w[2] for w in confirmed),w=confirmed))
    counts = Counter(k for s in output for k in s['word_timing'])
    report.update(group_counts=dict(counts),word_groups=sum(counts.values()),asr_words=len(words),
                  display_source='approved', audio_modified=False)
    require(bool(anchors),'没有可供复用的可靠词时')
    return output,anchors


def project(edit, rows, sha, duration):
    """One speaker, intact cues only. The compiled frame timeline is authoritative."""
    require(edit['talkcuts']['video_sha256']==sha, '剪辑源与转写源不一致')
    fps = edit['fps']
    require(fps in (24,30), '无法核验成片帧率')
    cursor,source_end = 0,0
    cues = []
    for i,shot in enumerate(edit['timeline']):
        a,b = (Fraction(str(shot[k])) for k in ('start','end'))
        x,y = (shot[k] for k in ('from_frame','to_frame'))
        require(shot['id']=='voice' and shot['transition']=='cut' and shot['speed']==1 and
                not shot.get('burned_in') and not shot.get('overlap_frames') and
                0<=source_end<=a<b<=Fraction(str(duration)) and cursor==x<y and
                abs((b-a)*fps-(y-x))<1, '只支持同一口播原速、正序、无叠化的硬切时间线')
        source_end,cursor=b,y
        for j,r in enumerate(rows,1):
            start,end = (Fraction(str(r[k])) for k in ('s','e'))
            if end<=a or start>=b:
                continue
            require(a<=start<end<=b, f'剪口穿过核准句 {j}，需先人工确认')
            u,v = x+round((start-a)*fps),min(y,x+round((end-a)*fps))
            require(u<v and (not cues or u>=cues[-1]['to_frame']), '投影后字幕不足一帧或重叠')
            cues.append(dict(text=r['t'],en='',shot=i,source_cue=j,start=u/fps,end=v/fps,
                             from_frame=u,to_frame=v))
    require(cues and cursor==edit['frames'], '没有保留核准句或时间线长度不符')
    return dict(fps=fps,frames=cursor,cues=cues)


def align(asr_dir, approved, outdir, edit=None):
    src=Path(asr_dir)
    approved,out=Path(approved),Path(outdir)
    if src.is_file():
        require(src.name=='transcript.json','请指定转写目录或 transcript.json')
        src=src.parent
    out.mkdir(parents=True,exist_ok=False)
    report=dict(version=1,status='checking',cues=[],changes=[])
    try:
        original=load(src/'meta.json')
        require(original['stage']=='complete' and not original.get('alignment'), '需要未校过的完整原始转写')
        require(original.get('timing_source') != 'subtitle',
                '当前识别器只提供句级字幕，无法逐词对齐。请校对 SRT 后用 --talk')
        for ext in ('json','srt'):
            require(digest(src/('transcript.'+ext))==original[ext+'_sha256'], '原始转写指纹不符')
        doc=load(src/'transcript.json')
        sha=original['source_sha256']
        require(re.fullmatch('[0-9a-f]{64}',sha) and doc.get('source_sha256',sha)==sha and
                doc.get('id','v'+sha[:16])=='v'+sha[:16], '转写源绑定不一致')
        require(abs(doc['dur']-original['duration'])<.001, '录音时长不一致')
        report.update(source_sha256=sha,asr_json_sha256=original['json_sha256'],
                      asr_srt_sha256=original['srt_sha256'],approved_sha256=digest(approved),
                      approved_format=approved.suffix.lower(),timing_review_required=True)
        refs=approved_rows(approved,doc['dur'])
        rows,anchors=match(doc,refs,report)
        core=dict(dur=doc['dur'],id='v'+sha[:16],source_sha256=sha)
        full=dict(**core,segs=rows)
        check_source(full)
        require([r['t'] for r in rows]==[r['t'] for r in refs], '核准稿与结果正文不一致')
        projected=None
        if edit:
            projected=project(load(Path(edit)),rows,sha,doc['dur'])
            report.update(edit_sha256=digest(Path(edit)),film_cues=[c['source_cue'] for c in projected['cues']])
    except (OSError,ValueError,TypeError,KeyError,IndexError) as exc:
        report.update(status='rejected',error=str(exc))
        write(out/'alignment.json',report)
        raise ValueError('拒绝输出字幕：'+str(exc)) from exc
    report.update(status='aligned')
    write(out/'alignment.json',report)
    write(out/'transcript.json',full)
    write(out/'transcript.srt',srt(rows))
    write(out/'anchors.json',dict(**core,segs=anchors,usage='anchors-only; use --keep-script'))
    if projected:
        write(out/'captions.json',projected)
        write(out/'film.srt',srt([dict(s=c['start'],e=c['end'],t=c['text']) for c in projected['cues']]))
    meta={k:original[k] for k in ('source_sha256','duration','time_origin','model','revision','network',
                                'pcm_sha256','ort_telemetry','device','audio_offset') if k in original}
    meta.update(stage='complete',reviewed=False,approved_text=True,alignment='alignment.json',
                words=report['word_groups'],segments=len(rows),timing_review_required=True,
                word_timing_counts=report['group_counts'],srt_sha256=digest(out/'transcript.srt'),
                json_sha256=digest(out/'transcript.json'),anchors_sha256=digest(out/'anchors.json'),
                alignment_sha256=digest(out/'alignment.json'))
    write(out/'meta.json',meta)
    return {k:str(out/name) for k,name in dict(srt='transcript.srt',json='transcript.json',
                                              meta='meta.json',anchors='anchors.json',report='alignment.json').items()}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('asr_dir')
    p.add_argument('approved')
    p.add_argument('outdir')
    p.add_argument('--edit',help='可选，已有的单源口播剪辑 edit.json')
    try:
        print(json.dumps(align(**vars(p.parse_args())),ensure_ascii=False))
    except (OSError,ValueError) as error:
        p.error(str(error))

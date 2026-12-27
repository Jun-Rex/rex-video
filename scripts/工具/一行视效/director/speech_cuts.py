#!/usr/bin/env python3
"""Rex Video speech timing suggestions. Local timestamps in seconds, half-open intervals."""
import argparse
import json
import math
import re
import sys
import unicodedata
import wave
from array import array
from dataclasses import dataclass
from difflib import SequenceMatcher
from itertools import accumulate
from pathlib import Path

VERSION = "0.5"
BREAK = re.compile(r"[，,。．！？!?；;…：:]\s*$")
REDO = re.compile(r"^(?:呃|哎|啊|嗯|我)?(?:这句)?(?:不对(?:[，,。！!\s]|$)|说错了|重来一遍|重来[，,。！!\s]|重说|再录一遍|重新来|口误|说反了|应该说|准确地说)")
FACT = re.compile(r"[+−-]?[\d零〇两一二三四五六七八九十百千万亿]+(?:[.:年月日号点分秒%％][\d零〇两一二三四五六七八九十百千万亿]*)*")
EMOTION = re.compile(r"[？?!！…]|\.{3,}|停一下|(?:猜猜|你猜|结果呢|怎么回事|怎么办|为什么|凭什么|没想到|答案是|等一下|想一想|看清楚|看好了|给你.{0,3}秒|数到|猜一下|先想想|等会儿|接下来请看|笑声|停顿|留白|掌声)")
EMPHASIS = re.compile(r"再说一遍|重要的事|强调|重复一遍|记住|再念一遍|[！!「」“”]")
CHANGE = re.compile(r"不|没|别|无|但|却|才|只|都|非|能|可以|多|少|更|前|后|左|右|是|否|要|最|第|如果|除非|增加|减少")


def check_id(clip_id):
    if (not isinstance(clip_id,str) or not clip_id.strip() or
            any(c in clip_id for c in ("/", chr(92), chr(10), chr(13)))):
        raise ValueError("请传素材 ID，不要传路径")
    return clip_id


def seconds(x):
    if type(x) not in (float, int) or not math.isfinite(x) or x < 0:
        raise ValueError("时间须为非负有限秒数")
    return round(x, 9)


def span(a, b):
    a, b = seconds(a), seconds(b)
    if a >= b:
        raise ValueError("区间须满足 start < end")
    return a, b


def norm(s):
    # Preserve signs, decimal points and percentages. Punctuation is not always disposable.
    text = unicodedata.normalize('NFKC', s).casefold().replace(' ', '')
    return ''.join(re.findall(r'(?<=\d)\.(?=\d)|[+−-](?=\d)|%|[^\W_]',text))


@dataclass
class Cue:
    s: float
    e: float
    t: str
    speaker: str = ""
    protect: bool = False

    @property
    def key(self):
        return norm(self.t)


def srt(text):
    def stamp(t):
        m = re.fullmatch(r"(\d+):([0-5]\d):([0-5]\d)[,.](\d{3})", t)
        if not m:
            raise ValueError("SRT 时间格式错误")
        h, m, s, ms = map(int, m.groups())
        return h * 3600 + m * 60 + s + ms / 1000

    rows = []
    text = text.replace('\r\n', '\n').replace('\r','\n')
    for raw in re.split(r"\n[ \t]*\n+", text.strip()):
        lines = raw.splitlines()
        if lines and lines[0].strip().isdigit():
            lines.pop(0)
        if len(lines) < 2 or '-->' not in lines[0]:
            raise ValueError("SRT 条目缺时间轴或字幕")
        a, b = lines[0].split('-->', 1)
        rows.append([stamp(a.strip()), stamp(b.strip()), ' '.join(lines[1:])])
    return {"segments": rows, "timing": "subtitle"}


def fields(row):
    if isinstance(row, list) and 3 <= len(row) <= 4:
        row = dict(zip(('start', 'end', 'text', 'words'), row))
    if not isinstance(row, dict):
        raise ValueError("时码应为 [start,end,text] 或对象")
    a = seconds(row.get("start", row.get("s")))
    b = seconds(row.get("end", row.get("e")))
    t = row.get("text", row.get("t", row.get("word", row.get("caption"))))
    words = row.get('w') or row.get('words')
    if words and not isinstance(words,list):
        raise ValueError("逐词时码应为列表")
    if t is None and words:
        t = ''.join(fields(w)[0].t for w in words)
    if not isinstance(t, str) or not t.strip() or b < a:
        raise ValueError("空文本或反向时码")
    return Cue(a, b, t.strip(), str(row.get('speaker', '')), bool(row.get('protect'))), words


def _word_spaces(words, tokens, parent):
    """Keep supplied spaces, including transcript-only gaps between aligned tokens."""
    before = set()
    for i, raw in enumerate(words):
        text = raw[2] if isinstance(raw, list) else next(
            (raw[k] for k in ('text','t','word','caption') if raw.get(k)), tokens[i].t)
        if text[:1].isspace():
            before.add(i)
        if text[-1:].isspace():
            before.add(i + 1)
    # Some ASR outputs strip spaces on every word but retain them in the segment.
    parts = parent.t.split()
    if len(parts) > 1:
        compact = [''.join(w.t.split()) for w in tokens]
        if ''.join(parts) == ''.join(compact):
            gaps = set(accumulate(map(len, parts[:-1])))
            before.update(i for i, pos in enumerate(accumulate(map(len, compact[:-1])), 1)
                          if pos in gaps)
    return before


# Adapted from HyperFrames v0.10.77 normalize.ts, Copyright 2026 HeyGen, Inc.
# Python port uses Unicode widths and Rex Video word boundaries. See wordbreak/NOTICE.HyperFrames.
def _display_width(text):
    return sum(2 if unicodedata.east_asian_width(c) in 'WF' else 1
               for c in text if not unicodedata.combining(c))


def _break_before(current, word, separator):
    if word.s - current.e >= .45 or (word.speaker and word.speaker != current.speaker):
        return True
    # Keep timestamped decimal, thousands and percentage fragments with their number.
    if not separator and re.match(r'[\d%％]', word.t) and re.search(r'\d[.,]?$', current.t[-2:]):
        return False
    if BREAK.search(current.t) or (separator and current.t.endswith('.')):
        return True
    return _display_width(current.t + separator + word.t) > 42


def split_words(words, parent, warnings):
    """Break before an intact word at 42 columns, never interpolate a character's time."""
    result, current = [], None
    tokens = [fields(raw)[0] for raw in words]
    spaces = _word_spaces(words, tokens, parent)
    for i, w in enumerate(tokens):
        separator = ' ' if i in spaces else ''
        if w.s == w.e:
            warnings.add('zero_length_word')
        if current and w.s < current.e:
            raise ValueError("词戳重叠或乱序")
        if current and w.key and _break_before(current, w, separator):
            result.append(current)
            current = None
        if current:
            current.e = max(current.e, w.e)
            current.t += separator + w.t
            current.protect |= w.protect
        else:
            current = Cue(w.s, w.e, w.t, w.speaker or parent.speaker, parent.protect or w.protect)
    if current:
        result.append(current)
    if result and (ending:=re.search(r'([？?!！…]+|\.{3,})$',parent.t)) and not EMOTION.search(result[-1].t):
        result[-1].t += ending.group(0)
    if any(w.s == w.e for w in result):
        warnings.add('coarse_fallback')
        return [parent]
    return result


def parse(data, duration=None):
    if isinstance(data, list) and len(data)==1 and isinstance(data[0],dict) and 'captions' in data[0]:
        data=data[0]
    if isinstance(data, list):
        data = {"segments": data}
    if isinstance(data,dict) and 'captions' in data:
        data={**data, 'segments':data['captions'], 'timing':'subtitle'}
    if not isinstance(data, dict):
        raise ValueError("仅支持单源时戳 JSON 或 SRT")
    warnings, cues = set(), []
    rows = data.get('segs', data.get('segments', data.get('cues')))
    if rows is None and data.get('words'):
        if not isinstance(data['words'],list):
            raise ValueError('逐词时码应为列表')
        rows = [{'s':0,'e':fields(data['words'][-1])[0].e,'t':'words','w':data['words']}]
    if not isinstance(rows, list) or not rows:
        raise ValueError("没有可用时码")
    for raw in rows:
        seg, words = fields(raw)
        if seg.s >= seg.e:
            raise ValueError("句时码须有正时长")
        if words and isinstance(raw, dict):
            cues.extend(split_words(words, seg, warnings))
        else:
            cues.append(seg)
    if any(a.e > b.s for a,b in zip(cues,cues[1:])):
        raise ValueError("时码重叠或乱序，请先分轨或校准")
    if duration is None:
        duration = data.get('duration', data.get('dur'))
    if duration is None:
        duration = cues[-1].e
        warnings.add('duration_from_last_cue')
    duration = seconds(duration)
    if cues[-1].e > duration:
        raise ValueError("时码超出源时长")
    locks = []
    for row in data.get('protected', []):
        if isinstance(row, dict):
            row = [row.get("start"), row.get("end")]
        if not isinstance(row, list) or len(row) != 2:
            raise ValueError("protected 使用 [start,end]")
        a,b = span(*row)
        if b > duration:
            raise ValueError("保护范围超出源时长")
        locks.append((a,b))
    if data.get('words') or any(isinstance(r,dict) and (r.get('w') or r.get('words')) for r in rows):
        warnings.add('word_timing')
    sub = data.get('timing') == 'subtitle' or 'cues' in data
    if sub:
        warnings.add('subtitle_timing_only')
    return cues, duration, locks, sub, sorted(warnings)


def intersects(a,b,intervals):
    return any(a < y and x < b for x,y in intervals)


def repetitions(cues):
    """Compare contiguous, adjacent runs, accounting for different cue splits."""
    keys = [c.key for c in cues]
    for j, c in enumerate(cues):
        parts = [t.strip() for t in re.split(r'[，,。．！？!?；;…：:]+', c.t) if t.strip()]
        if any(REDO.match(t+'，') for t in parts[1:]):
            fact = bool(FACT.search(c.t))
            yield j,j+1,'correction','protect' if fact else 'review','within_fact' if fact else 'within_cue',None
        elif any(len(norm(a))>=4 and norm(b).startswith(norm(a)) for a,b in zip(parts,parts[1:])):
            yield j,j+1,'retake','review','within_cue',1.
        if not j:
            continue
        prev = cues[j-1]
        gap = round(c.s-prev.e, 9)
        if gap > 5 or prev.speaker != c.speaker:
            continue
        if REDO.match(c.t):
            kind = 'correction'
            fact = bool(FACT.search(prev.t) or FACT.search(c.t))
            action = 'protect' if fact else 'review'
            yield j-1, j, kind, action, 'verify_caption' if fact else 'redo_marker', None
            continue
        right = ''
        for k in range(j, min(len(cues), j+8)):
            if cues[k].speaker != c.speaker or (k>j and cues[k].s-cues[k-1].e > 4):
                break
            right += keys[k]
        best, left = None, ''
        for i in range(j-1, max(-1,j-9), -1):
            if cues[i].speaker != c.speaker or c.s-cues[i].s > 22 or cues[i+1].s-cues[i].e > 5:
                break
            left = keys[i]+left
            n = len(left)
            if n < 4 or len(right) < n*.74:
                continue
            prefix = right[:n]
            exact = left == prefix
            if not exact and (n < 7 or not set(left[:3]) & set(prefix[:3])):
                continue
            ratio = 1. if exact else SequenceMatcher(None, left, prefix, autojunk=False).ratio()
            if ratio < .78 or (ratio < .90 and left[:2] != prefix[:2]):
                continue
            merit = ratio * min(n,60)
            if best is None or merit > best[0]:
                best = (merit,i,left,prefix,ratio)
        if not best and 1 <= gap <= 3 and 3 <= len(keys[j-1]) <= 5 and len(keys[j])>len(keys[j-1])+2:
            if keys[j-1][:2] == keys[j][:2] and not BREAK.search(prev.t):
                yield j-1,j,'retake','review','short_restart',None
        if not best and gap>=.55:
            # A restart can keep its first clause and rewrite the rest. Never cut on this signal.
            for i in range(j-2,max(-1,j-7),-1):
                if cues[i].speaker!=c.speaker or c.s-cues[i].s>14 or cues[i+1].s-cues[i].e>4:
                    break
                if (len(keys[i])>=7 and keys[i][:4]==keys[j][:4] and
                        SequenceMatcher(None, keys[i],keys[j],autojunk=False).ratio()>=.85):
                    if i+1<len(keys) and j+1<len(keys):
                        shared=SequenceMatcher(None, ''.join(keys[i+1:j]),''.join(keys[j+1:j+4]),autojunk=False)
                        if shared.find_longest_match().size>=4:
                            yield i,j,'retake','review','rephrased_run',None
                            break
        if best:
            _,i,left,prefix,ratio = best
            tail = keys[j][len(left):]
            right = prefix
            action, reason = 'review', 'similar_run'
            if FACT.findall(left) != FACT.findall(right):
                action, reason = 'protect', 'verify_caption'
            elif CHANGE.findall(left) != CHANGE.findall(right):
                action, reason = 'protect', 'meaning_change'
            elif (EMPHASIS.search(''.join(t.t for t in cues[i:j+1]))
                  or (i and re.search('再说一遍|重复一遍|强调|再念一遍|重要的事', cues[i-1].t))
                  or re.search('[?？]', prev.t+c.t)):
                action, reason = 'protect', 'emphasis'
            elif exact_change(left,tail):
                action, reason = 'protect','changed_continuation'
            elif ratio == 1 and len(left) >= 6 and gap >= .4:
                action, reason = 'suggest','repeated_run'
            elif ratio == 1 and len(left) < 6:
                reason = 'short_repeat'
            yield i,j,'retake',action,reason,round(ratio,3)


def exact_change(left, tail):
    # A duplicate prefix may introduce a new number, condition or reversal.
    if re.match('的前提|之一|其中|才怪|才不|吗|呢|还是|是否|不一定|但是|不过|却|反而|除非|否则|不代表',tail):
        return True
    return bool(tail and FACT.fullmatch(left[-1:]) and (FACT.match(tail) or tail.startswith(('%','.'))))


def propose(cues, duration, locks, sub, asr=False, pcm=None):
    events = []
    for i,j,kind,action,why,score in repetitions(cues):
        s,e = cues[i].s,cues[j-1].e
        if why in ('within_cue','within_fact'):
            events.append(dict(kind=kind,action=action,reason='verify_caption' if why=='within_fact' else why,start=s,end=e))
            continue
        prev_end = cues[i-1].e if i else 0
        a = round(max(prev_end+.12, s-.12),9) if i or s>.5 else 0
        b = round(cues[j].s-.12,9)
        if any(c.protect for c in cues[i:j+1]) or intersects(min(a,s),cues[j].e,locks):
            action, why = 'protect','locked'
        if action == 'suggest' and (a > s or b < e or sub):
            action, why = 'review','check_boundary'
        event = dict(kind=kind,action=action,reason=why,start=s,end=e,matchStart=cues[j].s)
        if score is not None:
            event.update(similarity=score)
        if action == 'suggest':
            event['cut']=[a,b]
        events.append(event)
    # A repeat split over k cues can appear k times with offsets inside the same pair.
    # Keep the least shifted, longest matching run. Adjacent whole takes remain separate.
    ranked = sorted((e for e in events if e['kind']=='retake' and 'matchStart' in e),
                    key=lambda e: (-e.get('similarity',0), e['start'], -e['end']))
    seen = []
    for event in ranked:
        if intersects(event['start'],event['end'],seen):
            events.remove(event)
        else:
            seen.append((event['start'],event['end']))
    for p,q in zip(cues,cues[1:]):
        gap = round(q.s-p.e,9)
        if gap < .45:
            continue
        if p.protect or q.protect or intersects(p.e,q.s,locks):
            action, why = 'protect','locked'
        elif EMOTION.search(p.t) or re.match('^[（【\\[(]?(?:笑|停顿|鼓掌|掌声)', q.t):
            action, why = 'protect','emphasis'
        elif p.speaker != q.speaker:
            action, why = 'protect','speaker_change'
        elif gap < 1.1:
            continue
        elif asr and not pcm and gap < 1.5:
            # A short unconfirmed word gap may contain ASR drift at both ends.
            action, why = 'review','asr_boundary'
        elif (sub and not pcm) or gap > 4:
            action, why = 'review','check_gap'
        else:
            action, why = 'suggest','long_gap'
        event=dict(kind='emotional_pause' if action=='protect' else 'pause',
                   start=p.e,end=q.s,action=action,reason=why)
        if action == 'suggest':
            post,pre = (.42,.28) if asr and not pcm else (.22,.18)
            event['cut']=[round(p.e+post,9),round(q.s-pre,9)]
        events.append(event)
    events.sort(key=lambda x:(x['start'],x['end']))
    protected = locks + [(e['start'],e['end']) for e in events if e['action']=='protect']
    for event in events:
        if event['action']=='suggest' and pcm:
            verify_sound(event,pcm)
        if event['action']=='suggest' and intersects(*event['cut'],protected):
            event.update(action='review',reason='protection_conflict')
            del event['cut']
            event.pop('cutSamples',None)
    return events


def verify_sound(event, pcm):
    # PCM16, every channel. A silent center alone is insufficient.
    sample_rate = pcm.getframerate()
    channels = pcm.getnchannels()
    def samples(start, end):
        pcm.setpos(start)
        raw = pcm.readframes(end-start)
        if len(raw) != (end-start)*channels*2:
            raise ValueError('PCM 数据截断')
        values=array('h', raw)
        if sys.byteorder!='little':
            values.byteswap()
        return values
    def boundary(at):
        if at==0:
            return 0
        window = round(.008*sample_rate)
        lo,hi=max(0,at-window),min(at+window,pcm.getnframes())
        raw=samples(lo,hi)
        for shift in range(window):
            for pos in (at-shift,at+shift):
                if lo < pos < hi:
                    i=(pos-lo)*channels
                    if all(raw[i+k]*raw[i+k-channels] <= 0 for k in range(channels)):
                        return pos
        return None
    a,b=(round(t*sample_rate) for t in event['cut'])
    margin=round(.03*sample_rate)
    if event['kind']=='pause':
        intervals=[(max(0,a-margin),min(b+margin,pcm.getnframes()))]
    else:
        intervals=[(x-margin,x+margin) for x in (a,b) if x>0]
    peak=0
    for lo,hi in intervals:
        block=samples(max(0,lo),min(hi,pcm.getnframes()))
        if not block:
            raise ValueError('缺少切口音频')
        peak=max(peak,max(block),-min(block))
    z1,z2 = boundary(a),boundary(b)
    event['peakPCM16']=peak
    if peak>184 or z1 is None or z2 is None:
        event.update(action='review',reason='audible_boundary' if peak>184 else 'no_zero_crossing')
        del event['cut']
    else:
        event['cut']=[round(z1/sample_rate,9),round(z2/sample_rate,9)]
        event['cutSamples']=[z1,z2]
        if event['kind']=='pause':
            event['reason']='quiet_gap'


def analyze(data, clip_id='voice', duration=None, pcm=None, protect=()):
    check_id(clip_id)
    if pcm:
        if pcm.getsampwidth()!=2 or pcm.getnchannels() not in (1,2) or pcm.getframerate()<8000:
            raise ValueError('仅支持单、双声道 16-bit PCM WAV')
        length=pcm.getnframes()/pcm.getframerate()
        declared=data[0] if isinstance(data,list) and len(data)==1 else data
        if duration is None and isinstance(declared,dict):
            duration=declared.get('duration',declared.get('dur'))
        if duration is not None and abs(seconds(duration)-length)>.001:
            raise ValueError('duration 与 PCM 时长不符')
        duration=length
    cues,total,locks,sub,warnings = parse(data,duration)
    locks.extend(span(*row) for row in protect)
    if any(e>total for _,e in locks):
        raise ValueError('保护范围超出源时长')
    if pcm and 'subtitle_timing_only' in warnings:
        warnings.remove('subtitle_timing_only')
        warnings.append('subtitle_with_pcm')
    events = propose(cues,total,locks,sub,'word_timing' in warnings,pcm)
    cuts = []
    for suggestion in sorted((e for e in events if e['action']=='suggest'),key=lambda e:e['cut']):
        a,b = suggestion['cut']
        since_last = a - (cuts[-1][1] if cuts else 0)
        if 0 < since_last < 2/24 or total-b < 2/24:
            suggestion.update(action='review',reason='short_island')
            suggestion.pop('cut')
            suggestion.pop('cutSamples',None)
            continue
        if cuts and a <= cuts[-1][1]:
            cuts[-1][1] = max(cuts[-1][1],b)
        else:
            cuts.append([a,b])
    keep,mapping=[],[]
    head,clock = 0.,0.
    for a,b in cuts+[[total,total]]:
        if a > head:
            item = dict(id=clip_id,start=head,end=a,speed=1,transition='cut')
            keep.append(item)
            end = round(clock+a-head,9)
            mapping.append(dict(id=clip_id,start=head,end=a,outStart=clock,outEnd=end))
            clock = end
        head=b
    result = dict(version=VERSION,advisory=True,id=clip_id,duration=total,previewDuration=clock,
                warnings=warnings,events=events,keep=keep,cuts=cuts,mapping=mapping)
    if pcm:
        sr=pcm.getframerate()
        result['sampleRate']=sr
        for m in mapping:
            m['sourceSamples']=[round(m[k]*sr) for k in ('start','end')]
            m['outSamples']=[round(m[k]*sr) for k in ('outStart','outEnd')]
    return result


def timeline_map(edit):
    """Read the actual Rex Video frame decisions, preserving simultaneous tracks during fades."""
    fps, rows = edit.get('fps'),edit.get('timeline')
    if fps not in (24,30) or not isinstance(rows,list) or not rows:
        raise ValueError('须提供 Rex Video edit.json 的 fps、timeline')
    clock = 0
    mapping = []
    for i, row in enumerate(rows):
        if not isinstance(row,dict):
            raise ValueError('timeline 行须为对象')
        a,b = span(row.get('start'),row.get('end'))
        speed = seconds(row.get('speed',1))
        u,v,n,overlap = (row.get(k) for k in ('from_frame','to_frame','frames','overlap_frames'))
        if (not .7<=speed<=1.5 or any(type(x)!=int for x in (u,v,n,overlap))
                or u<0 or n<2 or v-u!=n or u!=clock-overlap
                or row.get("transition","cut") not in ("cut","fade")):
            raise ValueError('timeline 帧区间或转场不一致')
        # compile_edit rounds a cumulative target. Each shot gets floor or ceil of its own span.
        frames = (b-a)*fps/speed
        expected_overlap = 0
        if i and row.get("transition")=="fade":
            expected_overlap = min(round(fps*.25), n//3, rows[i-1]['frames']//3)
            if expected_overlap == 0:
                raise ValueError('叠化区间不足')
        if (not math.floor(frames+1e-7) <= n <= math.ceil(frames-1e-7)
                or overlap != expected_overlap):
            raise ValueError('timeline 帧区间与速度、叠化或源时码不一致')
        mapping.append(dict(id=check_id(row.get('id')),shot=i,start=a,end=b,speed=speed,
                            from_frame=u,to_frame=v,overlap_frames=overlap,
                            outStart=round(u/fps,9),outEnd=round(v/fps,9)))
        clock=v
    if clock!=edit.get('frames') or abs(seconds(edit.get('duration'))-clock/fps)>.00001:
        raise ValueError('timeline 总长不一致')
    return dict(version=VERSION,mode='edit',fps=fps,frames=clock,duration=round(clock/fps,9),mapping=mapping)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('input',type=Path)
    p.add_argument('--id',default='voice')
    p.add_argument('--duration',type=float)
    p.add_argument('--wav',type=Path,help='optional aligned PCM16 WAV')
    p.add_argument('--protect',nargs=2,type=float,action='append',default=[],metavar=('START','END'),
                   help='keep this source interval, repeatable')
    p.add_argument('--compact',action='store_true',help='ID and timing hints for the local director')
    p.add_argument('-o','--output',type=Path)
    args=p.parse_args()
    try:
        raw=args.input.read_text(encoding='utf-8-sig')
        data=srt(raw) if args.input.suffix.lower()=='.srt' else json.loads(raw)
        if isinstance(data,dict) and 'timeline' in data:
            if args.wav or args.duration is not None or args.protect or args.compact:
                raise ValueError('edit.json 只读实际映射，不接转写选项')
            result=timeline_map(data)
        elif args.wav:
            with wave.open(str(args.wav),'rb') as pcm:
                result=analyze(data,args.id,args.duration,pcm,args.protect)
        else:
            result=analyze(data,args.id,args.duration,protect=args.protect)
        if args.compact:
            result={k:result[k] for k in ('id','duration','advisory','events')}
            for e in result['events']:
                for k in ('peakPCM16','cutSamples','similarity'):
                    e.pop(k,None)
        payload=json.dumps(result,ensure_ascii=False,indent=None if args.compact else 2,
                           separators=(',',':') if args.compact else None,allow_nan=False)
        if args.output:
            with args.output.open('x',encoding='utf8') as f:
                f.write(payload+'\n')
        else:
            print(payload)
    except OSError as exc:
        p.error(exc.strerror)
    except (ValueError, TypeError, OverflowError, wave.Error, EOFError) as exc:
        p.error(str(exc))


if __name__=='__main__':
    main()

"""Rex Video 原片剪辑，给导演提供源秒范围和复核理由。只读结构校验后的数据。"""
import re
import statistics
import unicodedata


# From IPedrax/CraftVideo anchors.py and find_clips.py (MIT), see LICENSE.CraftVideo.
def find_all(toks, phrase):
    n = len(phrase)
    return [i for i in range(len(toks) - n + 1) if toks[i:i + n] == phrase] if n else []


def overlap(a, b):
    o = min(a["end"], b["end"]) - max(a["start"], b["start"])
    return max(0.0, o) / max(1e-6, min(a["end"] - a["start"], b["end"] - b["start"]))


_QUOTE = re.compile(r'「[^」]*」|『[^』]*』|“[^”]*”|‘[^’]*’|《[^》]*》|【[^】]*】|"[^"]*"|\x27[^\x27]*\x27')
_BREAK = r'[,。!?;\n]'
_N = r'(?:\d{1,2}|[一二两三四五六七八九十]{1,3})'
_NEG = r'别|不(?:必|要|用|许|能|是|准|想|应|打算|看|放|接|取|剪|留|选|以|加|再|做)|避免|禁止|如果|可以|最好|尽量|建议|不限|不强制'
_SAMPLE = r'(?:比如|例如|反例|示例|上一版|假设).*?(?=[。!?;\n]|这次|本次|改为|改成|$)'
_HEAD = (r'(?:每|各|全部|都|只|统一|一律)[^,。!?;]{0,7}(?:片头|开头|从头|起始|从零|开场|起点|'
         r'前'+_N+r'秒|从0秒|头'+_N+r'秒)|(?:片头|开头|开场)(?:合集|集锦|拼接)|^前'+_N+r'秒(?:合集|集锦)')
_END = r'最后|结尾|收尾|末镜|片尾|结束时|收束'
_MARK = r'依次|按顺序|首先|先|接着|随后|然后|再|接(?!在一起)|切到|第一镜|开头|首镜|完整保留|必须看到|直到|'+_END
_LATE = r'中段|中间|随后|然后|收尾|最后|最终|结尾|后半|末尾'
_WEAK = ('signals', 'sampled_frames')


def _request(prompt):
    text = unicodedata.normalize('NFKC', prompt or '')
    text = _QUOTE.sub('□', text)
    return re.sub(r'\s+', '', re.sub(_SAMPLE, ',', text.replace('\n', ',')))


def _edge_request(text):
    tail = r'(?:每|各|全部|都|只|统一|一律)[^,。!?;]{0,7}(?:片尾|末尾|最后|结尾|后半|结果)'
    return any(re.search(_HEAD + '|' + tail, part) and not re.search(_NEG, part)
               for part in re.split(_BREAK, text))


def _number(s):
    if s.isdigit():
        return int(s)
    u = '零一二三四五六七八九'
    a, t, b = s.replace('两', '二').partition('十')
    if not t:
        return u.index(a) if len(a) == 1 else None
    if len(a) <= 1 and len(b) <= 1 and '十' not in b:
        return (u.index(a) if a else 1) * 10 + (u.index(b) if b else 0)


def _count(text, total):
    """Only unambiguous cardinalities. A pool size by itself is not a count."""
    counts = set()
    by_source = False
    for chunk in re.split(_BREAK, text):
        if re.search(_NEG + r'|最多|至少|大概|约|超过|任选|至多|上限|下限|分别|各用|字幕|台词|音乐|旁白', chunk):
            continue
        m = re.search(r'(只(?:能|可)?(?:选用|用|选|取|保留|挑)|仅(?:用|选|保留)|一共用?|总共用?|恰好|刚好|必须用|剪成)'
                      r'(?:其中的?|这)?('+_N+r')(?:个)?(?:片)?段(?!中|里|内|外|之|的|以上|以下|左右|上下|或|到|至|开头|结尾|音|原声|配音|对白|讲解|录音|背景)', chunk)
        if m:
            tail = chunk[m.end():]
            if re.match(r'(?:素材|原片|源片)?(?:式|中的?|当中|里面?|以内|以上|以下|左右|之中|之内|[~—–-])', tail):
                continue
            n = _number(m[2])
            # “剪成一段预告” counts output films, and per-group limits
            # do not count the whole timeline.
            if n == 1 and m[1] == '剪成':
                continue
            if re.search(r'每(?:个|组|种|条|份|位|一)|^开场|^开头|^结尾|^片头|^片尾|^前半|^后半', chunk[:m.start()]):
                continue
            if n and not re.search(r'不$|并非$', chunk[:m.start()]):
                counts.add(n)
                by_source |= bool(re.match(r'(?:不同的?)?(?:素材|原片|源片)', tail))
    all_once = re.search(r'每(?:个)?(?:片)?段(?:素材)?(?:都)?只用一次|每(?:条|份)素材(?:都)?只用一次', text)
    explicit_pool = re.search(r'用这('+_N+r')(?:个)?段(?:素材|原片)', text)
    if (all_once and explicit_pool and _number(explicit_pool[1]) == total and not counts
            and not re.search('任选|选取|选出|挑选|挑出|里选|中选|至多|最多|不用这|不要用这', text)):
        counts.add(total)
    by_source |= bool(all_once or re.search(r'每段(?:分|拆)', text))
    return (counts.pop() if len(counts) == 1 else None), by_source


def _tokens(s):
    return ''.join(c for c in unicodedata.normalize('NFKC', s).casefold() if c.isalnum())


def _phrases(prompt, clips):
    """Resolve explicit spoken quotes to complete cues, never infer words from a title."""
    for match in _QUOTE.finditer(prompt):
        before = re.split(r'[,，。!！?？;；\n]', prompt[:match.start()])[-1]
        if re.search(_NEG + r'|字幕|打上|题字|写上|字标|标题', before):
            continue
        if not re.search(r'说|念|台词|口播|原话|原声|对白|旁白|讲到|讲完', before):
            continue
        phrase = _tokens(match[0][1:-1])
        if len(phrase) < 2:
            continue
        found = []
        for i, c in enumerate(clips):
            if c.get('event_source') != 'srt':
                continue
            chars, rows = [], []
            for e in c.get('events', []):
                row = _tokens(e['label'])
                chars.extend(row)
                rows.extend([e] * len(row))
            for pos in find_all(chars, list(phrase)):
                cues = rows[pos:pos + len(phrase)]
                if all(y['start'] - x['end'] < .7 for x, y in zip(cues, cues[1:])):
                    found.append((i, {'start': cues[0]['start'], 'end': cues[-1]['end']}))
        if len(found) == 1:
            yield found[0]


def _grams(text):
    # Unique adjacent pairs are safer than a shared single Chinese character.
    return {text[i:i+2] for i in range(len(text)-1) if text[i:i+2].isalnum()}


def _chunks(text):
    for chunk in re.split(_BREAK, text):
        if re.search(_NEG + r'|字幕|题字|文案|转场|按.+顺序随意', chunk):
            continue
        pos = re.search(_MARK, chunk)
        if not pos:
            continue
        body = chunk[pos.start():]
        if pos[0] in ('依次', '按顺序'):
            for part in re.split(r'[、和及→]|再|然后', body[pos.end()-pos.start():]):
                yield '依次', part
        else:
            for m in re.finditer('('+_MARK+r')(.+?)(?=再|然后|接着|随后|最后|$)', body):
                yield m[1], m[2]


def _match(text, clips):
    """Match cues only where the shared wording and the source are unambiguous."""
    pool = []
    for c in clips:
        events = [] if c.get('event_source') in _WEAK else c.get('events', [])
        title = c.get('title', '') if c.get('event_source') != 'signals' else ''
        pool.append((_grams(title), [(_grams(e['label']), e) for e in events]))
    for marker, phrase in _chunks(text):
        phrase = re.sub(r'镜头|特写|画面|完整|出现|结束|开头|最后|给我|字幕|开场|中间|落在|看到|停在|保留|留给|切换|一段|素材|收尾|动作|结果|展示|播放|转场|不要|下来|一个|保持|直到|显示|时刻', ' ', phrase)
        wanted = _grams(phrase)
        choices = []
        for i, (title, events) in enumerate(pool):
            marks = [(len(wanted & grams), e) for grams, e in events if wanted & grams]
            count = max([k for k, _ in marks], default=0)
            best = [e for k, e in marks if k == count]
            score = max(len(wanted & title), count)
            if score:
                choices.append((score, i, best[0] if len(best) == 1 and count == score else None))
        choices.sort(reverse=True, key=lambda r: r[0])
        if len(choices) == 1 or (choices and choices[0][0] >= choices[1][0] + 2):
            _, i, event = choices[0]
            yield marker, i, event


def _adjacent(text, clips):
    for part in re.split(_BREAK, text):
        if not re.search(r'接在一起|挨着|相邻|连在一起|紧挨|放在一起', part) or re.search(_NEG, part):
            continue
        words = _grams(re.sub(r'镜头|素材|片段|画风|画面|接在一起|放在一起', ' ', part))
        hits = [i for i, c in enumerate(clips)
                if c.get('event_source') != 'signals' and words & _grams(c.get('title', ''))]
        if len(hits) == 2:
            yield hits


def _span(e):
    return f"{e['start']:.3f}–{e['end']:.3f}"


def _stop(text, c):
    # For an explicit stop-before instruction, check the *next* annotated event.
    # A single shared verb is not enough to associate two different sources.
    if c.get('event_source') in (*_WEAK, 'srt'):
        return None
    limit = re.search(r'(?:别等到|不用等到|不要等到|不能等到)(?:它|他|她|它们)?([^,。!?;]{2,12}?)(?:就结束|就切|再结束|再切|[,。!?;]|$)', text)
    if not limit:
        return None
    phrase = limit[1]
    events = c.get('events', [])
    matches = [e for e in events if _grams(phrase) & _grams(e['label'])]
    if not matches and len(phrase) == 2:
        matches = [e for e in events if phrase[0] in e['label']]
    if len(matches) == 1 and matches[0] != events[0]:
        return matches[0]['start']


def _changes(c):
    return [r['s'] for r in c.get('visual', {}).get('changes', [])]


def _weak_source(c):
    return c.get('event_source') in _WEAK or not c.get('events')


def _weak_points(c):
    v = _changes(c)
    a = c.get('peaks', [])
    d = c.get('duration')
    if not d:
        return None
    # Only a concentration of multiple picture changes shifts a suggested
    # centre to an edge. A sound alone cannot locate an action.
    if len(v) >= 3 and (max(v) < .4*d or min(v) > .6*d):
        return f'{statistics.median(v):.2f}画'
    if re.search(_LATE, c.get('title', '')):
        return None
    if len(v) >= 2:
        return f'{statistics.median(v):.2f}画'
    if len(a) >= 3:
        return f'{statistics.median(a):.2f}声'


# A sampled description can show a change, but cannot timestamp its onset.
_PROCESS = re.compile(
    r'全过程|完整动作|动作完整|从.{1,12}(?<![找剪选用切看取挑])到|由.{1,12}(?:到|变)|逐渐|逐步|慢慢|'
    r'起来|出来|出去|开来|落下|升起|起飞|飞走|起跑|起步|点燃|点亮|绽放|'
    r'(?:打|翻|推|拉|展|拆|盛|张|裂|分|解)开|变成|变为|化为|合拢|组装|成形|生长')
_SKIP_HEAD = re.compile(
    r'(?:只|仅)(?:要|取|选|留|看|用|剪|保留|展示|显示)*(?:成品|结果|完工|成果|成形后|完成后|中段|后段|后半|结尾|最后)|'
    r'不要(?:开头|片头|起手|起始|过程)|(?:跳过|略过|省去|去掉|避开)(?:开头|片头|前|过程)|'
    r'从(?:第?[\d.一二三四五六七八九十]+秒|中间|中段|后半)|已(?:经)?(?:完成|打开|闭合|成形)')


def _processes(text):
    if _SKIP_HEAD.search(text):
        return []
    requests = []
    for chunk in re.split(_BREAK, text):
        if re.search(_NEG + r'|字幕|配音|标题|旁白|文案|音乐|转场|台词|去掉|删掉|删去|忽略|跳过|不需要|无需',chunk):
            continue
        for phrase in re.split(r'然后|接着|随后|再(?:看|接|让)?',chunk):
            if _PROCESS.search(phrase) and not re.search(r'(?<!然)(?<!最)(?:之后|后)(?:的|才|再|开始|切|只|画面|状态|$)',phrase):
                requests.append(phrase)
    return requests


def leading_actions(prompt, plan, clips, observations):
    """Warn about missing pre-action samples. The director alone chooses new in/out points."""
    text = _request(prompt)
    requests = _processes(text)
    if not requests or not observations:
        return None
    shots = plan['shots']
    pool = {c['id']: c for c in clips}
    boards = {r['id']: r['cells'] for r in observations}
    # A compound ordered request can still apply when aliases differ from the
    # title and the user requested no captions. Don't assume a particular source.
    sequential = (len(requests)==len(shots) and
                  (len(shots)==1 or re.search(r'先|依次|按顺序|随后|然后',text)))
    all_actions = re.search(r'(?:每|各|都|全部).{0,8}(?:过程|动作完整|完整动作|起势)',text)
    risks,seen = [],set()
    for n,shot in enumerate(shots,1):
        key=shot['id']
        clip=pool.get(key,{})
        if key in seen or clip.get('event_source')!='sampled_frames':
            continue
        seen.add(key)
        cells=boards.get(key,[])
        if len(cells)<2:
            continue
        title=clip.get('title','')
        if not re.search(r'(?:开场|开头|片头|起初|开始).+(?:中段|中间|随后|然后|最终|收尾)',title):
            continue
        if not (sequential or all_actions):
            context=_grams(title+' '+str(shot.get('caption','')))
            if not any(_grams(chunk)&context for chunk in requests):
                continue
        # Board seeks use the file clock. Virtual takes use a local clock.
        first=cells[0]['seek']-clip.get('offset',0)
        mid=cells[1]['seek']-clip.get('offset',0)
        if not 0<=first<mid<=clip['duration'] or shot['start']<=first+1/(clip.get('fps') or plan.get('fps',24)):
            continue
        risks.append(dict(shot=n,first_sample_s=round(first,5),source_in_s=shot['start']))
    if not risks:
        return None
    details='、'.join(f"第{r['shot']}镜略过了开场样本" for r in risks)
    msg=(f'[起势]{details}。三帧场记不能定位动作第一帧，请把相关入点移到变化之前，'
         '先看清初态，再看动作和结果。叠化别盖住第一步。保留用户要看全的结尾。'
         '时长不够时先压缩静止等待，再按新源区间重算速度。不要只改倍速。')
    return dict(code='leading_action',severity='warning',shots=[r['shot'] for r in risks],
                observations=risks,message=msg)


def hints(prompt, clips):
    """Short additive system text. Ordinals refer to the existing ordered clip array."""
    if not prompt or not clips:
        return ''
    text = _request(prompt)
    parts = []
    n, by_source = _count(text, len(clips))
    if n:
        parts.append(f"严格用{n}段" + ("不同素材" if by_source else "") + "。")
    labels = []
    for idx, e in _phrases(prompt, clips):
        labels.append(f'原话见素材{idx+1}的{_span(e)}秒，留完整。')
    if re.search('别等到|不用等到|不要等到|不能等到', text):
        labels.append('末镜止于指定后续事件之前，不要多留下一动作。')
    order = []
    for marker, i, event in _match(text, clips):
        ref = str(i+1) + (f'({_span(event)})' if event else '')
        if re.fullmatch(_END, marker):
            ref += '收尾'
        if not order or ref != order[-1]:
            order.append(ref)
    if order:
        labels.append('原句线索' + '→'.join(order) + '。')
    for a, b in _adjacent(text, clips):
        labels.append(f'{a+1}与{b+1}相邻。')
    weak = [(i+1, _weak_points(c)) for i, c in enumerate(clips) if _weak_source(c)]
    if _processes(text) and any(c.get('event_source')=='sampled_frames' for c in clips):
        parts.append('用户要看动作发生。每个相关镜头都要先交代变化前的状态，再给过程和结果。开场样本可能已在动，留出它之前的画面，别用叠化遮住起手。时长紧时先省静止等待，保留指定的收尾。')
    elif not _edge_request(text) and len(weak) >= 4:
        parts.append('逐段选入点，别全取片头。多阶段动作先看中段，末镜留足结果。')
        marks = [f'{i}≈{p}' for i, p in weak if p]
        if marks:
            labels.append('建议取段中心秒（画/声=变化中位，仅参考）' + ' '.join(marks[:12]) + '。')
    if labels:
        parts.append('下列数字指素材表从1数的位置，仍填原id，括号为源秒。')
        for line in labels:
            if sum(map(len, parts)) + len(line) <= 260:
                parts.append(line)
    return ''.join(parts)


def _runs(shots):
    """Join caption-only cuts; the source has no missing frame."""
    result = []
    for s in shots:
        if (result and result[-1]['id'] == s['id'] and s.get('transition', 'cut') == 'cut'
                and abs(s['start'] - result[-1]['end']) < 1e-5):
            result[-1]['end'] = s['end']
        else:
            result.append(dict(s))
    return result


def _windows(text, rows, clips):
    if _edge_request(text):
        return []
    if len({s['id'] for s in rows}) != len(rows):
        return []
    cropped, heads, early, late, missing = [], [], [], [], []
    for j, s in enumerate(rows, 1):
        c = clips[s['id']]
        d = c.get('duration', 0)
        if not _weak_source(c) or d - (s['end'] - s['start']) < 1:
            continue
        cropped.append(j)
        if s['start'] <= .08 and s['end'] <= d * .75:
            heads.append(j)
            if (j == len(rows) and s['end'] <= d * .5 and re.search(_END, text)
                    and re.search(_LATE, c.get('title', ''))):
                early.append(j)
        v = _changes(c)
        if (len(v) >= 3 and max(v) + 1 <= s['start'] and max(v) < .4*d
                and re.search(_LATE, c.get('title', '')) and j != len(rows)):
            late.append(j)
        # A quiet final board can be the purpose of the ending. Only warn
        # about an isolated *internal* payoff with evidence of missing context.
        title = c.get('title', '')
        peaks = c.get('peaks', [])
        if (j != len(rows) and not v and len(peaks) >= 3 and s['start'] > d * .55
                and sum(p < s['start'] for p in peaks) >= .75*len(peaks)
                and re.search(r'(?:中段|随后|中间).*(?:最后|收尾|结尾|最终).*(?:重新|重组|变为|变成|反转|合并|分离|还原|恢复)', title)):
            missing.append(j)
    issues = []
    if len(rows) >= 4 and len(heads) >= 3 and 10*len(heads) >= 9*len(cropped):
        issues.append(f'[复选]可移位的{len(cropped)}镜中{len(heads)}镜只取片头，比较等长中段及后段再选。')
    if early:
        issues.append('[复选]末镜只取前半，场记后段另有变化，核对是否给足用户要的收尾。')
    if late:
        issues.append('[复选]第'+ '、'.join(map(str, late)) +'镜入点晚于所有集中在前段的画面变化，核对主体是否仍可见。')
    if missing:
        issues.append('[复选]第'+'、'.join(map(str, missing))+'镜只取后段，场记显示中段到结尾有状态变化，多数音量峰在入点前，比较中段是否更完整。')
    return issues


def audit(prompt, plan, clips):
    """Return feedback, never rewrite the plan. Only [段数] is deterministic."""
    if not prompt or not plan.get('shots') or not clips:
        return []
    text = _request(prompt)
    rows = _runs(plan['shots'])
    pool = {c['id']: c for c in clips}
    if any(s['id'] not in pool for s in rows):
        return []
    issues = []
    n, by_source = _count(text, len(clips))
    actual = len({s['id'] for s in rows}) if by_source else len(rows)
    unit = '段不同素材' if by_source else '段'
    if n and n != actual:
        issues.append(f'[段数]原句要求{n}{unit}，实际{actual}{unit}。')
    for i, event in _phrases(prompt, clips):
        if not any(s['id'] == clips[i]['id'] and s['start'] <= event['start']+.08
                   and s['end'] >= event['end']-.08 for s in rows):
            issues.append(f'[台词]指定原话所在素材{i+1}字幕段{_span(event)}秒未完整保留，核对原声。')
    matched = list(_match(text, clips))
    prev, prev_time = -1, -1
    for marker, i, event in matched:
        c = clips[i]
        hits = [j for j, s in enumerate(rows) if s['id'] == c['id']]
        last = bool(re.fullmatch(_END, marker))
        if not hits:
            if len(matched) >= 2 or last or marker in ('完整保留', '必须看到', '直到'):
                issues.append(f'[顺序]原句线索对应素材{i+1}，未见取用，请核对主体。')
            continue
        if event:
            valid = [j for j in hits if overlap(rows[j], event) >= .2]
            if not valid:
                issues.append(f'[事件]素材{i+1}应核对{_span(event)}秒，当前取段漏过该动作。')
                continue
            hits = valid
        if last and hits[-1] != len(rows)-1:
            issues.append(f'[顺序]原句收尾线索对应素材{i+1}，应检查末镜。')
        if last:
            hits = hits[-1:]
        pos = next((j for j in hits if j > prev or (j == prev and (not event or event['start'] >= prev_time))), None)
        if pos is None:
            issues.append(f'[顺序]素材{i+1}对应动作提前了，按原句先后重新核对。')
            continue
        prev, prev_time = pos, event['start'] if event else -1
        whole = re.search('全过程|动作完整|完整动作|完整保留|别切断', text)
        if event and (last or whole or marker == '直到'):
            tolerance = max(.06, 1 / (c.get('fps') or 24))
            if whole and all(rows[j]['start'] > event['start'] + tolerance for j in hits):
                issues.append(f"[事件]素材{i+1}关键段缺少起始，核对入点{event['start']:.3f}秒。")
            if all(rows[j]['end'] < event['end'] - tolerance for j in hits):
                issues.append(f"[事件]素材{i+1}关键段尚未收完，核对出点{event['end']:.3f}秒。")
    final = rows[-1]
    stop = _stop(text, pool[final['id']])
    if stop is not None and final['start'] < stop and final['end'] > stop + .06:
        issues.append(f'[事件]末镜已跨过{stop:.3f}秒下一动作，按原句提前收尾。')
    ids = [s['id'] for s in rows]
    for pair in _adjacent(text, clips):
        keys = [clips[i]['id'] for i in pair]
        if not any(set(ids[j:j+2]) == set(keys) for j in range(len(ids)-1)):
            issues.append(f'[顺序]原句要求相邻，核对素材{pair[0]+1}与{pair[1]+1}。')
    return list(dict.fromkeys(issues + _windows(text, rows, pool)))

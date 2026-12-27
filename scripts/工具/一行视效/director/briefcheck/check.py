"""Rex Video 一句中文原话与已通过结构检查的分镜表。只返回明确不符的地方。"""
import argparse
import json
import re
import runpy
from collections.abc import Sequence
from pathlib import Path

_BUDGET = runpy.run_path(str(Path(__file__).resolve().parents[1] / "budget.py"))
_QUOTES = re.compile(r'「[^」]*」|『[^』]*』|“[^”]*”|‘[^’]*’|《[^》]*》|【[^】]*】|"[^"]*"|\x27[^\x27]*\x27')
# Hide quoted instructions from all recognizers. Keep exact contents for explicit copy checks.
_Q = r'\ufff0(\d+)\ufff1'
_SAMPLE = re.compile(r'(?:示例|样例|范例|反例|举例|举个例子|例如|比如|譬如|参考片|上一个版本|上一版|原先的要求)'
                     r'.*?(?=[。！？!?；;\n]|(?:本次|这回|这次|现在|实际需求|实际要求|正片|本片|[，,]\s*(?:但|而|不过)?(?:实际|真正|改成|改为|请给我|我要|我想要))|$)')
_SCOPE = r'(?:第[一二两三四五六七八九十\d]+(?:个)?镜头?|开头|开场|片头|首镜|首个镜头|最后(?:一(?:个)?镜头?)?|末镜|结尾|片尾)'
_ALL = r'(?:全片|全程|全部|所有(?:的)?镜头(?:之间)?|每(?:个)?镜头?|各镜|镜头(?:间|之间)|都|统一)'
_NO = r'(?:不要|不用|无需|不许|不准|不能|不允许|不得|禁止|严禁|禁用|不强制|避免|别|不|无)'
_N = r'[一二两三四五六七八九十\d]+'
_COUNT = re.compile(r'('+_N+r')(?:个)?镜(?:头)?(?!头|手机|像|片|子|面|左右|以上|以下|以内|起步|或|到(?!底)|至|之间|间)')
_PREFERENCE = r'如果|假如|举个例|只是范例|只是例子|任选|可以|都行|随便|不限|可选|都可|最好|尽量|建议|是否|能否|区别|可否|会不会|要不要|还是|不强制|不是要求'
_BREAK = r'[，,。！？；;!?\n]'


# Unmodified from cutscene core/checks/base.py, MIT © 2026 Bryce Bailey.
# See LICENSE.cutscene and SOURCES.json. Here each item is a whole caption.
def contains_sequence(haystack: Sequence[str], needle: Sequence[str]) -> bool:
    """True when ``needle`` occurs as consecutive items of ``haystack``."""
    n = len(needle)
    if n == 0:
        return True
    return any(list(haystack[i : i + n]) == list(needle) for i in range(len(haystack) - n + 1))


def _request(prompt):
    words = []
    def shield(m):
        words.append(m[0][1:-1])
        return f'\ufff0{len(words)-1}\ufff1'
    text = _QUOTES.sub(shield, prompt or '')
    return _SAMPLE.sub('，', text), words


def budget_text(prompt):
    """Use this as input to the existing duration parser. Do not recalculate the timeline."""
    return re.sub(_Q, '□', _request(prompt)[0])


def _number(s):
    try:
        return int(_BUDGET['number'](s))
    except (ValueError, OverflowError):
        return None


def _cuts(shots):
    """A contiguous cut joining two caption cues does not interrupt a source."""
    prev = None
    for s in shots:
        contiguous = (prev and prev.get('id') and s.get('id') == prev['id']
                      and prev.get('end') == s.get('start') and s.get('transition', 'cut') == 'cut')
        if not contiguous:
            yield s
        prev = s


def _format(text, plan):
    orientations, rates, counts = set(), set(), set()
    for c in re.split(_BREAK, text):
        if re.search(_PREFERENCE, c):
            continue
        for m in re.finditer(r'横[屏版]|竖[屏版]|(?<!\d)(?:16[:：∶]9|9[:：∶]16|1080[x×X]1920|1920[x×X]1080)(?!\d)', c):
            if (re.search(_NO+r'(?:做成?|用|使用|选|要|是|做成一条)?$|(?:素材|原片|源片)(?:是|为)?$', c[:m.start()])
                    or re.match(r'(?:的)?(?:素材|原片|源片|源视频|素材库|手机|照片|图片|屏幕|设备|显示器|相机)', c[m.end():])):
                continue
            orientations.add(m[0].startswith(('横', '16', '1920')))
        for m in re.finditer(r'(?<!\d)(24|30)fps|每秒(24|30)帧|帧率(?:设为|为|是)?(24|30)(?!\d)|(24|30)帧(?:/秒|每秒)', c, re.I):
            if not re.search(r'拍摄|采集|摄录|录制|相机|拍的|原片|素材', c) and not re.search(_NO+r'(?:设为|使用|用)?$|(?:素材|原片|源片)(?:的)?$', c[:m.start()]):
                rates.add(int(next(g for g in m.groups() if g)))
        for m in _COUNT.finditer(c):
            if re.search(_NO+r'(?:做成|拍成|用|只用|使用|剪成)?$', c[:m.start()]):
                continue
            if re.search(r'(?:第|前|后|上|下|、|最初|最后|倒数|这|那|其余|还剩|每|首|末|开头|结尾|多|少|约|大概|至|到|或|[-–~～]|不超过|不满|不止|不够|不含|不要|不要用|别用|不用)$', c[:m.start()]):
                continue
            n = _number(m[1])
            if n and (n > 1 or m[0] == '1镜' or c == m[0] or re.match('到底', c[m.end():]) or
                      re.search(r'只(?:用|要|剪|拍|留)|总共|一共|仅|共|刚好|恰好', c[:m.start()])):
                counts.add(n)
    if len(orientations) == 1:
        wide = orientations.pop()
        w, h = plan.get('width'), plan.get('height')
        if not (type(w) in (float, int) and type(h) in (float, int) and (w > h if wide else h > w)):
            yield f'画幅要求{"横屏" if wide else "竖屏"}，当前 {w}×{h}。'
    if len(rates) == 1 and plan.get('fps') not in rates:
        yield f'帧率要求 {rates.pop()} fps，当前 {plan.get("fps")}。'
    if len(counts) == 1:
        n = len(plan.get('scenes') or list(_cuts(plan.get('shots'))))
        if n not in counts:
            yield f'镜数要求 {counts.pop()} 镜，当前 {n} 镜。'


def _targets(c, n):
    scope = re.search(_SCOPE, c)
    if not scope:
        return list(range(n))
    if scope[0].startswith('第'):
        i = _number(re.search(_N, scope[0])[0])
        return [i-1] if i and i <= n else []
    return [0 if scope[0].startswith(('开', '首', '片头')) else n-1]


def _ambiguous_scope(c):
    return (len(re.findall(_SCOPE, c)) > 1 or
            re.search(r'其余|其他|剩下|以外|之后|以后|之前|以前|除外|除了|第.+、|(?<!最)(?:前|后|首|末)'+_N+r'(?:个)?镜', c))


def _where(indices):
    return '第' + '、'.join(str(i+1) for i in indices) + '镜'


def _motion(c, rows):
    if _ambiguous_scope(c):
        return
    scope = re.search(_SCOPE, c)
    idx = _targets(c, len(rows))

    cut = re.search(r'(硬切|直切|叠化)', c)
    if cut and (scope or re.search(_ALL, c) or re.fullmatch(r'(?:用|只用|不要|不要使用|不要用|不用|不加|禁止|禁止使用|禁止用|别用)?(?:原速)?(?:直切|硬切|叠化)', c)):
        negated = re.search(_NO+r'(?:加|用|使用)?$', c[:cut.start()])
        if not negated or cut[0] == '叠化':
            fade = cut[0] == '叠化' and not negated
            bad = [i for i in idx if i and (rows[i].get('transition', 'cut') == 'fade') != bool(fade)]
            if bad:
                yield f'转场要求{_where(bad)}入场用{"叠化 fade" if fade else "硬切 cut"}。'
    if re.search(r'原速|不变速|禁止变速', c) and not re.search(_NO+r'(?:使用|按|用|以|是|保持)?原速', c):
        if re.search(_ALL, c) or scope or re.fullmatch(r'(?:用|按|保持)?原速(?:直切|硬切)?|不变速|禁止变速', c):
            bad = [i for i in idx if rows[i].get('speed', 1) != 1]
            if bad:
                yield f'速度要求{_where(bad)}保持原速 speed=1。'


def _captions(c, tracks, projected):
    if _ambiguous_scope(c):
        return
    # Do not infer the index of a named event from its caption.
    named = re.search(r'(?:只|仅)(?:在|给|让)(?:.{1,12}?)那一(?:个)?镜', c)
    scope = re.search(_SCOPE, c)
    idx = _targets(c, len(tracks))
    shown = [i for i, cues in enumerate(tracks)
             if any(str(text).strip() for pair in cues for text in pair)]
    clear = re.search(r'字幕(?:双空|留空|为空|都不要|全关|全关掉|全部关闭|不要加|不加|不要了)$', c)
    remove = re.search(r'(?:去掉|移除|删除|关闭)(?:额外的?)?字幕$', c) and not re.search(_NO, c)
    no_sub = r'(?:'+_NO+r'|(?:^|、)(?:全片|成片|全程|整片|'+_SCOPE+r')?(?:没有|不需要))'
    silent = re.search(no_sub+r'(?:旁白和|额外|多余|重新|另行|另外|再|添加|夹带|带|出现|加|上|做|显示|打|写|留|叠|配|放|任何|的|一行|单独|中英文|中文和英文)*(?:字幕|文字|字(?!幕))'
                       r'(?!体|符|典|形|框|条|边|背景|阴影|翻译|动画|样式|特效|颜色|描边|卡|墙|节|面|号)', c)
    if clear or remove or silent:
        if projected and re.search(r'额外|另外|另加|新加|新增|重新|多余', c):
            return  # Preserving original subtitles permits a ban on *additional* text.
        bad = [i for i in shown if i in idx]
        if bad:
            yield (f'字幕要求留空，原字幕投影在{_where(bad)}仍有文字。' if projected
                   else f'字幕要求留空，请清空{_where(bad)}的 caption 和 en。')
        return
    if re.search(r'(?:双语|中英(?:文)?)(?:双语)?字幕', c) and not re.search(_NO, c):
        required = idx if scope or re.search(r'每|全程|都|所有', c) else shown
        if not shown or any(not tracks[i] or any(not all(pair) for pair in tracks[i]) for i in required):
            yield ('字幕要求中英双语，原字幕投影未给出独立双语字段，请检查原片。' if projected
                   else '字幕要求中英双语，请同时填写 caption 和 en。')
    if (scope or named) and re.search(r'(?:只|仅)(?:在|给|让|出现在|保留在|允许在|有)', c) and re.search(r'字幕|打上|配字|写上|加上.+英文', c):
        if (not scope and len(shown) != 1) or (scope and shown != idx):
            want = '指定的一镜' if not scope else (_where(idx) if idx else '指定位置')
            yield f'字幕只允许出现在{want}，当前{_where(shown) if shown else "没有字幕"}。'


def _copy(c, quotes, rows, generated, tracks):
    matches = list(re.finditer(_Q, c))
    if not matches or re.search(r'不要|不用|禁止|不能|别用|无需|不许|参考|举例', c[:matches[0].start()]):
        return
    text = [quotes[int(m[1])] for m in matches if int(m[1]) < len(quotes)]
    if not text:
        return
    prefix = c[:matches[0].start()]
    suffix = c[matches[0].end():]
    if ('英文' in suffix and prefix.endswith('加上')) or re.search(r'(?:字幕(?:必须|请|要|只|依次|分别|逐字|完整|原样|原文|原封不动|保留|显示|写成|写|为|是|内容|用)*|打上|配字|中文字|英文写|中文写)[：:]?$', prefix):
        if tracks is None or _ambiguous_scope(prefix):
            return
        pairs = [pair for i in _targets(c, len(tracks)) for pair in tracks[i]]
        lang = int('英文' in prefix and '中英文' not in prefix)
        lines = [p[lang] for p in pairs]
        if '依次' in prefix or '分别' in prefix:
            if not contains_sequence(lines, text):
                yield '字幕原文或跨镜次序不符，请逐镜按指定文字排列。'
        elif text[0] not in lines:
            yield '字幕原文与指定内容不符，保留大小写、空格和标点。'
        elif len(text) == 2 and '英文' in suffix and (text[0], text[1]) not in pairs:
            yield '字幕原文要求同一镜显示指定的中英文。'
        return
    if not generated:
        return
    is_word = re.search(r'(?:汉字|钻进|钻入|穿过|走进|拆解)$', prefix) or re.match(r'(?:这个|这一个|这枚)?字(?!幕|体|节|符)', suffix)
    if is_word and len(text[0]) == 1 and '\u3400' <= text[0] <= '\u9fff':
        if re.search('缩回|缩成|缩小|组成片名|收成片名|归位',c) and not any(s.get('route')=='wordmark' for s in rows):
            yield '单字缩回片名需 wordmark，word 是独立汉字的电路动画。'
        drawn = [s.get('prompt', '') for s in rows if s.get('route') in ('word','wordmark')]
        if not any(text[0] in [q[0][1:-1] for q in _QUOTES.finditer(p)] for p in drawn if isinstance(p, str)):
            yield '原字不符，请在 word 镜头的绘制指令中用「」包住指定汉字。'
    elif re.search(r'动态排版|动效标题|翻转字墙|标题卡|题字', prefix):
        drawn = [s.get('prompt', '') for s in rows if s.get('route') in ('kinetic','island','liquid','papercut','motiontype','wordmark')]
        if not any(text[0] in [q[0][1:-1] for q in _QUOTES.finditer(p)] for p in drawn if isinstance(p, str)):
            yield '标题原文不符，请逐字保留指定文字。'


def _ending(clauses, words, last):
    """Only an explicit closing title or a unique, named antecedent binds the final scene."""
    names, themes, required = set(), set(), set()
    for c in clauses:
        if re.search(_NO+r'|参考|灵感|示例|任选|比如|例子', c):
            continue
        for m in re.finditer(r'(?:叫|取名|名为|名叫|(?:品牌名|店名|片名|名称)(?:为|是)?)[：:]?'+_Q, c):
            names.add(words[int(m[1])])
        for m in re.finditer(r'(?:主题|标题)(?:是|为)?[：:]?'+_Q, c):
            themes.add(words[int(m[1])])
    for c in clauses:
        if (not re.search(r'片尾|结尾|收尾|收束|最后|末镜|落版', c)
                or re.search(_NO+r'|参考|示例|灵感|字幕|呼应|暗示|之前|之后|以外|除外|或', c)):
            continue
        explicit = re.findall(r'(?:字标|标题|题字|主题|片名|品牌名|店名|地名|结尾出现|片尾出现)(?:是|为|写上|写成|显示)?[：:]?'+_Q, c)
        if explicit:
            required.update(words[int(i)] for i in explicit)
        elif '同名字标' in c or re.search(r'(?:显示|呈现|打出|写出|写上)(?:品牌名|店名|片名)$', c):
            required.update(names)
        elif re.search(r'(?:显示|呈现|打出|写出|写上)(?:主题|标题)$', c):
            required.update(themes)
    if len(required) != 1:
        return
    expected = required.pop()
    route, spec = last.get('route'), last.get('prompt', '')
    if not isinstance(spec, str) or not expected.strip():
        return
    if route == 'kinetic':
        # Match the first supported quote pair exactly as kinetic.describe does.
        match = re.search(r'「[^」]*」|“[^”]*”|"[^"]*"|《[^》]*》', spec)
        found = match[0][1:-1].strip() if match else ''
    elif route in ('liquid', 'papercut', 'island'):
        match = _QUOTES.search(spec)
        found = match[0][1:-1] if match else ''
    elif route in ('wordmark','motiontype'):
        found = (re.findall('「([^」]*)」', spec) or [''])[-1]
    else:
        # Other renderers and overlays may provide text. Do not guess their visibility.
        if expected in spec or expected in (last.get('caption'), last.get('en')):
            return
        found = ''
    if found != expected:
        yield '片尾字标或标题原文不符，末镜应完整显示「'+expected+'」，保留大小写、空格和标点。'


def _clauses(prompt):
    plain, quotes = _request(prompt)
    plain = re.sub(r'[ \t　]+', '', plain)
    plain = re.sub(r'(?<=\ufff1)[，,](?=\ufff0)', '、', plain)
    return plain, quotes, [c for c in re.split(_BREAK, plain) if c and not re.search(_PREFERENCE, c)]


def check_projected(prompt, plan, cues) -> list[str]:
    "Review actual projected captions only. Cues use zero-based shot indexes."
    if not prompt:
        return []
    rows = plan.get('shots') or plan.get('scenes') or []
    tracks = [[] for _ in rows]
    for cue in cues:
        i = cue.get('shot')
        if type(i) is not int or not 0 <= i < len(rows):
            return ['原字幕投影的镜头编号与计划不符。']
        tracks[i].append((cue.get('text') or '', cue.get('en') or ''))
    _, quotes, clauses = _clauses(prompt)
    issues = []
    for c in clauses:
        issues.extend(_captions(c, tracks, projected=True))
        issues.extend(_copy(c, quotes, rows, False, tracks))
    return list(dict.fromkeys(issues))


def check(prompt, plan, source_captions=False) -> list[str]:
    """Return prompt mismatches only. Time remains in budget.check and structural errors elsewhere."""
    if not prompt or not isinstance(plan, dict) or 'unsupported' in plan:
        return []
    rows = plan.get('scenes') or plan.get('shots')
    if not isinstance(rows, list) or not rows or not all(isinstance(s, dict) for s in rows):
        return []
    plain, quotes, clauses = _clauses(prompt)
    issues = list(_format(plain, plan))
    if 'scenes' in plan:
        issues.extend(_ending(clauses, quotes, rows[-1]))
    tracks = None if source_captions else [[(s.get('caption') or '', s.get('en') or '')] for s in rows]
    for c in clauses:
        issues.extend(_motion(c, rows))
        if tracks is not None:
            issues.extend(_captions(c, tracks, projected=False))
        issues.extend(_copy(c, quotes, rows, 'scenes' in plan, tracks))
        if 'shots' in plan and re.search(r'(?:每(?:个|条|段)?(?:片段|素材|原片)|各(?:段|素材))(?:都)?只用一(?:次|遍)|(?:禁止|不能|不要|不许)重复使用(?:同一)?素材', c):
            ids = [s.get('id') for s in _cuts(rows)]
            if all(isinstance(v, str) for v in ids) and len(set(ids)) < len(ids):
                issues.append('重复素材，原句限定同一来源只用一次。')
    return list(dict.fromkeys(issues))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('prompt', type=Path, help='原句 prompt.txt')
    ap.add_argument('plan', type=Path, help='已通过结构检查的 output.txt 或 JSON')
    args = ap.parse_args()
    prompt = args.prompt.read_text('utf-8-sig')
    plan = json.loads(args.plan.read_text('utf-8-sig'))
    result = dict(issues=check(prompt, plan))
    if plan.get('scenes') or plan.get('shots'):
        result['timing'] = _BUDGET['check'](plan, _BUDGET['target'](budget_text(prompt)))
    print(json.dumps(result, ensure_ascii=False, indent=2))

"""Rex Video shot review. Require a prompt/subject/scene-note match and three source samples."""
import colorsys
from pathlib import Path
import re
import subprocess
import unicodedata


# Deliberately broad groups. Near hues, neutrals and ambiguous combinations are not errors.
_GROUPS = {
    '暖色': '橙金色 金橙色 金黄色 暖黄色 琥珀色 朱红色 橙色 金色 黄色 红色 橘色',
    '蓝色系': '天蓝色 深蓝色 亮蓝色 浅蓝色 冰蓝色 青蓝色 冷蓝色 宝蓝色 湛蓝色 蓝色',
    '绿色系': '浅绿色 草绿色 深绿色 翠绿色 绿色',
}
_GROUP = {word: family for family, group in _GROUPS.items() for word in group.split()}
_COLOR = re.compile(r'(?<![红蓝紫粉青黄绿橙黑白灰银金棕])(?:' + '|'.join(sorted(_GROUP, key=len, reverse=True)) + ')')
_QUOTES = re.compile(r'「[^」]*」|“[^”]*”|『[^』]*』|‘[^’]*’|《[^》]*》|"[^"]*"')
_IGNORE = re.compile(r'不|别|避免|禁止|示例|例如|假设|如果|最好|建议|可以|任选|随意|或者|还是|不限|字幕|标题|文案|台词|滤镜|配色|色调|色温|调色|染色|渐变|变色|变成|变为|转为|改成|改为|换成|双色|多色|[或/、]')
_MOD = re.compile(r'^(?:的)?(?:发光|发亮|闪光|闪亮|发着光|闪烁)?的?')
_STOP = re.compile(r'由|从|向|正[在面]|在|驶|靠近|出现|开始|结束|收尾|缓缓|慢慢|高速|逐渐|变大|转动|旋转|移动|行驶|跳起|飞向|飞过|飞出|飞来|飞入|飞往|飞上|飞走|拉近|放大|爆炸|分解|抱|举起|穿过|冲进|冲出|动起来|开场|特写|镜头|画面|[和与并]')
_GENERIC = re.compile(r'背景|前景|环境|底色|画面|光影|滤镜|色彩|光效|灯光|主色|场景|气氛|氛围|天空|文字|字幕|文字牌|字标|风格|素材|片段|光线|色系|调子|渐变|主角|主体|东西|物体|的')


def _descriptors(text):
    text = _QUOTES.sub('□', unicodedata.normalize('NFKC', text or ''))
    for clause in re.split(r'[,。!?;:\n]', text):
        if _IGNORE.search(clause) or len(list(_COLOR.finditer(clause))) != 1:
            continue
        color = _COLOR.search(clause)
        suffix = _MOD.sub('', clause[color.end():])
        subject = _STOP.split(suffix, 1)[0]
        if (re.fullmatch(r'[\u4e00-\u9fffA-Za-z0-9]{2,10}', subject)
                and not _GENERIC.search(subject)):
            yield color[0], subject


def _note(c):
    if c.get('description') and c.get('description_source'):
        return c['description']
    if c.get('event_source') == 'signals' and not c.get('description_source'):
        return ''
    if c.get('event_source') == 'srt':
        return ''
    return c.get('title', '')


def _candidates(prompt, plan, clips):
    if not prompt or plan.get('look') not in (None, '', 'none') or plan.get('reference'):
        return
    targets = list(_descriptors(prompt))
    pool = {c['id']: c for c in clips}
    rows = [(i, s, pool[s['id']]) for i, s in enumerate(plan.get('shots', []), 1) if s['id'] in pool]
    for want, subject in targets:
        if sum(name == subject for _, name in targets) != 1:
            continue
        # Multiple appearances and recolouring are ambiguous without object tracking.
        matches = [(i, s, c) for i, s, c in rows if subject in _note(c)]
        if len(matches) != 1:
            continue
        i, shot, c = matches[0]
        note = _note(c)
        if re.search('变色|渐变|变成|变为|换成|转为|色彩变化|交替', note):
            continue
        hues = {word for word, entity in _descriptors(note)
                if entity == subject or (entity.startswith(subject) and note.count(subject) >= 2)}
        if len(hues) != 1:
            continue
        got = next(iter(hues))
        if _GROUP[want] != _GROUP[got]:
            yield i, shot, c, subject, want, got


_SIDE = 64


def _samples(c, shot):
    path = Path(c.get('path') or '')
    length = shot['end'] - shot['start']
    if (not path.is_absolute() or path.suffix.lower() not in {'.mov', '.mp4', '.m4v'}
            or not path.is_file() or length < .5):
        return []
    # Three source-time samples. Virtual takes use the same origin as original_clock().
    first = float(c.get('offset', 0)) + shot['start'] + length / 4
    vf = f"select='gte(t,selected_n*{length/4:.9f})',scale={_SIDE}:{_SIDE},format=rgb24"
    cmd = ['ffmpeg', '-v', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe',
           '-threads', '1', '-f', 'mov', '-ss', str(first), '-t', str(.75*length), '-i', str(path),
           '-an', '-sn', '-dn', '-filter_threads', '1', '-vf', vf, '-fps_mode', 'passthrough',
           '-frames:v', '3', '-f', 'rawvideo', 'pipe:1']
    try:
        data = subprocess.run(cmd, capture_output=True, timeout=6, check=True).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    size = _SIDE*_SIDE*3
    return [data[j*size:(j+1)*size] for j in range(3)] if len(data) == size*3 else []


def _measure(rgb):
    center = dict.fromkeys(_GROUPS, 0)
    full = dict.fromkeys(_GROUPS, 0)
    for j in range(0, len(rgb), 3):
        r, g, b = rgb[j:j+3]
        if max(r,g,b) < 72 or max(r,g,b)-min(r,g,b) < 22:
            continue
        hue, sat, _ = colorsys.rgb_to_hsv(r/255, g/255, b/255)
        if sat < .18:
            continue
        h = hue*360
        if h < 64 or h >= 344:
            family = '暖色'
        elif 172 <= h <= 252:
            family = '蓝色系'
        elif 88 <= h <= 148:
            family = '绿色系'
        else:
            continue
        full[family] += 1
        y,x = divmod(j//3, _SIDE)
        if _SIDE//4 <= x < _SIDE*3//4 and _SIDE//4 <= y < _SIDE*3//4:
            center[family] += 1
    return dict(center={k:v/(_SIDE//2)**2 for k,v in center.items()},
                full={k:v/_SIDE**2 for k,v in full.items()})


def _confirmed(values, want, got):
    a, b = _GROUP[want], _GROUP[got]
    mid, frame = values['center'], values['full']
    return (mid[b] >= .16 and mid[a] < .04 and mid[b] >= .65*sum(mid.values())
            and frame[b] >= .08 and frame[b] >= 3*frame[a])


def audit_palette(prompt, plan, clips):
    """Return soft review messages. Missing pixels or ambiguous evidence are silent."""
    issues = []
    for i, shot, c, subject, want, got in _candidates(prompt, plan, clips):
        samples = _samples(c, shot)
        if len(samples) == 3 and all(_confirmed(_measure(sample), want, got) for sample in samples):
            issues.append(f'[颜色复核]第{i}镜原句要求{want}{subject}，场记提到{got}，'
                          f'所选原片三个时点的画面中心均偏{_GROUP[got]}，请复看主体颜色。')
    return issues

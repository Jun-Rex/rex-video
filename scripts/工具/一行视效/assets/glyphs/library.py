"""离线查找 Lucide 描边图标。绘制及许可约定见 README.md。"""
from collections import defaultdict
import json
from pathlib import Path
import re
import unicodedata

ROOT = Path(__file__).resolve().parent
_PATHS = json.loads((ROOT / "paths.json").read_text(encoding="utf-8"))
_TAGS = defaultdict(list)
_ALIASES = defaultdict(list)
for _name, _terms in json.loads((ROOT / "tags.json").read_text(encoding="utf-8")).items():
    for _term in _terms:
        if len(_term) >= 3:
            _TAGS[_term.replace(" ", "-")].append(_name)
for _line in (ROOT / "lexicon.txt").read_text(encoding="utf-8").splitlines():
    if _line and not _line.startswith("#"):
        _words, _ids = _line.split("|")
        for _id in _ids.split():
            if _id not in _PATHS:
                raise ValueError(f"无效图标 {_id}，请检查 lexicon.txt")
        for _word in _words.split():
            _ALIASES[_word.lower()].extend(_ids.split())

_CJK = re.compile(r"[\u3400-\u9fff]+")
_LATIN = re.compile(r"[a-z0-9]+")
_PARTS = re.compile(r"[\u3400-\u9fff]+|[a-z0-9]+(?:[ _-]+[a-z0-9]+)*")
_MAX_CJK = max(len(word) for word in _ALIASES if _CJK.fullmatch(word))
_MAX_WORDS = max(key.count("-") for key in _PATHS) + 1
# 只跳过明确要求排除的短分句。复杂的否定、因果仍由上游导演拆成实体。
_EXCLUDE = re.compile(r"(?:不要|禁止|无需|不用|不能)(?:出现|显示|使用|添加|画出|包含|放入|有)[^，,。.;；！!？?、\n]*")
_STOP = set("the and for with from into are your out you now that through how about make this one our have new using show use create can off".split())


def _han(span):
    """优先覆盖更多字，再选更少、更完整的词。例：读取/数据库。"""
    n = len(span)
    score = [(0, 0)] * (n + 1)
    hits = [None] * n
    for i in reversed(range(n)):
        score[i] = score[i + 1]
        for j in range(i + 1, min(i + _MAX_CJK, n) + 1):
            word = span[i:j]
            if word not in _ALIASES:
                continue
            # “手机”中的“手”和“风格”中的“风”都不宜单独取图。
            if j == i + 1 and n > 1:
                if word not in "猫狗鱼鸭鸟兔树云雨雪风箭船车伞灯" or not (
                    (i == 0 and span[j] in "在把被向从里中上与和的了正会又飞游落吹动")
                    or (i and span[i-1] in "只条棵支辆艘朵把盏的")
                    or (j == n and span[i-1] in "着见有下")
                ):
                    continue
            value = (score[j][0] + len(word), score[j][1] - 1)
            if value > score[i]:
                score[i], hits[i] = value, word
    i = 0
    while i < n:
        if hits[i]:
            yield _ALIASES[hits[i]], []
            i += len(hits[i])
        else:
            i += 1


def _groups(text):
    for span in _PARTS.findall(text):
        if _CJK.fullmatch(span):
            yield from _han(span)
        else:
            tokens = _LATIN.findall(span)
            i = 0
            while i < len(tokens):
                for end in range(min(i + _MAX_WORDS, len(tokens)), i, -1):
                    key = "-".join(tokens[i:end])
                    if (key in _STOP or len(key) < 2) and key != text:
                        continue
                    direct = [key] if key in _PATHS else []
                    related = _ALIASES.get(key, [])
                    tags = [] if direct or related or key in _STOP else _TAGS.get(key, [])
                    if direct or related or tags:
                        yield direct + related, tags
                        i = end
                        break
                else:
                    i += 1


def search(text, limit=24):
    """返回按提及顺序、每个实体首选优先的候选 id。未命中时不补随机图。"""
    if not text or limit <= 0:
        return []
    text = _EXCLUDE.sub(" ", unicodedata.normalize("NFKC", text))
    text = re.sub(r"(?<=[a-z])(?=[A-Z])", "-", text).lower().strip()
    primary, secondary, tags = [], [], []
    for choices, matches in _groups(text):
        primary.extend(choices[:1])
        secondary.extend(choices[1:])
        tags.extend(matches)
    return list(dict.fromkeys(primary + secondary + tags))[:limit]


def paths(names):
    """返回可 JSON 序列化的 {id: svg_d}；未知 id 略过。"""
    if isinstance(names, str):
        names = [names]
    return {name: _PATHS[name] for name in names if name in _PATHS}

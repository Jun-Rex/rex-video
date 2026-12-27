"""Rex Video 全片版式。仅用标准库，以便本地导演用 runpy 单独载入。"""
import re

NAMES = {
    "magazine": "时装杂志",
    "negative": "胶片底片",
    "hud": "太空取景器",
    "collage": "街头拼贴",
    "documentary": "极简纪录片",
    "rec": "数码相机 REC",
}

_PATTERNS = {
    "magazine": r"(?:时尚|时装|大字|大刊|复古)?杂志(?:大字|封面|内页)?|时尚大刊|\bmagazine\b",
    "negative": r"(?:胶片)?底片|胶(?:卷|片)(?:齿孔|片孔|边框|相框)|\b(?:negative|filmstrip)\b",
    "hud": r"(?:太空|航天|科幻|星际|飞船)?(?:\s*HUD|取景器)|轨道舷窗|\bspace HUD\b",
    "collage": r"(?:街头|撕纸|剪纸|海报)拼贴|街头撕纸|\bcollage\b",
    "documentary": r"(?:极简|简约|留白)纪录片|纪录片(?:极简|留白)|\bdocumentary\b",
    "rec": r"(?:数码)?相机\s*(?:REC|取景器|录制|录影)?|摄像机(?:录制|取景器)|\bREC\b",
}
_STYLE = r"(?:全片|整片)?(?:版式|外框|画框|图框|边框|装帧|排版|相框|包装|套版|模板|画面风格|画风)"
_STRONG = re.compile(r"杂志(?:大字|封面|内页)|(?:太空|航天|科幻|星际|飞船)\s*(?:HUD|取景器)|"
                     r"胶(?:卷|片)(?:齿孔|片孔|边框|相框)|轨道舷窗|(?:街头|撕纸)拼贴|(?:数码)?相机\s*(?:REC|取景器)", re.I)


def match(text):
    """版式词优先，题材名、普通胶片调色和否定表达不自动套版。"""
    text = re.sub(r"《[^》]*》|(?:片名|署名|标题)\s*(?:是|为|写|叫|用)?\s*[「“\"][^」”\"]*[」”\"]", "", text or "")
    for phrase in reversed(re.split(r"[，。；、,.!！;\n]|(?:改用|换成|改成|但是|而是)", text or "")):
        if re.search(r"不要|不用|别用|别加|去掉|取消|不加|不带|\b(?:no|without)\b", phrase, re.I):
            continue
        hits = []
        for key, pattern in _PATTERNS.items():
            for m in re.finditer(pattern, phrase, re.I):
                before, after = phrase[:m.start()], phrase[m.end():]
                if (_STRONG.fullmatch(m[0]) or re.match(r"\s*(?:"+_STYLE+r"|风格|风|式)", after)
                        or re.search(_STYLE+r"\s*(?:用|为|选|换|采用|选择|做成|设为)?\s*$", before)
                        or re.search(r"\b(?:layout|frame)\b", after, re.I)
                        or (m[0] in NAMES.values() and not after.strip() and
                            (not before.strip() or re.search(r"(?:套上?|套用|加上?|带|选|用|采用)\s*$", before)))):
                    hits.append((m.end(), m.end()-m.start(), key))
        if hits:
            return max(hits)[2]
    return None

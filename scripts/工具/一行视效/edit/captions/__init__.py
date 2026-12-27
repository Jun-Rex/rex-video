"""Caption style selection for Rex Video. Keep this file usable by the isolated CLI without Pillow."""
import os
import re

NAMES = {
    "default": "原版双语",
    "news": "新闻下三分之一",
    "punch": "醒目口播",
    "cinema": "简洁电影字幕",
}

# Ordinary subject words like 新闻、口播、电影 should not change the subtitle design.
_REQUESTS = {
    "news": r"新闻下三分之一|下三分之一(?:字幕|新闻条)|新闻(?:式|风|风格)?(?:双语)?字幕|新闻条(?:字幕)?|字幕(?:用|换成|改成)?新闻(?:风格|风|条)|\blower[ -]thirds?\b",
    "punch": r"醒目(?:口播|大字)?字幕|醒目口播|口播大字|大字口播|黄字黑边|粗描边字幕|字幕(?:用|换成|改成)?醒目大字|\bpunch(?:y)? captions?\b",
    "cinema": r"(?:简洁)?电影(?:感|式|风格|风)?(?:双语)?字幕|影院字幕|字幕(?:用|换成|改成)?电影(?:感|风格|风)|\bcinema(?:tic)? (?:subtitles?|captions?)\b",
    "default": r"(?:默认|原版)(?:双语)?字幕|原版双语|\bdefault captions?\b",
}


def match(text):
    """Return a key only for an explicit style request."""
    for phrase in reversed(re.split(r"[，。；、,.!！;\n]", text)):
        if re.search(r"不要|不用|别用|去掉|取消|不加|不带|\b(?:no|without)\b", phrase, re.I):
            continue
        for key, pattern in _REQUESTS.items():
            if re.search(pattern, phrase, re.I):
                return key
    return None


def selected():
    key = os.environ.get("KA_CAPTION", "default")
    if key not in NAMES:
        raise ValueError(f"KA_CAPTION={key!r}，仅支持 {', '.join(NAMES)}")
    return key

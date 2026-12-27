"""Rex Video 长素材清单分批、按源 ID 合并、导演候选摘要。纯标准库。"""
from collections import Counter
from copy import deepcopy
from math import log
import re
import unicodedata


def _index(clips):
    by_id = {}
    for clip in clips:
        ident = clip.get("id")
        if not isinstance(ident, str) or not ident.strip() or ident in by_id:
            raise ValueError("每条原片需要唯一的非空字符串 id")
        by_id[ident] = clip
    return by_id


def _limit(limit):
    if type(limit) is not int or not 1 <= limit <= 12:
        raise ValueError("每批或初排上限取 1 至 12 的整数")


def batches(clips, limit=12):
    """分组前检查全池唯一性，允许调用方独立修改每批的工作副本。"""
    _limit(limit)
    _index(clips)
    return [deepcopy(clips[i:i + limit]) for i in range(0, len(clips), limit)]


def _placeholder(clip):
    return clip.get("title", "").strip() in ("", clip["id"], "素材 " + clip["id"])


def merge(clips, described_batches):
    """同一批的字母必须先通过分镜表解析为源 ID。绝不按位置回填结果。"""
    original = _index(clips)
    seen = {}
    for batch_number, batch in enumerate(described_batches, 1):
        rows = batch["clips"] if isinstance(batch, dict) else batch
        for row_number, row in enumerate(rows, 1):
            ident = row.get("id")
            if ident not in original or ident in seen:
                raise ValueError(f"场记 ID 未知或重复，见第 {batch_number} 批第 {row_number} 项")
            description = row.get("description", row.get("title"))
            if not isinstance(description, str) or not description.strip():
                raise ValueError(f"空场记，见第 {batch_number} 批第 {row_number} 项")
            seen[ident] = description, dict(batch=batch_number, row=row_number)
    if len(seen) != len(original):
        raise ValueError(f"缺少 {len(original) - len(seen)} 条场记")

    merged = deepcopy(clips)
    for clip in merged:
        description, source = seen[clip["id"]]
        if "description" in clip and clip["description"] != description:
            clip.setdefault("description_history", []).append(
                dict(text=clip["description"], source=clip.get("description_source")))
        if _placeholder(clip) or (clip.get("description_source") and clip.get("title") == clip.get("description")):
            clip["title"] = description
        clip.update(description=description, description_source=source)
    return merged


# 中文按字和连续字串匹配，英文、数字按完整词匹配，不设题材词表。
_TOKEN = re.compile(r"[\u3400-\u9fff]+|[^\W_\u3400-\u9fff]+")
_NEGATIVE = re.compile(r"(?:不要|不选|别用|去掉|排除|剔除|删去|避免|不出现)[^，。；,;！!？?\n]*")


def _terms(text):
    terms = set()
    for word in _TOKEN.findall(unicodedata.normalize("NFKC", text).casefold()):
        if "\u3400" <= word[0] <= "\u9fff":
            for n in (1, 2, 3):
                terms.update(word[i:i + n] for i in range(len(word) - n + 1))
        else:
            terms.add(word)
    return terms


def _labels(clip):
    # Signals carry timing, not semantic evidence.
    if clip.get("event_source") in ("signals", "sampled_frames"):
        return []
    return [e for e in clip.get("events", []) if e.get("label")]


def _text(clip):
    title = "" if _placeholder(clip) else clip["title"]
    return " ".join([title, clip.get("description", ""), *(e["label"] for e in _labels(clip))])


def _excerpt(text, weights, size=64):
    text = " ".join(text.split())
    if re.search(r"[/\\]|\S+@\S+|www\.|\.(mp4|mov|srt)\b", text, re.I):
        return "文字已隐藏"
    if len(text) <= size:
        return text
    # Keep a relevant passage even when the match is near the end.
    normal = unicodedata.normalize("NFKC", text).casefold()
    best = next((normal.find(t) for t in weights if t in normal), 0)
    start = min(len(text) - size, max(0, best - size // 3))
    return ("…" if start else "") + text[start:start + size] + ("…" if start + size < len(text) else "")


def _brief(clip, index, weights):
    row = {k: clip[k] for k in ("id", "duration", "width", "height", "burned_in", "event_source")
           if k in clip}
    row["source_index"] = index
    title = clip.get("title", "")
    row["title"] = _excerpt(title, weights)
    description = clip.get("description", "")
    if description:
        row["description_source"] = "sampled_frames"
        if description != title:
            row["description"] = _excerpt(description, weights)
    events = _labels(clip)
    def relevance(e):
        words = _terms(e["label"])
        return sum(w for term, w in weights.items() if term in words)
    selected = sorted(events, key=relevance, reverse=True)[:2]
    row["events"] = [dict(start=e["start"], end=e["end"], label=_excerpt(e["label"], weights, 36))
                     for e in sorted(selected, key=lambda e: e["start"])]
    return row


def shortlist(prompt, clips, limit=12):
    """给导演的无路径候选摘要，不回写原素材，不决定剪辑顺序。"""
    _limit(limit)
    _index(clips)
    wanted = _terms(_NEGATIVE.sub(" ", prompt))
    avoided = _terms(" ".join(_NEGATIVE.findall(prompt))) - wanted
    texts = [_text(c).strip() for c in clips]
    matches = [_terms(text) & (wanted | avoided) for text in texts]
    freq = Counter(term for doc in matches for term in doc)
    weights = {term: (1 + log((len(clips) + 1) / (n + 1))) *
               (.08 if len(term) == 1 else 1.4 if len(term) > 2 else 1.)
               for term, n in freq.items()}
    terms = sorted(wanted & weights.keys(), key=lambda t: (-weights[t], t))
    negative = sorted(t for t in avoided & weights.keys() if len(t) > 1)
    # A title-only sidecar leaves event_source at signals. Its authored title
    # still outranks an identical machine observation from another source.
    curated = [c.get("event_source") in ("metadata", "srt") or (
        c.get("event_source") != "sampled_frames" and not _placeholder(c)
        and c.get("title") != c.get("description")) for c in clips]
    covered = set()
    used_texts = set()
    weighted_terms = {t: weights[t] for t in terms}

    def rank(i):
        doc = matches[i]
        manual = curated[i]
        # Give each distinct subject a chance before filling with repeated windows.
        score = sum(weights[t] * (.15 if t in covered else 1.) for t in terms if t in doc)
        penalty = sum(weights[t] for t in negative if t in doc)
        value = score * (1.25 if manual else 1.) - penalty
        fresh = any(len(t) > 1 and t in doc and t not in covered for t in terms)
        unique = not texts[i] or texts[i] not in used_texts
        return value >= 0, fresh, unique, value, manual, -i

    remaining = list(range(len(clips)))
    result = []
    while remaining and len(result) < limit:
        index = max(remaining, key=rank)
        result.append(_brief(clips[index], index, weighted_terms))
        used_texts.add(texts[index])
        remaining.remove(index)
        covered.update(matches[index])
    return result

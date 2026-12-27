"""Optional bilingual lookup of original shot ideas. Never mutates a render plan."""
from copy import deepcopy
import json
from pathlib import Path
import re
import unicodedata


LIBRARY = Path(__file__).resolve().parents[2] / 'references/directions/library.json'
GUIDES = json.loads(LIBRARY.read_text(encoding='utf-8'))


def catalog():
    return [dict(id=key, name=guide['name']) for key, guide in GUIDES.items()]


def detail(id):
    """Resolve a catalog ID, never a filename from the prompt."""
    if id not in GUIDES:
        return {}
    return dict(id=id, **deepcopy(GUIDES[id]))


def _normalize(text):
    text = unicodedata.normalize('NFKC', text).casefold()
    return re.sub(r'[\s_‐‑–—-]+', ' ', text).strip()


def _matches(term, text):
    # English abbreviations like UI should not match the middle of "build".
    if term.isascii():
        return bool(re.search(r'(?<![a-z0-9])' + re.escape(term) + r'(?![a-z0-9])', text))
    return term in text


def suggest(prompt, limit=2):
    """Return up to limit related briefs, or [] if no topic was named."""
    if not isinstance(prompt, str) or not prompt.strip() or type(limit) is not int or limit <= 0:
        return []
    text = _normalize(prompt)
    matches = []
    for key, guide in GUIDES.items():
        terms = {_normalize(term) for term in [key, *guide['keywords']]}
        found = [term for term in terms if _matches(term, text)]
        # A phrase and its shorter aliases count as one signal. Repetition adds no votes.
        hits = [t for t in found if not any(t != longer and t in longer for longer in found)]
        if hits:
            matches.append((key, len(hits), max(map(len, hits))))
    matches.sort(key=lambda item: (-item[1], -item[2]))
    result = []
    for key, _, _ in matches[:limit]:
        guide = GUIDES[key]
        ideas = [a['name'] + ' · ' + a['composition'] + a['camera'] for a in guide['approaches']]
        result.append(dict(id=key, name=guide['name'], goal=guide['goal'], ideas=ideas,
                           verify=guide['verify']))
    return result

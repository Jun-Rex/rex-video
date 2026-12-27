"""Project Rex Video and Whisper word timestamps onto the integer output clock."""
from difflib import SequenceMatcher
from fractions import Fraction
import hashlib
import json
from pathlib import Path
import re
import runpy
import shutil
import subprocess
import unicodedata

ROOT = Path(__file__).resolve().parents[2]
TRACK = runpy.run_path(str(ROOT / "edit/captiontrack/__init__.py"))
SPEECH = TRACK["SPEECH"]


def validate_edit(edit):
    # Some early Rex Video result folders used 0,1,... for clip IDs. Only normalize
    # the in-memory copy, and reject collisions with present string IDs.
    ids = {shot["id"] for shot in edit["timeline"]}
    if len({str(k) for k in ids}) != len(ids):
        raise ValueError("工程中数字和文字素材 ID 重名")
    for shot in edit["timeline"]:
        if type(shot["id"]) is int:
            shot["id"] = str(shot["id"])
    SPEECH["timeline_map"](edit)


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def load_transcripts(specs, timeline, source_file=None):
    ids = {r["id"] for r in timeline}
    documents, evidence = {}, {}
    paths, hashes = {}, {}
    if specs and source_file and source_file.is_file():
        paths = {str(c["id"]):source_file.parent/c["path"] for c in read(source_file)["clips"]}
    for spec in specs:
        explicit, _, path = spec.partition("=") if not Path(spec).is_file() else ("", "", spec)
        path = Path(path or spec)
        doc = read(path)
        meta = path.with_name("meta.json")
        metadata = read(meta) if path.name == "transcript.json" and meta.is_file() else {}
        sha = doc.get("source_sha256") or metadata.get("source_sha256")
        key = explicit or doc.get("id", "v" + sha[:16] if sha else None)
        if type(key) is int:
            key = str(key)
        binding = "explicit" if explicit else "automatic"
        if key is None and len(ids) == 1:
            key = next(iter(ids))
            binding = "single"
        # talkcuts uses the stable alias "voice" instead of the catalogue's v+hash.
        # Only auto-bind a named transcript to an unrelated alias by full source hash.
        if sha and (key not in ids or not re.fullmatch(r"v[0-9a-f]{16}", key)):
            candidates = ids if key not in ids and not explicit else {key}
            matches = []
            for alias in candidates:
                if alias in paths and paths[alias].is_file():
                    if alias not in hashes:
                        hashes[alias] = digest(paths[alias])
                    if hashes[alias] == sha:
                        matches.append(alias)
            if len(matches)==1:
                key, binding = matches[0], "verified-source-sha256"
            elif key in paths or key not in ids:
                raise ValueError("转写与镜头原片 SHA-256 不匹配或原片无法核对，请核查 sources.json")
        if key not in ids or key in documents:
            raise ValueError(f"转写对应素材缺失或重复，检查 --transcript 素材ID=路径 ({key})")
        if sha and re.fullmatch(r"v[0-9a-f]{16}", key) and key != "v" + sha[:16]:
            raise ValueError(f"{key} 与转写源 SHA-256 不匹配")
        documents[key] = doc
        evidence[key] = dict(sha256=digest(path), source_sha256=sha, model=metadata.get("model"),
                             revision=metadata.get("revision"), reviewed=metadata.get("reviewed", False),
                             binding=binding)
    return documents, evidence


def raw_segments(doc):
    segments = doc.get("segs") or doc.get("segments") or [doc]
    previous = 0
    for index, segment in enumerate(segments):
        words = segment.get("w") or segment.get("words")
        if not words:
            raise ValueError("转写缺少词级时刻，请使用含词时刻的 transcript.json 或不用 --transcript")
        for i, raw in enumerate(words):
            if isinstance(raw, dict):
                a, b, text = raw["start"], raw["end"], raw.get("word", raw.get("text"))
            else:
                a, b, text = raw[:3]
            a, b = SPEECH["seconds"](a), SPEECH["seconds"](b)
            if not isinstance(text, str) or not text.strip() or b < a or a < previous:
                raise ValueError(f"词级时刻乱序、重叠或内容为空，句 {index+1} 词 {i+1}")
            previous = b
            yield index, a, b, text


def windows(edit):
    timeline = edit["timeline"]
    burned = [bool(s.get("burned_in")) for s in timeline]
    return [(i, *TRACK["_window"](i, timeline, burned)) for i in range(len(timeline)) if not burned[i]]


def project(edit, docs, warnings):
    """Clip source seconds first, then anchor to the exact allocated frame bounds and fade handoff."""
    fps, timeline = edit["fps"], edit["timeline"]
    by_id = {k: list(raw_segments(v)) for k, v in docs.items()}
    output = {}
    for i, left, right in windows(edit):
        shot = timeline[i]
        key = shot["id"]
        if key not in by_id:
            continue
        start, end = [Fraction(str(shot[k])) for k in ("start", "end")]
        speed = Fraction(str(shot.get("speed",1)))

        def frame(t):
            if t == end:
                return shot["to_frame"]
            return shot["from_frame"] + round((t-start)*fps/speed)

        projected, pending = [], ""
        for idx, a, b, text in by_id[key]:
            x, y = Fraction(str(a)), Fraction(str(b))
            if x >= end or y < start or (y == start and x != y):
                continue
            if x < start and i and timeline[i-1]["id"] == key and timeline[i-1]["end"] == shot["start"]:
                # Same source continued over a split. Do not repeat the straddling word.
                if output.get(i-1) and output[i-1][-1].get("source") == [a, b]:
                    warnings.append(f"{key} 连续切点跨词，保留前半段显示，须听审")
                    continue
            u, v = frame(max(start, x)), frame(min(end, y))
            lo, hi = max(left, u), min(right, v)
            if v < left or u >= right or (v == left and u < v):
                warnings.append(f"{key} 镜头 {i+1} 部分词落在叠化让位区，须听审")
                continue
            if lo >= hi:
                if projected and projected[-1]["to_frame"] == lo:
                    projected[-1]["text"] += text
                    projected[-1]["joined"] = True
                else:
                    pending += text
                warnings.append(f"{key} 镜头 {i+1} 同帧短词合并显示")
                continue
            if x < start or y > end or (lo, hi) != (u, v):
                warnings.append(f"{key} 镜头 {i+1} 有跨剪口词，须听审")
            item = dict(from_frame=lo, to_frame=hi, text=pending+text, segment=idx, source=[a,b],
                        timing="fixture" if docs[key].get("fixture") else "transcript")
            if pending:
                item["joined"] = True
                pending = ""
            projected.append(item)
        if pending:
            if not projected:
                raise ValueError(f"{key} 所有词不足一帧")
            projected[-1]["text"] += pending
            projected[-1]["joined"] = True
        output[i] = projected
    return output


def units(s):
    return sum(2 if unicodedata.east_asian_width(c) in ("W","F") else 1 for c in s)


def pages(words, limit, fps, *, by_segment=True):
    """Keep Whisper words intact. Split by long pauses, punctuation and visible width."""
    line = []
    for word in words:
        text = "".join(w["text"] for w in line)
        if line and ((by_segment and line[-1].get("segment") != word.get("segment"))
                     or word["from_frame"]-line[-1]["to_frame"] >= .42*fps
                     or units(text+word["text"]) > limit
                     or (units(text) >= 10 and re.search(r"[,，。！!？?；;:：]\s*$", text))):
            yield line
            line = []
        line.append(word)
    if line:
        yield line


def segment_batch(rows):
    """Use local ICU word segmentation. Regex fallback preserves the line without Node."""
    if shutil.which("node"):
        js = """const s=new Intl.Segmenter('zh',{granularity:'word'});
        const rows=JSON.parse(require('fs').readFileSync(0,'utf8'));
        process.stdout.write(JSON.stringify(rows.map(t=>Array.from(s.segment(t),x=>x.segment))))"""
        pieces = json.loads(subprocess.check_output(["node", "-e", js], input=json.dumps(rows).encode()))
    else:
        pieces = [re.findall(r"[A-Za-z0-9]+(?:[.'-][A-Za-z0-9]+)*|\s+|.", row) for row in rows]
    result = []
    for tokens in pieces:
        combined, prefix = [], ""
        for token in tokens:
            if token.isspace() or token in "（(「“《【":
                prefix += token
            elif not any(c.isalnum() for c in token) and combined:
                combined[-1] += prefix + token
                prefix = ""
            else:
                combined.append(prefix+token)
                prefix = ""
        if prefix and combined:
            combined[-1] += prefix
        result.append(combined)
    return result


def estimate(tokens, start, end):
    """An explicit typographic estimate, never a speech alignment."""
    if not tokens:
        return []
    if start >= end:
        raise ValueError("估时区间不足一帧")
    weights = [max(1, sum(1 for c in token if c.isalnum())) for token in tokens]
    total, acc, current = sum(weights), 0, start
    out, pending = [], ""
    for token, weight in zip(tokens, weights):
        pending += token
        acc += weight
        stop = start + round((end-start)*acc/total)
        if stop > current:
            out.append(dict(text=pending, from_frame=current, to_frame=stop, timing="estimated"))
            current, pending = stop, ""
    if pending:
        out[-1]["text"] += pending
    return out


def exact_matches(tokens, anchors):
    """Permit ICU/Whisper to disagree on token boundaries but never slice an observed word."""
    norm = SPEECH["norm"]

    def keymap(parts):
        text, bounds = "", {0:0}
        for i, part in enumerate(parts):
            text += norm(part)
            bounds[len(text)] = i+1
        return text, bounds

    script, left = keymap(tokens)
    heard, right = keymap(w["text"] for w in anchors)
    for x,y,size in SequenceMatcher(None, script, heard, autojunk=False).get_matching_blocks():
        edges = [(left[x+j],right[y+j]) for j in range(size+1) if x+j in left and y+j in right]
        for (i,k),(j,l) in zip(edges,edges[1:]):
            run = anchors[k:l]
            # Avoid claiming a single uninterrupted highlight across a silent gap.
            if any(a["to_frame"]!=b["from_frame"] for a,b in zip(run,run[1:])):
                continue
            word = dict(run[0],text="".join(tokens[i:j]),to_frame=run[-1]["to_frame"])
            if len(run)>1:
                word["source_tokens"] = [w["source"] for w in run]
                word["source"] = [run[0]["source"][0],run[-1]["source"][1]]
            yield i,j,word


def align(tokens, anchors, lo, hi):
    """Preserve approved captions, filling only unmatched portions by typographic estimate."""
    result, start, cursor = [], lo, 0
    for i, j, word in exact_matches(tokens, anchors):
        a, b = word["from_frame"], word["to_frame"]
        if a < start or b > hi or (i > cursor and a == start) or (b == hi and j < len(tokens)):
            continue
        result.extend(estimate(tokens[cursor:i], start, a))
        result.append(word)
        start, cursor = b, j
    return result + estimate(tokens[cursor:], start, hi)


def existing(folder, edit):
    p = folder / "captions.json"
    if p.exists() and (cues := read(p).get("cues")):
        return cues, "captions.json"
    path = folder / "film.srt"
    if path.exists() and (text := path.read_text(encoding="utf-8-sig").strip()):
        fps = edit["fps"]
        return [dict(text=t, from_frame=round(a*fps), to_frame=round(b*fps))
                for a,b,t in SPEECH["srt"](text)["segments"]], "film.srt"
    return [], None


def compile_pages(edit, cues, docs, keep_script, warnings):
    fps = edit["fps"]
    mapped = project(edit, docs, warnings)
    result, keep = [], []
    limit = 26 if edit["width"] < edit["height"] else 38
    visible = windows(edit)
    for cue in cues:
        a, b = cue["from_frame"], cue["to_frame"]
        if not 0 <= a < b <= edit["frames"]:
            raise ValueError("输入字幕超出成片的整数帧范围")
        pieces = []
        for i, left, right in visible:
            if right <= a or b <= left or (i in mapped and not keep_script):
                continue
            if "shot" in cue and not cue["shot"] <= i <= cue.get("last_shot",cue["shot"]):
                continue
            u, v = max(a,left), min(b,right)
            # A film SRT is already on the output clock. Do not restart the same
            # sentence at every underlying cut, unless a burned-in interval separates it.
            if pieces and pieces[-1]["to_frame"] == u:
                pieces[-1].update(last_shot=i,to_frame=v)
            else:
                pieces.append(dict(text=cue["text"].strip(), en=cue.get("en",""), shot=i, from_frame=u, to_frame=v))
        if sum(r["to_frame"]-r["from_frame"] for r in pieces) != b-a and pieces:
            warnings.append("原句跨越剪口或避让区，按可见区裁时并保留整句，须复核")
        keep.extend(pieces)
    if keep:
        tokens = segment_batch([row["text"] for row in keep])
        for row, pieces in zip(keep, tokens):
            a, b = row["from_frame"], row["to_frame"]
            candidates = [w for i in range(row["shot"],row.get("last_shot",row["shot"])+1)
                          for w in mapped.get(i,[]) if a <= w["from_frame"] < b]
            row["words"] = align(pieces, candidates, a, b)
            if row["en"] or units(row["text"]) <= 38:
                result.append(row)
            else:
                for group in pages(row["words"],limit,fps,by_segment=False):
                    result.append(dict(row, text="".join(w["text"] for w in group), words=group,
                                       from_frame=group[0]["from_frame"],to_frame=group[-1]["to_frame"]))
    if not keep_script:
        for i, entries in mapped.items():
            for group in pages(entries, limit, fps):
                group[0]["text"] = group[0]["text"].lstrip()
                group[-1]["text"] = group[-1]["text"].rstrip()
                text = "".join(w["text"] for w in group)
                en = next((c.get("en","") for c in cues if c.get("shot") == i and c["text"] == text), "")
                result.append(dict(shot=i, text=text, en=en, from_frame=group[0]["from_frame"],
                                   to_frame=group[-1]["to_frame"], words=group))
    result.sort(key=lambda c:c["from_frame"])
    if docs and not keep_script and not any(w["timing"] != "estimated" for c in result for w in c["words"]):
        raise ValueError("所选区间内无可显示的转写词，请核对素材和时码")
    return result


def validate(rows, edit):
    if not rows:
        raise ValueError("没有可显示字幕，请提供 transcript.json 或有字幕的 Rex Video 工程")
    last = 0
    visible = windows(edit)
    for cue in rows:
        a,b = cue["from_frame"],cue["to_frame"]
        first = cue["shot"]
        final = cue.get("last_shot",first)
        if type(a)!=int or type(b)!=int:
            raise ValueError("整句时间必须用整数帧")
        coverage = sum(max(0,min(b,v)-max(a,u)) for i,u,v in visible if first<=i<=final)
        if coverage!=b-a:
            raise ValueError("字幕侵入硬字幕区或超出镜头范围")
        if not last <= a < b <= edit["frames"] or not cue["words"]:
            raise ValueError("字幕条目重叠、越界或缺词")
        track = "".join(w["text"] for w in cue["words"])
        if not track.strip() or track != cue["text"]:
            raise ValueError("逐词拼接与句子不一致")
        previous = a
        for w in cue["words"]:
            x,y = w["from_frame"],w["to_frame"]
            if type(x)!=int or type(y)!=int or not previous <= x < y <= b:
                raise ValueError("词时间必须是递增且位于句子内的整数帧")
            if w["timing"] not in {"fixture","estimated","transcript","manual"}:
                raise ValueError("词来源须为 transcript、estimated、fixture 或 manual")
            previous=y
        last=b

"""Rebuild only from the pinned Lucide source archive. No fetching or execution."""
from argparse import ArgumentParser
import hashlib
import json
from pathlib import Path
import re
import tarfile
import xml.etree.ElementTree as ET

VERSION = "1.96.0"
SHA = "92e9f3192b35c5ef10375626234e68bf29afde52"
ARCHIVE_SHA256 = "42c47e256073e8c5d2ee2833715f8bcce6e8a092840aabef6e14e8438dbc97df"
EXCLUDE = set("""
airplay app-window-mac app-window-mac-minus app-window-mac-plus app-window-mac-x
bitcoin bluetooth bluetooth-off bluetooth-searching bluetooth-connected calendar-rss
cast command copyleft creative-commons cross dock nfc option rss smartphone-nfc usb
""".split())
NUMBER = r"[-+]?(?:\d*\.\d+|\d+)"
FIRST = re.compile(rf"m({NUMBER})[, ]*({NUMBER})[, ]*")
ROOT = Path(__file__).resolve().parent


def path_of(node):
    """Turn each independently positioned element into an absolute-start subpath."""
    kind = node.tag.rsplit("}", 1)[-1]
    a = node.attrib
    if kind == "path":
        d = a["d"]
        if d.startswith("M"):
            return d
        first = FIRST.match(d)
        x, y = first.groups()
        rest = d[first.end():]
        # Following pairs in 'm x y dx dy' are implicit *relative* lines.
        return f"M{x} {y}" + ("l" if rest and not rest[0].isalpha() else "") + rest
    if kind == "line":
        return "M{x1} {y1}L{x2} {y2}".format(**a)
    if kind == "polyline":
        return "M" + a["points"].replace(",", " ")
    if kind in ("circle", "ellipse"):
        x, y = float(a["cx"]), float(a["cy"])
        rx, ry = (float(a.get("r", a.get(key))) for key in ("rx", "ry"))
        arc = f"A{rx:g} {ry:g} 0 1 1 "
        d = f"M{x-rx:g} {y:g}{arc}{x+rx:g} {y:g}{arc}{x-rx:g} {y:g}Z"
        if "fill" in a:
            # At the default 2px stroke these small circles are already solid.
            # Close their centre on thinner strokes with a round-cap point.
            assert a["fill"] == "currentColor" and rx == ry <= 1
            d += f"M{x:g} {y:g}h0"
        return d
    if kind == "rect":
        x, y, w, h = (float(a[k]) for k in ("x", "y", "width", "height"))
        rx = min(w / 2, float(a.get("rx", a.get("ry", 0))))
        ry = min(h / 2, float(a.get("ry", a.get("rx", 0))))
        arc = f"A{rx:g} {ry:g} 0 0 1 "
        return (f"M{x+rx:g} {y:g}H{x+w-rx:g}{arc}{x+w:g} {y+ry:g}"
                f"V{y+h-ry:g}{arc}{x+w-rx:g} {y+h:g}H{x+rx:g}"
                f"{arc}{x:g} {y+h-ry:g}V{y+ry:g}{arc}{x+rx:g} {y:g}Z")
    raise ValueError(kind)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def save(out, name, obj, pretty=False):
    if isinstance(obj, bytes):
        b = obj
    else:
        data = json.dumps(obj, sort_keys=True, ensure_ascii=False, indent=2 if pretty else None,
                          separators=None if pretty else (",", ":"))
        b = (data + "\n").encode()
    assert len(b) < 1_000_000, name
    (out / name).write_bytes(b)
    return {"sha256": digest(b), "bytes": len(b)}


def build(source, out):
    if digest(source.read_bytes()) != ARCHIVE_SHA256:
        raise ValueError("归档 SHA256 与固定版本不符")
    root = f"lucide-{SHA}/"
    files = {}
    with tarfile.open(source, "r:gz") as tar:
        for item in tar:
            name = item.name.removeprefix(root)
            if name == "LICENSE" or re.fullmatch(r"icons/[a-z0-9-]+\.(?:svg|json)", name):
                files[name] = tar.extractfile(item).read()
    names = {Path(p).stem for p in files if p.endswith(".svg")}
    assert len(names) == 2212 and EXCLUDE <= names
    paths, tags, sources, deprecated = {}, {}, {}, []
    for key in sorted(names - EXCLUDE):
        icon = files[f"icons/{key}.svg"]
        meta = files[f"icons/{key}.json"]
        info = json.loads(meta)
        if info.get("deprecated"):
            deprecated.append(key)
            continue
        svg = ET.fromstring(icon)
        assert svg.attrib["viewBox"] == "0 0 24 24" and svg.attrib["fill"] == "none"
        assert all("transform" not in node for node in svg.iter())
        paths[key] = "".join(path_of(node) for node in svg)
        # Only explicit labels. Do not emit Lucide's internal $group and $extends syntax.
        explicit = [v.lower() for v in info["tags"] if not v.startswith("$")]
        if explicit:
            tags[key] = explicit
        sources[key] = [digest(icon), digest(meta)]
    out.mkdir(parents=True, exist_ok=True)
    artifacts = {
        "paths.json": save(out, "paths.json", paths),
        "tags.json": save(out, "tags.json", tags),
        "LICENSE.lucide": save(out, "LICENSE.lucide", files["LICENSE"]),
    }
    save(out, "SOURCES.json", {
        "upstream": "https://github.com/lucide-icons/lucide",
        "release": "https://github.com/lucide-icons/lucide/releases/tag/" + VERSION,
        "published_utc": "2026-12-23T06:05:44Z",
        "commit": SHA,
        "archive": f"https://codeload.github.com/lucide-icons/lucide/tar.gz/{SHA}",
        "archive_sha256": ARCHIVE_SHA256,
        "version": VERSION,
        "asset_license": "Lucide ISC and Feather-derived icons MIT. See LICENSE.lucide.",
        "code": "Local Python conversion, search and Chinese matching terms. No upstream code imported.",
        "changes": "SVG primitives to compound stroked paths. Explicit tags lowercased, internal references omitted.",
        "excluded_by_policy": sorted(EXCLUDE),
        "excluded_deprecated": deprecated,
        "source_count": len(names),
        "included_count": len(paths),
        "outputs": artifacts,
        "hash_order": ["icons/{id}.svg", "icons/{id}.json"],
        "input_sha256_by_id": sources,
    }, pretty=True)
    print(len(paths), artifacts)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--out", type=Path, default=ROOT)
    args = parser.parse_args()
    build(args.archive, args.out)

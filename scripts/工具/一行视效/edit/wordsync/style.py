"""Compose editable ASS. Use the same installed faces and geometry as Rex Video's plate renderer."""
import json
import math
from pathlib import Path
import runpy
import sys

HEADER = """[Script Info]
Title: Rex Video WordSync
; Timing: {timing}
; estimated = 估时, transcript = 转写, fixture = 自制测试, manual = 人工
ScriptType: v4.00+
PlayResX: {width}
PlayResY: {height}
ScaledBorderAndShadow: yes
WrapStyle: 2
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Main,{font},64,&H00FFFFFF,&H00FFFFFF,&H000E0A08,&H65000000,-1,0,0,0,100,100,0,0,1,{outline},{shadow},5,0,0,0,1
Style: Sweep,{font},64,&H00B9FF77,&H00FFFFFF,&H000E0A08,&H65000000,-1,0,0,0,100,100,0,0,1,{outline},{shadow},5,0,0,0,1
Style: English,{en_font},40,&H00FAF1E8,&H00FAF1E8,&H000E0A08,&H65000000,0,0,0,0,100,100,0,0,1,{en_outline},{shadow},5,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def stamp(cs):
    return f"{cs//360000}:{cs//6000%60:02}:{cs//100%60:02}.{cs%100:02}"


def escape(text):
    # libass reads an escaped literal brace, and U+2060 prevents a literal backslash
    # followed by N/n/h from becoming an ASS line break/space.
    return text.replace("\\", "\\\u2060").replace("{",r"\{").replace("}",r"\}").replace("\n"," ")


# Adapted from stable-ts words2segments and to_ass_word_level_segments.
# Copyright (c) 2022 jian. MIT, see LICENSE.stable-ts.
def intervals(cue):
    prev = cue["from_frame"]
    for index, word in enumerate(cue["words"]):
        start, end = word["from_frame"], word["to_frame"]
        if start > prev:
            yield prev, start, None
        yield start, end, index
        prev = end
    if prev < cue["to_frame"]:
        yield prev, cue["to_frame"], None


def karaoke(cue, clock):
    pieces = []
    for start, end, index in intervals(cue):
        duration = clock(end)-clock(start)
        if index is None:
            pieces.append(r"{\k"+str(duration)+"}")
        else:
            text = escape(cue["words"][index]["text"])
            pieces.append(text[:len(text)-len(text.lstrip())] + r"{\kf"+str(duration)+"}"+text.lstrip())
    return "".join(pieces)


def highlight(cue, index):
    parts = []
    for i, w in enumerate(cue["words"]):
        text = escape(w["text"])
        if i == index:
            prefix = text[:len(text)-len(text.lstrip())]
            text = prefix + r"{\1c&H47E6FF&}" + text.lstrip() + r"{\1c&HFFFFFF&}"
        parts.append(text)
    return "".join(parts)


def build(data, style, plates, layout):
    w, h, fps = data["width"], data["height"], data["fps"]
    px = lambda n: max(1, round(n*min(w,h)/1080))
    # Floor each absolute boundary. Rounding a boundary up can defer a tag to
    # the next frame when libass evaluates frame N just before that boundary.
    clock = lambda frame: 100*frame//fps
    outline = px(3.5 if style == "simple" else 5.5)
    events = [HEADER.format(width=w, height=h, timing=json.dumps(data["timing_counts"]),
                            font=plates["font"]("zh",40).getname()[0],
                            en_font=plates["font"]("en",40).getname()[0], outline=outline,
                            shadow=px(2), en_outline=px(3))]
    safe = plates["safe"](w,h)
    pad = px(22)
    max_width = safe[2]-safe[0]-2*pad-4
    layers = []
    for cue in data["cues"]:
        a,b = cue["from_frame"], cue["to_frame"]
        duration = (clock(b)-clock(a))*10
        main = 57 if style=="simple" else (73 if w<h else 65)
        fonts = []
        for lang, text, high, low in (("zh",cue["text"],main,38),("en",cue["en"],36,26)):
            if text:
                face,_ = plates["fit"](text, lang, px(high), px(low), max_width, bisect=True)
                fonts.append((face, math.ceil(face.getlength(text))))
        pw = max(n for _,n in fonts) + 2*pad
        ph = sum(f.size for f,_ in fonts) + 2*pad + (px(16) if cue["en"] else 0)
        preferred = next((l.get("slot") for l in layout if l["from_frame"]<=a and b<=l["to_frame"]),None)
        if preferred not in plates["slots"](w,h,pw,ph):
            preferred = None
        box, regions, slot = plates["place"](w,h,pw,ph,cue,data["regions"],preferred)
        x, y = (box[0]+box[2])//2, box[1]+pad+fonts[0][0].size//2
        layers.append(dict(box=box, slot=slot, protected_regions=regions, from_frame=a, to_frame=b,
                           font_px=[font.size for font,_ in fonts]))

        def add(start,end,name,text,baseline,line):
            font = fonts[line][0]
            # ASS uses nominal line height, PIL uses em size.
            size = sum(font.getmetrics())
            family = font.getname()[0]
            if style=="highlight" or duration<260:
                position = rf"\pos({x},{baseline})"
            else:
                rise = px(13 if style=="karaoke" else 7)
                position = rf"\move({x},{baseline+rise},{x},{baseline},0,{min(160,duration//3)})"
                if style=="simple":
                    position += rf"\fad({min(110,duration//4)},{min(95,duration//4)})"
            tags = rf"{{{position}\fn{family}\fs{size}\blur0.7}}"
            events.append(f"Dialogue: {line},{stamp(clock(start))},{stamp(clock(end))},{name},,0,0,0,,{tags}{text}\n")

        if style=="highlight":
            for u,v,index in intervals(cue):
                add(u,v,"Main",highlight(cue,index),y,0)
        elif style=="karaoke":
            add(a,b,"Sweep",karaoke(cue,clock),y,0)
        else:
            add(a,b,"Main",escape(cue["text"]),y,0)
        if cue["en"]:
            add(a,b,"English",escape(cue["en"]),box[3]-pad-fonts[1][0].size//2,1)
    return "".join(events), layers


if __name__ == "__main__":
    plates = runpy.run_path(str(Path(__file__).resolve().parents[1]/"plates.py"))
    params = json.load(sys.stdin)
    script, layers = build(params["track"], params["style"], plates, params["layout"])
    Path("film.ass").write_text(script, encoding="utf-8")
    Path("layout.json").write_text(json.dumps({"layers":layers},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

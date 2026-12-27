"""Rex Video bilingual subtitle rendering. Timing is compiled exclusively by assemble.py."""
import json
import math
import os
from pathlib import Path
import re
import runpy
import sys
import statistics
from decimal import Decimal
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFont, ImageChops, ImageFilter

ZH, EN = "zh", "en"
# assemble.py invokes this script with -EBP. Do not depend on the working directory.
CAPTIONS = Path(__file__).resolve().with_name("captions")
selected = runpy.run_path(str(CAPTIONS / "__init__.py"))["selected"]
graphics = runpy.run_path(str(CAPTIONS / "render.py"))

def check(test,message):
    if not test:raise ValueError(message)

def basic_text(value):
    return " ".join((value or "").split())

@lru_cache
def font_path(lang):
    custom = os.getenv("KA_FONT_"+lang.upper())
    if custom:
        return custom, int(os.getenv("KA_FONT_"+lang.upper()+"_INDEX","0"))
    if lang in (EN,"narrow"):
        return "HelveticaNeue.ttc",10 if lang==EN else 4
    root = Path("/System/Library/AssetsV2")
    for p in sorted(root.glob("*Font*/*/AssetData/PingFang.ttc")):
        if ImageFont.truetype(str(p),30,index=11).getname()==("PingFang SC","Semibold"):
            return str(p),7 if lang=="mixed" else 11
    return "Hiragino Sans GB.ttc",0 if lang=="mixed" else 2


@lru_cache(maxsize=64)
def font(lang, size):
    path, index = font_path(lang)
    return ImageFont.truetype(path,size,index=index)


@lru_cache(maxsize=4096)
def present(lang, char):
    f = font(lang,40)
    mask = f.getmask(char,mode="L")
    return bool(mask.getbbox()) and bytes(mask)!=bytes(f.getmask(chr(0x10ffff),mode="L"))


def fit(text, lang, high, low, max_width, *, bisect=False):
    choices = [lang]
    if lang==EN and not os.getenv("KA_FONT_EN"):
        # Keep a whole line in one real face. Never replace or truncate a missing character.
        choices += ["mixed"] if any(not present(EN,ch) for ch in text if not ch.isspace()) else ["narrow"]
    for face in choices:
        absent = sorted({f"U+{ord(ch):04X}" for ch in text if not ch.isspace() and not present(face,ch)})
        if absent:
            continue
        first = high
        if bisect:
            def measure(size):
                f = font(face, size)
                l, _, r, _ = f.getbbox(text)
                return max(r-l, f.getlength(text))
            first = graphics["largest_size"](low, high, max_width, measure)
        for size in range(first,low-1,-1):
            f = font(face,size)
            x0,y0,x1,y1 = f.getbbox(text)
            if max(x1-x0,f.getlength(text))<=max_width:
                return f,(x0,y0,x1,y1)
    check(not absent, f"{lang}: missing glyphs {','.join(absent)}")
    raise ValueError(f"{lang}: exceeds safe width {max_width}px at minimum {low}px, split upstream")


# Advisory only. These comparisons cannot establish a translation or a claim's validity.
UNITS = {"毫秒":"ms","秒":"s","seconds":"s","second":"s","秒钟":"s","倍":"×","x":"×",
         "帧/秒":"fps","帧每秒":"fps","％":"%","千赫兹":"khz","赫兹":"hz","米":"m",
         "厘米":"cm","毫米":"mm","千米":"km","公里":"km","摄氏度":"°c","℃":"°c"}
TOKEN = re.compile(r"(?<![A-Za-z0-9])([−+-]?(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:[.][0-9]+)*)"
                   r"\s*(帧/秒|帧每秒|毫秒|秒钟|秒|倍|千赫兹|赫兹|毫米|厘米|米|千米|公里|摄氏度|℃|％|%|×|"
                   r"(?:fps|ms|seconds?|s|x|mm|cm|km|kg|m|hz|khz|mhz|gb|mb|°c)(?![a-z]))?",re.I)


def quantities(text):
    result=[]
    for match in TOKEN.finditer(text):
        n,u = match.groups()
        val = n.replace(",","").replace("−","-")
        if val.count(".")<=1: val = format(Decimal(val).normalize(),"f")
        unit = (u or "").lower()
        result.append((val,UNITS.get(unit,unit)))
    return result


def review(lines):
    zh,en = map(quantities,lines)
    if not zh or not en: return []
    if [n for n,u in zh]!=[n for n,u in en]: return ["number_review"]
    if any(a and b and a!=b for (_,a),(_,b) in zip(zh,en)): return ["unit_review"]
    return []


def safe(w,h):
    side = math.ceil(w*(.065 if w<h else .075))
    return side, math.ceil(h*(.1 if w<h else .075)), w-side, h-round(h*(.15 if w<h else .088))


def intersects(a,b):
    return max(a[0],b[0])<min(a[2],b[2]) and max(a[1],b[1])<min(a[3],b[3])


def slots(w,h,pw,ph):
    left,top,right,bottom = safe(w,h)
    x = ((w-pw)//2)//2*2
    y = (bottom-ph)//2*2
    positions={"bottom":(x,y)}
    if w>h:
        positions.update(left=((left+1)//2*2,y),right=((right-pw)//2*2,y))
    positions["top"]=(x,(top+1)//2*2)
    return positions


def place(w,h,pw,ph,cue,regions,preferred=None):
    left,top,right,bottom = safe(w,h)
    options = slots(w,h,pw,ph)
    order = list(options)
    if preferred:
        check(preferred in options,"unsupported preferred slot")
        order.remove(preferred)
        order.insert(0,preferred)
    margin = round(min(w,h)/90)
    active=[]
    for r in regions:
        if not (r.get("from_frame",0)<cue["to_frame"] and cue["from_frame"]<r.get("to_frame",math.inf)):
            continue
        x0,y0,x1,y1 = r["box"]
        check(0<=x0<x1<=1 and 0<=y0<y1<=1, "box needs normalized [left,top,right,bottom]")
        active.append((math.floor(x0*w)-margin,math.floor(y0*h)-margin,
                       math.ceil(x1*w)+margin,math.ceil(y1*h)+margin))
    choices = [(name,*options[name]) for name in order]
    choices.extend(("above",options["bottom"][0],y//2*2) for y in sorted((r[1]-ph for r in active),reverse=True))
    for name,x,y in choices:
        rect = [x,y,x+pw,y+ph]
        if left<=x and x+pw<=right and top<=y and y+ph<=bottom and not any(intersects(rect,r) for r in active):
            return rect,len(active),name
    raise ValueError("no safe position outside protected regions")


def plate(cue, w,h,regions,preferred=None):
    portrait = w<h
    scale = min(w,h)/1080
    px = lambda n: round(n*scale)
    edge,_,right,_ = safe(w,h)
    pad = px(24)
    avail = right-edge-2*pad-4
    lines = list(map(basic_text,(cue["text"],cue["en"])))
    style = selected()
    styled = style != "default"
    # Source captions and explicit single-language edits share the same layout.
    mono = bool(lines[0] and not lines[1])
    if styled and not mono:
        check(all(lines), "bilingual subtitles required")
    zh_size,en_size = (graphics["SIZES"][style] if styled else
                       ((56,36) if portrait else (52,34)))
    primary = fit(lines[0],ZH,px(zh_size),px(38),avail,bisect=styled)
    en_max = min(px(en_size),round(primary[0].size*.74))
    rows = [primary]
    if not mono:
        rows.append(fit(lines[1],EN,en_max,px(27),avail,bisect=styled))
    masks,origins = [],[]
    # Render full ink (including accents and descenders), then move whole rows if the gap is too small.
    for text,(f,(l,t,r,b)) in zip(lines,rows):
        offset = px(36)
        mask = Image.new("L",(r-l+2*offset,b-t+2*offset))
        ImageDraw.Draw(mask).text((offset-l,offset-t),text,font=f,fill=255)
        box=mask.getbbox()
        check(box and min(box[0],box[1],mask.width-box[2],mask.height-box[3])>0,"unbounded glyph")
        masks.append(mask.crop(box))
        origins.append((offset-l-box[0],offset-t-box[1]))
    if styled:
        im,bounds = graphics["render"](style,px,lines,rows,masks,origins,right-edge,portrait)
        pw,ph = im.size
        if style=="news" and not portrait and not preferred:
            preferred = "left"
    else:
        pw = max(r-l for _,(l,t,r,b) in rows)+2*pad
        ph = masks[0].height + px(32) if mono else px(144 if portrait else 136)
        pw,ph = pw+pw%2,ph+ph%2
        im = Image.new("RGBA",(pw,ph))
        pen = ImageDraw.Draw(im)
        pen.rounded_rectangle((0,0,pw-1,ph-1),radius=px(14),fill=(10,14,24,198))
        bounds=[]
        tops = [round(center-mask.height/2) for center,mask in zip((px(48),px(108 if portrait else 102)),masks)]
        if mono:
            tops = [(ph - masks[0].height)//2]
        else:
            gap=px(7)
            delta=max(0,tops[0]+masks[0].height+gap-tops[1])
            tops[0]-=(delta+1)//2
            tops[1]+=delta//2
        for mask,y,color in zip(masks,tops,("#ffffff","#dce6f2")):
            x=round((pw-mask.width)/2)
            box=[x,y,x+mask.width,y+mask.height]
            check(x>=px(10) and box[2]<=pw-px(10) and y>=px(6) and box[3]<=ph-px(6),"ink touches edge")
            bounds.append(box)
            im.paste(color,box,mask)
    rect,active,slot = place(w,h,pw,ph,cue,regions,preferred)
    if not mono:
        check(bounds[1][1]-bounds[0][3]>=px(6),"line collision")
    seconds = cue["end"]-cue["start"]
    sizes = [f.size for f,_ in rows]
    cps = [round(len(re.sub(r"\s","",lines[0]))/seconds,2),round(len(lines[1])/seconds,2)]
    warnings = [] if mono else review(lines)
    if len(lines[0])>19 or len(lines[1])>50: warnings.append("long_text")
    if cps[0]>9 or cps[1]>22 or seconds<.8: warnings.append("fast_read")
    return im,dict(width=pw,height=ph,slot=slot,x=rect[0],y=rect[1],box=rect,ink=bounds,
                   protected_regions=active,font_px=sizes,cps=cps,warnings=warnings,
                   fonts=[f.getname() for f,_ in rows], **({"style":style} if styled else {}))


def cost(img,rect,w,h):
    # Fraction of local 3x3 patches with a luminance range >=50 in a tiny proxy.
    box=[round(v*scale) for v,scale in zip(rect,(img.width/w,img.height/h)*2)]
    cut=img.crop(box).convert("L")
    delta=ImageChops.difference(cut.filter(ImageFilter.MaxFilter(3)),cut.filter(ImageFilter.MinFilter(3)))
    hist=delta.histogram()
    return round(100*sum(hist[50:])/sum(hist),2)


def choose(track,samples,regions):
    w,h=track["width"],track["height"]
    rows,paths=[],{"bottom":(0,[])}
    for c in track["cues"]:
        a,b=c["from_frame"],c["to_frame"]
        frames=[n for n in samples if a<=n<b]
        tile,default=plate(c,w,h,regions)
        scores,positions={},{}
        available=slots(w,h,*tile.size)
        for name in available:
            rect,_,actual=place(w,h,*tile.size,c,regions,name)
            if actual!=name and actual in scores: continue
            details=[cost(samples[n],rect,w,h) for n in frames]
            positions[actual]=rect
            # Keep sustained detail costly without letting a single busy frame own the whole cue.
            peak=statistics.mean(sorted(details)[-2:])
            scores[actual]=dict(values=details,risk=round(.65*statistics.mean(details)+.35*peak,2))
        # Fixed penalties discourage side-to-side movement, especially on very short cues.
        updated={}
        for dest,data in scores.items():
            # A low edge count can still be a smooth foreground object (e.g. the moon).
            # Reserve automatic vertical moves for consistently clear bands. Manual boxes take priority.
            if dest=="top" and dest!=default["slot"] and max(data["values"])>4: continue
            deviation=0 if dest==default["slot"] else 11 if dest=="top" else 5
            best,history=min((total+(0 if prev==dest else 7 if history else 0),history) for prev,(total,history) in paths.items())
            if (b-a)/track["fps"]<1.2 and dest!=default["slot"]: deviation+=15
            updated[dest]=(best+deviation+data["risk"],history+[dest])
        paths=updated
        rows.append(dict(frames=frames,scores=scores,positions=positions,baseline=default["slot"]))
    selected=min(paths.values())[1]
    preferred={}
    for i,(slot,row) in enumerate(zip(selected,rows)):
        if slot!=row["baseline"]: preferred[str(i)]=slot
        row.update(selected=slot,delta=round(row["scores"][row["baseline"]]["risk"]-row["scores"][slot]["risk"],2))
    return rows,preferred


def draw(root,points=None):
    selected()  # Reject unknown styles even on empty tracks.
    edit=json.loads((root/'edit.json').read_text(encoding='utf8'))
    cues=json.loads((root/'captions.json').read_text(encoding='utf8'))['cues']
    preferred={}
    if points:
        data=sys.stdin.buffer.read()
        stride=256*144*3
        check(len(data)==stride*len(points),"subtitle sample count mismatch")
        samples={n:Image.frombytes("RGB",(256,144),data[i*stride:(i+1)*stride]) for i,n in enumerate(points)}
        rows,preferred=choose(dict(width=edit['width'],height=edit['height'],fps=edit['fps'],cues=cues),samples,[])
        report=dict(samples=len(samples),decisions=rows,preferred=preferred)
        (root/'placement.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
    layers=[]
    for i,cue in enumerate(cues):
        try:
            im,meta=plate(cue,edit['width'],edit['height'],edit.get('regions',[]),preferred.get(str(i)))
        except ValueError as ex:
            raise ValueError(f"第 {i+1} 条字幕：{ex}") from ex
        name=f'plates/{i:04}.png'
        im.save(root/name,compress_level=3)
        layers.append(dict(**meta,from_frame=cue['from_frame'],to_frame=cue['to_frame'],path=name))
    return layers

if __name__=='__main__':
    print(json.dumps(draw(Path(sys.argv[1]),json.loads(sys.argv[2]) if len(sys.argv)>2 else None)))

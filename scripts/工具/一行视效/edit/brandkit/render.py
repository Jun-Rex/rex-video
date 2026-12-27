"""Rex Video 全片画框。python3 -EBP edit/brandkit/render.py SPEC.json OUT"""
import json
import math
import re
import runpy
import sys
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
NAMES = runpy.run_path(str(HERE / "__init__.py"))["NAMES"]
paper = runpy.run_path(str(HERE / "paper.py"))
PI = math.pi

# Never embed local fonts. The second entry is a fallback for machines without Noto CJK.
FACES = {
    "ink": (("Songti.ttc", 0), ("NotoSansCJK-Bold.ttc", 2)),
    "book": (("Songti.ttc", 6), ("NotoSansCJK-Regular.ttc", 2)),
    "sans": (("NotoSansCJK-Regular.ttc", 2), ("Hiragino Sans GB.ttc", 0)),
    "heavy": (("NotoSansCJK-Bold.ttc", 2), ("Hiragino Sans GB.ttc", 2)),
    "mono": (("Menlo.ttc", 1), ("NotoSansCJK-Bold.ttc", 7)),
    "italic": (("Bodoni 72.ttc", 1), ("Songti.ttc", 1)),
}


@lru_cache(maxsize=32)
def face(name, size):
    for path, index in FACES[name]:
        try:
            return ImageFont.truetype(path, size, index=index)
        except OSError:
            pass
    raise ValueError(f"找不到字体 {FACES[name]}")


def label_mask(text, style, width, height, stroke=0, spacing=0):
    """先按笔画实际边界排字，再以同一倍率缩放。字距单位是 em。"""
    if not text.isascii() and style in {"mono", "italic"}:
        style = "heavy" if style == "mono" else "book"
    sample = face(style, 48)
    missing = bytes(sample.getmask(chr(0x10ffff)))
    for char in set(text):
        if not char.isspace() and bytes(sample.getmask(char)) == missing:
            raise ValueError(f"{sample.getname()[0]} 不含字符 {char!r}，请更换片名或字体")
    units = sample.getlength(text) / 48 + spacing * (len(text)-1)
    size = max(8, round(min(height * 1.7, width * 1.2 / max(.1, units))))
    font = face(style, size)
    edge = round(stroke * size)
    pieces = list(text) if spacing else [text]
    dx = [font.getlength(s)+spacing*size for s in pieces]
    margin = size
    mask = Image.new("L", (round(sum(dx)+margin*2), 4*margin))
    pen = ImageDraw.Draw(mask)
    x = margin
    for s, advance in zip(pieces, dx):
        pen.text((x, margin), s, 255, font=font, stroke_width=edge)
        x += advance
    if not mask.getbbox():
        raise ValueError("空白字形")
    mask = mask.crop(mask.getbbox())
    ratio = min(width/mask.width, height/mask.height)
    return mask.resize(tuple(max(1, round(n*ratio)) for n in mask.size),
                       Image.Resampling.LANCZOS), " ".join(font.getname())


def even(n):
    return 2*round(n/2)


class Plate:
    def __init__(self, spec):
        self.size = spec["width"], spec["height"]
        if not all(type(n) is int and n >= 240 and n % 2 == 0 for n in self.size):
            raise ValueError("宽高应为不小于 240 的偶数像素")
        self.style = spec["style"]
        if self.style not in NAMES:
            raise ValueError(f"不支持的版式 {self.style!r}，可选 {list(NAMES)}")
        self.title = " ".join((spec.get("title") or "").split())
        self.credit = " ".join((spec.get("credit") or "").split())
        if len(self.title) > 100 or len(self.credit) > 60:
            raise ValueError("请将片名控制在 100 字内，署名 60 字内")
        self.u = min(self.size)/1080
        self.w, self.h = (n/self.u for n in self.size)
        self.wide = self.w > self.h
        self.s = max(1, math.ceil(self.u*1.45))
        self.labels = []
        self.grain, self.relief = 0, 0

    def canvas(self, color, scale, anchor=(.5, .5), grain=0, relief=0):
        width, height = self.size
        # A common integer multiple preserves square pixels, even in 4:2:0.
        unit = math.gcd(width, height)//2
        if unit >= 16:
            scale = round(scale*unit)/unit
        a, b = even(width*scale), even(height*scale)
        x, y = even((width-a)*anchor[0]), even((height-b)*anchor[1])
        self.video = [x, y, a, b]
        self.l, self.t, self.r, self.b = [n/self.u for n in (x, y, x+a, y+b)]
        self.img = Image.new("RGBA" if color is None else "RGB", self.p((self.w,self.h)), color or (0,0,0,0))
        self.draw = ImageDraw.Draw(self.img)
        self.grain, self.relief = grain, relief
        return self.l, self.t, self.r, self.b

    def p(self, values):
        return tuple(round(v*self.s) for v in values)

    def rect(self, box, color, radius=0):
        self.draw.rounded_rectangle(self.p(box), radius=round(radius*self.s), fill=color)

    def line(self, points, color, width=1):
        self.draw.line([self.p(point) for point in points], fill=color,
                       width=max(1, round(self.s*width)), joint="curve")

    def polygon(self, points, color):
        self.draw.polygon([self.p(point) for point in points], fill=color)

    def dot(self, x, y, radius, color):
        self.draw.ellipse(self.p((x-radius,y-radius,x+radius,y+radius)), fill=color)

    def arc(self, box, first, last, color, weight=2):
        self.draw.arc(self.p(box), first, last, color, width=round(weight*self.s))

    def label(self, text, box, color, style="heavy", *, align=.5, turn=0, spacing=0, stroke=0):
        if not text:
            return
        l, t, r, b = self.p(box)
        w, h = r-l, b-t
        if abs(turn) == 90:
            w, h = h, w
        mask, family = label_mask(text, style, w, h, stroke, spacing)
        if turn:
            mask = mask.rotate(turn, resample=Image.Resampling.BICUBIC, expand=True)
        x = round(l+(r-l-mask.width)*align)
        y = (t+b-mask.height)//2
        actual = (x, y, x+mask.width, y+mask.height)
        if x < 0 or y < 0 or actual[2] > self.img.width or actual[3] > self.img.height:
            raise ValueError("版面文字超出画布")
        self.img.paste(color, actual, mask)
        self.labels.append(dict(text=text, font=family,
                                box=[round(val/dim,6) for val,dim in zip(actual,self.img.size*2)]))

    def spine(self, text, box, color, style, max_chars, *, stroke=0):
        """短汉字沿书脊直排，中英混排保持整句朝向，不倒置标点。"""
        l,t,r,b = box
        if re.fullmatch(r"[\u3400-\u9fff]+",text) and len(text)<=max_chars:
            pitch = min((r-l)*1.14,(b-t)/len(text))
            y = (t+b-pitch*len(text))*.5
            for i,char in enumerate(text):
                self.label(char,(l,y+i*pitch,r,y+(i+.91)*pitch),color,style,stroke=stroke)
        else:
            self.label(text,box,color,style,turn=90,stroke=stroke)

    def finish(self):
        image = self.img.resize(self.size, Image.Resampling.LANCZOS)
        if self.grain:
            image = paper["develop"](image, self.grain, self.relief)
        if image.mode == "RGB":
            x, y, w, h = self.video
            image = image.convert("RGBA")
            # A hard, even cut on final pixel boundaries. Avoid a black halo at chroma edges.
            image.paste((0,0,0,0), (x,y,x+w,y+h))
        regions = [{"box":row["box"]} for row in self.labels]
        return image, dict(width=self.size[0], height=self.size[1], style=self.style,
                           title=self.title, credit=self.credit, video=self.video,
                           labels=self.labels, protected_regions=regions)


def rosette(p, x, y, r, color, count=16, inner=.24, angle=0):
    points = []
    for i in range(count*2):
        a = angle + i*PI/count
        radius = r if i%2 == 0 else r*inner
        points.append((x+radius*math.cos(a), y+radius*math.sin(a)))
    p.polygon(points, color)


def magazine(p):
    w, h = p.w, p.h
    ink, red, paperwhite = "#21191a", "#c62625", "#fff5e4"
    l,t,r,b = p.canvas(paperwhite,.8,(.81,.60) if p.wide else (.5,.80),grain=4,relief=4)
    if p.wide:
        p.line([(l, t-18),(r,t-18)], ink, 3)
        p.line([(l, b+18),(r,b+18)], ink, 2)
        p.line([(l, b+27),(r,b+27)], ink)
        p.spine(p.title,(l*.17,56,l*.83,762),red,"ink",9)
        # Keep the ornament wholly outside even a full-width punch subtitle.
        rosette(p,w*.046,b-72,w*.021,red,12)
        p.label(p.credit,(l*.12,b+16,l*.89,h-25),ink,"italic",align=0,spacing=.08)
    else:
        y = t*.68
        p.label(p.title,(l*.50,31,w-l*.50,y),red,"ink")
        p.line([(l*.5,y+21),(w-l*.5,y+21)],red,4)
        p.label(p.credit,(w*.3,t*.79,w-l*.5,t*.90),ink,"italic",align=1,spacing=.12)
        rosette(p,l*.5+16,t*.85,min(19,t*.08),red,12)
        p.line([(l,b+20),(r,b+20)],ink,2)
        p.line([(l,b+29),(r,b+29)],ink)


def negative(p):
    w, h = p.w, p.h
    l,t,r,b = p.canvas("#1c1615",.84,grain=8,relief=7)
    amber, dim = "#ffad5b", "#855738"
    # Edge fogging is stronger on one end of the strip. All exposure marks stay on the film base.
    length, depth = (w,h) if p.wide else (h,w)
    def along(x,y):
        return (x,y) if p.wide else (y,x)
    for i in range(270):
        f = i/270
        u = (1-f)**2 * (.9+.1*paper["simplex"](0,i/16))
        base = tuple(round(a+c*u) for a,c in zip((28,22,21),(113,31,5)))
        p.line([along(i,0),along(i,depth)], base, 2)
    bw = t if p.wide else l
    pitch = length / round(length/112)
    for e in (0,1):
        def rail(y):
            return depth-y if e else y
        p.line([along(0,rail(bw-10)),along(length,rail(bw-10))],dim,1)
        for i in range(round(length/pitch)):
            x = (i+.5)*pitch
            a = along(x-26,rail(bw*.46)-18)
            d = along(x+26,rail(bw*.46)+18)
            p.rect((*a,*d), "#735241", 8)
            p.rect((a[0]+1,a[1]+2,d[0]-1,d[1]-1),"#e9dbba",7)
            p.rect((a[0]+3,a[1]+5,d[0]-3,d[1]-3),"#fff6de",5)
    gap = l if p.wide else t
    def marks(x,y):
        return (x,y) if p.wide else (y,x)
    for i in range(3):
        y = bw + 14 + i*24
        p.polygon([marks(gap*.43,y),marks(gap*.65,y),marks(gap*.54,y+14)],amber)
    if p.wide:
        p.spine(p.title,(l*.29,t+110,l*.70,b-74),amber,"mono",10)
        p.label(p.credit,(r+l*.32,t+30,r+l*.60,b-30),amber,"mono",turn=-90,spacing=.15)
    else:
        p.label(p.title,(l+110,t*.26,r-26,t*.67),amber,"mono",spacing=.10,align=1)
        p.label(p.credit,(l+30,b+t*.36,r-30,b+t*.62),amber,"mono",spacing=.15)
    for i in range(58):
        x = gap*(.10+.04*paper["simplex"](1.4,i*.18))
        p.line([marks(x, bw+7+15*i),marks(x+5,bw+7+15*i)],dim,1.2)


def documentary(p):
    w,h = p.w,p.h
    l,t,r,b = p.canvas("#eae8df", .90, (.5,.27),grain=2,relief=3)
    black, vermilion = "#191e1a", "#cb3c19"
    y = b+(h-b)*.53
    # The open book's two strokes bind image, title and credit, leaving a quiet lower margin.
    p.rect((l,y-23,l+4,y+23),vermilion)
    p.rect((l+9,y-23,l+14,y+23),vermilion)
    p.label(p.title,(l+36,y-23,w*.69 if p.credit else r,y+23),black,"book",align=0,spacing=.19)
    p.label(p.credit,(w*.71,y-14,r,y+14),black,"sans",align=1,spacing=.1)


def hud(p):
    w, h = p.w, p.h
    l,t,r,b = p.canvas("#07131d",.867,grain=3,relief=4)
    green, pale, grid, mint, warm = "#49e4ce", "#b8f4e9", "#173242", "#357a80", "#ffa86f"
    for i in range(0,round(w),28):
        p.line([(i,0),(i,h)],grid,.6)
    for i in range(0,round(h),28):
        p.line([(0,i),(w,i)],grid,.6)
    # Three concentric paths run around a chamfered aperture, kept outside the picture.
    for sx in (-1,1):
        for sy in (-1,1):
            x = r if sx == 1 else l
            y = b if sy == 1 else t
            def point(dx,dy):
                return x+sx*dx,y+sy*dy
            p.line([point(-112,13),point(-2,13), point(13,-2), point(13,-112)],green,3)
            p.line([point(-201,26), point(4,26), point(26,4),point(26,-201)],mint,1)
            p.line([point(-132,35), point(9,35),point(35,9),point(35,-132)],mint,1)
            p.line([point(-68,35), point(9,35),point(35,9),point(35,-30)],pale,4)
            p.dot(*point(38,38),4,warm)
    for side in (1,-1):
        x = r+14 if side==1 else l-14
        for i in range(-17,18):
            y = h/2+i*12
            notch = 21 if i % 5 == 0 else 8
            p.line([(x,y),(x+notch*side,y)], pale if i%5==0 else mint, 2)
        p.polygon([(x+11*side,h/2),(x+33*side,h/2-8),(x+33*side,h/2+8)], warm)
    # A compass arc wraps the lower bridge; it has no invented readings.
    x, y, rad = w*.5,b-121,174
    p.arc((x-rad,y-rad,x+rad,y+rad),44,136,mint,2)
    for i in range(-20,21):
        a = (i*1.8+90)*PI/180
        end = rad+15 if i%5==0 else rad+7
        p.line([(x+n*math.cos(a),y+n*math.sin(a)) for n in (rad,end)], green, 2)
    p.polygon([(x-5,b+23),(x+5,b+23),(x,b+34)], warm)
    # Orbital mark and navigation lights sit on the margins, not over the main action.
    for cx, sign in ((l*.48,-1),(w-(w-r)*.48,1)):
        cy = h*.5-284
        radius = min(22,l*.21)
        p.dot(cx,cy,radius*.62,mint)
        p.arc((cx-radius,cy-radius,cx+radius,cy+radius),50,300,pale,2)
        p.line([(cx-radius*1.3,cy+sign*radius*.67),(cx+radius*1.2,cy-sign*radius*.67)],green,3)
        for i in range(3):
            p.line([(cx-8,h*.5+257+13*i),(cx+8,h*.5+252+13*i)],warm if i==0 else mint,5)
    p.label(p.title,(l+126,t*.17,r-126,t*.80),pale,"mono",spacing=.17)
    p.label(p.credit,(w*.65,b+6,r-120,b+33),green,"mono",spacing=.08)


def collage(p):
    w,h = p.w,p.h
    l,t,r,b = p.canvas("#272527",.817,(.57,.5) if p.wide else (.50,.68),grain=17,relief=15)
    lime, coral, white, dark = "#daff03", "#ff5737", "#f4efe1", "#211e23"
    # Screen print on black, ripped newsprint and a strip of fluorescent adhesive.
    p.polygon([(0,h*.33),(w,h*.76),(w,h),(0,h)],coral)
    p.polygon([(w*.58,0),(w,0),(w,h*.39)],lime)
    for y in range(0,round(h),13):
        for x in range((y//13%2)*7,round(w),13):
            if l<x<r and t<y<b:
                continue
            if x+y*.74 < w*.63 or y>h*.77:
                p.dot(x,y,1+3*(.5+.5*math.sin(.01*x+.009*y)),dark if y>h*.5 else "#876f75")
    for up in (False,True):
        y = t if up else b
        sign = -1 if up else 1
        edge = paper["torn"](w,17,3 if up else 8)
        p.polygon([(0,y-sign*6),(w,y-sign*6)]+[
            (x, y+sign*(24+dy+.017*(w-x))) for x,dy in reversed(edge)],white)
    for x, sign in ((l,-1),(r,1)):
        edge = paper["torn"](h,11,1 if sign>0 else 5)
        p.polygon([(x-sign*2,t),(x-sign*2,b)]+[
            (x+sign*(16+dy),y) for y,dy in reversed(edge) if t-4<y<b+4],white)
    if p.wide:
        p.polygon([(l*.09,t*.92),(l*.75,t*.58),(l*.89,b*.96),(l*.21,b)], lime)
        p.spine(p.title,(l*.29,t+126,l*.72,780),dark,"heavy",8,stroke=.018)
    else:
        p.polygon([(l,61),(r-66,23),(r-55,t-57),(l+20,t-26)],lime)
        p.label(p.title,(l+54,68,r-96,t-67),dark,"heavy",turn=3,stroke=.026)
    by = b+(h-b)*.57
    if p.credit:
        p.polygon([(w*.65,by-22),(w*.92,by-31),(w*.92,by+23),(w*.65,by+32)], white)
        p.label(p.credit,(w*.67,by-17,w*.90,by+17),dark,"heavy",turn=1.8,stroke=.01)
    rosette(p,r+(w-r)*.5,t*.82,min(58,(w-r)*.47),coral,10,.47,-.05)
    rosette(p,r+(w-r)*.5,t*.82,min(27,(w-r)*.22),white,4,.29,.28)
    # The two hand-stamped crossing strokes remain in the margin.
    x = l*.49
    p.line([(x-19,by-28),(x+25,by+23)],dark,15)
    p.line([(x+21,by-30),(x-22,by+21)],dark,14)


def rec(p):
    w,h = p.w,p.h
    p.canvas(None, 1)
    for y in range(round(161*p.s)):
        for edge in [y, p.img.height-y-1]:
            p.draw.line([(0,edge),(p.img.width,edge)],(0,0,0,round(203*(1-y/(161*p.s))**.80)))
    ink, red = "#f6fafc", "#ff3932"
    # Minimal viewfinder. No fake timecode, autofocus lock, battery or camera settings.
    for sx in (-1,1):
        for sy in (-1,1):
            x = w-39 if sx == -1 else 39
            y = h-39 if sy == -1 else 39
            corner=[(x+74*sx,y),(x,y),(x,y+74*sy)]
            p.line(corner,(3,4,6,100),8)
            p.line(corner,ink,4)
    p.rect((69,58,202,109),(0,0,0,144),7)
    p.dot(94,83,12,red)
    p.label("REC",(120,70,184,96),ink,"mono")
    p.label(p.title,(252,53,w-84,95),ink,"heavy",align=1,spacing=.06)
    p.label(p.credit,(w*.55,h-92,w-84,h-66),ink,"mono",align=1,spacing=.07)
    for x in (52,w-52):
        p.line([(x,h*.5-42),(x,h*.5+42)],(0,0,0,135),7)
        p.line([(x,h*.5-42),(x,h*.5+42)],ink,3)
        p.dot(x,h*.5,5,ink)
    for i in range(5):
        p.line([(76+14*i,h-78),(84+14*i,h-91)],red if i==0 else ink,5)


STYLES = dict(magazine=magazine, negative=negative, hud=hud,
              collage=collage, documentary=documentary, rec=rec)


def render(spec):
    plate = Plate(spec)
    STYLES[plate.style](plate)
    return plate.finish()


if __name__ == "__main__":
    spec_path, folder = map(Path, sys.argv[1:])
    image, result = render(json.loads(spec_path.read_text(encoding="utf-8")))
    folder.mkdir(parents=True, exist_ok=True)
    image.save(folder/"plate.png", compress_level=3)
    (folder/"layout.json").write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

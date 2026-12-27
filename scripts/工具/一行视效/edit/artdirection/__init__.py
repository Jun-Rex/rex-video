"""Rex Video · 全片美术处理。入口只收白名单 key，FFmpeg 图不含用户文本。

Dot / Glitch © 2013–2025 Mathew Groves, Chad Engler. See LICENSE-PixiFilters.
Dot Screen © 2011 Evan Wallace. See LICENSE-glfx.
"""

import re

NAMES = {
    "halftone": "印刷半调",
    "popart": "漫画波普",
    "lightleak": "胶片漏光",
    "infrared": "红外假色",
    "vhs": "磁带故障",
    "woodcut": "木刻版画",
    "portrait": "自然人像",
}

_HINTS = {
    "halftone": r"印刷半调|半调网点|网点印刷|半色调印刷|报纸网点|\bhalftone\b",
    "popart": r"漫画波普|波普漫画|波普艺术|波普风|\bpop[ -]?art\b",
    "lightleak": r"胶片漏光|漏光胶片|漏光颗粒|\blight[ -]?leaks?\b",
    "infrared": r"红外假色|红外伪彩|热成像(?:风|效果|滤镜)|\b(?:infrared|thermal) look\b",
    "vhs": r"磁带故障|故障磁带|录像带故障|vhs\s*(?:风|效果|滤镜|故障)|\bvhs (?:look|glitch)\b",
    "woodcut": r"木刻版画|木版画风|版画木刻|木刻风|\bwoodcut\b",
    "portrait": r"自然人像|人像自然调色|原生肤色滤镜|\bportrait look\b",
}
_QUOTED = re.compile(r"""「[^」]*」|『[^』]*』|“[^”]*”|‘[^’]*’|《[^》]*》|"[^"]*"|'[^']*'""")
_STYLE = re.compile("|".join(f"(?P<{key}>{pattern})" for key, pattern in _HINTS.items()), re.I)
_NEGATIVE = re.compile(
    r"(?:不|(?<!特)别|无|勿|禁止|否决|取消|移除|避免|排除|去掉|拒绝|关闭|\b(?:no|not|avoid|without)\b)"
    r"(?:要|需|给我|想|有|加|上|选|的|任何|所有|带|出现|用|使用|采用|添加|启用|套|做成|喜欢|"
    r"效果|滤镜|风格|复古|再|\s){0,12}$", re.I)
_JOIN = re.compile(r"\s*(?:风格|效果|滤镜)?\s*(?:、|和|或|或者|及|以及|还有|跟|and|or)\s*", re.I)
_OFF = re.compile(r"\s*(?:滤镜|效果|风格)?(?:就|也|都)?(?:不要|不用|不需要|取消|去掉|关闭)(?:了|吧|$)")


def match(text):
    """忽略片名、引号文字和否定词。多种画风并列时不猜。"""
    hits = set()
    for clause in re.split(r"[,，。；;！!？?\n]", _QUOTED.sub("", text or "")):
        clause = clause.strip()
        if clause.endswith("滤镜") and _NEGATIVE.search(clause[:-2]):
            hits.clear()
            continue
        groups = []
        for item in _STYLE.finditer(clause):
            if groups and _JOIN.fullmatch(clause[groups[-1][-1].end():item.start()]):
                groups[-1].append(item)
            else:
                groups.append([item])
        for group in groups:
            left, right = clause[:group[0].start()], clause[group[-1].end():]
            keys = {item.lastgroup for item in group}
            if _NEGATIVE.search(left) or _OFF.match(right):
                hits -= keys
            else:
                hits.update(keys)
    return next(iter(hits)) if len(hits) == 1 else None


def _curves(stops):
    """逐通道保形插值。stops 为 (0..1 输入, 16 进制输出色)。"""
    channels = []
    for i, channel in enumerate("rgb"):
        points = " ".join(f"{x}/{int(color[2*i:2*i+2], 16)/255:.7f}" for x, color in stops)
        channels.append(f"{channel}='{points}'")
    return "format=gbrp,curves=interp=pchip:" + ":".join(channels)


def _dots(pitch):
    # Pixi Filters dot.frag 的旋转网屏，角度 13 度。网距随短边变，低清下留采样余量。
    freq = f"(4.442883/max(5.5,min(W,H)/{pitch}))"
    return (f"128+126*sin((.97437*X-.22495*Y)*{freq})"
            f"*sin((.22495*X+.97437*Y)*{freq})")


def _screen(pattern, ink):
    # 只做一次全尺寸网版。逐帧通过 8 bit 的二维表将亮度压入网版，保护时间轴。
    return ("format=yuv444p,split[ka_ad_image][ka_ad_seed];"
            f"[ka_ad_seed]trim=end_frame=1,geq=lum='{pattern}':cb=128:cr=128[ka_ad_plate];"
            f"[ka_ad_image][ka_ad_plate]lut2=c0='{ink}':repeatlast=1:eof_action=repeat")


def _halftone():
    # 原 shader 的高增益亮度与正弦乘积叠加，改限幅斜率和曝光，留连续灰阶作抗闪过渡。
    ramp = ((0, "112231"), (.35, "505655"), (.75, "d3c2a4"), (1, "fff3d6"))
    return ("format=yuv444p,split[ka_ad_news][ka_ad_pen];"
            "[ka_ad_pen]gblur=sigma=.68," + _edge(.91, 25, 94) + "[ka_ad_keyline];"
            "[ka_ad_news]unsharp=5:5:.65," +
            _screen(_dots(74), ".42*x+.58*clip(126+2.85*(x-119)+1.98*(y-128),16,235)") +
            ",hue=s=0,format=gbrp[ka_ad_tone];"
            "[ka_ad_tone][ka_ad_keyline]blend=all_mode=multiply:all_opacity=.47:shortest=1," +
            _curves(ramp) +
            ",format=yuv444p,noise=c0s=7:c0f=u:c0_seed=106")


def _edge(weight, low, width):
    # 将亮度梯度转成透明度连续的深墨轮廓，避免色差线。
    return (f"extractplanes=y,sobel=scale={weight},format=gray,"
            f"lut=y='255-238*clip((val-{low})/{width},0,1)',format=gray,format=gbrp")


def _popart():
    # 胶印色限色，柔化分档点。红/黄/青通道分开量化，暗部保留饱和的蓝紫底色。
    palette = ((0, "1b103f"), (.23, "30175d"), (.33, "d54271"), (.56, "e65193"),
               (.67, "faabbe"), (.82, "ffdcce"), (.93, "fff5e0"), (1, "fff6e9"))
    return ("format=yuv444p,gblur=sigma=1,split[ka_ad_pop][ka_ad_stroke];"
            "[ka_ad_stroke]" + _edge(1.14, 34, 99) + "[ka_ad_black];"
            "[ka_ad_pop]hue=h=16:s=1.35," + _curves(palette) + "," +
            _screen(_dots(54), "clip(x-32*clip((y-179)/30,0,1)*clip((218-x)/56,0,1),16,235)") +
            ",format=gbrp[ka_ad_popink];"
            "[ka_ad_popink][ka_ad_black]blend=all_mode=multiply:all_opacity=.82:shortest=1,format=yuv444p")


def _lightleak():
    # 低分辨率下计算边缘光斑，再按实际画幅双线性插值。亮度起伏以时间为自变量。
    film = ((0, "10161c"), (.23, "463f38"), (.47, "927854"), (.72, "d9b482"), (1, "fff6dc"))
    a = ("(.51+.30*sin(2.3*T)+.12*cos(5.7*T))"
         "*exp(-pow((X/W+.01-.057*sin(1.74*T))/.155,2)-pow((Y/H-.5-.32*sin(1.23*T))/.55,2))")
    b = ("(.31+.21*sin(1.7*T+1.5))"
         "*exp(-pow((X/W-1+.023*cos(3*T))/.093,2)-pow((Y/H-.52+.29*sin(1.5*T))/.41,2))")
    return (_curves(film) + ",split=3[ka_ad_neg][ka_ad_flare][ka_ad_ref];"
            f"[ka_ad_flare]scale=64:64,format=gbrp,geq=r='250*{a}+238*{b}':"
            f"g='98*pow({a},2)+52*{b}':b='34*{a}+101*{b}'[ka_ad_small];"
            "[ka_ad_small][ka_ad_ref]scale=rw:rh:flags=bilinear,format=gbrp[ka_ad_leak];"
            "[ka_ad_neg][ka_ad_leak]blend=all_mode=screen:shortest=1,format=yuv444p,"
            "eq=brightness='.009*sin(12.1*t)+.004*cos(17*t)':eval=frame,"
            "noise=c0s=17:c0f=t+u:c0_seed=108")


def _infrared():
    # 艺术化伪彩，仅由可见光亮度推导，不代表温度。
    heat = ((0, "080627"), (.10, "16168b"), (.20, "4731c7"), (.34, "b10e85"),
            (.49, "f63028"), (.68, "ff9420"), (.85, "fff079"), (1, "fffff6"))
    return ("format=yuv444p,hue=s=0,unsharp=5:5:.47," +
            _curves(heat) + ",format=yuv444p")


def _vhs():
    # Pixi Filters glitch.frag 的零角度分支。用扫描时间和行位置构造动态水平位移图。
    # 同一行重复相同位移，通道分离发生在位移之后。128 是 displace 零偏移。
    dx = ("128+round(1.5*sin(Y*.19+T*13)"
          "+(13+10*sin(32*T))*exp(-pow((Y/H-mod(.24+.39*T,1))/.019,2))"
          "-(9+7*sin(Y+21*T))*gt(Y/H,.971)"
          "-11*between(Y/H,.425,.45)*lt(mod(T+.17,1.33),.18))")
    tone = ((0, "11152a"), (.30, "474876"), (.68, "9ac2bf"), (1, "fcf5dd"))
    return ("format=yuv444p,split=4[ka_ad_signal][ka_ad_x][ka_ad_size][ka_ad_zero];"
            f"[ka_ad_x]scale=2:ih:flags=neighbor,format=yuv444p,geq=lum='{dx}':cb='{dx}':cr='{dx}'[ka_ad_dx];"
            "[ka_ad_dx][ka_ad_size]scale=rw:rh:flags=neighbor,format=yuv444p[ka_ad_shift];"
            "[ka_ad_zero]lutyuv=y=128:u=128:v=128[ka_ad_dy];"
            "[ka_ad_signal][ka_ad_shift][ka_ad_dy]displace=edge=smear,"
            "gblur=sigma=3.8:sigmaV=.5:planes=6," + _curves(tone) +
            ",rgbashift=rh=4:bh=-3:edge=smear,format=yuv444p,"
            "drawgrid=w=iw+2:h=4:x=-1:t=1:c=black@.27,"
            "noise=c0s=19:c0f=u+t:c0_seed=73")


def _woodcut():
    # 弯曲线网按亮度改变刻线宽度。相位只依赖坐标，避免每帧木纹重排。
    pat = ("128+123*sin(6.283185*(Y+.36*X+.009*W*sin(X*14/W+Y*4/H))"
           "/max(6,min(W,H)/96))")
    ink = ".40*x+.60*clip(126+4.4*(x-110)+2.1*(y-128),16,235)"
    paper = ((0, "09242b"), (.22, "3e5046"), (.49, "ae693d"),
             (.64, "cb8655"), (.83, "ecd09e"), (1, "fff4d1"))
    return ("format=yuv444p,split[ka_ad_wood][ka_ad_tool];"
            "[ka_ad_tool]gblur=sigma=.8," + _edge(.86, 21, 104) + "[ka_ad_cut];"
            "[ka_ad_wood]" + _screen(pat, ink) + ",hue=s=0,format=gbrp[ka_ad_grain];"
            "[ka_ad_grain][ka_ad_cut]blend=all_mode=multiply:all_opacity=.76:shortest=1," +
            _curves(paper) + ",format=yuv444p,noise=c0s=8:c0f=u:c0_seed=74")


def _portrait():
    # 红、黄色相不进入冷色调节。保留高光层次，不磨皮，不变形。
    skin = ((0, "060d11"), (.19, "2c3132"), (.48, "817e79"), (.80, "d3d0cb"), (1, "fffaf3"))
    return (_curves(skin) +
            ",huesaturation=colors=g+c+b:saturation=-.17:lightness=1,format=yuv444p")


_GRAPHS = {key: fn() for key, fn in (
    ("halftone", _halftone), ("popart", _popart), ("lightleak", _lightleak),
    ("infrared", _infrared), ("vhs", _vhs), ("woodcut", _woodcut), ("portrait", _portrait)
)}


def filters(key):
    """单进单出，可传 -vf，也可在剪辑主图的 [] 输入输出标签之间直接拼接。"""
    if key not in _GRAPHS:
        raise ValueError(f"不支持的美术风格 {key!r}")
    return _GRAPHS[key]

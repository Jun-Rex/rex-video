"""Fixed FFmpeg xfade choices for Rex Video's 8-bit YUV 4:4:4 video pass.

DiamondWipe, BandWipe and LightWipe by gre, adapted from gl-transitions.
Copyright (c) 2017-present gl-transitions contributors. MIT, see LICENSE.gl-transitions.
"""
import re


NAMES = {
    "glint": "扫光转场",
    "diamond": "菱形转场",
    "bands": "交错百叶转场",
    "iris": "光圈转场",
    "whip": "甩镜转场",
    "pixel": "像素转场",
    "slide": "横推转场",
}

_ALIASES = {
    "glint": "斜向扫光|金色扫光|扫光|光带擦除|光带|流光",
    "diamond": "菱形展开|菱形擦除|菱形|钻石",
    "bands": "交错百叶窗?|交错条带|百叶窗?",
    "iris": "圆形光圈|光圈|圆形开合|圆形",
    "whip": "横向甩镜|甩镜头?|甩动模糊|横向模糊",
    "pixel": "像素化|像素|马赛克",
    "slide": "横向推入|横向滑入|横向滑动|横推|横滑|滑动",
}
_EFFECT = re.compile("|".join(f"(?P<{key}>{aliases})" for key, aliases in _ALIASES.items()))
_QUOTED = re.compile(r'[「『“‘【《"\'][^」』”’】》"\']+[」』”’】》"\']')
_LINK = r"(?:转场|过渡|切换)(?:效果|方式)?(?:[:：]|改为|改成|采用|使用|选用|换成|用|为|是|做成|选)?"
_NEG = r"(?:不|(?<!特)别|勿|无|禁止|禁|免|取消|去掉|移除|拒绝|避免|关闭|跳过|舍弃|放弃)"
_MODIFIERS = (r"(?:要|需|须|想|再|带|给我|出现|喜欢|希望|采用|使用|添加|加上|加|用|做|选|套|"
              r"任何|一种|的|特效|开启|设置|插入|有|了|[:：]){0,9}")
_NEG_BEFORE = re.compile(_NEG + _MODIFIERS + rf"(?:{_LINK})?$")
_ALL_OFF = re.compile(_NEG + _MODIFIERS + r"(?:转场|过渡)(?:效果)?(?:了|吧)?$")
_NEG_AFTER = re.compile(r"(?:转场|过渡)?(?:就|也|都)?(?:不要|不用|不需要|取消|去掉|关闭)(?:了|吧|$)")


def match(text):
    """Select one unambiguous requested transition. Quoted copy is content."""
    requested = set()
    plain = re.sub(r"[^\S\n]+", "", _QUOTED.sub("", text or ""))
    for clause in re.split(r"[,，。；;！!？?\n]", plain):
        if _ALL_OFF.search(clause):
            return None
        # For “不用 A 或 B 转场”, apply the instruction to the entire list.
        groups = []
        for item in _EFFECT.finditer(clause):
            if groups and re.fullmatch(r"(?:转场|过渡)?(?:和|或|或者|、|以及|还有|也|及)",
                                       clause[groups[-1][-1].end():item.start()]):
                groups[-1].append(item)
            else:
                groups.append([item])
        for group in groups:
            left, right = clause[:group[0].start()], clause[group[-1].end():]
            if _NEG_BEFORE.search(left) or _NEG_AFTER.match(right):
                requested.difference_update(item.lastgroup for item in group)
                continue
            if (re.search(_LINK + "$", left) or re.match(r"(?:式|的|效果)?(?:转场|过渡|切换)", right)
                    or re.fullmatch(r"(?:请|就|只)?(?:改用|使用|换成|改成|用|选)?", left) and not right):
                requested.update(item.lastgroup for item in group)
    return next(iter(requested)) if len(requested) == 1 else None


# FFmpeg P goes from 1 (outgoing A) to 0 (incoming B). No st()/ld() or
# random state shared across slice workers. All strings below are constants.
_TRAVEL = "(.5+(.5-P)*(1+P-P*P))"  # halfway between linear and smoothstep


def _diamond(opening):
    # Pixel centers, in square pixels even on a portrait canvas.
    distance = "((abs(2*X+1-W)+abs(2*Y+1-H))/(W+H))"
    if not opening:
        distance = f"(1-{distance})"
    # Raised cosine feather in place of GLSL smoothstep.
    return f"lerp(A,B,.5-.5*cos(PI*clip(13.5*(1-P)-12.5*{distance},0,1)))"


def _bands(horizontal):
    # Six interleaved strips, with the last starting 1/10 of a wipe later.
    a, b = ("(X+.5)/W", "(Y+.5)/H") if horizontal else ("(Y+.5)/H", "(X+.5)/W")
    stripe = f"floor(6*{b})"
    along = f"if(mod({stripe},2),1-{a},{a})"
    return f"lerp(A,B,clip((1.18*{_TRAVEL}-.02*{stripe}-{along})*12.5,0,1))"


def _glint(right):
    # Sweep a warm Gaussian highlight along a diagonal. Use one sample per
    # pixel and roll towards a limited-range YUV color, preserving endpoints.
    x = "(X+.5)/W" if right else "(1-(X+.5)/W)"
    d = f"(.82*{x}+.18*(Y+.5)/H+.08-1.16*{_TRAVEL})"
    base = f"lerp(A,B,clip(.5-15*{d},0,1))"
    light = f"min(.88,5*P*(1-P))*exp(-330*{d}*{d})"
    return f"lerp({base},if(PLANE,if(eq(PLANE,1),113,135),235),{light})"


def _pair(effect):
    return tuple(f"custom:expr='round({effect(flag)})'" for flag in (False, True))


_TRANSITIONS = {
    "diamond": _pair(_diamond),
    "bands": _pair(_bands),
    "glint": _pair(_glint),
    "iris": ("circleclose", "circleopen"),
    "whip": ("hblur",),
    "pixel": ("pixelize",),
    "slide": ("coverright", "coverleft"),
}


def xfade(key, index):
    """Only the value after transition=. Keep the editor's duration and offset."""
    if key in (None, "none", "fade"):
        return "fade"
    if key not in _TRANSITIONS:
        raise ValueError(f"未知转场 {key!r}")
    choices = _TRANSITIONS[key]
    return choices[index % len(choices)]

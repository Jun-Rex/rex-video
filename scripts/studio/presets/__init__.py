"""Portable commercial shots. All user content travels in props, never in source."""
from copy import deepcopy
from decimal import Decimal, localcontext
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
SHOTS = {
    "glass-dashboard": ("玻璃数据卡，按原序显示 1–12 个非负值，默认不合计。仅可加数量用 aggregation=sum，末项用 latest。", "glassDashboard",
        dict(title="本周导出", unit="条", aggregation="sum", peakLabel="最高日", accent="#785aff",
             items=[dict(name=k, value=v) for k,v in zip(("周一","周二","周三","周四","周五"),(32,97,70,52,81))])),
    "organic-gradient": ("流动光场标题。三个颜色从不同方向汇聚，字幕同步入场。", "organicGradient",
        dict(title="Rex Video", subtitle="让画面跟着想法走", accent="#45d9a6")),
    "kinetic-type": ("短句从两侧合拢，依次换词并留住尾句。", "kineticType",
        dict(phrases=["一个想法","一句提示","一条片子"], kicker="Rex Video", accent="#ff559e")),
    "website-showcase": ("透视网页样机，轮流突出每个功能。画面为示意。", "websiteShowcase",
        dict(brand="Rex Video", headline="把一句话剪成一条片", features=["规划","选镜","剪辑","交付"], accent="#9072ff")),
    "overlay-sticker": ("弹性标注贴纸，适合透明叠加。末尾淡出。", "overlaySticker",
        dict(title="一镜到底", note="保留原声，动作连贯", accent="#f57848", transparent=True)),
    "milestone-stream": ("数字增长与刻度展开，可指定整数目标和单位。", "milestoneStream",
        dict(title="累计导出", target=12580, unit="条", accent="#ef552e")),
    "device-showcase": ("带声波图形的手机样机投影，非实录。", "deviceShowcase",
        dict(title="Rex Video", subtitle="把灵感剪成一条片", accent="#6654ef")),
}
DASH_ONLY = {"metric", "highlight", "aggregation"}
NON_ADDITIVE = re.compile(
    r"[%％‰‱]|百分比|占比|比率|留存率|转化率|增长率|完成率|达标率|点击率|利润率|"
    r"均值|平均|均价|客单价|人均|余额|累计|去重|每股|每人|均分|中位数|百分位|百分点|基点|"
    r"\b(?:rate|percent(?:age)?|retention|ratio|average|median|cumulative|balance|unique|bps)\b", re.I)
OPTIONAL = {"unit","peakLabel","kicker","subtitle","note","metric"}


def catalog():
    return {name: dict(description=d, example=deepcopy(e), kind='html') for name,(d,_,e) in SHOTS.items()}


def text(value, field, size=60, empty=False):
    if not isinstance(value,str) or not (empty or value.strip()) or len(value)>size or any(ord(c)<32 for c in value):
        raise ValueError(f"{field} 需要单行文本，最长 {size} 字符")
    return value


def color(value):
    if not isinstance(value,str) or not re.fullmatch("#[a-fA-F0-9]{6}",value):
        raise ValueError("颜色请使用 #RRGGBB")
    return value


def dashboard(props):
    rows=props.get("items")
    if not isinstance(rows,list) or not 1<=len(rows)<=12:
        raise ValueError("items 需要 1–12 组 {name,value}")
    data=[]
    values=[]
    for row in rows:
        if not isinstance(row,dict) or set(row)-{"name","value","raw"}:
            raise ValueError("每组只接受 name、value 和可选的 raw")
        name=text(row.get("name"),"name",16)
        value=row.get("value")
        if type(value) not in (float,int) or not 0<=value<=9007199254740991:
            raise ValueError("value 需要非负有限数字，不能超过 JavaScript 安全整数范围")
        number=Decimal(str(value))
        raw=row.get("raw",str(value))
        if not isinstance(raw,str) or len(raw)>24 or not re.fullmatch(r'\d+(?:\.\d+)?(?:[eE][+-]?\d{1,3})?',raw) or Decimal(raw)!=number:
            raise ValueError("raw 必须与 value 数值一致")
        values.append(number)
        data.append(dict(name=name,value=value,raw=raw))
    maximum=max(values)
    # Avoid reporting a spurious winning category for an all-zero series.
    props["winners"]=[i for i,v in enumerate(values) if v==maximum and maximum>0]
    props["items"]=data
    props["highlight"]=color(props.get("highlight","#55e7df"))
    # A series does not imply a sum or even a chronological order.
    aggregate=props.setdefault("aggregation","none")
    if aggregate not in ("none","sum","latest"):
        raise ValueError("aggregation 可选 none、sum、latest")
    if aggregate!="none" and props.get("metric"):
        raise ValueError("不能同时指定主指标 metric 和计算方式")
    if aggregate=="latest":
        props["metric"]=data[-1]["raw"]+props["unit"]
    if aggregate=="sum":
        # Refuse unambiguous non-additive labels. The producer owns the semantics
        # of quantities whose grouping/denominator cannot be inferred locally.
        measure=props["title"]+" "+props["unit"]
        if NON_ADDITIVE.search(measure):
            raise ValueError("比例、均值或存量等不可直接求和，请使用 none、latest 或给出核准的 metric")
        with localcontext() as ctx:
            ctx.prec=350
            total=sum(values)
        label=format(total,",f")
        if len(label)>24:
            label=str(total)
        props["metric"]=label+props["unit"]
    if not props["peakLabel"]:
        props["peakLabel"]="最高"


def build(name, props):
    if not isinstance(name,str) or name not in SHOTS:
        raise ValueError("未知商业镜头，请查询 preset 目录")
    if not isinstance(props,dict):
        raise ValueError("props 需要 JSON 对象")
    _,function,example=SHOTS[name]
    allowed=set(example)|{"transparent"}
    if name=="glass-dashboard":
        allowed.update(DASH_ONLY)
    if name=="organic-gradient":
        allowed.add("colors")
    if set(props)-allowed:
        raise ValueError("不支持的镜头参数 "+", ".join(sorted(set(props)-allowed)))
    p=deepcopy(props)
    p["accent"]=color(p.get("accent",example["accent"]))
    p.setdefault("transparent",example.get("transparent",False))
    if not isinstance(p["transparent"],bool):
        raise ValueError("transparent 必须为布尔值")
    for field in allowed-{"aggregation","accent","items","colors","transparent","target","highlight","features","phrases"}:
        p[field]=text(p.get(field,""),field,12 if field in ("unit","peakLabel") else 60,field in OPTIONAL)
    if name=="glass-dashboard":
        dashboard(p)
    if name=="organic-gradient":
        c=p["accent"]
        def tint(end,t):
            return "#"+"".join(f"{round(int(c[i:i+2],16)*(1-t)+end*t):02x}" for i in (1,3,5))
        cols=p.get("colors",[c,tint(0,.42),tint(255,.22)])
        if not isinstance(cols,list) or len(cols)!=3:
            raise ValueError("colors 需要三个 #RRGGBB 颜色")
        p["colors"]=[color(c) for c in cols]
    for field,limit in (("phrases",10),("features",6)):
        if field in example:
            a=p.get(field)
            if not isinstance(a,list) or not 1<=len(a)<=limit:
                raise ValueError(f"{field} 需要 1–{limit} 段文字")
            for v in a:
                text(v,field,32 if field=="phrases" else 16)
    if name=="milestone-stream" and (type(p.get("target")) is not int or not 0<=p["target"]<=9007199254740991):
        raise ValueError("target 必须是非负安全整数")
    script="extra.js" if name in ("overlay-sticker","milestone-stream","device-showcase") else "commercial.js"
    code=(HERE/"theme.js").read_text(encoding="utf-8")+"\n"+(HERE/script).read_text(encoding="utf-8")
    notice=(HERE/"LICENSE.vibe-motion").read_text(encoding="utf-8")
    source=f"""<!doctype html><meta charset="utf-8"><style>body{{margin:0}}canvas{{display:block}}</style>
<canvas id="stage"></canvas>
<script>/* {notice} */
{code}
window.render = ctx => {{
  const canvas = document.getElementById('stage');
  canvas.width=ctx.width;
  canvas.height=ctx.height;
  {function}({{...ctx,g:canvas.getContext('2d')}});
}};
</script>"""
    return {"kind":"html","source":source,"props":p}

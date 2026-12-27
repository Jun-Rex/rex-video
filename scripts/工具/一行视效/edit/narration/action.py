"""Match labelled animation events to exact synthesis or supplied word onsets."""
from fractions import Fraction
import math
import re


def anchors(plan):
    """Only source seconds from known fields. A sound cue is not a visual action."""
    rows = []
    def add(key, t, label, names):
        if type(t) in (int,float) and math.isfinite(t) and 0<=t<plan["seconds"]:
            rows.append(dict(event=key, source_s=t, label=label, names=names))

    for i,event in enumerate(plan.get("events") or []):
        if not isinstance(event,dict):
            continue
        label = str(event.get("label") or "").strip()
        if label:
            action = re.split(r"[「『【“]",label,maxsplit=1)[0].strip()
            add(f"events[{i}]",event.get("start"),label,[(action,0)])
    # Legacy recipes predate the common events[] schema. Word cues alone are
    # normalized positions. Flower metadata gives physical source seconds.
    if plan.get("route")=="word":
        cues=plan.get("controls",{}).get("cues",{})
        for key,verbs in (("pixel",["像素","灯阵"]),("dive",["穿过","钻进","穿越","穿入","钻入"]),
                          ("copper",["绕线","铜线"]),("gate",["芯片","门电路"])):
            t=cues.get(key)
            if type(t) in (int,float) and 0<t<1:
                add("controls.cues."+key,round(t*plan["seconds"],9),key,[(name,0) for name in verbs])
    if plan.get("route")=="flower":
        ctl=plan.get("controls",{})
        start,end=ctl.get("openStart"),ctl.get("openEnd")
        add("controls.openStart",start,"开始开花",[("开始开花",2),("开始绽放",2)])
        if type(start) in (float,int) and type(end) in (float,int) and 0<=start<end<=plan["seconds"]:
            # Opening is a sustained movement. At the mathematical onset the bud
            # is still closed. Mark the midpoint explicitly as a derived target.
            add("mid(controls.openStart,controls.openEnd)",round((start+end)/2,9),"开花过程时间中点",
                [("花开",1),("开花",0),("绽放",0),("盛开",0),("花绽",1)])
            rows[-1].update(span_s=[start,end])
        add("controls.openEnd",end,"完全打开",[("完全打开",2),("全部盛开",2),("完全绽放",2),("全开",1)])
        add("controls.pollenStart",ctl.get("pollenStart"),"花粉释放",[("花粉",0)])
    return rows


def matches(text, event):
    """Keep a verb/object pair together across short result markers and measure words."""
    found = set()
    for name,offset in event["names"]:
        if len(name)<2:
            continue
        pattern=re.escape(name)
        if len(name)==2 and re.fullmatch(r"[\u3400-\u9fff]{2}",name):
            # 架桥 -> 架起了一座桥, 铺路 -> 铺好这条路.
            bridge=r"(?:[起出上回好到住开完下过]?[了着]?)(?:(?:这|那)?[一二三四五六七八九十两几]?[座颗个盏块条只台朵道张辆枚])?"
            pattern=re.escape(name[0])+bridge+re.escape(name[1])
        for m in re.finditer(pattern,text):
            if event.get("span_s") and text[:m.start()].endswith(("开始","完全","全部")):
                continue
            # Negated, conditional and prospective phrasing are not observed actions.
            if re.search(r"(?:不|没|未|无|别|尚未|还没|不能|无法|如果|即将|准备|快要|快|将要|想要|要)(?:有|能|够|曾|再)?$",text[:m.start()]):
                continue
            found.add((m.start()+offset,m.group()))
    return sorted(found)


def choose(row,plan,shot,word_events,fps,samples,rate):
    """Return a frame-aligned start. Keep the original legal onset on uncertainty."""
    earliest,latest = row["from_frame"]+2,row["to_frame"]-2-math.ceil(samples/(rate//fps))
    events = anchors(plan)
    trace = dict(mode="lead", original_frame=earliest, start_frame=earliest,
                 available=[{k:e[k] for k in ("event","label","source_s")} for e in events])
    def fallback(reason):
        trace["reason"]=reason
        return trace

    if not events:
        return fallback("无带标签的可用画面事件")
    live = [e for e in events if shot["start"]<=e["source_s"]<shot["end"]]
    if not live:
        return fallback("事件已被剪去")
    anchor = row.get("anchor")
    if anchor:
        if not isinstance(anchor,dict):
            raise ValueError("anchor 须为事件与字序或时间的对象")
        selected=[e for e in live if e["event"]==anchor.get("event")]
        if len(selected)!=1:
            raise ValueError("指定的事件不存在或已被剪去")
        event,idx = selected[0],anchor.get("char")
        if ("offset_ms" in anchor)==("char" in anchor):
            raise ValueError("anchor 须且只能指定 char 或 offset_ms")
        if idx is not None and (type(idx)!=int or not 0<=idx<len(row["caption"])):
            raise ValueError("anchor 字序越界")
        token = row["caption"][idx] if idx is not None else None
    else:
        hits = [(e,i,t) for e in live for i,t in matches(row["caption"],e)]
        if not hits:
            return fallback("台词未命中动作标签")
        if len(hits)!=1:
            return fallback("命中多个可能的动作或字位，请在 script.json 选择 anchor")
        event,idx,token = hits[0]
    if event.get("span_s"):
        trace["derived_midpoint_of_s"]=event["span_s"]
    source=event["source_s"]
    target=Fraction(shot["from_frame"],fps)+(Fraction(str(source))-Fraction(str(shot["start"])))/Fraction(str(shot["speed"]))
    trace.update(event=event["event"],label=event["label"],source_s=source,word=token,char=idx,
                 action_s=round(float(target),9),action_frame=round(target*fps))
    if anchor and "offset_ms" in anchor:
        ms=anchor["offset_ms"]
        origin="manual"
    else:
        offsets=[ms for i,n,ms in word_events if i==idx and n>0]
        if len(offsets)!=1:
            return fallback("未取得该字准确起音，未按字数估时")
        ms=offsets[0]
        origin="espeak_EVENT_WORD"
    if type(ms)!=int or ms<0 or ms*rate>=samples*1000:
        raise ValueError("词起点超出本句音频")
    desired=round((target-Fraction(ms,1000))*fps)
    trace.update(offset_ms=ms,offset_source=origin,desired_frame=desired)
    if not earliest<=desired<=latest:
        return fallback("对齐后整句会超出镜头安全区，保留原位")
    onset=Fraction(desired,fps)+Fraction(ms,1000)
    trace.update(mode="annotation" if anchor else "matched",start_frame=desired,
                 word_s=round(float(onset),9),error_ms=round(float(onset-target)*1000,3))
    return trace

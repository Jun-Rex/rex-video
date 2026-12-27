"""Bridge the local director's structured plans to audited, offline scene modules."""
import copy
import json
import re
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GLYPHS = runpy.run_path(str(ROOT/'assets/glyphs/library.py'))
STRUCTURED = ('sculpt', 'explain', 'vectorstage')


def instructions(text, fixed, matches):
    kinds=set(matches) if not fixed else {fixed}
    if not fixed and re.search(r'三维|3[度Dd]|立体|黏土|几何体|低多边形|像玩具|积木|建模', text):
        kinds.add('sculpt')
    if not fixed and re.search('示意图|原理|流程|示意动画|图标|数据流|可视化|关系图', text):
        kinds.add('explain')
    if not fixed and re.search('二维|矢量动画|轨迹动画|扁平插画|图标动画|点.{0,4}连[成接]|节点网络',text):
        kinds.add('vectorstage')
    extra=[]
    for key in STRUCTURED:
        if key not in kinds:continue
        extra.append((ROOT/'styles'/key/'director.txt').read_text().strip())
        if key in ('explain','vectorstage'):
            extra.append('可选的图标 id：'+','.join(GLYPHS['search'](text,48))+'。')
    if extra:
        extra.append('结构化镜头的 prompt 是 JSON 对象，无需转义。其余镜头用普通中文字符串。能用现有专用镜头时优先用专用镜头。')
    for key in ('dataviz','origami'):
        guide=ROOT/'styles'/key/'director.txt'
        if key in kinds and guide.exists():extra.append(guide.read_text().strip())
    return '\n'.join(extra)


def icons_only(text):
    """A ban on subtitles alone does not forbid the native diagram labels."""
    plain=re.sub(r'「[^」]*」|『[^』]*』|“[^”]*”|‘[^’]*’|【[^】]*】|《[^》]*》|"[^"]*"', '□', text)
    plain=re.sub(r'\s+','',plain)
    return bool(re.search(
        r'(?:不要|不用|不许|不能|不必|禁止|无需|别|不|无)'
        r'(?:再|另外|额外)?(?:写上?|有|带上?|加上?|添加|叠加|出现|显示|呈现|放|标注|标出|配|留)?'
        r'(?:任何|一个|一行|一丁点|所有|可见)?(?:文字|文本|汉字|字(?!幕|体|形|号|数|母|符|间距))'
        r'|(?:纯图标|仅用图标|只用图标|只要图标|仅显示图标|只显示图标|只保留图标)(?!和|与|及|加|配|带)',
        plain))


def compile_scenes(plan, original=None):
    """Do not modify raw model answers. Never trust executable code or path data from the model."""
    if 'scenes' not in plan:return plan
    copy_plan=copy.deepcopy(plan)
    for scene in copy_plan['scenes']:
        route=scene.get('route')
        if route=='dataviz' and scene.get('prompt')=='@source':
            if not original or len(copy_plan['scenes'])!=1:
                raise ValueError('只有单镜图表可直接引用原始数据')
            scene['prompt']=original
        if route not in STRUCTURED:continue
        spec=scene['prompt']
        if isinstance(spec,str):spec=json.loads(spec)
        if not isinstance(spec,dict):raise ValueError(route+' 的 prompt 要给出结构化对象')
        if route=='vectorstage':
            actors=spec.get('actors',[])
            if not isinstance(actors,list) or not all(isinstance(a,dict) and isinstance(a.get('id'),str) for a in actors):
                raise ValueError('actors 需要包含图标 id 的对象')
            spec['paths']=GLYPHS['paths']([a['id'] for a in actors])
            missing=[a['id'] for a in actors if a['id'] not in spec['paths']]
            if missing:raise ValueError('图标不在库中，请改用候选中的图标：'+'、'.join(missing))
        if route=='explain':
            # Preserve semantic labels for path lookup even when the canvas has no text.
            if original is not None:
                spec.pop('iconOnly',None)
                if icons_only(original):spec['iconOnly']=True
            if spec.get('iconOnly') is True:
                spec['title']=''
                scene['caption']=scene['en']=''
            nodes=spec.get('nodes',[])
            if not isinstance(nodes,list) or not all(isinstance(x,list) and len(x)==2 and all(isinstance(v,str) for v in x) for x in nodes):
                raise ValueError('nodes 每项必须是 [原文,图标id]')
            icons=GLYPHS['paths']([x[1] for x in nodes])
            for node in nodes:
                if node[1] not in icons:
                    node[1]=next(iter(GLYPHS['search'](node[0],1)),'')
            spec['paths']=GLYPHS['paths']([x[1] for x in nodes])
        scene['prompt']=json.dumps(spec,ensure_ascii=False,separators=(',',':'),allow_nan=False)
    return copy_plan

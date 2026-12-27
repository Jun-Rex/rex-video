"""Data-driven adaptations of the MIT Bingo collection. See UPSTREAM.md."""
from copy import deepcopy
import math
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
# Do not turn examples into implicit facts in a user's video.
SHOTS = {
    'karaoke-caption': ('逐词高亮，可传 marks 起始秒数', dict(words=['每个', '镜头', '都能', '重剪'], title='剪辑笔记')),
    'caption-focus': ('焦点字幕，当前词放大，其余词退后', dict(words=['听原声', '定节奏', '选切点'])),
    'audio-pulse': ('音频起音驱动柱列，无音轨时为示意波形', dict(title='雨落在窗台')),
    'lower-third': ('姓名条，可选透明叠加', dict(name='林沐', role='产品设计师', transparent=True)),
    'metric-recap': ('三项以内的指标计数卡', dict(title='试剪记录', metrics=[dict(label='片段', value=24, suffix=' 个'), dict(label='入选', value=8, suffix=' 个'), dict(label='成片', value=36, suffix=' 秒')])),
    'notification-stack': ('任务通知依次入场', dict(title='剪辑进度', notifications=['素材已导入','字幕已对齐','成片已导出'])),
    'before-after': ('左右滑动对比两组标签和原始数值', dict(beforeLabel='原片', before='90 秒', afterLabel='精剪', after='30 秒')),
    'brand-card': ('品牌尾板与首字徽标', dict(brand='Rex Video', slogan='把灵感变成镜头')),
    'code-review': ('同一段代码修改前后及行高亮，只展示文本', dict(title='给画面加一点缓动', before=['const t = frame / fps;', 'return t;'], after=['const t = frame / fps;', 'return t * t;'])),
    'dialogue': ('双人气泡交替对话', dict(title='分镜讨论', messages=['第一镜拍什么？','让镜头沿着铁轨走。','然后呢？','火车出山，露出海面。'])),
    'story-timeline': ('按顺序点亮时间线节点', dict(title='水的一生', steps=['蒸发','凝结','降水','汇流'])),
    'chapter-ruler': ('章节刻度尺和进度指针', dict(title='录音手册', chapters=['选房间','试麦克风','调增益','听回放'])),
    'process-pills': ('输入一条需求，依次组装步骤', dict(title='工作流', prompt='做一条雨天的片头', steps=['定主题','选镜头','配拟音','导出'])),
    'tutorial-spotlight': ('教学按钮聚光与点击示意', dict(title='导出选项', options=['保存草稿','导出视频','复制时间线'], target=2, callout='点击这里保存成片')),
    'prompt-flow': ('输入、提交与任务清单', dict(prompt='把海边的片段剪成竖版', agentName='剪辑助手', features=['定位灯塔','调整画幅','检查切点'])),
    'causal-map': ('成对因果标签连接到结论', dict(pairs=[dict(origin='热量增加', result='水温升高'),dict(origin='蒸发加快',result='水汽增多')], outcome='水从液态变成气态')),
    'spotlight-reveal': ('光束掠过并揭开主标题', dict(eyebrow='第一章', title='风的来处')),
    'whip-pan': ('双标题甩镜过渡', dict(fromTitle='从一滴水', toTitle='到一片海')),
}


def catalog():
    return {name:dict(description=label, example=deepcopy(example), kind='jsx')
            for name,(label,example) in SHOTS.items()}


def _check(data, sample, key):
    if isinstance(sample, str):
        allow_empty = key in ('suffix','before[]','after[]')
        if not isinstance(data, str) or (not data.strip() and not allow_empty) or len(data)>80:
            raise ValueError(f'{key} 需要 80 字以内的文字')
    elif isinstance(sample,list):
        limit = {'words':12, 'metrics':3, 'notifications':4, 'steps':5, 'chapters':5,
                 'messages':5, 'features':4, 'options':4, 'pairs':4}.get(key, 6)
        if not isinstance(data,list) or not 1<=len(data)<=limit:
            raise ValueError(f'{key} 需要 1 到 {limit} 项')
        for item in data:
            _check(item,sample[0],key+'[]')
    elif isinstance(sample,dict):
        if not isinstance(data,dict) or data.keys()!=sample.keys():
            raise ValueError(f'{key} 需要字段 '+', '.join(sample))
        for name,field in sample.items():
            _check(data[name],field,name)
    elif key=='value':
        if type(data) not in (int,float) or abs(data)>1e12 or not math.isfinite(data):
            raise ValueError('value 需要有效数值')
    elif type(data)!=type(sample):
        raise ValueError(f'{key} 类型错误')


def build(name,props):
    if not isinstance(name,str) or name not in SHOTS:
        raise ValueError('未知社区镜头')
    if not isinstance(props,dict):
        raise ValueError('props 需要是对象')
    data=deepcopy(props)
    sample=SHOTS[name][1]
    color=data.pop('accent','#c9f36a')
    transparent=data.pop('transparent',False)
    if type(transparent)!=bool or not isinstance(color,str) or not re.fullmatch('#[0-9a-fA-F]{6}',color):
        raise ValueError('accent 用 #RRGGBB，transparent 用布尔值')
    marks=data.pop('marks',None) if 'words' in sample else None
    _check(data,{k:v for k,v in sample.items() if k!='transparent'},name)
    if marks is not None:
        if (not isinstance(marks,list) or len(marks)!=len(data['words']) or
                any(type(t) not in (float,int) or not 0<=t<1e6 for t in marks)
                or any(a>=b for a,b in zip(marks,marks[1:]))):
            raise ValueError('marks 需与 words 等长，按镜内起始秒数严格递增')
        data['marks']=marks
    if 'target' in sample and not 1<=data['target']<=len(data['options']):
        raise ValueError('target 从 1 起，必须对应一个按钮')
    if 'accent' in props:
        data['accent']=color
    data['transparent']=transparent
    # Dispatch is limited to this registry. The component receives text as props, never as JSX.
    common=(HERE/'stage.tsx').read_text(encoding='utf-8')
    license_text=(HERE/'LICENSE.vibe-motion').read_text(encoding='utf-8')
    body=(HERE/'shots.tsx.in').read_text(encoding='utf-8').split('// @shot ')
    blocks={s.partition('\n')[0]:s.partition('\n')[2] for s in body[1:]}
    return dict(kind='jsx', source='/*\n'+license_text+'*/\n'+common+'\n'+blocks[name], props=data)

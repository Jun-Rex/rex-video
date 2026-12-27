"""Local scene library. Only reviewed, bundled modules can run. No model-generated code."""
from pathlib import Path
import json
import re
import subprocess

HERE = Path(__file__).resolve().parent
BUILTIN = {'mechanical':'机械变形','word':'汉字电路','city':'夜城亮窗','flower':'萤火开花','domino':'刚体骨牌'}
MODULES = ('product','token','ink','cosmos','diorama','kinetic','retro','data',
           'atlas','papercut','coast','sketch','drive','jewel','terminal','toon','liquid','island',
           'motiontype','graphlab','sculpt','explain','vectorstage','mockup','dataviz','origami','wordmark')
STYLES = {k:json.loads((HERE/k/'style.json').read_text()) for k in MODULES}
NAMES = {**BUILTIN,**{k:v['name'] for k,v in STYLES.items()}}


QUOTES=re.compile(r'[「『“‘【《"]([^」』”’】》"]+)[」』”’】》"]')


def match_look(text, palette):
    plain=QUOTES.sub('',text)
    found=[]
    for key,title in palette.items():
        for m in re.finditer(title,plain):
            if not re.search(r'(?:不|别|无|禁|免|去掉|移除|避免)[要加用选做成使用添加任何套上滤镜 ]{0,7}$',plain[:m.start()]):
                found.append(key)
    return found[0] if len(set(found))==1 else None


def match(text):
    text=QUOTES.sub('',text)
    return [route for route, spec in STYLES.items()
            if any(kw.casefold() in text.casefold() for kw in spec['keywords'])]


def menu(text, fixed=None):
    picked=match(text)
    free=re.search('你来选|自己选|自行选|你决定|自由发挥|自选|自由选|帮我选',text)
    detailed=[fixed] if fixed else list(STYLES) if free or not picked else picked
    descriptions=[f"{key} {STYLES[key]['name']}。{STYLES[key]['menu']}"
                  for key in detailed if key in STYLES]
    if picked and not fixed and not free:
        # Keep unrelated modules discoverable without priming the director with example values.
        others=[f"{k} {v['name']}（{v['menu'].split('。')[0][:22]}）" for k,v in STYLES.items() if k not in picked]
        if others:descriptions.append('其他选项：'+'，'.join(others)+'。')
    note='以上附加场景均可横竖屏，时长 5 到 12 整秒。场景文字和数字必须来自原句，不要抄示例。data、kinetic、sketch、liquid、papercut、terminal、explain、vectorstage、motiontype、wordmark、graphlab、dataviz 镜头已带字，默认字幕双空。只在一镜展示一个主题。'
    if fixed:
        note+=' 本次指定每镜使用 '+fixed+'。若该场景无法表现主题，请返回 unsupported。'
    elif picked:
        note+=' 按原句检索到相关场景 '+', '.join(picked)+'，核对含义，不要遗漏用户明确点名的场景。'
    return '\n'.join([*descriptions,note])


def inspect(scene, original=''):
    route=scene['route']
    if route not in STYLES: raise ValueError('未知场景')
    if route=='cosmos' and not re.search('黑洞|吸积盘|引力透镜|光子环|事件视界',scene['prompt']):
        raise ValueError('cosmos 仅支持黑洞和吸积盘，请明确真实主体，不支持彗星等天体')
    cmd=['node',HERE/'scene.mjs',route,scene['prompt'],str(scene['seconds']),original]
    proc=subprocess.run(cmd,capture_output=True,text=True)
    if proc.returncode:raise ValueError(proc.stderr[:350])
    answer=json.loads(proc.stdout)
    if original:
        c=answer['controls']
        quotes=QUOTES.findall(original)
        if route=='kinetic' and quotes and c['text'] not in quotes:
            raise ValueError('标题文字与原句不符，必须逐字保留')
        if route=='token' and len(quotes)==2 and c['result']!=''.join(quotes):
            raise ValueError('分词与续写原文不一致，请核对输入和续写')
        if route=='diorama' and len(match(original))==1:
            src=subprocess.run(['node',HERE/'scene.mjs',route,original,str(scene['seconds'])],
                               capture_output=True,text=True)
            if src.returncode:raise ValueError(src.stderr[:240])
            expected=json.loads(src.stdout)['controls']
            for pattern,field in [(r'[一二两三四五六七八九十0-9]+\s*节','carriages'),
                                  (r'(?:向|往)[左右]','direction'),
                                  (r'[红蓝绿黄]色(?:蒸汽|小|微缩|玩具)*(?:列车|车头|火车)','color'),
                                  (r'[春夏秋冬]','season')]:
                if re.search(pattern,original) and expected[field]!=c[field]:
                    raise ValueError('微缩镜头与指定的车厢、颜色、方向或季节不一致')
    return answer


def validate(plan, original, fixed=None):
    errors=[]
    scenes=plan.get('scenes')
    if not isinstance(scenes,list) or not 1<=len(scenes)<=6:return ['请给出 1 至 6 个场景的 scenes 数组']
    if plan.get('fps') not in (24,30) or (plan.get('width'),plan.get('height')) not in ((1080,1920),(1920,1080)):
        errors.append('画幅须为 1080×1920 或 1920×1080，帧率 24 或 30')
    for i,s in enumerate(scenes,1):
        try:
            r=s['route']
            if r not in NAMES or (fixed and r!=fixed):raise ValueError('未使用支持或指定的场景')
            n=s['seconds']
            if type(n)!=int or not 5<=n<=12 or r in ('domino','flower') and n!=9:
                raise ValueError('镜头秒数不在菜单范围内')
            if not 0<=s['start']<s['end']<=n or not .8<=s['speed']<=1.3:
                raise ValueError('取景范围或播放速度超界')
            if s['transition'] not in ('cut','fade') or not s['prompt'].strip():
                raise ValueError('需要合法的转场和绘制指令')
            if not all(isinstance(s[k],str) for k in ('caption','en')) or (s['en'] and not s['caption']):
                raise ValueError('英文译文需同时提供原文，单语时 en 给空字符串')
            if r in STYLES:inspect(s,original)
        except (ValueError,KeyError,TypeError,AttributeError) as e:
            errors.append(f'第{i}镜：{e}')
    return errors

"""Project-wide creative identity. Keep raw inputs in the plan, resolve them per shot."""
from __future__ import annotations
import base64
from copy import deepcopy
import re

ROLES=('primary','secondary','accent','background','foreground','muted')
FONTS=('heading','body')
ALLOWED={'name','colors','fonts','motion','logo','tokens'}
RGB=re.compile(r'#[0-9a-fA-F]{6}\Z')
FAMILIES=re.compile(r"""[\w., '"\-]+\Z""",re.UNICODE)


def only(obj, keys, what):
    if not isinstance(obj,dict) or obj.keys()-set(keys):
        raise ValueError(f'{what} 支持 '+', '.join(sorted(keys)))


def color(value, key):
    if isinstance(value,dict) and value.get('colorSpace')=='srgb':
        rgb=value.get('components')
        if (not isinstance(rgb,list) or len(rgb)!=3 or value.get('alpha',1)!=1
                or any(type(c) not in (int,float) or not 0<=c<=1 for c in rgb)):
            raise ValueError(f'{key} 需要不透明的 sRGB 色值')
        value='#'+''.join(f'{int(c*255+.5):02x}' for c in rgb)
    if not isinstance(value,str) or not RGB.fullmatch(value):
        raise ValueError(f'{key} 需要 #RRGGBB 颜色')
    return value.lower()


def font(value,key):
    if isinstance(value,list) and all(isinstance(v,str) and v.strip() for v in value):
        value=', '.join(value)
    if not isinstance(value,str) or len(value)>256 or not value.strip() or not FAMILIES.fullmatch(value):
        raise ValueError(f'{key} 需要本地字体族名或 CSS 字体栈')
    return value


def token_values(tokens):
    """Import the common semantic subset of DTCG, including UI UX Pro Max tokens.json."""
    if not isinstance(tokens,dict):
        raise ValueError('tokens 需要 JSON 对象')
    def get(path,seen=()):
        if path in seen or len(seen)>32:
            raise ValueError('设计变量循环引用 '+path)
        node=tokens
        for k in path.split('.'):
            if not isinstance(node,dict) or k not in node:
                if seen:raise ValueError('未找到引用的设计变量 '+path)
                return None
            node=node[k]
        if isinstance(node,dict) and '$value' not in node and '$root' in node:
            node=node['$root']
        if isinstance(node,dict) and '$value' in node:
            node=node['$value']
        if isinstance(node,str) and node.startswith('{') and node.endswith('}'):
            return get(node[1:-1],(*seen,path))
        return node
    result={}
    for group,kind,roles,check in [('color','colors',ROLES,color),('font','fonts',FONTS,font)]:
        found={}
        for key in roles:
            for parent in (f'semantic.{group}',group,f'semantic.{kind}',kind):
                prop=f'{parent}.{key}'
                value=get(prop)
                if value is not None:
                    found[key]=check(value,prop)
                    break
        if found:result[kind]=found
    if not result:
        raise ValueError('未找到可识别的颜色或字体，请按 docs/brand.md 映射字段')
    return result


def logo(value):
    only(value,{'src','width','position','opacity'},'logo')
    result=dict(position='top-right',width=.10,opacity=1)
    result.update(value)
    src=value.get('src','')
    prefix,_,data=src.partition(',') if isinstance(src,str) else ('','','')
    if prefix not in ('data:image/png;base64','data:image/jpeg;base64','data:image/webp;base64') or len(data)>3_000_000:
        raise ValueError('logo.src 需内嵌 PNG、JPEG 或 WebP，不能使用链接或文件路径')
    raw=base64.b64decode(data,validate=True)
    valid={'data:image/png;base64':raw.startswith(b'\x89PNG\r\n\x1a\n'),
           'data:image/jpeg;base64':raw.startswith(b'\xff\xd8\xff'),
           'data:image/webp;base64':raw.startswith(b'RIFF') and raw[8:12]==b'WEBP'}
    if not valid[prefix]:raise ValueError('标志数据与 MIME 类型不符')
    if result['position'] not in ('top-left','top-right','bottom-left','bottom-right'):
        raise ValueError('logo.position 应是画面的四个角之一')
    for k in ('width','opacity'):
        if type(result[k]) not in (float,int) or not 0<result[k]<=1:
            raise ValueError(f'logo.{k} 应大于 0 且不大于 1')
    return result


def layer(value):
    if value is False:return False
    only(value,ALLOWED,'brand')
    clean=token_values(value['tokens']) if 'tokens' in value else {}
    for k,keys,func in [('colors',ROLES,color),('fonts',FONTS,font)]:
        if k in value:
            only(value[k],keys,'brand.'+k)
            clean[k]={**clean.get(k,{}),**{role:func(v,role) for role,v in value[k].items()}}
    if 'name' in value:
        if not isinstance(value['name'],str):raise ValueError('brand.name 需要字符串')
        clean['name']=value['name']
    if 'motion' in value:
        if not isinstance(value['motion'],dict):raise ValueError('brand.motion 需要对象')
        clean['motion']=deepcopy(value['motion'])
    if 'logo' in value:
        mark=value['logo']
        if mark is not False:
            only(mark,{'src','width','position','opacity'},'logo')
        clean['logo']=deepcopy(mark)
    return clean


def merge(*values):
    result={}
    for obj in values:
        obj=layer(obj)
        if obj is False:
            result={}
            continue
        for k,v in obj.items():
            if k in ('colors','fonts','motion') or (k=='logo' and v is not False):
                result[k]={**(result.get(k) or {}),**v}
            else:
                result[k]=v
    return result


def blend(a,b,mix):
    return '#'+''.join(f'{round(int(a[i:i+2],16)*(1-mix)+int(b[i:i+2],16)*mix):02x}' for i in (1,3,5))


def luma(value):
    rgb=[int(value[i:i+2],16)/255 for i in (1,3,5)]
    return sum(k*(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4)
               for k,v in zip((.2126,.7152,.0722),rgb))


def resolved(*values):
    b=merge(*values)
    if not b:return {}
    palette=b.get('colors',{})
    bg=palette.get('background','#10131a')
    fg=palette.get('foreground','#ffffff' if luma(bg)<.179 else '#111111')
    primary=palette.get('primary',palette.get('accent',fg))
    b['colors']=dict(background=bg,foreground=fg,primary=primary,
                     accent=palette.get('accent',primary),
                     secondary=palette.get('secondary',blend(primary,bg,.37)),
                     muted=palette.get('muted',blend(fg,bg,.28)))
    fonts=b.get('fonts',{})
    body=fonts.get('body','system-ui, sans-serif')
    b['fonts']=dict(heading=fonts.get('heading',body),body=body)
    b.setdefault('motion',{})
    b.setdefault('name','')
    if b.get('logo') is False:b.pop('logo')
    if 'logo' in b:b['logo']=logo(b['logo'])
    return b


def prepare(shot, identity, backend):
    """Keep explicit local controls ahead of inherited defaults."""
    props=deepcopy(shot.get('props',{}))
    if identity and shot['kind']=='preset' and backend=='html':
        colors=identity['colors']
        accent=props.setdefault('accent',colors['accent'])
        if shot['preset']=='organic-gradient':
            props.setdefault('colors',[accent,colors['secondary'],colors['primary']])
        if shot['preset']=='glass-dashboard':
            props.setdefault('highlight',accent)
    return props


def visible_summary(identity):
    if not identity:return {}
    return {k:v for k,v in identity.items() if k!='logo'}|{'logo':bool(identity.get('logo'))}

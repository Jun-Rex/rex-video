"""Read-only Rex Video recut compiler. Reuse original shots without regenerating scenes."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import runpy

HERE = Path(__file__).resolve().parent
EDITOR = runpy.run_path(str(HERE.parents[1]/'edit/assemble.py'))
SETTINGS = ('fps','width','height','look','move','caption_style','reframe','source_captions',
            'frame_style','frame_title','frame_credit','reference')
FIELDS = {'shot','speed','head','tail','transition','caption','en'}


def _read(raw):
    if isinstance(raw, Path):
        raw = raw.read_text(encoding='utf-8-sig')
    if isinstance(raw, str):
        def unique(pairs):
            if len(dict(pairs)) != len(pairs):
                raise ValueError('禁止重复 JSON 字段')
            return dict(pairs)
        raw = json.loads(raw, object_pairs_hook=unique)
    if not isinstance(raw,dict):
        raise ValueError('需要严格 JSON 对象')
    return raw


def _sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream,'sha256').hexdigest()


def _load(job):
    base = Path(job).resolve(strict=True)
    result = next((p for p in (base/'render/result',base/'result',base)
                   if (p/'edit.json').is_file() and (p/'sources.json').is_file()), None)
    if result is None:
        raise ValueError('需要已完成的 Rex Video 作业，缺 edit.json 或 sources.json')
    source = result/'sources.json'
    edit, catalog = _read(result/'edit.json'), _read(source)
    if (result/'qc.json').is_file() and _read(result/'qc.json').get('errors'):
        raise ValueError('旧作业文件质检失败，请先核对原作业')
    if not edit.get('shots') or len(edit['shots']) != len(edit.get('timeline',[])):
        raise ValueError('原作业镜头和已剪时间轴不一致')
    if edit.get('broll') or edit.get('sync_audio'):
        raise ValueError('旧版有固定时码的额外画面或外部音轨，需先按新时间轴对齐')
    root = result.parent.parent if result.parent.name=='render' else result.parent
    if (root/'receipt.json').is_file() and result == root/'render/result':
        stored = _read(root/'receipt.json').get('sha256',{})
        for name in ('edit.json','sources.json'):
            old = stored.get('render/result/'+name)
            if old and old != _sha(result/name):
                raise ValueError('原作业剪辑表或素材清单已变')
    original = {}
    if (root/'versions.json').is_file():
        original = _read(root/'versions.json').get('originals',{})
    clips = {s['id']:s for s in EDITOR['catalog_of'](catalog)}
    checked = set()
    for shot, t in zip(edit['shots'],edit['timeline']):
        key = shot['id']
        if key not in clips or any(shot.get(k,default)!=t.get(k,default) for k,default in
                [('id',None),('start',None),('end',None),('speed',1),('transition','cut')]):
            raise ValueError('原镜素材或入出点与已剪时间轴不一致')
        if bool(t.get('burned_in')) != bool(clips[key].get('burned_in')):
            raise ValueError('素材与剪辑表的硬字幕标记不一致')
        if key in checked:
            continue
        path = (result/clips[key]['path']).resolve(strict=True)
        if not path.is_file() or path in (result/'film.mp4',result/'clean.mp4'):
            raise ValueError('须保留每个原镜的源文件，不能使用旧成片反切')
        expected = original.get(str(key)) or edit.get('talkcuts',{}).get('video_sha256')
        if expected and expected != _sha(path):
            raise ValueError('原镜文件摘要变化，拒绝改剪')
        checked.add(key)
    return edit,catalog,clips,source


def _locked(edit, i):
    return bool(edit.get('source_captions') or edit['timeline'][i-1].get('burned_in'))


def prepare(job, prompt):
    """Return (system, user_message). Keep paths, source IDs and rendering controls out of the menu."""
    if not isinstance(prompt,str) or not prompt.strip():
        raise ValueError('请提供改剪要求')
    edit,_,clips,source = _load(job)
    transcripts = {}
    if edit.get('source_captions'):
        track = source.with_name('captions.json')
        if track.is_file():
            for cue in _read(track)['cues']:
                transcripts.setdefault(cue['shot']+1,[]).append(cue['text'])
    menu = []
    for i,(s,t) in enumerate(zip(edit['shots'],edit['timeline']),1):
        title = str(clips[s['id']].get('title') or '')
        if '/' in title or chr(92) in title:
            title = ''
        menu.append(dict(shot=i, title=title[:200], seconds=round((s['end']-s['start'])/s.get('speed',1),6),
                         speed=s.get('speed',1), transition=s.get('transition','cut'),
                         caption=' '.join(transcripts.get(i,[])) or s.get('caption',''),
                         en=s.get('en',''), locked=_locked(edit,i),
                         burned_in=bool(t.get('burned_in'))))
    system = (HERE/'system.txt').read_text() + json.dumps(menu,ensure_ascii=False,separators=(',',':'))
    return system,prompt


def _ids(ids, count):
    if (not isinstance(ids,list) or any(type(i) is not int or not 1<=i<=count for i in ids)
            or len(ids)!=len(set(ids))):
        raise ValueError('镜号必须是原清单中的整数，不能重复')
    return ids


def _number(value):
    if type(value) not in (float,int) or abs(value)>1e9 or not math.isfinite(value):
        raise ValueError('速度和裁切秒数必须是有限数值')
    return value


def _changes(raw, count):
    obj = _read(raw)
    if set(obj)=={'unsupported'}:
        raise ValueError('当前改剪不支持该要求')
    if not obj or set(obj)-{'order','delete','changes'}:
        raise ValueError('回答仅允许 order、delete、changes，不允许路径或新镜头')
    deleted = _ids(obj.get('delete',[]),count)
    remain = [i for i in range(1,count+1) if i not in deleted]
    order = _ids(obj.get('order',remain),count)
    if not order or set(order)!=set(remain):
        raise ValueError('order 必须恰好包含所有未删除的镜头')
    changes = obj.get('changes',[])
    if not isinstance(changes,list):
        raise ValueError('changes 必须是数组')
    patches = {}
    for patch in changes:
        if not isinstance(patch,dict) or set(patch)-FIELDS or 'shot' not in patch or len(patch)<2:
            raise ValueError('改镜字段无效，必须提供 shot 及至少一项具体改动')
        i = _ids([patch['shot']],count)[0]
        if i not in order or i in patches:
            raise ValueError('不能修改已删除镜头或多次指定同一镜头')
        patches[i] = patch
    return order,patches


def _change(edit,i,patch):
    shot = dict(edit['shots'][i-1])
    if 'caption' in patch or 'en' in patch:
        if _locked(edit,i):
            raise ValueError(f'第 {i} 镜使用硬字幕或原声字幕，禁止改字')
        zh,en = patch.get('caption'),patch.get('en')
        if (not all(isinstance(x,str) and x==' '.join(x.split()) and '-->' not in x for x in (zh,en))
                or (en and not zh)):
            raise ValueError('两字段均须给出，纯中文时 en 为空字符串，去字时两者都给空字符串')
        if any(re.search(r'(?i)(?:^|\s)(?:[a-z]:[\\/]|file:|(?:\.{0,2}|~)[\\/])\S',x) for x in (zh,en)):
            raise ValueError('字幕不能包含文件路径')
        shot.update(caption=zh,en=en)
    if 'transition' in patch:
        if patch['transition'] not in ('cut','fade'):
            raise ValueError('转场仅支持 cut 或 fade')
        shot['transition'] = patch['transition']
    speed = shot.get('speed',1)
    if 'head' in patch or 'tail' in patch:
        for key in ('head','tail'):
            if key in patch and _number(patch[key])<=0:
                raise ValueError('只允许正数裁短，不能向外扩展')
        if 'head' in patch:
            shot['start'] = round(shot['start']+patch['head']*speed,9)
        if 'tail' in patch:
            shot['end'] = round(shot['end']-patch['tail']*speed,9)
        if shot['start']>=shot['end']:
            raise ValueError('裁切后没有剩余画面')
    if 'speed' in patch:
        if not .7<=_number(patch['speed'])<=1.5:
            raise ValueError('绝对速度必须在 0.7 到 1.5 倍之间')
        shot['speed'] = patch['speed']
    return shot


def _check_quotes(prompt,patches):
    """Bind explicit subtitle pairs to one original shot. Leave scene names alone."""
    if not prompt or not re.search('字幕|中文|英文|中英|改字',prompt):
        return
    previous, matches = 0, set()
    for m in re.finditer(r'「([^」]+)」|『([^』]+)』|“([^”]+)”|"([^"]+)"|‘([^’]+)’',prompt):
        literal = next(s for s in m.groups() if s is not None)
        prefix = prompt[previous:m.start()]
        previous = m.end()
        # Old words named as the replacement target are not new text to copy.
        if re.match(r'\s*(?:换成|改为|改成|替换为|删掉|去掉)',prompt[m.end():]):
            matches = set()
            continue
        pair = matches and re.fullmatch(r'[\s，,、和与及/／|；;]*(?:中文|英文)?[为是写改成换作\s：:]*',prefix)
        if not pair and not re.search(
                r'(?:字幕|中文|英文|改字|改为|改成|换成|写成|译为|翻译成)[为是写改成换作\s：:]*$',prefix):
            matches = set()
            continue
        keys = ('caption','en')
        if re.search(r'英文[为是写改成换作\s：:]*$',prefix):
            keys = ('en',)
        elif re.search(r'中文[为是写改成换作\s：:]*$',prefix):
            keys = ('caption',)
        found = {i for i,p in patches.items() if any(p.get(k)==literal for k in keys)}
        matches = matches & found if pair else found
        if not matches:
            raise ValueError('要求的字幕原句缺失、分镜不一致或有改写，请逐字保留')


def _regions(old,new,order):
    """Project protective title-safe rectangles through the same source time as the footage."""
    fps = old['fps']
    output = []
    for r in old.get('regions',[]):
        if 'from_frame' not in r and 'to_frame' not in r:
            output.append(r)
            continue
        for idx,t in zip(order,new['timeline']):
            prev = old['timeline'][idx-1]
            a = max(prev['from_frame'],r.get('from_frame',0))
            b = min(prev['to_frame'],r.get('to_frame',old['frames']))
            if a>=b:
                continue
            def move(k):
                src = prev['start']+(k-prev['from_frame'])*prev['speed']/fps
                return t['from_frame']+(src-t['start'])*fps/t['speed']
            left = max(t['from_frame'],math.floor(move(a)+1e-8))
            right = min(t['to_frame'],math.ceil(move(b)-1e-8))
            if left<right:
                output.append(dict(r,from_frame=left,to_frame=right))
    return output


def apply(job, answer, *, prompt=None):
    """Return a fresh plan plus the existing manifest, never a path from the answer."""
    old,catalog,_,source = _load(job)
    order,patches = _changes(answer,len(old['shots']))
    if prompt and len(order)<len(old['shots']):
        clauses=re.split('[，。；,;！]', prompt)
        def forbidden(clause):
            if re.search('保留(?:所有|全部|每个)镜头|(?:所有|全部|每个)镜头(?:都|全部)?保留',clause):return True
            return bool(re.search(r'(?:不|别|禁止|不要|不能|不可|不许)(?:要|再|可|擅自|给我)*(?:移除|删|去掉)',clause)) and not re.search('字幕|配乐|音效|文字',clause)
        if any(forbidden(c) for c in clauses):
            raise ValueError('原句明确要求保留镜头，不能删除')
        if not re.search('删|移除|去掉|去除|只(?:留|要|取|保留)|舍弃|拿掉|剪掉|剪除|砍掉|裁掉|不要第',prompt):
            raise ValueError('未确认用户希望移除镜头，请保留全部镜头')
    if old.get('reference'):
        report=source.parent/'reference/report.json'
        if not report.is_file() or _sha(Path(old['reference']))!=_read(report).get('reference_sha256'):
            raise ValueError('原参考画面已经变化，不能沿用参考调色')
    shots = [_change(old,i,patches.get(i,{})) for i in order]
    _check_quotes(prompt,patches)
    instruction = re.sub('「[^」]*」|“[^”]*”|『[^』]*』', '', prompt or '')
    if re.search(r'(?:不要|别加|去掉|不加|无需|不用|取消)(?:再|额外|加|配|保留|任何)*(?:英文|英语|英译)|(?:只|仅)(?:显示|加|需|用|保留|要|留)*中文', instruction):
        if any(change.get('en') for change in patches.values()):
            raise ValueError('用户明确只需中文，所有修改的字幕 en 必须为空字符串，不要翻译')
    if patches.get(order[0],{}).get('transition')=='fade':
        raise ValueError('首镜之前没有可叠化的镜头')
    if shots[0].get('transition')=='fade':
        shots[0]['transition'] = 'cut'
    for pos in range(1,len(order)):
        left,right = order[pos-1:pos+1]
        pair = old['timeline'][left-1],old['timeline'][right-1]
        if (shots[pos].get('transition')=='fade' and any(t.get('burned_in') for t in pair)
                and not (left+1==right and pair[1].get('transition')=='fade')):
            raise ValueError('不能在硬字幕镜头旁新建叠化')
    if shots == old['shots']:
        raise ValueError('改剪没有产生实际变化')
    plan = {k:old[k] for k in SETTINGS if k in old}
    plan['shots'] = shots
    if old.get('talkcuts'):
        plan['talkcuts'] = {k:old['talkcuts'][k] for k in ('video_sha256','srt_sha256') if k in old['talkcuts']}
    revised,_,cues = EDITOR['compile_edit'](plan,catalog,source.parent)
    if old.get('source_captions'):
        before,_,before_cues = EDITOR['compile_edit'](old,catalog,source.parent)
        if before['caption_track'].get('sources')!=old.get('caption_track',{}).get('sources'):
            raise ValueError('原字幕有变化，请重新核对')
        expected = [(p,c['source_cue']) for p,i in enumerate(order)
                    for c in before_cues if c['shot']==i-1]
        report = revised['caption_track']
        if (report['partial'] or report['skipped'] or report['missing'] or
                [(c['shot'],c['source_cue']) for c in cues]!=expected):
            raise ValueError('改剪会截断或丢失原声字幕，请保留完整句组')
        if 'talkcuts' in plan:
            plan['talkcuts'].update(cue_ids=[c['source_cue'] for c in cues],frames=revised['frames'])
    if old.get('regions'):
        plan['regions'] = old['regions'] if old['timeline']==revised['timeline'] else _regions(old,revised,order)
    plan['recut'] = dict(original_order=order, source_frames=old['frames'], frames=revised['frames'],
                         edit_sha256=_sha(source.with_name('edit.json')), sources_sha256=_sha(source))
    return plan,source


def main():
    cli = argparse.ArgumentParser(prog='python3 -IB director/recut')
    cli.add_argument('job',type=Path)
    cli.add_argument('prompt')
    cli.add_argument('--answer',type=Path)
    cli.add_argument('--out',type=Path)
    args = cli.parse_args()
    if bool(args.answer)!=bool(args.out):
        cli.error('编译需要同时提供 --answer 与 --out')
    try:
        if args.answer:
            plan,path = apply(args.job,args.answer,prompt=args.prompt)
            with args.out.open('x',encoding='utf-8') as f:
                json.dump(plan,f,ensure_ascii=False,indent=2,allow_nan=False)
            print(path)
        else:
            system,message = prepare(args.job,args.prompt)
            print(json.dumps(dict(system=system,message=message),ensure_ascii=False,indent=2))
    except (OSError,ValueError,RuntimeError) as exc:
        cli.error(str(exc))


if __name__ == '__main__':
    main()

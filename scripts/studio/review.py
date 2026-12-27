"""Local sample review for the directing assistant. No model, network or ranking."""
import argparse
from functools import lru_cache
import json
import math
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps


def pixels(image):
    """Measure what is visible on both black and white, ignoring hidden RGB."""
    scale = min(1, 320/max(image.size))
    sample = image.resize(tuple(max(1, round(n*scale)) for n in image.size), Image.Resampling.BOX)
    a = np.asarray(sample, dtype=np.float32)
    alpha = a[..., 3:]
    black = a[..., :3] * (alpha / 255)
    dual = np.concatenate((black, black + (255-alpha)), axis=-1)
    spread = float(np.ptp(dual, axis=(0, 1)).max())
    data = dict(alpha=round(float(alpha.mean()/255), 5),
                transparent=bool(alpha.max() <= 3), flat=spread <= 4)
    if not data['flat']:
        # Only infer a silhouette when most of the perimeter has one backdrop.
        edge = np.concatenate([dual[0], dual[-1], dual[:, 0], dual[:, -1]])
        base = np.median(edge, axis=0)
        if np.mean(np.max(np.abs(edge-base), axis=1) < 14) >= .75:
            mask = np.max(np.abs(dual-base), axis=2) >= 30
            box = Image.fromarray(mask).getbbox()
            if box:
                h, w = mask.shape
                data['bounds'] = [round(v/n, 4) for v, n in zip(box, (w, h, w, h))]
                sides = dict(left=mask[:, 0], top=mask[0], right=mask[:, -1], bottom=mask[-1])
                data['edges'] = [key for key, side in sides.items() if side.sum() >= max(2, len(side)*.01)]
    return data, dual


def delta(a, b):
    # Either backdrop may conceal motion. Take the larger of the two changes.
    change = np.mean(np.abs(a-b), axis=(0, 1))
    return round(float(max(change[:3].mean(), change[3:].mean())/255), 5)


def inspect(variant, spec, size):
    rows = {}
    issues = list(variant.get("layout_issues",[]))
    thumbs = {}
    fps = spec['fps']
    samples = sorted(variant['frames'], key=lambda s: s['frame'])
    cuts = sorted(set(variant.get('cuts', spec.get('cuts', []))))
    if not samples:
        raise ValueError('每个方案至少需要一张 PNG')
    if any(type(k) is not int or k < 1 for k in cuts):
        raise ValueError('切点必须是大于零的全局帧号')

    def flag(code, k, message, severity='review', **extra):
        issues.append(dict(variant=variant['id'], code=code, severity=severity,
                           frame=k, scene=rows[k]['scene'] if k in rows else None,
                           message=message, **extra))

    prev = still = None
    static_issue = None
    for item in samples:
        k, scene = item['frame'], item['scene']
        if any(type(n) is not int or n < 0 for n in (k, scene)):
            raise ValueError('frame 和 scene 使用从 0 开始的整数')
        if k in rows:
            raise ValueError(f'同一方案的第 {k} 帧重复')
        with Image.open(item['path'], formats=['PNG']) as src:
            if src.size != (spec['width'], spec['height']):
                raise ValueError(f'第 {k} 帧尺寸 {src.size} 与声明的画幅不符')
            rgba = src.convert('RGBA')
            row, current = pixels(rgba)
            thumbs[k] = ImageOps.contain(rgba, size, Image.Resampling.LANCZOS)
        row.update(frame=k, scene=scene, seconds=round(k/fps, 5))
        rows[k] = row
        if row['flat']:
            flag('blank', k, '全透明或近乎全透明，请检查绘制时间。' if row['transparent']
                 else '画面近乎纯色，请核对淡入、淡出或背景。')
        if row.get('edges'):
            flag('edge_contact', k, '高反差内容触到画面边界，请核对是否被裁切。', sides=row['edges'])
        if prev is not None:
            value = row['delta'] = delta(previous, current)
            across = rows[prev]['scene'] != scene or any(prev < c <= k for c in cuts)
            if not across and value >= .28:
                flag('large_change', k, '同镜采样变化大，检查闪帧、突跳或快速运动。',
                     'review' if k == prev+1 else 'note', previous=prev, delta=value)
            if not across and value <= .001 and not row['flat']:
                if still is None:
                    still = prev
                if k-still >= math.ceil(.25*fps) and prev > still:
                    if static_issue:
                        static_issue['frame'] = k
                    else:
                        flag('static_samples', k, '同一镜头多次采样几乎一致，请核对动作或刻意定格。',
                             'note', first=still)
                        static_issue = issues[-1]
            else:
                still = static_issue = None
        previous = current
        prev = k

    seams = []
    for k in cuts:
        if k not in rows or k-1 not in rows:
            flag('missing_seam', k, '缺少切点相邻帧，没有生成该切点的叠帧。',
                 missing=[i for i in (k-1, k) if i not in rows])
            continue
        seams.append(dict(frame=k, seconds=rows[k]['seconds'], before=k-1,
                          delta=rows[k]['delta'], scenes=[rows[k-1]['scene'], rows[k]['scene']]))
    return dict(id=variant['id'], frames=list(rows.values()), issues=issues, seams=seams), thumbs


# A dark/light grid makes semitransparent and white artwork visible at a glance.
@lru_cache(maxsize=8)
def checker(size):
    tile = Image.new('RGB', size, '#555e6c')
    pen = ImageDraw.Draw(tile)
    for y in range(0, size[1], 16):
        for x in range(y % 32, size[0], 32):
            pen.rectangle((x, y, x+15, y+15), fill='#929ba8')
    return tile


@lru_cache(maxsize=12)
def font(size, bold=False, cjk=False):
    candidates = ([os.environ.get('KA_FONT_ZH'), 'Hiragino Sans GB.ttc', 'NotoSansCJK-Regular.ttc', 'msyh.ttc']
                  if cjk else [])
    candidates += (['Arial Bold.ttf','DejaVuSans-Bold.ttf'] if bold else ['Arial.ttf','DejaVuSans.ttf'])
    for face in candidates:
        if face:
            try:
                return ImageFont.truetype(face, size)
            except OSError:
                pass
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def poster(rows, columns, size, path, banner, spec):
    w, h = size
    pad, gap, top = 28, 16, 72
    width = (w+gap)*columns - gap + pad*2
    if width < 500:
        top += 24
    page = Image.new('RGB', (width, top+(h+45)*len(rows)+pad), '#101419')
    pen = ImageDraw.Draw(page)
    pen.text((pad, 21), banner, font=font(24, True), fill='#eeeeff')
    info = f"{spec['width']} x {spec['height']}   /   {spec['fps']:g} fps"
    if width < 500:
        pen.text((pad, 56), info, font=font(16), fill='#9aaabb', anchor='lt')
    else:
        pen.text((width-pad, 27), info, font=font(17), fill='#9aaabb', anchor='rt')
    for j, row in enumerate(rows):
        for i, cell in enumerate(row):
            if cell is None:
                continue
            thumb, left, right = cell
            x, y = pad+i*(w+gap), top+j*(h+45)
            face = font(16, True, not left.isascii())
            label = left
            while label and pen.textlength(label, font=face) > w-pen.textlength(right, font=font(15))-24:
                label = label[:-1]
            if label != left:
                label += '…'
            pen.text((x, y), label, font=face, fill='#72e2c8', anchor='lt')
            pen.text((x+w, y), right, font=font(15), fill='#acbaca', anchor='rt')
            plate = Image.alpha_composite(checker(thumb.size).convert('RGBA'), thumb)
            page.paste(plate, (x+(w-thumb.width)//2, y+25+(h-thumb.height)//2))
    page.save(path, quality=91, subsampling=0)


def boards(results, pixels_by_id, spec, out, size):
    display, pairs = [], []
    for ix, variant in enumerate(results, 1):
        label = f"{ix:02}  {variant['id']}"
        images = pixels_by_id[variant['id']]
        samples = []
        for f in variant['frames']:
            k = f['frame']
            samples.append((images[k], label, f"F{k}   {f['seconds']:.2f}s"))
        display.append(samples)
        for cut in variant['seams']:
            k = cut['frame']
            a, b = images[k-1], images[k]
            # PIL converts RGBA to premultiplied RGBa before mixing transparency.
            mixed = Image.blend(a.convert('RGBa'), b.convert('RGBa'), .5).convert('RGBA')
            pairs.append([(a, label, f'OUT   F{k-1}'), (mixed, 'OVERLAY', '50 / 50'),
                          (b, label, f'IN   F{k}')])
    if len(display)==1:
        samples = display[0]
        n = min(len(samples), 4 if size[1]>size[0] else 3)
        rows = [samples[i:i+n] for i in range(0, len(samples), n)]
    else:
        n = len(display)
        rows = [[col[i] if i<len(col) else None for col in display] for i in range(max(map(len,display)))]
    files = {}
    for base, lines, cols, banner in [('board', rows, n, 'Rex Video    /    Frames'),
                                      ('seams', pairs, 3, 'Rex Video    /    Cuts')]:
        files[base]=[]
        for i in range(0, len(lines), 7):
            name = base + ('' if i==0 else f'-{i//7+1}') + '.jpg'
            poster(lines[i:i+7], cols, size, out/name, banner, spec)
            files[base].append(name)
    return files


def review(spec, out):
    variants = spec['variants']
    ids = [v['id'] for v in variants]
    if not ids or any(not isinstance(i, str) or not i.strip() for i in ids) or len(set(ids))!=len(ids):
        raise ValueError('每个方案需要不同的非空 id')
    w, h, fps = spec['width'], spec['height'], spec['fps']
    if not all(type(n) is int and n>0 for n in (w,h)) or not math.isfinite(fps) or fps<=0:
        raise ValueError('无效画幅或帧率')
    scale = min(500/w, 440/h)
    size = max(240, round(w*scale)), max(110, round(h*scale))
    results, thumbs = [], {}
    for v in variants:
        result, thumbs[v['id']] = inspect(v, spec, size)
        results.append(result)
    files = boards(results, thumbs, spec, out, size)
    data = dict(width=w, height=h, fps=fps, variants=results, files=files,
                issues=[issue for v in results for issue in v['issues']],
                scope='像素测量只覆盖抽帧。布局检查覆盖实际渲染帧中的可读 DOM 文字框，不含画布内字形。需看图核实遮挡与设计意图。')
    (out/'report.json').write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)+'\n',
                                   encoding='utf-8')
    return data


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('spec', type=Path)
    cli.add_argument('out', type=Path)
    args = cli.parse_args()
    try:
        review(json.loads(args.spec.read_text(encoding='utf-8')), args.out)
    except (OSError, ValueError, KeyError, TypeError, OverflowError) as error:
        cli.error(str(error))

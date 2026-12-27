"""Compile Rex Video cutaways and picture-in-picture on the edited, caption-free video."""
import hashlib
import json
import math
import os
from fractions import Fraction
from pathlib import Path
import subprocess

# Integer ticks for 24/25/30/60 fps, NTSC rates, 90 kHz PTS and microsecond seeks.
TICKS = 720_000_000


def _number(value, name):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError(f'插镜 {name} 必须是有限数字')
    return value


def _probe(path):
    result = subprocess.run([
        'ffprobe', '-v', 'error', '-protocol_whitelist', 'file', '-select_streams', 'V:0',
        '-show_entries', 'stream=width,height,duration,start_time,sample_aspect_ratio:stream_side_data=rotation:format=format_name,start_time',
        '-of', 'json', str(path)], text=True, capture_output=True)
    if result.returncode:
        raise ValueError(f'无法读取本地插镜 {path.name}，{result.stderr[:200]}')
    info = json.loads(result.stdout)
    if not info['streams']:
        raise ValueError(f'{path.name} 无可用画面')
    stream = info['streams'][0]
    aspect = stream['width'] / stream['height']
    sar = stream.get('sample_aspect_ratio')
    if sar and sar not in ('0:1', 'N/A'):
        aspect *= float(Fraction(sar.replace(':', '/')))
    if any(side.get('rotation', 0) % 180 for side in stream.get('side_data_list', [])):
        aspect = 1 / aspect
    fmt = info['format']['format_name']
    if fmt in ('image2', 'png_pipe', 'jpeg_pipe', 'webp_pipe', 'bmp_pipe', 'tiff_pipe'):
        return aspect, None, 0
    if not stream.get('duration'):
        raise ValueError(f'{path.name} 无法确定视频流时长，请先转成 MP4 或静态 PNG')
    delay = float(stream.get('start_time', 0)) - float(info['format'].get('start_time', 0))
    return aspect, float(stream['duration']), delay


def _even(value):
    return max(2, 2 * round(value / 2))


def _box(layer, w, h, aspect):
    if layer['mode'] == 'full':
        return 0, 0, w, h
    if layer['mode'] != 'pip':
        raise ValueError('插镜 mode 只支持 full / pip')
    if 'rect' in layer:
        rect = layer['rect']
        if not isinstance(rect, list) or len(rect) != 4:
            raise ValueError('插镜 rect 应填 [左,上,宽,高] 画布占比')
        x, y, rw, rh = [_number(v, 'rect') for v in rect]
        if min(x, y) < 0 or min(rw*w, rh*h) < 2 or x+rw > 1.00000001 or y+rh > 1.00000001:
            raise ValueError('插镜 rect 超出画布或尺寸过小')
        x, y = 2*int(x*w/2), 2*int(y*h/2)
        return x, y, _even(rw*w), _even(rh*h)
    width = _number(layer.get('width', .34), 'width')
    if not .05 <= width <= .90:
        raise ValueError('插镜 width 应为画布宽度的 0.05–0.90')
    bw = _even(min(width*w, .60*h*aspect))
    bh = _even(bw/aspect)
    pos = layer.get('position', 'tr')
    # Adapted from MoviePy v2.2.1 compute_position (MIT, Copyright (c) 2015 Zulko).
    # Map named anchors into a safe rectangle, align to even pixels for 4:2:0.
    if pos not in ('tl', 'tr', 'bl', 'br', 'center'):
        raise ValueError('插镜 position 应填 tl / tr / bl / br / center')
    mx, my = _even(w*.04), _even(h*.05)
    x = {'l': mx, 'c': (w-bw)/2, 'r': w-bw-mx}[pos[-1] if pos != 'center' else 'c']
    y = {'t': my, 'c': (h-bh)/2, 'b': h-bh-_even(h*.22)}[pos[0]]
    return 2*int(x/2), 2*int(y/2), bw, bh


def _transform(layer, aspect, w, h):
    fit = layer.get('fit', 'cover')
    if fit not in ('cover', 'contain'):
        raise ValueError('插镜 fit 应填 cover / contain')
    # Explicit display aspect also handles anamorphic or rotated video.
    if (aspect > w/h) == (fit == 'cover'):
        sw, sh = _even(h*aspect), h
    else:
        sw, sh = w, _even(w/aspect)
    filters = [f'scale={sw}:{sh}:flags=lanczos', 'setsar=1', 'format=yuva444p']
    if (sw, sh) != (w, h):
        filters.append(f'crop={w}:{h}' if fit == 'cover' else f'pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=black')
    border = layer.get('border', layer['mode'] == 'pip')
    if not isinstance(border, bool):
        raise ValueError('插镜 border 应为布尔值')
    if border:
        filters.append(f'drawbox=c=white@0.85:t={max(1,round(min(w,h)*.006))}')
    return filters


def build(edit, clips, manifest, out_dir, *, first_input=None):
    """Return additional inputs, [brbase] -> final label chain and a relocatable manifest.

    Append args immediately after all cut video inputs and before the audio master
    or caption plates. Only external layers allocate an additional FFmpeg input.
    """
    root = Path.cwd()
    if not isinstance(manifest, dict):
        file = Path(manifest).expanduser().resolve(strict=True)
        root = file.parent
        manifest = json.loads(file.read_text(encoding='utf-8-sig'))
    layers = manifest.get('layers')
    if not isinstance(layers, list) or not layers or not all(isinstance(s, dict) for s in layers):
        raise ValueError('插镜清单需要非空 layers 数组')
    w, h, fps, frames = (edit[k] for k in ('width', 'height', 'fps', 'frames'))
    timeline = edit['timeline']
    if first_input is None:
        first_input = len(timeline)
    args, chain, resolved = [], [], []
    inputs = {}
    count = 0
    label = '[brbase]'
    main = [i for i, row in enumerate(layers) if row.get('source') == 'main']
    if main:
        chain.append(f'[brbase]split={len(main)+1}[brroot]' + ''.join(f'[brmain{i}]' for i in main))
        label = '[brroot]'
    for i, row in enumerate(layers):
        live = i in main
        item = dict(row)
        item.setdefault('mode', 'pip' if live else 'full')
        start, end = (_number(row.get(key), key) for key in ('start', 'end'))
        a, b = (round(Fraction(str(t))*fps) for t in (start, end))
        if not (0 <= start < end <= frames/fps+.000001 and 0 <= a < b <= frames):
            raise ValueError(f'第 {i+1} 层插镜超出成片或不足一帧')
        if any(seg.get('burned_in') and a < seg['to_frame'] and b > seg['from_frame'] for seg in timeline):
            raise ValueError(f'第 {i+1} 层覆盖原片硬字幕，请用 clean 和独立字幕重剪')
        offset = _number(row.get('in', 0), 'in')
        if offset < 0 or (bool(row.get('path')) + bool(row.get('source'))) != 1:
            raise ValueError('插镜需指定 path 或 source 其中之一，in 不能为负')
        if live:
            if offset:
                raise ValueError('主镜头小窗始终与主轨同步，请勿指定 in')
            aspect, duration = w/h, frames/fps
            feed = f'[brmain{i}]'
        else:
            if row.get('source'):
                if row['source'] not in clips:
                    raise ValueError(f"当前主轨未用到素材 {row['source']}，请用 path 指定本地文件")
                path = Path(clips[row['source']]['path'])
                item.pop('source')
            else:
                path = root / Path(row['path']).expanduser()
            path = path.resolve(strict=True)
            if not path.is_file():
                raise ValueError('插镜只能使用本地文件')
            item['path'] = key = os.path.relpath(path, Path(out_dir).resolve())
            if key not in inputs:
                with path.open('rb') as file:
                    digest = hashlib.file_digest(file, 'sha256').hexdigest()
                expected = manifest.get('input_sha256', {}).get(row.get('path'))
                if expected and expected != digest:
                    raise ValueError(f'{path.name} 内容已改变，若确定换片，请在清单中移除它的旧 input_sha256')
                inputs[key] = _probe(path), digest
            (aspect, duration, delay), _ = inputs[key]
            args += ['-threads', '1', '-protocol_whitelist', 'file']
            if duration is None:
                if offset:
                    raise ValueError('静态图不支持 in')
                args += ['-f', 'image2', '-pattern_type', 'none', '-framerate', str(fps)]
            else:
                if offset + (b-a)/fps > duration + .001:
                    raise ValueError(f'{path.name} 视频流长度 {duration:g} 秒不足以覆盖第 {i+1} 层')
                # Seek before the cut. Seeking directly to a time inside the last
                # source frame can yield no video at all, e.g. 24 -> 30 fps.
                seek = max(0, math.floor(offset+delay)-1)
                shift = round((offset+delay-seek)*TICKS)
                args += ['-ss', str(seek), '-t', f'{shift/TICKS+(b-a)/fps:.9f}']
            args += ['-i', str(path)]
            feed = f'[{first_input+count}:V:0]'
            count += 1
        x, y, bw, bh = _box(item, w, h, aspect)
        effects = _transform(item, aspect, bw, bh)
        if not live:
            if duration is None:
                effects += [f'tpad=stop_mode=clone:stop={b-a-1}']
            else:
                effects[:0] = [f'settb=1/{TICKS}', f'setpts=PTS-({shift})',
                               f'fps={fps}:start_time=0:round=up', 'tpad=stop_mode=clone:stop=2']
            effects += [f'trim=end_frame={b-a}', f'settb=1/{fps}', f'setpts=N+{a}']
        fade = row.get('fade_frames', 0)
        if type(fade) is not int or fade < 0 or 2*fade >= b-a:
            raise ValueError('插镜 fade_frames 须为非负整数，淡入淡出后至少保留一帧')
        if fade:
            first = a if live else 0
            effects += [f'fade=in:s={first}:n={fade}:alpha=1', f'fade=out:s={first+b-a-fade}:n={fade}:alpha=1']
        chain.append(feed + ','.join(effects) + f'[brin{i}]')
        # Never cut, stretch or repeat the underlying program. Gate on zero-based main frames.
        out = f'[brout{i}]'
        chain.append(f"{label}[brin{i}]overlay=x={x}:y={y}:format=yuv444:eof_action=pass:"
                     f"repeatlast=0:enable='gte(n,{a})*lt(n,{b})'{out}")
        label = out
        item.update(from_frame=a, to_frame=b, box_px=[x, y, bw, bh])
        resolved.append(item)
    report = dict(width=w, height=h, fps=fps, frames=frames, layers=resolved,
                  input_sha256={k: digest for k, (_, digest) in inputs.items()})
    dest = Path(out_dir) / 'broll.json'
    with dest.open('x', encoding='utf-8') as file:
        json.dump(report, file, ensure_ascii=False, indent=2, allow_nan=False)
        file.write('\n')
    return dict(args=args, count=count, filter=';'.join(chain), label=label, layers=resolved)

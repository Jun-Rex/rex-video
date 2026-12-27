"""Insert local pictures over an already cut Rex Video result. Reapply its original subtitle plates."""
import argparse
from fractions import Fraction
import json
import os
from pathlib import Path
import runpy
import subprocess
import time

HERE = Path(__file__).resolve().parent
build = runpy.run_path(str(HERE / '__init__.py'))['build']
assemble = runpy.run_path(str(HERE.parent / 'assemble.py'))
read, write, probe = (assemble[k] for k in ('read', 'write', 'probe'))


def audio_hash(path):
    return subprocess.check_output(['ffmpeg', '-nostdin', '-v', 'error', '-i', path, '-map', '0:a:0',
                                    '-c:a', 'copy', '-f', 'hash', '-hash', 'sha256', '-'], text=True).strip()


def overlay(src, manifest, out):
    started = time.monotonic()
    src, out = src.resolve(strict=True), out.resolve()
    root = src if src.is_dir() else src.parent
    clean = root / 'clean.mp4'
    if src not in (root, clean, root / 'film.mp4') or not clean.is_file():
        raise ValueError('请传 Rex Video result 目录或其中的 clean.mp4 / film.mp4，必须保留无字幕 clean.mp4')
    layout = read(root / 'layout.json')
    edit = read(root / 'edit.json')
    info = probe(clean)
    fps, frames = edit['fps'], edit['frames']
    if (not all(info[k] == layout[k] == edit[k] for k in ('frames', 'width', 'height'))
            or Fraction(info['frame_rate']) != fps or fps != layout['fps']):
        raise ValueError('净片规格与字幕布局、剪辑表不符')
    audio = clean if src.is_dir() else src
    soundtrack = info if audio == clean else probe(audio)
    if soundtrack['frames'] != frames or abs(soundtrack['duration']-info['duration']) > 1/fps:
        raise ValueError('带字片与净片时长不一致')
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise ValueError('请给新的空目录')
    clips = {}
    if (root / 'sources.json').is_file():
        for clip in assemble['catalog_of'](read(root / 'sources.json')):
            clips[clip['id']] = dict(path=str(root / clip['path']))
    b = build(edit, clips, manifest, out, first_input=1)
    args = assemble['FF'] + ['-threads', '2', '-i', clean] + b['args']
    idx = 1 + b['count']
    audio_idx = 0
    if audio != clean and soundtrack['audio']:
        args += ['-i', audio]
        audio_idx, idx = idx, idx+1
    chain = [f'[0:v:0]format=yuv444p,settb=1/{fps},setpts=N[brbase]', b['filter']]
    last = b['label']
    for i, plate in enumerate(layout['layers']):
        path = root / plate['path']
        args += ['-threads', '1', '-i', path]
        start, end, x, y = (int(plate[k]) for k in ('from_frame', 'to_frame', 'x', 'y'))
        if not 0 <= start < end <= frames:
            raise ValueError(f'第 {i+1} 条字幕超出净片范围')
        chain.append(f"{last}[{idx+i}:v:0]overlay={x}:{y}:enable='between(n,{start},{end-1})'[sub{i}]")
        last = f'[sub{i}]'
    film = out / 'film.mp4'
    args += ['-filter_complex', ';'.join(chain), '-map', last]
    if soundtrack['audio']:
        args += ['-map', f'{audio_idx}:a:0', '-c:a', 'copy']
    args += ['-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '16',
             '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_trc', 'bt709', '-color_primaries', 'bt709',
             '-movflags', '+faststart', film]
    assemble['run'](args)
    final = probe(film)
    if any(final[k] != info[k] for k in ('frames', 'width', 'height', 'frame_rate')):
        raise ValueError('成片尺寸、帧率或总帧数变化')
    before = audio_hash(audio) if soundtrack['audio'] else None
    after = audio_hash(film) if final['audio'] else None
    if before != after:
        raise ValueError('主音轨压缩流校验未通过')
    report = dict(input=os.path.relpath(src, out), caption_count=len(layout['layers']),
                  layers=len(b['layers']), output=final, original_audio=before, film_audio=after,
                  elapsed_s=round(time.monotonic()-started, 3))
    write(out / 'qc.json', report)
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('result', 'manifest', 'out'):
        parser.add_argument(name, type=Path)
    a = parser.parse_args()
    try:
        print(json.dumps(overlay(a.result, a.manifest, a.out), ensure_ascii=False))
    except (ValueError, OSError, RuntimeError, KeyError, subprocess.CalledProcessError) as exc:
        raise SystemExit(str(exc)) from exc

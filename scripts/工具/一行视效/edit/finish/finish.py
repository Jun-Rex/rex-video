#!/usr/bin/env python3
"""从 Rex Video 完成的任务制作独立竖版或光圈转场，保留原声与字幕时点。"""
import argparse
import hashlib
from pathlib import Path
import runpy
import shutil
import subprocess
import time

HERE = Path(__file__).resolve().parent
ka = runpy.run_path(str(HERE.parent / 'assemble.py'))
rf = runpy.run_path(str(HERE / 'reframe.py'))
iris = runpy.run_path(str(HERE / 'iris.py'))
read, write = ka['read'], ka['write']


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def audio(path):
    if not ka['probe'](path)['audio']:
        return None
    return ka['run'](['ffmpeg', '-nostdin', '-v', 'error', '-threads', '1', '-i', path,
                      '-map', '0:a:0', '-c:a', 'copy', '-f', 'hash', '-hash', 'sha256', '-']).strip()


def read_job(job):
    for result in (job / 'render/result', job / 'result', job):
        if (result / 'edit.json').is_file():
            return result
    raise ValueError('找不到已完成任务的 edit.json，请指定 Rex Video 任务目录或 result 目录')


def plates_for(result, out, edit, cues, resize):
    """Keep exact original plates when the canvas is unchanged."""
    if not cues:
        return []
    (out / 'plates').mkdir()
    if resize:
        return ka['render_plates'](edit, {}, cues, out)
    layers = read(result / 'layout.json')['layers']
    for i, (cue, plate) in enumerate(zip(cues, layers, strict=True)):
        if any(cue[k] != plate[k] for k in ('from_frame', 'to_frame')):
            raise ValueError(f'第 {i+1} 句时点与原字板不符')
        name = f'plates/{i:04}.png'
        shutil.copyfile(result / name, out / name)
    return layers


def composite(result, out, edit, clips, tracks, effect, layers):
    """Stream-copy finished audio. An iris goes below the exact caption layer."""
    fps = edit['fps']
    args = list(iris['FF'])
    if tracks:
        inputs = ka['input_args'](edit, clips, video=True)
        for i, token in enumerate(inputs):
            if token == '-threads':
                inputs[i+1] = '1'
        args += inputs
        def crop(i, w, h):
            return rf['crop_filter'](tracks['shots'][i], w, h)
        graph, label = ka['graph'](edit, clips, False, cropper=crop)
        offset = len(edit['timeline'])
    else:
        clean = result / 'clean.mp4'
        if iris['probe'](clean) != iris['probe'](result / 'film.mp4'):
            raise ValueError('净片与成片的时基或尺寸不同')
        args += ['-threads', '1', '-i', clean]
        graph, label, offset = f'[0:v]settb=1/{fps},setpts=N[v]', '[v]', 1
    chain = [graph]
    if effect:
        label, offset = iris['attach'](args, chain, label, offset, effect, out / 'iris',
                                      fmt='yuv444' if tracks else 'yuv420')
    for i, layer in enumerate(layers):
        args += ['-threads', '1', '-i', out / 'plates' / f'{i:04}.png']
        dest = f'[plate{i}]'
        chain.append(f"{label}[{offset}:v]overlay={int(layer['x'])}:{int(layer['y'])}:"
                     f"enable='between(n,{int(layer['from_frame'])},{int(layer['to_frame'])-1})'{dest}")
        label = dest
        offset += 1
    args += ['-threads', '1', '-i', result / 'film.mp4']
    ka['run'](args + ['-filter_complex', ';'.join(chain), '-map', label, '-map', f'{offset}:a:0?',
                     '-c:a', 'copy', '-r', str(fps), '-fps_mode', 'cfr', '-c:v', 'libx264',
                     '-threads', '2', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p',
                     '-colorspace', 'bt709', '-color_trc', 'bt709', '-color_primaries', 'bt709',
                     '-movflags', '+faststart', out / 'film.mp4'])


def finish(args):
    t = time.monotonic()
    result, out = read_job(args.job.resolve()), args.out.resolve()
    source = result / 'film.mp4'
    plan, captions = read(result / 'edit.json'), read(result / 'captions.json')
    geom = ('width', 'height', 'fps', 'frames')
    original = iris['probe'](source)
    if any(original[k] != plan[k] for k in geom):
        raise ValueError('原片与时间线的尺寸、帧率或总帧数不符')
    resize = args.portrait and plan['width'] > plan['height']
    edit = dict(plan)
    if resize:
        if plan.get('regions'):
            raise ValueError('横版含有手动保护区，不能直接把保护区沿用到竖版')
        edit.update(width=plan['height'], height=plan['width'])
    out.mkdir(parents=True)
    tracks, clips, effect = None, {}, None
    if args.portrait:
        compiled, clips, cues = ka['compile_edit'](edit, read(result / 'sources.json'), result)
        if compiled['timeline'] != plan['timeline'] or cues != captions['cues']:
            raise ValueError('原片重新编译时切点或字幕不符，已停止')
        tracks = rf['build'](edit, clips)
        write(out / 'reframe.json', tracks)
        if not resize and not any(s['mode'] in ('hold', 'follow') for s in tracks['shots']):
            tracks = None
    if args.iris is not None:
        effect = iris['prepare'](edit, args.iris, out / 'iris', duration=args.duration,
                                 palette=args.palette, hub=args.hub, strict=True)
    active = bool(tracks or (effect and effect['mode'] == 'iris'))
    film = out / 'film.mp4'
    write(out / 'edit.json', edit)
    shutil.copyfile(result / 'captions.json', out / 'captions.json')
    if (result / 'film.srt').is_file():
        shutil.copyfile(result / 'film.srt', out / 'film.srt')
    if active:
        layers = plates_for(result, out, edit, captions['cues'], resize)
        write(out / 'layout.json', {**{k: edit[k] for k in geom}, 'layers': layers})
        composite(result, out, edit, clips, tracks, effect, layers)
    else:
        shutil.copyfile(source, film)
    specs = iris['probe'](film)
    old, new = audio(source), audio(film)
    if any(specs[k] != edit[k] for k in geom) or old != new:
        raise ValueError('帧数、尺寸、帧率或原声核验失败')
    record = dict(mode='composite' if active else 'passthrough', video=specs,
                  source_sha256=sha(source), output_sha256=sha(film), audio_hash=new,
                  captions_sha256=sha(out / 'captions.json'), portrait=bool(tracks),
                  iris=effect, elapsed_s=round(time.monotonic()-t, 3))
    write(out / 'finish.json', record)
    print(record['mode'], film)
    if effect:
        print('iris', effect['mode'], effect['reason'] or '')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('job', type=Path)
    parser.add_argument('out', type=Path, help='新建目录')
    parser.add_argument('--portrait', action='store_true', help='从原素材重新取竖幅')
    parser.add_argument('--iris', type=int, metavar='N', help='直切入场镜号，从 2 开始')
    parser.add_argument('--duration', type=float, default=.5, help='光圈秒数')
    parser.add_argument('--palette', choices=('indigo', 'jade'), default='indigo')
    parser.add_argument('--hub', action='store_true', help='中央立体轮毂')
    args = parser.parse_args()
    if not args.portrait and args.iris is None:
        parser.error('需要 --portrait 或 --iris N')
    try:
        finish(args)
    except (ValueError, OSError, KeyError, RuntimeError, subprocess.SubprocessError) as exc:
        parser.error(str(exc))


if __name__ == '__main__':
    main()

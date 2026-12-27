"""只读采样本机 SDR 来源，按整条时间线拟合一次，导出通用 cube。"""
from pathlib import Path
from functools import cache
from fractions import Fraction
import hashlib
import io
import json
import math
import runpy
import subprocess
import sys
import time

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
entry = runpy.run_path(str(HERE/'__init__.py'))
grade = runpy.run_path(str(HERE/'grade.py'))
photo = runpy.run_path(str(HERE.parents[1]/'catalog/photo/still.py'))
FF = ['ffmpeg', '-nostdin', '-v', 'error', '-n', '-threads', '1', '-filter_threads', '2']
STILLS = entry['STILLS']


@cache
def probe(path):
    info = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-protocol_whitelist', 'file', '-select_streams', 'v:0',
        '-show_entries', 'stream=duration,avg_frame_rate,nb_frames,color_transfer,color_primaries:format=duration',
        '-of', 'json', path]))
    video = info['streams'][0]
    if video.get('color_transfer') in ('smpte2084', 'arib-std-b67') or video.get('color_primaries') == 'bt2020':
        raise ValueError('仅支持 SDR，请先将广色域或 HDR 视频转换到 BT.709')
    duration = float(video.get('duration') or info['format']['duration'])
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError('视频时长无效')
    rate = video.get('avg_frame_rate')
    period = 1 / float(Fraction(rate)) if rate and rate not in ('0', '0/0') else .04
    return duration, period, int(video.get('nb_frames') or 0)


def sample(path, sec):
    if Path(path).suffix.casefold() in STILLS:
        pic, _ = photo['read_image'](path, (480, 480))
    else:
        raw = subprocess.check_output(FF + ['-protocol_whitelist','file','-ss',f'{sec:.6f}','-i',path,
              '-map','0:v:0','-an','-sn','-dn','-frames:v','1','-vf',
              'scale=480:480:flags=area:force_original_aspect_ratio=decrease,format=rgb24',
              '-c:v','png','-f','image2pipe','pipe:1'])
        if not raw:
            raise ValueError('未能读到所选位置的视频帧')
        pic = Image.open(io.BytesIO(raw)).convert('RGB')
    pic.thumbnail((480, 480), Image.Resampling.LANCZOS)
    return pic


def collect(rows, count):
    lengths = []
    for row in rows:
        if Path(row['path']).suffix.casefold() in STILLS:
            lengths.append(1.)
            continue
        duration, period, total = probe(row['path'])
        if len(rows) == 1 and total:
            count = min(count, total)
        row.setdefault('start', 0)
        row.setdefault('end', duration)
        lengths.append(row.get('duration', duration))
    bounds = np.cumsum([0, *lengths])
    n = 1 if len(rows)==1 and 'end' not in rows[0] else max(count, min(len(rows), 12))
    frames, records = [], []
    for stamp in (np.arange(n) + .5) * bounds[-1] / n:
        idx = int(np.searchsorted(bounds[1:], stamp, side='right'))
        row = rows[idx]
        t = (stamp - bounds[idx]) / lengths[idx]
        sec = float(row.get('start', 0) + (row.get('end', 0)-row.get('start', 0))*t)
        if 'end' in row:
            duration, period, _ = probe(row['path'])
            # Accurate seeking selects the next frame. Never start a seek past the
            # last display timestamp, including one-frame clips.
            sec = max(row['start'], min(sec, min(duration, row['end'])-period-.000002))
        picture = sample(row['path'], sec)
        frames.append(picture)
        records.append(dict(segment=idx, seconds=round(sec, 6)))
    return frames, records


def pixels(frames):
    arrays = []
    for im in frames:
        # Equal area per sample regardless of orientation. Ignore black borders.
        a = np.asarray(im.resize((112, 80), Image.Resampling.BOX), dtype=float).reshape(-1, 3) / 255
        active = (a.max(axis=1) > .02) & (a.min(axis=1) < .988)
        if active.mean() >= .025:
            arrays.append(a[active])
    if arrays:
        return np.vstack(arrays)
    return np.zeros((1, 3))


def stats(frames):
    values = pixels(frames)
    y = values @ grade['LUMA']
    return dict(rgb=np.round(values.mean(axis=0), 6).tolist(),
                y05_50_95=np.round(np.percentile(y,[5,50,95]),6).tolist(),
                colorfulness=round(float(np.mean(np.ptp(values, axis=1))), 6))


def apply_image(pic, lut):
    vf = entry['filter_graph'](lut, rgb_only=True)
    raw = subprocess.check_output(FF+['-f','rawvideo','-pixel_format','rgb24','-video_size',
           f'{pic.width}x{pic.height}','-i','pipe:0','-vf',vf,'-frames:v','1','-f','rawvideo',
           '-pix_fmt','rgb24','pipe:1'], input=pic.tobytes())
    return Image.frombytes('RGB', pic.size, raw)


def render_standalone(path, folder, lut):
    if Path(path).suffix.casefold() in STILLS:
        pic, info = photo['read_image'](path, (65536, 65536))
        apply_image(pic, lut).save(folder/'graded.png')
        return dict(output='graded.png', photo=info)
    vf = entry['filter_graph'](lut) + ',pad=ceil(iw/2)*2:ceil(ih/2)*2,format=yuv420p'
    subprocess.run(FF+['-protocol_whitelist','file','-i',path,'-map','0:v:0','-an','-sn','-dn',
           '-map_metadata','-1','-map_chapters','-1','-vf',vf,'-fps_mode','passthrough',
           '-c:v','libx264','-threads','2','-preset','veryfast','-crf','16','-movflags','+faststart',
           str(folder/'graded.mp4')], check=True)
    return dict(output='graded.mp4', audio=False)


def comparison(frames, lut, folder):
    indices = np.linspace(0, len(frames)-1, min(len(frames), 3)).round().astype(int)
    before = [frames[i] for i in indices]
    after = [apply_image(pic, lut) for pic in before]
    w, h = max(p.width for p in before), max(p.height for p in before)
    sheet = Image.new('RGB', (w*2+4, h*len(before)+4*(len(before)-1)), (15,17,20))
    for i, pair in enumerate(zip(before, after)):
        for j, pic in enumerate(pair):
            sheet.paste(pic, (j*(w+4)+(w-pic.width)//2, i*(h+4)+(h-pic.height)//2))
    sheet.save(folder/'comparison.jpg', quality=96, subsampling=0)
    return dict(samples=indices.tolist(), before=stats(before), after=stats(after))


def run(rows, reference, folder, strength, standalone):
    t = time.monotonic()
    folder = Path(folder)
    lut = folder/'look.cube'
    ref, ref_times = collect([dict(path=reference)], 5)
    source, source_times = collect(rows, 7)
    spec = grade['fit'](pixels(source), pixels(ref), strength)
    grade['export'](lut, spec)
    with Path(reference).open('rb') as f:
        reference_sha = hashlib.file_digest(f, 'sha256').hexdigest()
    report = dict(method='Rex Video SDR static LUT v1', grid=grade['N'], source_samples=source_times,
                  reference_samples=ref_times, reference_stats=stats(ref), reference_sha256=reference_sha, fit=spec,
                  lut_sha256=hashlib.sha256(lut.read_bytes()).hexdigest(),
                  comparison=comparison(source, lut, folder))
    if not spec['reliability']:
        report['warning']='参考片有效明暗层次不足，使用恒等 LUT，建议更换参考片'
    if standalone:
        report.update(render_standalone(rows[0]['path'], folder, lut))
    report['elapsed'] = round(time.monotonic()-t, 3)
    with (folder/'report.json').open('x', encoding='utf8') as f:
        json.dump(report, f, ensure_ascii=False, allow_nan=False, indent=2)


if __name__ == '__main__':
    run(**json.load(sys.stdin))

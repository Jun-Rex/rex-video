"""Encode straight-alpha PNG frames with local FFmpeg. No model or network service."""
import json
from fractions import Fraction
from pathlib import Path
import re
import struct
import subprocess

FFMPEG = ['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-n']
RATE = 48000
STATS = 'alphaextract,format=gray,signalstats,metadata=mode=print:file=-'


def _run(cmd, cwd=None):
    result = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding='utf-8', errors='replace')
    if result.returncode:
        raise RuntimeError(f'{cmd[0]} 导出或解码失败 ' + result.stderr.strip()[-1200:])
    return result.stdout


def _check_sequence(frames, width, height, count):
    # image2 stops silently at the first missing frame, or rescales a later size change.
    header = b'\x89PNG\r\n\x1a\n\0\0\0\rIHDR' + struct.pack('>II', width, height)
    if len(list(frames.glob('[0-9]' * 6 + '.png'))) != count:
        raise ValueError('PNG 序列数量与 frame_count 不符')
    for i in range(count):
        path = frames / f'{i:06d}.png'
        if not path.is_file() or path.is_symlink():
            raise ValueError(f'缺少本地 PNG 帧 {path.name}')
        with path.open('rb') as fh:
            if fh.read(len(header)) != header:
                raise ValueError(f'PNG 帧格式或尺寸不符 {path.name}')


def _alpha(log, count):
    # Measure actual alpha pixels. Default VP9 decoders can omit a real alpha stream.
    cols = [re.findall(r'lavfi\.signalstats\.Y' + key + r'=([\d.]+)', log)
            for key in ('MIN', 'MAX', 'AVG')]
    if any(len(column) != count for column in cols):
        raise RuntimeError('未读到每一帧的透明通道')
    rows = list(zip(*[list(map(float, column)) for column in cols]))
    lo, hi = min(map(min, rows)), max(map(max, rows))
    return dict(min=int(lo), max=int(hi), frames=count,
                opaque=lo == 255, invisible=hi == 0,
                transparent_frames=sum(row[0] < 255 for row in rows)), rows


def _probe(path, expected, has_audio):
    args = ['ffprobe', '-v', 'error', '-protocol_whitelist', 'file']
    streams = json.loads(_run([*args, '-count_frames', '-show_entries',
        'stream=codec_type,codec_name,pix_fmt,width,height,avg_frame_rate,nb_read_frames,sample_rate,channels:format=duration',
        '-of', 'json', path]))
    video = next(s for s in streams['streams'] if s['codec_type'] == 'video')
    actual = (video['width'], video['height'], Fraction(video['avg_frame_rate']), int(video['nb_read_frames']))
    seconds = float(streams['format']['duration'])
    duration = expected[3] / expected[2]
    # Matroska uses millisecond timestamps and may include Opus pre-skip.
    if actual != expected or abs(seconds - duration) > (.010 if path.suffix == '.webm' else .001):
        raise RuntimeError(f'{path.name} 尺寸、帧数、帧率或时长不符 {actual} {seconds}s')
    audio = next((s for s in streams['streams'] if s['codec_type'] == 'audio'), None)
    if bool(audio) != has_audio:
        raise RuntimeError(f'{path.name} 音轨数量不符')
    if audio:
        output = _run([*args, '-select_streams', 'a:0', '-show_entries', 'frame=nb_samples',
                       '-of', 'csv=p=0', path])
        n = sum(int(x) for x in re.findall(r'^(\d+)', output, re.MULTILINE))
        if int(audio['sample_rate']) != RATE or n != round(duration * RATE):
            raise RuntimeError(f'{path.name} 音频有效样本数不符，收到 {n}，需要 {round(duration * RATE)}')
        audio['samples'] = n
    return dict(duration=seconds, video=video, audio=audio)


def encode(frames: Path, out: Path, spec: dict) -> dict:
    """Return MP4 preview and requested master. Keep source frames intact."""
    frames, out = Path(frames).resolve(strict=True), Path(out).resolve(strict=True)
    dims = tuple(spec[k] for k in ('width', 'height', 'fps', 'frame_count'))
    if any(type(v) is not int or v < 1 for v in dims):
        raise ValueError('width / height / fps / frame_count 须为正整数')
    w, h, fps, count = dims
    fmt, bg = spec.get('format', 'mp4'), spec.get('background', '#000000')
    if fmt not in ('mp4', 'mov', 'webm', 'png') or not re.fullmatch('#[0-9a-fA-F]{6}', bg):
        raise ValueError('格式可选 mp4、mov、webm、png。预览底色需要 #RRGGBB')
    preview = out / 'film.mp4'
    master = frames if fmt == 'png' else out / f'film.{fmt}'
    report = out / 'encode.json'
    transparent = fmt in ('mov', 'webm')
    if any(p.exists() or p.is_symlink() for p in (preview, report, *([master] if transparent else []))):
        raise FileExistsError('导出目录已有同名文件，请使用新目录')
    _check_sequence(frames, w, h, count)
    args = [*FFMPEG, '-filter_complex_threads', '2', '-threads', '2', '-f', 'image2',
            '-protocol_whitelist', 'file', '-c:v', 'png', '-framerate', str(fps),
            '-start_number', '0', '-start_number_range', '1', '-i', '%06d.png']
    pix = 'yuv444p' if w % 2 or h % 2 else 'yuv420p'
    r, g, b = bytes.fromhex(bg[1:])
    graph = [
        '[0:v]format=rgba,split=' + ('4[main]' if transparent else '3') + '[layer][color][measure]',
        f'[measure]{STATS}[audit]',
        f'[color]lutrgb=r={r}:g={g}:b={b}:a=255[bg]',
        f'[bg][layer]overlay=format=rgb:alpha=straight:shortest=1,format={pix}[flat]',
    ]
    if fmt == 'webm':
        # Preserve 8-bit alpha exactly. swscale's direct RGBA→YUVA conversion
        # can turn alpha 254 into 255 even when the VP9 encoder is lossless.
        graph.extend(['[main]split[rgb][alpha]', '[rgb]format=yuv420p[yuv]',
                      '[alpha]alphaextract[mask]', '[yuv][mask]alphamerge[vp9]'])
    has_audio = bool(spec.get('audio'))
    samples = round(count / fps * RATE)
    if has_audio:
        wav = Path(spec['audio'])
        if not wav.is_absolute() or not wav.is_file() or wav.suffix.lower() != '.wav':
            raise ValueError('需要授权的本地 WAV 文件绝对路径')
        args += ['-protocol_whitelist', 'file', '-f', 'wav', '-i', wav]
        # Keep the audio timeline independent of RGB/RGBA filter reinitialization.
        audio_filter = f'aresample={RATE},apad=whole_len={samples},atrim=end_sample={samples},asetpts=N/SR/TB'
    args += ['-filter_complex', ';'.join(graph), '-map', '[flat]', '-c:v', 'libx264',
             '-threads', '2', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', pix]
    if has_audio:
        args += ['-map', '1:a:0', '-af', audio_filter, '-c:a', 'aac', '-b:a', '192k']
    args += ['-movie_timescale', str(RATE), '-movflags', '+faststart', preview]
    if transparent:
        args += ['-map', '[vp9]' if fmt == 'webm' else '[main]', '-threads', '2']
        if fmt == 'mov':
            args += ['-c:v', 'prores_ks', '-profile:v', '4', '-alpha_bits', '16',
                     '-pix_fmt', 'yuva444p10le', '-movie_timescale', str(RATE)]
        else:
            args += ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0',
                     '-lossless', '1', '-cpu-used', '6', '-row-mt', '1']
        if has_audio:
            args += ['-map', '1:a:0', '-af', audio_filter, '-c:a', 'pcm_s24le' if fmt == 'mov' else 'libopus']
        args.append(master)
    log = _run([*args, '-map', '[audit]', '-f', 'null', '-'], cwd=frames)
    alpha, source_rows = _alpha(log, count)
    checks = {'preview': _probe(preview, dims, has_audio)}
    if transparent:
        checks['master'] = _probe(master, dims, has_audio)
        decoder = ['-c:v', 'libvpx-vp9'] if fmt == 'webm' else []
        decoded = _run([*FFMPEG, '-threads', '2', *decoder, '-protocol_whitelist', 'file',
                        '-i', master, '-an', '-filter_threads', '2', '-vf', STATS, '-f', 'null', '-'])
        target, encoded_rows = _alpha(decoded, count)
        error = max(abs(x-y) for a,b in zip(source_rows, encoded_rows) for x,y in zip(a,b))
        if error > 2 or (alpha['opaque'] != target['opaque'] or alpha['invisible'] != target['invisible']):
            raise RuntimeError(f'透明通道未通过解码核验，逐帧极值或均值最大偏差 {error:.3f}')
        alpha.update(decoded=target, max_stat_error=round(error, 4))
    review = []
    if alpha['invisible']:
        review.append('整条画面全透明，预览仅有底色，请检查场景。')
    if alpha['opaque'] and fmt != 'mp4':
        review.append('原始帧全部不透明。如需透明素材，请去掉场景自带背景。')
    receipt = dict(video=str(preview), master=str(master), format=fmt, width=w, height=h,
                   fps=fps, frame_count=count, seconds=count/fps, background=bg,
                   alpha=alpha, probe=checks, review=review)
    with report.open('x', encoding='utf-8') as fh:
        json.dump(receipt, fh, ensure_ascii=False, indent=2, allow_nan=False)
    return receipt

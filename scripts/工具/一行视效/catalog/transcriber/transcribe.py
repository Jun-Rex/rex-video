#!/usr/bin/env python3
"""Rex Video 本地听写。按用户配置调用识别器，校字后再剪辑。"""
import argparse
import hashlib
import json
import math
import os
import runpy
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from time import perf_counter

HERE = Path(__file__).resolve().parent
HOST = HERE.parents[2] / '流程脚本/宿主机.py'
DENY_NETWORK = ['/usr/bin/sandbox-exec', '-p', '(version 1)(allow default)(deny network*)']


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def write(path, data):
    with path.open('x', encoding='utf-8') as f:
        if isinstance(data, str):
            f.write(data)
        else:
            json.dump(data, f, indent=2, ensure_ascii=False, allow_nan=False)
            f.write('\n')


def call(argv, **kwargs):
    # Includes subprocesses of the ASR runtime. Never continue without OS isolation.
    if sys.platform != 'darwin':
        raise RuntimeError('此入口需 macOS 禁网沙盒，未启动识别')
    p = subprocess.run([*DENY_NETWORK, *argv], capture_output=True, **kwargs)
    if p.returncode:
        raise RuntimeError(p.stderr.decode('utf-8', 'replace').strip() or f'运行失败，退出码 {p.returncode}')
    return p.stdout


def probe_media(source, run):
    cmd = ['ffprobe', '-v', 'error', '-protocol_whitelist', 'file',
           '-show_entries', 'stream=codec_type,start_time,duration:'
           'stream_disposition=attached_pic:format=duration', '-of', 'json', source]
    probe = json.loads(run(cmd))
    audio = next((s for s in probe['streams'] if s['codec_type'] == 'audio'), None)
    if not audio:
        raise ValueError('输入没有音轨')
    video = next((s for s in probe['streams'] if s['codec_type'] == 'video'
                  and not s.get('disposition', {}).get('attached_pic')), None)
    offset = 0
    if video:
        offset = float(audio.get('start_time', 0)) - float(video.get('start_time', 0))
    duration = float((video or audio).get('duration') or probe['format'].get('duration') or 0)
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError('无法取得媒体时长')
    return dict(time_origin='video' if video else 'audio', audio_offset=round(offset, 6),
                duration=duration)


def decode(source, run=call):
    """Align PCM to first video PTS. Ignore cover art on audio-only material."""
    media = probe_media(source, run)
    offset = media['audio_offset']
    cmd = ['ffmpeg', '-v', 'error', '-xerror', '-nostdin', '-threads', '1', '-hwaccel', 'none',
           '-protocol_whitelist', 'file', '-i', source, '-map', '0:a:0', '-vn', '-sn', '-dn',
           '-filter_threads', '1', '-ac', '1', '-ar', '16000',
           '-af', f'asetpts=PTS-STARTPTS+({offset})/TB,aresample=16000:async=1:first_pts=0']
    if media['time_origin'] == 'video':
        cmd.extend(['-t', str(media['duration'])])
    pcm = run([*cmd, '-f', 'f32le', '-'])
    if not pcm or not pcm.strip(b'\0'):
        raise ValueError('音轨为空或全零静音')
    length = len(pcm) / 64000
    if media['time_origin'] == 'audio':
        media['duration'] = length
    return pcm, dict(media, decoded_seconds=length, pcm_hz=16000,
                     pcm_sha256=hashlib.sha256(pcm).hexdigest())


def local_runtime():
    host = runpy.run_path(str(HOST)) if HOST.is_file() else {}
    if host.get('ON_VM'):
        raise ValueError('请在已装语音环境的宿主机本地运行')
    python = (os.getenv('REX_VIDEO_ASR_PYTHON') or os.getenv('KA_ASR_PYTHON')
              or host.get('VOICE_PY') or sys.executable)
    spec = json.loads((HERE / 'SOURCES.json').read_text(encoding='utf-8'))['weights']
    default = (host.get('HF_HUB', Path.home() / '.cache/huggingface/hub')
               / ('models--' + spec['model'].replace('/', '--')) / 'snapshots' / spec['revision'])
    folder = Path(os.getenv('REX_VIDEO_WHISPER_DIR') or os.getenv('KA_WHISPER_DIR') or default).expanduser()
    if not folder.is_dir():
        raise ValueError('缺少本地 Whisper large-v3 快照，请指定 REX_VIDEO_WHISPER_DIR，未下载任何权重')
    return python, folder


def recognize(pcm, prompt, threads):
    python, folder = local_runtime()
    req = json.dumps(dict(model=str(folder), prompt=prompt, threads=threads)).encode() + b'\n'
    env = dict(os.environ, ORT_DISABLE_TELEMETRY='1', DO_NOT_TRACK='1',
               HF_HUB_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1',
               TOKENIZERS_PARALLELISM='false', OMP_NUM_THREADS=str(threads), OPENBLAS_NUM_THREADS='1',
               VECLIB_MAXIMUM_THREADS='1', MKL_NUM_THREADS='1')
    return json.loads(call([python, '-IB', HERE / 'recognize.py'], input=req + pcm, env=env))


def command_argv():
    """Only trusted user configuration can select the program. Never parse a prompt as code."""
    try:
        argv = json.loads(os.getenv('REX_VIDEO_ASR_COMMAND', 'null'))
    except json.JSONDecodeError:
        raise ValueError('REX_VIDEO_ASR_COMMAND 需要 JSON 字符串数组') from None
    if not isinstance(argv, list) or not argv or not all(
            isinstance(a, str) and '\0' not in a for a in argv):
        raise ValueError('REX_VIDEO_ASR_COMMAND 需要非空的 JSON 字符串数组')
    exe = Path(argv[0])
    if not exe.is_absolute() or not exe.is_file() or not os.access(exe, os.X_OK):
        raise ValueError('REX_VIDEO_ASR_COMMAND 首项需要本机可执行文件的绝对路径')
    if os.name == 'nt' and exe.suffix.lower() in ('.bat', '.cmd'):
        raise ValueError('请使用可执行程序，例如 Python 解释器，不使用批处理命令')
    return argv


def command_result(argv, source, raw, duration):
    # Run exactly one configured process. Do not log possible secrets from its arguments or output.
    sandbox = sys.platform == 'darwin'
    cmd = [*(DENY_NETWORK if sandbox else []), *argv, source, raw]
    env = dict(os.environ, HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1',
               HF_HUB_DISABLE_TELEMETRY='1', DO_NOT_TRACK='1')
    proc = subprocess.run(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL, env=env)
    if proc.returncode:
        raise RuntimeError(f'自定义识别命令退出码 {proc.returncode}，请检查本地依赖与输入、输出参数')
    if raw.is_symlink() or not raw.is_file():
        raise ValueError('自定义识别命令未在末参数指定的位置写出普通 UTF-8 SRT 文件')
    rows = runpy.run_path(str(HERE / 'align.py'))['approved_rows'](raw, duration)
    for row in rows:
        row.update(w=[], probabilities=[])
    return dict(segs=rows, meta=dict(timing_source='subtitle', raw_sha256=digest(raw),
                 network='macOS sandbox deny network*' if sandbox else 'user-managed'))


def stamp(ms):
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'


def mk_srt(rows, duration):
    blocks = []
    last = 0
    for i, row in enumerate(rows, 1):
        a, b = round(row['s'] * 1000), min(round(row['e'] * 1000), round(duration * 1000))
        text = ' '.join(row['t'].split())
        if not text or a < last or a >= b:
            raise ValueError(f'第 {i} 条为空、重叠或越界，请核对原始转写')
        blocks.append(f'{i}\n{stamp(a)} --> {stamp(b)}\n{text}\n')
        last = b
    if not blocks:
        raise ValueError('未识别到人声，请检查首音轨，未生成空字幕')
    return '\n'.join(blocks)


def transcribe(source, outdir, prompt='', threads=2):
    """Return local paths only. No overwrite, no automatic correction or clip decisions."""
    started = perf_counter()
    source = Path(source).expanduser().resolve(strict=True)
    if not source.is_file() or type(threads) is not int or not 1 <= threads <= 4:
        raise ValueError('需要本地普通文件和 1 到 4 个 CPU 线程')
    out = Path(outdir).expanduser().absolute()
    out.mkdir(parents=True, exist_ok=False)
    paths = dict(srt=out / 'transcript.srt', json=out / 'transcript.json', meta=out / 'meta.json')
    backend = os.getenv('REX_VIDEO_ASR', 'off')
    meta = dict(started_at=datetime.now().astimezone().isoformat(timespec='seconds'),
                reviewed=False, stage='config', provider=backend)
    try:
        if backend == 'off':
            raise ValueError('语音识别未启用。已有同名 SRT 可用 --talk，或配置 REX_VIDEO_ASR=command 或 whisper')
        if backend not in ('whisper', 'command'):
            raise ValueError('REX_VIDEO_ASR 只接受 off、command 或 whisper')
        if backend == 'command':
            argv = command_argv()
            if prompt:
                raise ValueError('自定义识别器的专名参数请配置在 REX_VIDEO_ASR_COMMAND 中')
        meta.update(source_sha256=digest(source), stage='decode')
        if backend == 'command':
            media = probe_media(source, call if sys.platform == 'darwin' else subprocess.check_output)
            meta.update(media, stage='recognize')
            result = command_result(argv, source, out / 'provider.srt', media['duration'])
        else:
            pcm, media = decode(source)
            meta.update(media, stage='recognize')
            result = recognize(pcm, prompt, threads)
        rows = result['segs']
        meta.update(result['meta'], stage='captions', segments=len(rows),
                    words=sum(len(seg['w']) for seg in rows))
        write(paths['json'], dict(dur=media['duration'], segs=rows,
                                  source_sha256=meta['source_sha256'], id='v' + meta['source_sha256'][:16]))
        write(paths['srt'], mk_srt(rows, media['duration']))
        meta.update(stage='complete', srt_sha256=digest(paths['srt']), json_sha256=digest(paths['json']))
    except Exception as exc:
        meta['error'] = str(exc)
        raise
    finally:
        meta['elapsed_seconds'] = round(perf_counter() - started, 3)
        write(paths['meta'], meta)
    return {key: str(path) for key, path in paths.items()}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('source', help='本机音频或视频')
    p.add_argument('outdir', help='未创建的新目录')
    p.add_argument('--prompt', default='', help='可选专有名词，仅给本地语音识别')
    p.add_argument('--threads', type=int, choices=range(1, 5), default=2)
    try:
        print(json.dumps(transcribe(**vars(p.parse_args())), ensure_ascii=False))
    except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
        p.error(str(exc))


if __name__ == '__main__':
    main()

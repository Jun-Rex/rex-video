#!/usr/bin/env python3
"""Rex Video 离线中文听写。仅识别已有本机音轨，校字后再剪辑。"""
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
    deny = ['/usr/bin/sandbox-exec', '-p', '(version 1)(allow default)(deny network*)']
    p = subprocess.run([*deny, *argv], capture_output=True, **kwargs)
    if p.returncode:
        raise RuntimeError(p.stderr.decode('utf-8', 'replace').strip() or f'运行失败，退出码 {p.returncode}')
    return p.stdout


def decode(source):
    """Align PCM to first video PTS. Ignore cover art on audio-only material."""
    probe = json.loads(call(['ffprobe', '-v', 'error', '-protocol_whitelist', 'file',
                             '-show_entries', 'stream=codec_type,start_time,duration:'
                             'stream_disposition=attached_pic:format=duration', '-of', 'json', source]))
    audio = next((s for s in probe['streams'] if s['codec_type'] == 'audio'), None)
    if not audio:
        raise ValueError('输入没有音轨')
    video = next((s for s in probe['streams'] if s['codec_type'] == 'video'
                  and not s.get('disposition', {}).get('attached_pic')), None)
    offset, duration = 0, None
    if video:
        offset = float(audio.get('start_time', 0)) - float(video.get('start_time', 0))
        duration = float(video.get('duration') or probe['format'].get('duration') or 0)
        if not math.isfinite(duration) or duration <= 0:
            raise ValueError('无法取得视频时长')
    cmd = ['ffmpeg', '-v', 'error', '-xerror', '-nostdin', '-threads', '1', '-hwaccel', 'none',
           '-protocol_whitelist', 'file', '-i', source, '-map', '0:a:0', '-vn', '-sn', '-dn',
           '-filter_threads', '1', '-ac', '1', '-ar', '16000',
           '-af', f'asetpts=PTS-STARTPTS+({offset})/TB,aresample=16000:async=1:first_pts=0']
    if duration:
        cmd.extend(['-t', str(duration)])
    pcm = call([*cmd, '-f', 'f32le', '-'])
    if not pcm or not pcm.strip(b'\0'):
        raise ValueError('音轨为空或全零静音')
    length = len(pcm) / 64000
    return pcm, dict(time_origin='video' if video else 'audio', audio_offset=round(offset, 6),
                     duration=duration or length, decoded_seconds=length, pcm_hz=16000,
                     pcm_sha256=hashlib.sha256(pcm).hexdigest())


def local_runtime():
    host = runpy.run_path(str(HOST)) if HOST.is_file() else {}
    if host.get('ON_VM'):
        raise ValueError('请在已装语音环境的宿主机本地运行')
    python = os.getenv('KA_ASR_PYTHON') or host.get('VOICE_PY') or sys.executable
    spec = json.loads((HERE / 'SOURCES.json').read_text(encoding='utf-8'))['weights']
    default = (host.get('HF_HUB', Path.home() / '.cache/huggingface/hub')
               / ('models--' + spec['model'].replace('/', '--')) / 'snapshots' / spec['revision'])
    folder = Path(os.getenv('KA_WHISPER_DIR') or default).expanduser()
    if not folder.is_dir():
        raise ValueError('缺少本地 Whisper large-v3 快照，请指定 KA_WHISPER_DIR，未下载任何权重')
    return python, folder


def recognize(pcm, prompt, threads):
    python, folder = local_runtime()
    req = json.dumps(dict(model=str(folder), prompt=prompt, threads=threads)).encode() + b'\n'
    env = dict(os.environ, ORT_DISABLE_TELEMETRY='1', DO_NOT_TRACK='1',
               HF_HUB_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1',
               TOKENIZERS_PARALLELISM='false', OMP_NUM_THREADS=str(threads), OPENBLAS_NUM_THREADS='1',
               VECLIB_MAXIMUM_THREADS='1', MKL_NUM_THREADS='1')
    return json.loads(call([python, '-IB', HERE / 'recognize.py'], input=req + pcm, env=env))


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
    meta = dict(started_at=datetime.now().astimezone().isoformat(timespec='seconds'),
                reviewed=False, stage='decode')
    try:
        pcm, media = decode(source)
        meta.update(media, source_sha256=digest(source), stage='recognize')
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
    except (ValueError, OSError, RuntimeError) as exc:
        p.error(str(exc))


if __name__ == '__main__':
    main()

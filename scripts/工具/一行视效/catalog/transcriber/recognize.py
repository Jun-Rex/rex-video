"""Run only inside the local speech environment. JSON request and response over pipes."""
import ctypes
import hashlib
import os
import json
import sys
from importlib.metadata import version
from pathlib import Path
from time import perf_counter


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def recognize(req):
    t = perf_counter()
    if sys.platform != 'darwin' or os.getenv('ORT_DISABLE_TELEMETRY') != '1':
        raise RuntimeError('必须通过禁网转写入口启动')
    policy = ctypes.CDLL('/usr/lib/libsandbox.dylib').sandbox_check
    if policy(os.getpid(), b'network-outbound', 0) != 1:
        raise RuntimeError('系统未禁止网络访问，终止转写')
    import onnxruntime
    onnxruntime.disable_telemetry_events()
    import numpy as np
    from faster_whisper import WhisperModel

    local = Path(req['model'])
    src = json.loads(Path(__file__).with_name('SOURCES.json').read_text(encoding='utf-8'))
    weights = src['weights']
    for name, expected in weights['sha256'].items():
        if digest(local / name) != expected:
            raise ValueError(f'本机 Whisper 文件指纹不符，停止使用 {name}')
    checked = perf_counter()
    model = WhisperModel(str(local), device='cpu', compute_type='int8', local_files_only=True,
                         cpu_threads=req['threads'], num_workers=1)
    loaded = perf_counter()
    options = dict(language='zh', task='transcribe', word_timestamps=True, beam_size=5,
                   temperature=0.0, vad_filter=True, condition_on_previous_text=False,
                   initial_prompt=req['prompt'] or None)
    segments, info = model.transcribe(np.frombuffer(sys.stdin.buffer.read(), dtype='<f4'), **options)
    rows = []
    for seg in segments:
        words = seg.words or []
        rows.append(dict(s=seg.start, e=seg.end, t=seg.text.strip(),
                         w=[[word.start, word.end, word.word] for word in words],
                         probabilities=[round(word.probability, 4) for word in words],
                         avg_logprob=round(seg.avg_logprob, 4),
                         no_speech_prob=round(seg.no_speech_prob, 4)))
    finished = perf_counter()
    meta = dict(network='macOS sandbox deny network*', ort_telemetry=False, pid=os.getpid(),
                model=weights['model'], revision=weights['revision'], sha256=weights['sha256'],
                device=model.model.device, compute_type=model.model.compute_type,
                cpu_threads=req['threads'], num_workers=1,
                packages={key: version(key) for key in
                          ['faster-whisper', 'ctranslate2', 'onnxruntime', 'numpy']},
                python=sys.version.split()[0], options=options, local_files_only=True,
                seconds_after_vad=info.duration_after_vad, timing={
                    'imports_and_hash': round(checked - t, 3), 'load': round(loaded - checked, 3),
                    'recognize': round(finished - loaded, 3)})
    return dict(segs=rows, meta=meta)


if __name__ == '__main__':
    params = json.loads(sys.stdin.buffer.readline())
    print(json.dumps(recognize(params), ensure_ascii=False, allow_nan=False))

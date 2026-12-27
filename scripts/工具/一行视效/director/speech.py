#!/usr/bin/env python3
"""Rex Video spoken-word adapter: a decision may remove verified inter-cue gaps. Opt in to low stationary noise with --room-tone."""
import argparse
import hashlib
import json
import runpy
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
REMAP = runpy.run_path(str(HERE / 'remap_captions.py'))
CORE = REMAP['SPEECH']
PACE = runpy.run_path(str(HERE / 'pace/detect.py'))


def save(path, data):
    with path.open('x', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2, allow_nan=False)
        f.write('\n')


def read(path):
    def unique(pairs):
        if len(dict(pairs)) != len(pairs):
            raise ValueError('JSON 字段重复')
        return dict(pairs)
    return json.loads(path.read_text(encoding='utf-8-sig'), object_pairs_hook=unique)


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def inspect_source(wav, room_tone=False):
    srt = wav.with_suffix('.srt')
    text = srt.read_text(encoding='utf-8-sig')
    data = CORE['srt'](text)
    cues = data['segments']
    with wave.open(str(wav), 'rb') as pcm:
        result = CORE['analyze'](data, 'voice', pcm=pcm)
        if room_tone:
            result['events'] = PACE['screen'](pcm, cues, result['events'])
        sr, n = pcm.getframerate(), pcm.getnframes()
        pcm.rewind()
        channels = pcm.getnchannels()
    if cues[-1][1] > n / sr + .0005:
        raise ValueError('字幕超过音轨时长')
    candidates, cuts = [], {}
    for e in result['events']:
        if (e['kind'] != 'pause' or e['action'] != 'suggest'
                or e['reason'] != 'quiet_gap' or (e.get('peakPCM16') != 0 and not e.get('roomTone'))):
            continue
        a, b = e['cutSamples']
        # Only genuine gaps between adjacent intact subtitles may be shortened.
        pair = next((i for i in range(1, len(cues))
                     if cues[i-1][1] <= a / sr < b / sr <= cues[i][0]), None)
        if pair is None:
            continue
        idx = len(candidates) + 1
        cuts[idx] = (a, b)
        candidates.append(dict(id=idx, start=round(a/sr, 9), end=round(b/sr, 9),
                               seconds=round((b-a)/sr, 9), gap_seconds=round(cues[pair][0]-cues[pair-1][1], 9),
                               before_caption=pair, after_caption=pair+1))
        if e.get('roomTone'):
            candidates[-1]['roomTone'] = e['roomTone']
    private = dict(version=CORE['VERSION'], sample_rate=sr, channels=channels, frames=n,
                   wav_sha256=digest(wav), srt_sha256=digest(srt))
    if room_tone:
        private['pace_version'] = PACE['VERSION']
    public = dict(duration=round(n/sr, 9), caption_count=len(cues), candidates=candidates)
    return private, public, cuts, text


def prepare(wav, job, room_tone=False):
    info, public, _, _ = inspect_source(wav, room_tone)
    job.mkdir(parents=True, exist_ok=False)
    save(job / 'source.json', info)
    save(job / 'candidates.json', public)
    print(json.dumps(public, ensure_ascii=False))


def selection(answer, cuts):
    obj = read(answer)
    if not isinstance(obj, dict) or set(obj) != {'remove'} or not isinstance(obj['remove'], list):
        raise ValueError('需要一份仅含 remove 编号数组的 JSON')
    values = obj['remove']
    if any(type(i) is not int or i not in cuts for i in values):
        raise ValueError('只能选择 candidates 中已存在的整数编号')
    if len(set(values)) != len(values):
        raise ValueError('不能重复选择同一编号')
    return sorted(values)


def timeline(selected, cuts, n, sr):
    head, clock = 0, 0
    mapping = []
    for a, b in [cuts[k] for k in selected] + [(n, n)]:
        if not head < a <= b <= n:
            raise ValueError('切点重叠或越界')
        stop = clock + a - head
        mapping.append(dict(id='voice', start=head/sr, end=a/sr, outStart=clock/sr,
                            outEnd=stop/sr, sourceSamples=[head, a], outSamples=[clock, stop]))
        head, clock = b, stop
    return dict(id='voice', sampleRate=sr, duration=n/sr, previewDuration=clock/sr,
                remove=selected, removedSamples=[cuts[k] for k in selected], mapping=mapping)


def blocks(pcm, a, b):
    pcm.setpos(a)
    while a < b:
        size = min(b-a, 65536)
        raw = pcm.readframes(size)
        if len(raw) != size * 2 * pcm.getnchannels():
            raise ValueError('音轨数据截断')
        yield raw
        a += size


def render(wav, job, answer, room_tone=False):
    info, public, cuts, text = inspect_source(wav, room_tone)
    if read(job/'source.json') != info or read(job/'candidates.json') != public:
        raise ValueError('源文件、候选表或版本已变，请重新 prepare')
    selected = selection(answer, cuts)
    sr, n = info['sample_rate'], info['frames']
    plan = timeline(selected, cuts, n, sr)
    projection, srt = REMAP['remap'](text, plan, 'voice')
    before = CORE['srt'](text)['segments']
    after = CORE['srt'](srt)['segments']
    if projection['skipped'] or [c[2] for c in before] != [c[2] for c in after]:
        raise ValueError('字幕文字或顺序发生变化')
    plan['captions'] = projection['cues']
    to_write = [job/name for name in ('trimmed.wav','trimmed.srt','mapping.json','verification.json')]
    if any(path.exists() for path in to_write):
        raise ValueError('输出已存在，请重新 prepare 到空白新目录')
    audio_path, sub_path, map_path, verify_path = to_write
    frame_count = plan['mapping'][-1]['outSamples'][1]
    error = max(abs(row[key]-actual[column]) for row, actual in zip(projection['cues'], after)
                for key, column in (('outStart', 0), ('outEnd', 1)))
    if error > .000500001 or after[-1][1] > frame_count / sr + .000500001:
        raise ValueError('SRT 毫秒取整误差或尾端超界')
    with wave.open(str(wav), 'rb') as source:
        nonzero = PACE['verify'](source, plan['removedSamples'], public['candidates'])
        with audio_path.open('xb') as stream, wave.open(stream, 'wb') as dst:
            dst.setparams(source.getparams())
            dst.setnframes(frame_count)
            for m in plan['mapping']:
                for data in blocks(source, *m['sourceSamples']):
                    dst.writeframesraw(data)
        with wave.open(str(audio_path), 'rb') as check:
            if (check.getnframes(), check.getframerate(), check.getnchannels(), check.getsampwidth()) != (
                    frame_count, sr, info['channels'], 2):
                raise ValueError('音频规格校验失败')
            for m in plan['mapping']:
                for data in blocks(source, *m['sourceSamples']):
                    if data != check.readframes(len(data)//(2*info['channels'])):
                        raise ValueError('保留区样本未能逐字节复现')
    with sub_path.open('x', encoding='utf-8') as f:
        f.write(srt)
    save(map_path, plan)
    if sub_path.read_text(encoding='utf-8') != srt or read(map_path)['mapping'] != plan['mapping']:
        raise ValueError('字幕或时间映射回读失败')
    result = dict(status='trimmed' if selected else 'unchanged', version=info['version'],
                  available=len(cuts), remove=selected, sample_rate=sr, channels=info['channels'],
                  source_frames=n, output_frames=frame_count, removed_frames=n-frame_count,
                  source_seconds=n/sr, output_seconds=frame_count/sr, removed_seconds=(n-frame_count)/sr,
                  nonzero_samples_removed=nonzero, retained_bytes_match=True, caption_count=len(after),
                  captions_unchanged=True, max_srt_rounding_ms=round(error*1000, 6),
                  answer_sha256=digest(answer), wav_sha256=digest(audio_path), srt_sha256=digest(sub_path))
    save(verify_path, result)
    print(json.dumps(result, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='action', required=True)
    for name in ('prepare', 'render'):
        action = sub.add_parser(name)
        action.add_argument('wav', type=Path)
        action.add_argument('job', type=Path)
        action.add_argument('--room-tone', action='store_true', help='已对齐独立人声允许极低稳定底噪')
        if name == 'render':
            action.add_argument('answer', type=Path)
    args = parser.parse_args()
    try:
        if args.action == 'prepare':
            prepare(args.wav, args.job, args.room_tone)
        else:
            render(args.wav, args.job, args.answer, args.room_tone)
    except (OSError, ValueError, TypeError, KeyError, wave.Error, EOFError) as e:
        parser.error(str(e))


if __name__ == '__main__':
    main()

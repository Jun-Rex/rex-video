#!/usr/bin/env python3
"""Scan local MP4/MOV material without inferring what an image shows. No ASR or network."""
import argparse
import hashlib
import json
import math
import re
import subprocess
from fractions import Fraction
from pathlib import Path

VIDEO = {'.mp4', '.mov'}
STAMP = r'(\d+):([0-5]\d):([0-5]\d)[,.](\d{3})'
INTERVAL = re.compile(STAMP + r'\s*-->\s*' + STAMP + r'(?:\s+.*)?')
MODEL_KEYS = ('id', 'title', 'duration', 'width', 'height', 'fps', 'audio', 'events',
              'event_source', 'burned_in', 'visual', 'peaks', 'quiet')


def execute(args):
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def inspect(path):
    obj = json.loads(execute(['ffprobe', '-v', 'error', '-protocol_whitelist', 'file',
                              '-show_format', '-show_streams', '-of', 'json', str(path)]))
    video = next((x for x in obj['streams'] if x['codec_type'] == 'video'), None)
    if not video or video.get('disposition', {}).get('attached_pic'):
        raise ValueError('首视频流缺失或为封面')
    sound = next((x for x in obj['streams'] if x['codec_type'] == 'audio'), None)
    width, height = video['width'], video['height']
    if any(x.get('rotation', 0) % 180 for x in video.get('side_data_list', [])):
        width, height = height, width
    duration = float(video.get('duration') or obj['format']['duration'])
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError('无法确认有效的视频时长')
    offset = (float(sound.get('start_time', 0)) - float(video.get('start_time', 0))) if sound else 0
    rate = video.get('avg_frame_rate')
    fps = round(float(Fraction(rate)), 6) if rate and rate != '0/0' else None
    return dict(width=width, height=height, duration=duration, fps=fps, audio=bool(sound)), offset


def samples(path, video):
    # Keep reference frames. Decimating compressed frames before decoding can corrupt inter-frame footage.
    common = ['ffmpeg', '-nostdin', '-hide_banner', '-v', 'error', '-xerror',
              '-threads', '1', '-hwaccel', 'none', '-protocol_whitelist', 'file',
              '-i', str(path), '-sn', '-dn', '-filter_threads', '1']
    if video:
        key = 'lavfi.signalstats.YDIF'
        filters = ("setpts=PTS-STARTPTS,select='isnan(prev_selected_t)+gte(t-prev_selected_t,0.124)+eq(key,1)',"
                   'scale=96:54:flags=area,format=yuv420p,signalstats,metadata=mode=print:key=' + key + ':file=-')
        stream = ['-map', '0:v:0', '-an', '-vf', filters]
    else:
        key = 'lavfi.astats.Overall.RMS_level'
        filters = ('asetpts=PTS-STARTPTS,aresample=16000,asetnsamples=n=800:p=0,'
                   'astats=metadata=1:reset=1:measure_overall=RMS_level:measure_perchannel=none,'
                   'ametadata=mode=print:key=' + key + ':file=-')
        stream = ['-map', '0:a:0', '-vn', '-af', filters]
    data = execute(common + stream + ['-f', 'null', '-'])
    pairs = re.findall(r'pts_time:\s*(\S+)[^\n]*\n' + re.escape(key) + r'=(\S+)', data)
    if not pairs:
        raise ValueError('FFmpeg 未返回' + ('画面帧差' if video else '音量'))
    return [(float(t), float(v)) for t, v in pairs]


def strongest(measures, threshold, distance, limit=4):
    selected = []
    for t, value in sorted(measures, key=lambda x: -x[1]):
        if value < threshold:
            break
        if all(abs(t - moment) >= distance for moment, _ in selected):
            selected.append((t, value))
        if len(selected) == limit:
            break
    return sorted(selected)


def visual_summary(motion, changes, duration):
    # Rex Video source-probe heuristic: reject large changes immediately followed by a similar spike.
    guards = []
    for i in range(2, len(motion) - 1):
        t, mad = motion[i]
        prev = motion[i-1][0]
        if (t - prev <= .20 and mad >= 15 and max(motion[i-2][1], motion[i-1][1]) <= 4
                and motion[i+1][1] < .85 * mad):
            guards.append(dict(start=round(max(0, prev-.125), 6), end=min(round(t+.167, 6), duration),
                               kind='静止后突动候选'))
            if len(guards) == 3:
                break
    return {'changes': [{'s': round(t, 6), 'ydif': round(v, 2)} for t, v in changes],
            'avoid_cut': guards}


def quiet_ranges(levels, duration):
    low = None
    result = []
    for t, db in levels + [(duration, 0)]:
        if db < -45:
            if low is None:
                low = t
        elif low is not None:
            if t - low >= .349:
                result.append([round(low, 6), min(round(t, 6), duration)])
            low = None
    return result


def safe_text(value, filenames):
    # Explicit sidecar text only. Do not expose paths, links or source names copied into captions.
    if not isinstance(value, str) or not value.strip():
        raise ValueError('标题或字幕为空')
    text = ' '.join(re.sub(r'<[^>]+>', '', value).split())
    if ('/' in text or '\\' in text or any(name in text.casefold() for name in filenames)
            or re.search(r'(?i)\S+[@]\S+|www\.|\.(mp4|mov|srt)\b', text)):
        return '文字已隐藏'
    return text or '文字已隐藏'


def captions(path):
    def seconds(fields):
        h, m, s, ms = map(int, fields)
        return 3600*h + 60*m + s + ms/1000
    rows = []
    for block in re.split(r'\n\s*\n', path.read_text(encoding='utf-8-sig').strip()):
        lines = block.splitlines()
        if lines and lines[0].strip().isdigit():
            lines = lines[1:]
        match = INTERVAL.fullmatch(lines[0].strip()) if lines else None
        if not match or len(lines) < 2:
            raise ValueError('无法解析同名 SRT 中的第 %d 条' % (len(rows) + 1))
        raw = match.groups()
        rows.append(dict(start=seconds(raw[:4]), end=seconds(raw[4:]), label=' '.join(lines[1:])))
    return rows


def verify_events(events, duration, filenames):
    if not isinstance(events, list) or not events:
        raise ValueError('事件必须为非空列表')
    rows = []
    for index, event in enumerate(events, 1):
        start, end = float(event['start']), float(event['end'])
        if not 0 <= start < end <= duration + .001 or start >= duration:
            raise ValueError(f'事件 {index} 超出源时长')
        rows.append(dict(start=start, end=min(end, duration), label=safe_text(event['label'], filenames)))
    return sorted(rows, key=lambda e: e['start'])


def sidecar(path):
    if path.is_symlink():
        raise ValueError('同名附属文件不能是软链接')
    return path.is_file()


def caption_path(path):
    srt = path.with_suffix('.srt')
    return srt if srt.exists() else path.with_suffix('.SRT')


def clip_data(path, ident, filenames):
    meta, offset = inspect(path)
    duration = meta['duration']
    annotation = path.with_suffix('.rex-video.json')
    public = json.loads(annotation.read_text(encoding='utf-8-sig')) if sidecar(annotation) else {}
    if not isinstance(public, dict):
        raise ValueError('同名 .rex-video.json 需要一个对象')
    title = safe_text(public['title'], filenames) if 'title' in public else '素材 ' + ident
    clip = dict(id=ident, path=str(path), title=title, **meta)
    if 'burned_in' in public:
        if not isinstance(public['burned_in'], bool):
            raise ValueError('burned_in 必须是布尔值')
        clip['burned_in'] = public['burned_in']

    motion = [(t, v) for t, v in samples(path, True) if 0 < t < duration]
    changes = strongest(motion, 6, .45)
    # Describe high change, not the cause. A fast camera, a flash and a real cut can look alike.
    clip['visual'] = visual_summary(motion, changes, duration)
    if meta['audio']:
        levels = [(max(0, t + offset), db) for t, db in samples(path, False)
                  if t + offset < duration and t + offset + .05 > 0]
        clip['peaks'] = [min(duration, round(t + .025, 6)) for t, _ in strongest(levels, -45, .35)]
        clip['quiet'] = quiet_ranges(levels, duration)

    srt = caption_path(path)
    if 'events' in public:
        clip['event_source'] = 'metadata'
        clip['events'] = verify_events(public['events'], duration, filenames)
    elif sidecar(srt):
        clip['event_source'] = 'srt'
        clip['events'] = verify_events(captions(srt), duration, filenames)
    else:
        clip['event_source'] = 'signals'
        rows = [dict(start=round(max(0, t-.18), 5), end=min(round(t+.18, 6), duration),
                     label='画面亮度变化较大') for t, _ in changes]
        for t in clip.get('peaks', []):
            near = next((e for e in rows if e['start'] <= t < e['end']), None)
            if near:
                near['label'] = '画面变化伴随音量峰'
            else:
                rows.append(dict(start=max(0, round(t-.12, 5)), end=min(duration, round(t+.12, 5)), label='局部音量峰'))
        clip['events'] = sorted(rows, key=lambda e: e['start']) or [
            dict(start=0, end=duration, label='未检出明显变化，具体内容未知')]
    return clip


def catalog(folder):
    """Scan a directory or explicit local paths from photo.prepare, with the same sidecar checks."""
    if isinstance(folder, (list, tuple)):
        candidates = (Path(p) for p in folder)
    else:
        candidates = Path(folder).resolve(strict=True).iterdir()
    paths = [p.resolve(strict=True) for p in candidates if not p.name.startswith('.')
             and p.suffix.casefold() in VIDEO and not p.is_symlink() and p.is_file()]
    if not paths:
        raise ValueError('目录顶层没有普通 MP4/MOV 文件')
    filenames = {p.name.casefold() for p in paths}
    filenames.update(p.stem.casefold() for p in paths if len(p.stem) >= 4)
    clips, seen = [], set()
    duplicates = 0
    # Prefer the explicitly annotated file when two paths carry identical video bytes.
    def priority(p):
        return (not p.with_suffix('.rex-video.json').is_file(), not caption_path(p).is_file(), p.name)
    for path in sorted(paths, key=priority):
        with path.open('rb') as stream:
            ident = 'v' + hashlib.file_digest(stream, 'sha256').hexdigest()[:16]
        if ident in seen:
            duplicates += 1
            continue
        seen.add(ident)
        clips.append(clip_data(path, ident, filenames))
    return {'clips': sorted(clips, key=lambda c: c['id']), 'duplicates': duplicates}


def for_model(source):
    return {'clips': [{key: clip[key] for key in MODEL_KEYS if key in clip} for clip in source['clips']]}


def main():
    p = argparse.ArgumentParser(description='扫描本地视频，默认生成供剪辑器使用的含路径清单。')
    p.add_argument('folder', type=Path, metavar='INPUT_DIR')
    p.add_argument('output', type=Path, metavar='NEW_OUTPUT.json')
    p.add_argument('--model-only', action='store_true', help='不写路径，仅输出给本地模型的摘要')
    args = p.parse_args()
    if args.output.exists():
        p.error('已有清单，换一个新文件名')
    try:
        result = catalog(args.folder)
        if args.model_only:
            result = for_model(result)
        encoded = json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False)
        with args.output.open('x', encoding='utf-8') as out:
            out.write(encoded + '\n')
    except (ValueError, OSError, KeyError, TypeError, subprocess.CalledProcessError) as exc:
        p.error('扫描失败，未生成可用清单。' + str(exc))
    print(f"记录了 {len(result['clips'])} 份视频。")


if __name__ == '__main__':
    main()

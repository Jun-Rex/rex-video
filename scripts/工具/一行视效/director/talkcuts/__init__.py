"""Offline speech selects. No ASR, model calls, retiming or transcript generation."""
import argparse
import json
import math
from pathlib import Path
import re
import runpy
import subprocess
import sys
from array import array
from fractions import Fraction

HERE = Path(__file__).resolve().parent
SPEECH = runpy.run_path(str(HERE.parent / 'speech.py'))
CORE, PACE = SPEECH['CORE'], SPEECH['PACE']
EDITOR = runpy.run_path(str(HERE.parents[1] / 'edit/assemble.py'))
TRACK = runpy.run_path(str(HERE.parents[1] / 'edit/captiontrack/__init__.py'))
VERSION = '1.0'
RATE = 48000
HZ = 100
FPS = 24
ID = 'voice'
END = re.compile(r'[。！？!?．.][”’」』）)\]"]*$')
LINK = re.compile(r'[，、,：:；;…]$')


def _levels(video, meta):
    """Use the assembler's first video frame as zero. Never sum opposite channels."""
    channels = int(EDITOR['run'](['ffprobe', '-v', 'error', '-select_streams', 'a:0',
                                   '-show_entries', 'stream=channels', '-of', 'csv=p=0', video]).strip())
    if channels not in (1, 2):
        raise ValueError('仅支持单声道或双声道干声')
    offset = float(meta['offset_pts'] * Fraction(meta['time_base']))
    args = EDITOR['FF'] + ['-threads', '1', '-ss', f'{offset:.9f}', '-i', video, '-map', '0:a:0',
                          '-af', 'aresample=48000:first_pts=0', '-f', 's16le', '-']
    levels, crossings = [], set()
    previous, frame = None, 0
    with subprocess.Popen(args, stdout=subprocess.PIPE) as proc:
        while block := proc.stdout.read(2 * channels * RATE):
            values = array('h', block)
            if sys.byteorder != 'little':
                values.byteswap()
            if len(values) % channels:
                raise ValueError('音轨末尾采样截断')
            # Read one whole second at a time. Test exact edit-frame boundaries
            # on every original channel, including the boundary between blocks.
            for j in range(0, len(values), channels * (RATE // FPS)):
                left = values[j-channels:j] if j else previous
                if left and all(left[k] * values[j+k] <= 0 for k in range(channels)):
                    crossings.add(frame)
                frame += 1
            previous = values[-channels:]
            windows = [PACE['_windows'](values[k::channels], RATE, HZ) for k in range(channels)]
            for row in zip(*windows):
                levels.append((max(p for p, _ in row), max(r for _, r in row)))
    if proc.returncode or not levels:
        raise ValueError('无法解码原声')
    return levels, crossings


def _silent_ranges(levels, length=10):
    # Adapted from Pydub detect_silence (MIT), see SOURCES.json. Overlapping
    # 100 ms windows, with per-channel peak and RMS vetoes in every 10 ms bin.
    quiet = [peak <= 184 and rms <= 28 for peak, rms in levels]
    spans = []
    for pos in range(len(quiet) - length + 1):
        if all(quiet[pos:pos+length]):
            if not spans or pos > spans[-1][1]:
                spans.append([pos, pos+length])
            else:
                spans[-1][1] = pos+length
    return spans


def _gap(a, b, spans, fps, crossings, emotional=False):
    """Quiet gap split, or None when the two phrases must remain together."""
    if b-a < .28:
        return None
    # Permit a little SRT drift near both words, never a noise burst in the middle.
    region = next(((x/HZ, y/HZ) for x, y in spans if x/HZ <= a+.1 and y/HZ >= b-.1), None)
    if not region:
        return None
    lo = math.ceil(max(a+.125, region[0]+.06)*fps)
    hi = math.floor(min(b-.125, region[1]-.06)*fps)
    legal = [i for i in range(lo, hi+1) if i in crossings]
    if not legal:
        return None
    # Pydub split_on_silence: resolve overlapping padding at a shared midpoint.
    left = round((a+(.46 if emotional else .23))*fps)
    right = round((b-.18)*fps)
    if right < left:
        left = right = (left+right)//2
    return min(legal, key=lambda i: abs(i-left)), min(legal, key=lambda i: abs(i-right))


def _sec(frame, fps):
    # Rex Video includes the first frame at or after each boundary. Never round it up.
    return (frame * 10**9 // fps) / 10**9


def _analyze(video, srt):
    video, srt = Path(video).resolve(strict=True), Path(srt).resolve(strict=True)
    if srt.suffix.lower() != '.srt':
        raise ValueError('需要与原片同轴的 SRT')
    meta = EDITOR['probe'](video)
    if not meta['audio']:
        raise ValueError('原片缺少原声，不能按口播切句')
    # Reuse Rex Video's subtitle parser, timing guards, retake and correction checks.
    raw = srt.read_bytes()
    rows, sha = TRACK['_load'](ID, dict(srt=raw, duration=meta['duration']))
    data = CORE['srt'](raw.decode('utf-8-sig'))
    cues, total, _, _, _ = CORE['parse'](data, meta['duration'])
    events = CORE['propose'](cues, total, [], True)
    levels, crossings = _levels(video, meta)
    for i, cue in enumerate(cues, 1):
        if cue.e > len(levels)/HZ+.01:
            raise ValueError(f'第 {i} 条字幕超出实际音轨')
        region = levels[math.floor(cue.s*HZ):math.ceil(cue.e*HZ)]
        if not any(peak > 184 or rms > 28 for peak, rms in region):
            raise ValueError(f'第 {i} 条字幕内无人声活动，请先核对时间轴')
    spans = _silent_ranges(levels)
    protected = set()
    for e in events:
        if 'matchStart' in e and (e['action'] == 'protect' or e['kind'] == 'correction'):
            protected.update(j for j, c in enumerate(cues) if e['start'] <= c.s < e['matchStart'])
    fps = FPS
    cuts = []
    for i, (p, q) in enumerate(zip(cues, cues[1:])):
        # Unpunctuated ASR requires a longer verified break. Never cut on a comma.
        if i in protected or (not END.search(p.t) and (LINK.search(p.t) or q.s-p.e < .65)):
            continue
        boundary = _gap(p.e, q.s, spans, fps, crossings, bool(CORE['EMOTION'].search(p.t)))
        if boundary:
            cuts.append((i+1, *boundary))
    head = _gap(0, cues[0].s, spans, fps, crossings)
    tail = _gap(cues[-1].e, min(total, len(levels)/HZ), spans, fps, crossings)
    start = _sec(head[1], fps) if head else 0
    groups, first = [], 0
    for stop, left, right in cuts + [(len(cues), tail[0] if tail else None, None)]:
        end = _sec(left, fps) if left is not None else total
        after = _sec(right, fps) if right is not None else end
        phrase = ''
        for _, _, part in rows[first:stop]:
            if phrase and phrase[-1].isascii() and part[0].isascii() and part[0].isalnum():
                phrase += ' '
            phrase += part
        groups.append(dict(id=len(groups)+1, text=phrase, start=start, end=end,
                           seconds=round(end-start, 6), cue_ids=list(range(first+1, stop+1)),
                           pause_after=round((cues[stop].s if stop < len(cues) else total)-cues[stop-1].e, 3),
                           extra_pause_after=round(after-end, 6)))
        first, start = stop, after
    def group_at(t):
        return next(g['id'] for g in groups if g['start'] <= t < g['end'])
    hints, pairs = [], []
    for e in events:
        if e['kind'] not in ('retake', 'correction'):
            continue
        earlier, later = group_at(e['start']), group_at(e.get('matchStart', e['start']))
        hints.append(dict(group=earlier, match=later, reason=e['reason'], action=e['action']))
        if (e['kind'] == 'retake' and e['action'] != 'protect' and later == earlier+1
                and groups[earlier-1]['text'] == groups[later-1]['text']
                and len(CORE['norm'](groups[earlier-1]['text'])) >= 6
                and groups[earlier-1]['pause_after'] >= .4):
            pairs.append(dict(earlier=earlier, later=later))
    info = dict(version=VERSION, speech_version=CORE['VERSION'], pace_version=PACE['VERSION'],
                video_sha256=SPEECH['digest'](video), srt_sha256=sha, source_duration=total,
                width=meta['width'], height=meta['height'], sample_rate=RATE)
    public = dict(duration=total, fps=fps, groups=groups, retake_hints=hints, repeat_pairs=pairs)
    return info, public, raw


def prepare(video, srt, out_dir):
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise ValueError('请选择新的或空白的口播作业目录')
    private, public, _ = _analyze(video, srt)
    SPEECH['save'](out/'source.json', private)
    SPEECH['save'](out/'candidates.json', public)
    return public


def _selection(answer, data):
    if isinstance(answer, Path):
        answer = SPEECH['read'](answer)
    if isinstance(answer, str):
        def unique(items):
            if len(dict(items)) != len(items):
                raise ValueError('回答字段重复')
            return dict(items)
        answer = json.loads(answer, object_pairs_hook=unique)
    if not isinstance(answer, dict) or set(answer)-{'tighten'} not in ({'keep'}, {'remove_repeats'}):
        raise ValueError('只接受 keep 或 remove_repeats 一个编号数组，另可有 tighten 布尔值')
    tighten = answer.get('tighten', False)
    if type(tighten) is not bool:
        raise ValueError('tighten 须为布尔值')
    ids = answer.get('keep', answer.get('remove_repeats'))
    valid = range(1, len(data['groups'])+1)
    if (not isinstance(ids, list) or any(type(i) is not int or i not in valid for i in ids)
            or ids != sorted(set(ids))):
        raise ValueError('组编号须为已列出的递增整数，不能重复或倒序')
    if 'remove_repeats' in answer:
        pairs = {p['earlier']:p['later'] for p in data['repeat_pairs']}
        if any(i not in pairs or pairs[i] in ids for i in ids):
            raise ValueError('只能删除已标记的完整重复句组，并保留对应的后一次')
        ids = [i for i in valid if i not in ids]
    if not ids:
        raise ValueError('至少保留一个完整句组')
    return ids, tighten


def compile_plan(video, srt, answer, *, prepared=None):
    """Return (plan, sources). With prepared=..., bind answer to both inputs and the original menu."""
    info, public, raw = _analyze(video, srt)
    if prepared is not None and (info != SPEECH['read'](Path(prepared)/'source.json')
                                 or public != SPEECH['read'](Path(prepared)/'candidates.json')):
        raise ValueError('源视频、字幕、检测版本或候选已变，请重新 prepare')
    ids, tighten = _selection(answer, public)
    selected = [public['groups'][i-1] for i in ids]
    shots, previous = [], 0
    for g in selected:
        if shots and previous+1 == g['id'] and (not tighten or g['start'] == shots[-1]['end']):
            shots[-1]['end'] = g['end']
        else:
            shots.append(dict(id=ID, start=g['start'], end=g['end'], speed=1, transition='cut',
                              caption='', en=''))
        previous = g['id']
    width, height = (1280, 720) if info['width'] > info['height'] else (720, 1280)
    srt_path = str(Path(srt).resolve())
    expected = [i for g in selected for i in g['cue_ids']]
    plan = dict(width=width, height=height, fps=public['fps'], shots=shots, source_captions=True,
                srt_path=srt_path, talkcuts=dict(**info, keep=ids, tighten=tighten, cue_ids=expected))
    source = dict(id=ID, path=str(Path(video).resolve()), srt_path=srt_path, duration=info['source_duration'],
                  burned_in=False, title='原声口播')
    sources = dict(clips=[source])
    # Project against the actual assembler frame budget, including variable-rate sources.
    edit, _, _ = EDITOR['compile_edit']({**plan, 'source_captions':False}, sources, Path.cwd())
    projected, report = TRACK['project'](edit, {ID:dict(srt=raw)})
    if (report['warnings'] or [r['source_cue'] for r in projected] != expected
            or any(a['to_frame'] > b['from_frame'] for a, b in zip(projected, projected[1:]))):
        raise ValueError('剪后字幕不完整、重叠或不足一帧，拒绝输出')
    plan['talkcuts']['frames'] = edit['frames']
    return plan, sources


def main():
    parser = argparse.ArgumentParser(prog='python3 -IB director/talkcuts',
                                     description='按已对齐的原片 SRT 准备句组、编译本机剪辑决策')
    parser.add_argument('action', choices=['prepare','compile'])
    for name in ('video', 'srt', 'out_dir'):
        parser.add_argument(name, type=Path)
    parser.add_argument('answer', type=Path, nargs='?')
    args = parser.parse_args()
    if (args.action == 'compile') != bool(args.answer):
        parser.error('prepare 不接受回答，compile 需要回答文件')
    try:
        if args.action == 'prepare':
            data = prepare(args.video, args.srt, args.out_dir)
            print(json.dumps(data, ensure_ascii=False))
        else:
            plan, sources = compile_plan(args.video, args.srt, args.answer, prepared=args.out_dir)
            if any((args.out_dir / name).exists() for name in ('plan.json','sources.json')):
                raise ValueError('已有输出，请另建作业')
            SPEECH['save'](args.out_dir/'plan.json', plan)
            SPEECH['save'](args.out_dir/'sources.json', sources)
            print(json.dumps(plan['talkcuts'], ensure_ascii=False))
    except (ValueError, OSError, RuntimeError) as exc:
        parser.error(str(exc))


if __name__ == '__main__':
    main()

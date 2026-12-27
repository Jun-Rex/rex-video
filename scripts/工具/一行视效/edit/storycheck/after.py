"""Locate existing Rex Video quality measurements on the EDIT timeline (no decode)."""
import argparse
import json
from pathlib import Path


def check(edit, clip):
    """Adapted from ForwrdCut qc.evaluate (MIT, copyright (c) 2026 FORWRD).
    Rex Video uses its own mastering thresholds and reports timed warnings by shot.
    """
    issues = []
    timeline = edit['timeline']
    fps = edit['fps']

    def report(code, message, span=None, severity='review'):
        row = dict(code=code, message=message, severity=severity)
        if span is not None:
            start, end = span
            row['output_s'] = [start, end]
            row['shots'] = [i for i, s in enumerate(timeline, 1)
                            if s['from_frame']/fps < end and start < s['to_frame']/fps]
        issues.append(row)

    if not clip['complete_decode']:
        report('decode', '未完整解码，不能作画面或声音验收。', severity='error')
        return issues
    stream = clip['video']
    if stream['decoded_frames'] != edit['frames'] or abs(stream['fps'] - fps) > .001:
        report('timeline', '测量帧数或帧率与时间线不符，不定位镜头。', severity='error')
        return issues
    duration = edit['frames'] / fps
    audio = clip['audio']
    if audio:
        vd, ad = stream['duration_s'], audio['duration_s']
        if vd is not None and ad is not None and abs(vd-ad) > 1/fps + .001:
            report('stream', f'音视频流末端相差 {abs(vd-ad):.3f} 秒，超过一帧。')
        lufs, peak = audio['integrated_lufs'], audio['true_peak_dbtp']
        if not isinstance(lufs, (int, float)) or abs(lufs + 16) > 1:
            report('loudness', f'成片响度 {lufs} LUFS，请对照 −16±1。')
        if not isinstance(peak, (int, float)) or peak > -1.5:
            report('peak', f'真峰 {peak} dBTP，请对照 −1.5 dBTP 上限。')
    elif any(s.get('audio') for s in timeline):
        report('missing_audio', '时间线有声源，但输出缺少音轨。')
    events = clip['native_events_s']
    for span in events['freeze']:
        # ForwrdCut exempts end cards. Keep them visible here as a separate note.
        if span[1] < duration - .75:
            report('freeze', '中段检测到静止画面，请核对是否刻意定格。', span)
        else:
            report('end_hold', '静止画面接近片尾，核对落版。', span, 'note')
    for span in events['black']:
        if span[0] < .2 and span[1] - span[0] >= .4:
            report('black_open', '开头黑场持续至少 0.4 秒。', span)
        else:
            report('black', '检测到黑场。', span)
    for span in events['white']:
        report('white', '检测到白场。', span)
    return issues


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('edit', type=Path)
    cli.add_argument('quality', type=Path)
    args = cli.parse_args()
    measured = json.loads(args.quality.read_text('utf-8-sig'))['clips']
    if len(measured) != 1:
        cli.error('请使用仅含一条同版成片的 quality.json')
    print(json.dumps({'issues': check(json.loads(args.edit.read_text('utf-8-sig')), measured[0])},
                     ensure_ascii=False, allow_nan=False))

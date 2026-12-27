"""Offline checks for a Rex Video source edit. No model, media reads or timeline writes."""
import argparse
import json
import math
from pathlib import Path

# ForwrdCut planner.py, MIT, copyright (c) 2026 FORWRD (forwrd.co).
# Unmodified half-open test. See licenses/ForwrdCut.LICENSE and README.md.
def _overlaps(a0: float, a1: float, b0: float, b1: float) -> bool:
    return a0 < b1 and b0 < a1


def _number(x):
    return type(x) in (float, int) and math.isfinite(x)


def _frame_risks(start, end, speed, fps, guards):
    # Port of OpenFilm sceneFrames' snap/deduplicate step (MIT, 2026
    # OpenFilm contributors). Local origin and constant speed in Rex Video. See
    # licenses/OpenFilm.LICENSE. Keep both *sides* instead of selecting cuts.
    frames = math.floor((end - start) * fps / speed + 0.5)
    seen = set()
    for g in guards:
        if isinstance(g, dict):
            a, b = g.get('start'), g.get('end')
        elif isinstance(g, (list, tuple)) and len(g) == 2:
            a, b = g
        else:
            continue
        if not _number(a) or not _number(b) or not a < b:
            continue
        lo, hi = (math.floor((p - start) * fps / speed + 0.5) for p in (a, b))
        for edge, k in (('入', 0), ('出', frames)):
            if lo < k < hi and (edge, lo, hi) not in seen:
                seen.add((edge, lo, hi))
                yield edge, a, b


def check(plan, sources):
    """Report 1-based shot indices. Blocking is reserved for invalid edits."""
    issues = []

    def report(code, shots, message, severity='warning', **info):
        issues.append(dict(code=code, shots=shots, severity=severity,
                           message=message, **info))

    items = plan.get('shots') if isinstance(plan, dict) else None
    if not isinstance(items, list) or not items:
        report('empty', [], '请给出非空 shots 数组。', 'error')
        items = []
    fps = plan.get('fps', 24) if isinstance(plan, dict) else 24
    if fps not in (24, 30):
        report('fps', [], '输出帧率请用 24 或 30。', 'error')
        fps = 24
    catalog = sources.get('clips') if isinstance(sources, dict) else sources
    if catalog is None and isinstance(sources, dict):
        catalog = [c for p in sources.get('pools', []) for c in p.get('clips', [])]
    clips = {}
    for clip in catalog or []:
        ident = clip.get('id') if isinstance(clip, dict) else None
        if not isinstance(ident, str) or not ident:
            report('invalid_source', [], '素材清单缺少字符串编号。', 'error')
        elif ident in clips:
            report('duplicate_source', [], '清单中存在重复编号，须核对来源。', 'error')
        else:
            clips[ident] = clip

    used = {}
    for i, row in enumerate(items, 1):
        shot = row if isinstance(row, dict) else {}
        ident = shot.get('id')
        if not isinstance(ident, str) or ident not in clips:
            report('unknown_source', [i], f'第{i}镜素材编号不在清单内，请从清单重选。', 'error')
            continue
        src = clips[ident]
        a, b = shot.get('start'), shot.get('end')
        speed = shot.get('speed', 1)
        if not _number(a) or not _number(b) or not 0 <= a < b:
            report('invalid_range', [i], f'第{i}镜需以秒数指定 0≤入点<出点。', 'error')
            continue
        length = src.get('duration')
        if _number(length) and b > length + .001:
            report('out_of_bounds', [i], f'第{i}镜出点{b:g}秒超过片长{length:g}秒。', 'error')
            continue
        if not _number(speed) or not .7 <= speed <= 1.5:
            report('speed', [i], f'第{i}镜倍速不可执行，建议 0.8 到 1.3。', 'error')
            continue
        if shot.get('transition', 'cut') not in ('cut', 'fade'):
            report('transition', [i], f'第{i}镜入场只支持 cut 或 fade。', 'error')
        fade = shot.get('transition') == 'fade' and i > 1
        next_fade = (i < len(items) and isinstance(items[i], dict)
                     and items[i].get('transition') == 'fade')
        if round((b - a) / speed * fps) < (3 if fade or next_fade else 2):
            report('too_short', [i], f'第{i}镜过短，请延长源区间。', 'error')

        # Never sort by clip ID or compare source time across different files.
        history = used.setdefault(ident, [])
        rate = src.get('fps')
        frame = 1 / rate if _number(rate) and rate > 0 else 1 / fps
        for j, lo, hi in reversed(history):
            repeated = min(b, hi) - max(a, lo)
            if _overlaps(a, b, lo, hi) and repeated >= frame - 1e-8:
                report('reused_range', [j, i],
                       f'第{j}和{i}镜重复使用同一素材约{repeated:.3f}秒，请核查或去重。',
                       overlap_s=round(repeated, 6))
                break
        else:
            if history:
                j, lo, hi = history[-1]
                if i > j + 1 and abs(a - hi) <= frame / 2:
                    report('interrupted', [j, i],
                           f'第{j}和{i}镜同源，在{a:g}秒前后连续，却插入了别的镜头。'
                           '除非刻意插叙，请合并连续段，并检查结尾动作有无倒退。')
                elif b <= lo + frame / 2 and items[j - 1].get('role') != 'hook':
                    report('backtrack', [j, i],
                           f'第{i}镜回到同一素材第{j}镜之前。若非倒叙或开场预告请复查。')
        history.append((i, a, b))

        visual = src.get('visual')
        guards = visual.get('avoid_cut') if isinstance(visual, dict) else None
        if isinstance(guards, list):
            for edge, lo, hi in _frame_risks(a, b, speed, fps, guards):
                # A hard-cut caption split that retains both sides is no crop.
                n = i - 2 if edge == '入' else i
                if 0 <= n < len(items) and isinstance(items[n], dict):
                    other = items[n]
                    left, right = (other, shot) if edge == '入' else (shot, other)
                    if (left.get('id') == right.get('id') and left.get('end') == right.get('start')
                            and right.get('transition', 'cut') == 'cut'):
                        continue
                report('motion_guard', [i],
                       f'第{i}镜{edge}点落在{lo:g}–{hi:g}秒动作候选内，请核实动作是否完整。')
    ranked = sorted(issues, key=lambda issue: issue['severity'] != 'error')
    return {'blocking': any(x['severity'] == 'error' for x in issues),
            'issues': issues, 'feedback': ''.join(x['message'] for x in ranked[:4])}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plan', type=Path)
    parser.add_argument('sources', type=Path)
    args = parser.parse_args()
    data = [json.loads(p.read_text('utf-8-sig')) for p in (args.plan, args.sources)]
    print(json.dumps(check(*data), ensure_ascii=False, allow_nan=False))

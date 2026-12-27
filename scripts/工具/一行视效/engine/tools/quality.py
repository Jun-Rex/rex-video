#!/usr/bin/env python3
"""Measure short, local video experiments. Output one JSON document on stdout."""
import argparse
import json
import math
import re
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

import numpy as np

FFMPEG = ['ffmpeg', '-nostdin', '-nostats', '-hide_banner', '-xerror',
          '-err_detect', 'explode', '-threads', '2']


def run(args):
    result = subprocess.run(args, capture_output=True)
    text = result.stderr.decode('utf-8', 'replace')
    if result.returncode:
        errors = [line for line in text.splitlines() if re.search(r'error|invalid|corrupt|truncat|partial|failed', line, re.I)]
        detail = '\n'.join(errors) or text
        raise RuntimeError(f'{args[0]} failed ({result.returncode})\n{detail[-1400:]}')
    return result.stdout, text


def audio(path, stream):
    if stream is None:
        return None
    _, log = run(FFMPEG + ['-i', path, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'])
    summary = log.split('Summary:')[-1]
    loudness = re.search(r'Integrated loudness:\s*I:\s*(\S+)', summary)
    peak = re.search(r'True peak:\s*Peak:\s*(\S+)', summary)
    if not loudness or not peak:
        raise ValueError('No ebur128 summary')
    i, tp = float(loudness[1]), float(peak[1])
    return {'codec': stream['codec_name'], 'channels': stream['channels'],
            'sample_rate': int(stream['sample_rate']), 'duration_s': float(stream['duration']) if 'duration' in stream else None,
            'integrated_lufs': i if math.isfinite(i) else str(i),
            'true_peak_dbtp': tp if math.isfinite(tp) else str(tp),
            'within_minus16_plusminus1': -17 <= i <= -15,
            'peak_at_most_minus1_5': tp <= -1.5}


def native_events(log, end):
    result = {'black': [], 'white': [], 'freeze': []}
    for name, start, stop in re.findall(
            r'blackdetect@(black|white) .*?black_start:(\S+) black_end:(\S+)', log):
        result[name].append([float(start), float(stop)])
    for action, value in re.findall(r'lavfi\.freezedetect\.freeze_(start|end):\s*(\S+)', log):
        if action == 'start':
            result['freeze'].append([float(value), round(end, 6)])
        else:
            result['freeze'][-1][1] = float(value)
    return result


def summarize(frames, pts, end):
    def mark(i):
        return {'frame': int(i), 's': round(float(pts[i]), 6)}

    def spans(mask, include_previous=False):
        edges = np.flatnonzero(np.diff(np.r_[False, mask, False]))
        answer = []
        for a, b in zip(edges[::2], edges[1::2]):
            last = int(b if include_previous else b-1)
            stop = pts[last+1] if last+1 < len(pts) else end
            answer.append({**mark(a), 'last_frame': last, 'duration_s': round(float(stop-pts[a]), 6)})
        return answer

    def stats(values):
        if not len(values):
            return None
        labels = ['min', 'p50', 'p95', 'p99', 'max']
        return dict(zip(labels, np.round(np.percentile(values, [0, 50, 95, 99, 100]), 4).tolist()))

    y = frames.mean(axis=1)
    delta = np.diff(y)
    mad = np.abs(np.subtract(frames[1:], frames[:-1], dtype=np.int16)).mean(axis=1)
    strongest = sorted(range(len(mad)), key=lambda k: -mad[k])[:5]
    brightest = sorted(range(len(delta)), key=lambda k: -abs(delta[k]))[:5]
    flashes = []
    for i in range(1, len(y)-1):
        # A single anomalous frame reverses the change, leaving similar neighbors.
        low = min(mad[i-1], mad[i])
        if low >= 18:
            across = np.abs(np.subtract(frames[i+1], frames[i-1], dtype=np.int16)).mean()
            if across <= .5*low:
                flashes.append({**mark(i), 'in_mad': round(float(mad[i-1]), 4),
                                'out_mad': round(float(mad[i]), 4),
                                'neighbor_mad': round(float(across), 4)})
    return {
        'frame_mean_y': stats(y), 'adjacent_pairs': len(mad),
        'abs_delta_mean_y': stats(np.abs(delta)), 'pixel_mad': stats(mad),
        'largest_brightness_changes': [{**mark(i+1), 'delta_y': round(float(delta[i]), 4)} for i in brightest],
        'largest_frame_differences': [{**mark(i+1), 'mad': round(float(mad[i]), 4)} for i in strongest],
        'flash_candidates': flashes,
        'duplicate_runs': spans(mad == 0, True),
        'near_still_runs_250ms': [s for s in spans(mad <= .25, True) if s['duration_s'] >= .25],
        'dark_runs_over_1s': [s for s in spans(y < 30) if s['duration_s'] > 1],
        'black_runs': spans((frames <= 25).mean(axis=1) >= .98),
        'white_runs': spans((frames >= 230).mean(axis=1) >= .98)
    }


def measure(path):
    meta, _ = run(['ffprobe', '-v', 'error', '-show_entries',
                   'stream=width,height,codec_type,codec_name,pix_fmt,nb_frames,r_frame_rate,avg_frame_rate,'
                   'duration,sample_rate,channels:format=duration', '-of', 'json', path])
    info = json.loads(meta)
    streams = info['streams']
    video = next((s for s in streams if s['codec_type'] == 'video'), None)
    if video is None:
        raise ValueError('No video stream')
    sound = next((s for s in streams if s['codec_type'] == 'audio'), None)
    w, h = video['width'], video['height']
    sw, sh = [max(2, round(dim * 240 / max(w, h))) for dim in (w, h)]
    graph = ('[0:v:0]setpts=PTS-STARTPTS,split=3[v][b][w];'
             '[b]blackdetect@black=d=0.1:pix_th=0.10,nullsink;'
             '[w]negate,blackdetect@white=d=0.1:pix_th=0.10,nullsink;'
             f'[v]freezedetect=n=-60dB:d=2,scale={sw}:{sh}:flags=area,'
             'format=gray,showinfo=checksum=0[out]')
    data, log = run(FFMPEG + ['-noautorotate', '-i', path, '-filter_complex_threads', '1',
                              '-filter_complex', graph, '-map', '[out]', '-fps_mode', 'passthrough',
                              '-c:v', 'rawvideo', '-threads', '1', '-f', 'rawvideo', 'pipe:1'])
    frames = np.frombuffer(data, np.uint8).reshape(-1, sw*sh)
    raw = re.findall(r'\bn:\s*\d+\s+pts:\s*(-?\d+)\s+pts_time:\S+\s+duration:\s*(-?\d+)', log)
    base = re.search(r'config in time_base:\s*(\d+/\d+)', log)
    if not len(frames) or not base or len(raw) != len(frames):
        raise ValueError(f'Cannot match decoded frames ({len(frames)}) to timestamps ({len(raw)})')
    scale = float(Fraction(base[1]))
    ts = np.asarray(raw, dtype=np.int64)
    pts = ts[:, 0] * scale
    fps = float(Fraction(video['r_frame_rate']))
    end = float(pts[-1] + (ts[-1, 1] * scale if ts[-1, 1] > 0 else 1/fps))
    intervals = np.diff(ts[:, 0])
    reported = int(video['nb_frames']) if 'nb_frames' in video else None
    audio_info = audio(path, sound)
    native = native_events(log, end)
    return {
        'file': str(path), 'complete_decode': reported is None or reported == len(frames),
        'container_duration_s': float(info['format']['duration']),
        'video': {'size': [w, h], 'codec': video['codec_name'], 'pixel_format': video['pix_fmt'],
                  'declared_frames': reported, 'decoded_frames': len(frames),
                  'duration_s': round(end, 6), 'fps': round(fps, 6), 'avg_fps_ratio': video['avg_frame_rate'],
                  'nominal_fps_ratio': video['r_frame_rate'], 'matches_default_24fps': abs(fps-24) < .01,
                  'nonincreasing_pts': (np.flatnonzero(intervals <= 0)+1).tolist(),
                  'interval_histogram_s': {str(round(float(k*scale), 7)): int(v)
                                           for k, v in zip(*np.unique(intervals, return_counts=True))}},
        'audio': audio_info, 'native_events_s': native,
        'sampled_gray': {'size': [sw, sh], **summarize(frames, pts, end)}
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('files', nargs='+', type=Path)
    files = parser.parse_args().files
    result = {'ffmpeg': run(['ffmpeg', '-version'])[0].decode().splitlines()[0],
              'numpy': np.__version__, 'clips': []}
    for path in files:
        try:
            if not path.is_file():
                raise FileNotFoundError(path)
            report = measure(path.absolute())
            report['file'] = str(path)
        except (OSError, ValueError, KeyError, RuntimeError, ZeroDivisionError) as exc:
            report = {'file': str(path), 'complete_decode': False, 'error': str(exc)}
        result['clips'].append(report)
    json.dump(result, sys.stdout, allow_nan=False, ensure_ascii=False, indent=2)
    print()
    return int(any(not c['complete_decode'] for c in result['clips']))


if __name__ == '__main__':
    sys.exit(main())

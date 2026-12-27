"""Local evidence for a host-planned edit. No director and no network client."""
import hashlib
import json
from pathlib import Path
import runpy
import subprocess
import sys

ROOT = Path(__file__).resolve().parent


def module(relative):
    return runpy.run_path(str(ROOT / relative))


def read(path):
    return path.read_text(encoding='utf-8-sig')


def write(path, data):
    with path.open('x', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2, allow_nan=False)


def _previous(request):
    job = Path(request['previous']).expanduser().resolve(strict=True)
    if (job / 'rex-video.json').is_file():
        if not json.loads(read(job / 'rex-video.json')).get('ok'):
            raise ValueError('上次作业没有完成，不能改剪')
        job = job / 'run'
    # As in agent_cli.detect, only follow known engine subdirectories.
    for _ in range(2):
        if not (job / 'receipt.json').is_file():
            break
        child = json.loads(read(job / 'receipt.json')).get('job')
        if child not in ('catalogue', 'generated'):
            break
        job = job / child
    return job


def revise(request):
    """Compile the host's order/delete/changes into a verified plan and its old manifest."""
    return module('director/recut/__init__.py')['apply'](
        _previous(request), request['decision'], prompt=request['prompt'])


def _digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def _transcript(request, source, folder):
    reuse = request.get('reuse_transcript')
    if reuse and request.get('transcribe'):
        raise ValueError('复用转写和重新转写二选一')
    if reuse:
        directory = Path(reuse).expanduser().resolve(strict=True)
        meta = json.loads(read(directory / 'meta.json'))
        if (meta.get('stage') != 'complete' or meta.get('source_sha256') != _digest(source)
                or any(meta.get(ext + '_sha256') != _digest(directory / ('transcript.' + ext))
                       for ext in ('srt', 'json'))):
            raise ValueError('原片或转写已变，不能沿用原转写')
    else:
        result = module('catalog/transcriber/transcribe.py')['transcribe'](source, folder / 'transcript')
        directory = Path(result['srt']).parent
    if request.get('approved_script'):
        script = Path(request['approved_script']).expanduser().resolve(strict=True)
        module('catalog/transcriber/align.py')['align'](directory, script, folder / 'alignment')
        directory = folder / 'alignment'
    return directory / 'transcript.srt'


def _boards(folder, rows):
    # Each page contains up to four clips, each represented by three actual frames.
    pages = []
    for start in range(0, len(rows), 12):
        manifest = folder / f'frames-{start}.json'
        out = manifest.with_suffix('')
        write(manifest, {'clips': rows[start:start+12]})
        # The CLI uses -I, while Pillow can be a user-site dependency of the renderer.
        with out.with_suffix('.log').open('xb') as log:
            subprocess.run([sys.executable, '-EBP', ROOT / 'catalog/boards.py', manifest, out],
                           stdout=log, stderr=log, check=True)
        for r in json.loads(read(out / 'rows.json')):
            path = str(out / r['page'])
            if not pages or pages[-1]['path'] != path:
                pages.append({'path': path, 'rows': []})
            pages[-1]['rows'].append({'id': r['id'], 'mark': r['mark'],
                                       'seconds': [c['seek'] for c in r['cells']]})
    return pages


def _preview(folder, info, rows):
    try:
        info['boards'] = _boards(folder, rows)
    except subprocess.CalledProcessError:
        info['review'].append('本地抽帧未完成，检查 FFmpeg 和 Pillow；不能仅凭时长猜测画面内容。')


def _old_inventory(request, folder, frames):
    previous = _previous(request)
    recut = module('director/recut/__init__.py')
    edit, _, by_id, source = recut['_load'](previous)
    plan = {k: edit[k] for k in (*recut['SETTINGS'], 'shots') if k in edit and k != 'reference'}
    clips, rows = {}, []
    for i, shot in enumerate(plan['shots'], 1):
        key = shot['id']
        clip = by_id[key]
        clips[key] = {k: clip[k] for k in ('id', 'duration', 'title', 'burned_in') if k in clip}
        a, b = shot['start'], shot['end']
        rows.append(dict(id=i, path=str((source.parent / clip['path']).resolve()),
                         duration=b-a, origin_duration=clip.get('duration', b), offset=a,
                         sample_at=[a+(b-a)*p for p in (.12, .5, .88)]))
    result = dict(previous=str(previous), media=str(source), plan=plan, clips=list(clips.values()),
                  timeline=edit['timeline'], source_captions=bool(edit.get('source_captions')),
                  boards=[], review=[])
    if result['source_captions'] and (source.parent / 'captions.json').is_file():
        result['subtitles'] = json.loads(read(source.parent / 'captions.json'))['cues']
    if frames:
        _preview(folder, result, rows)
    return result


def prepare(request: dict, folder: Path, frames=True) -> dict:
    """Return the host menu and a trusted --media manifest for --replay.

    Single-file decisions always use master and absolute source seconds.
    Shot numbers in a revision's boards are one-based, like recut.apply.
    """
    folder = Path(folder).resolve(strict=True)
    frames = frames and request.get('frames', True)
    if request.get('previous'):
        return _old_inventory(request, folder, frames)
    source = Path(request['media']).expanduser().resolve(strict=True)
    single = source.is_file() and source.suffix.lower() in ('.mov', '.mp4')
    if not (source.is_dir() or single):
        raise ValueError('请选择本地 MP4、MOV 原片或素材目录')
    transcribing = bool(request.get('transcribe') or request.get('reuse_transcript'))
    talk = bool(request.get('talk') or transcribing)
    split = request.get('split_scenes')
    if request.get('approved_script') and not transcribing:
        raise ValueError('核准稿需要转写或复用已有转写')
    if (split or talk) and not single:
        raise ValueError('分镜和口播选句需要单条视频')
    catalog = module('catalog/make_catalog.py')
    info = dict(clips=[], boards=[], review=[], source_captions=bool(request.get('source_captions') or talk))
    if single:
        spec, _ = catalog['inspect'](source)
        clip = dict(id='master', path=str(source), **spec)
        sidecar = source.with_suffix('.rex-video.json')
        if catalog['sidecar'](sidecar):
            metadata = json.loads(read(sidecar))
            if 'burned_in' in metadata:
                if type(metadata['burned_in']) is not bool:
                    raise ValueError('burned_in 必须是布尔值')
                clip['burned_in'] = metadata['burned_in']
            if 'events' in metadata:
                clip['events'] = catalog['verify_events'](metadata['events'], spec['duration'], {source.name.casefold()})
        clips = [clip]
    else:
        path = module('director/footage.py')['discover'](source, folder, request.get('prompt', ''))
        clips = json.loads(read(path))['clips']
    rows = []
    for clip in clips:
        entry = {k: clip[k] for k in catalog['MODEL_KEYS'] if k in clip}
        path = Path(clip['path'])
        srt = catalog['caption_path'](path)
        if transcribing:
            srt = _transcript(request, path, folder)
            info['transcript'] = str(srt.parent)
            clip['unreviewed'] = not bool(request.get('approved_script'))
            info['review'].append('转写时间与文字需对照原声核实。')
        if catalog['sidecar'](srt) and srt.stat().st_size:
            captions = catalog['verify_events'](catalog['captions'](srt), clip['duration'], {path.name.casefold()})
            entry['subtitles'] = [dict(start=r['start'], end=r['end'], text=r['label']) for r in captions]
            clip['srt_path'] = str(srt)
            if entry.get('event_source') == 'srt':
                entry.pop('events', None)
        elif talk:
            raise ValueError('口播需要同名 SRT，或显式使用 --transcribe 转写')
        if split and not request.get('decision'):
            analysis = module('catalog/multicut/__init__.py')['analyze'](path)
            write(folder / 'detected.json', analysis)
            entry['scenes'] = analysis['scenes']
            entry['total_scenes'] = analysis['total_scenes']
            if analysis['truncated']:
                info['review'].append('检测到超过 12 个镜头，已抽取 12 段示例；其他区间仍可按原片秒数选择。')
            rows.extend(dict(clip, offset=s['start'], sample_at=s['sample_at']) for s in entry['scenes'])
        else:
            rows.append(clip)
        info['clips'].append(entry)
    if info['source_captions'] and not any(c.get('srt_path') for c in clips):
        raise ValueError('找不到可映射的原片字幕')
    manifest = folder / 'sources.json'
    write(manifest, {'clips': clips})
    info['media'] = str(manifest)
    if frames:
        _preview(folder, info, rows)
    return info

"""Render a host-supplied KAV program through the standard isolated sampler."""
import argparse
import hashlib
from pathlib import Path
import re
import runpy
import time

forge = runpy.run_path(str(Path(__file__).with_name('forge_run.py')))
write, sha = forge['write'], forge['sha']


def dimensions(prompt):
    wide = re.search(r'横[版屏]|16[:：]9|\b(?:landscape|wide)\b', prompt, re.I)
    length = re.search(
        r'(?<![\d.])(\d+(?:\.\d+)?|十一|十二|[一二两三四五六七八九十])\s*-?\s*(?:秒|s(?:ec(?:ond)?s?)?\b)',
        prompt, re.I)
    seconds = 6
    if length:
        value = length[1].replace('两', '二')
        numerals = ('零','一','二','三','四','五','六','七','八','九','十','十一','十二')
        seconds = numerals.index(value) if value in numerals else float(value)
        if seconds not in range(3, 13):
            raise ValueError('Forge 支持 3 到 12 整秒，请调整时长')
    return (1280, 720, int(seconds)) if wide else (720, 1280, int(seconds))


def render_host(out: Path, prompt: str, source: str):
    """Keep the submitted text unchanged and record its origin without inferring the author."""
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError('请提供原始提示词')
    if not isinstance(source, str) or not source.strip() or len(source.encode()) > 16384:
        raise ValueError('请提交非空的 KAV 脚本，最多 16 KiB')
    start = time.monotonic()
    width, height, seconds = dimensions(prompt)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=False)
    stage = out/'host'
    stage.mkdir()
    (stage/'prompt.txt').write_text(prompt, encoding='utf-8')
    (stage/'source.kav').write_bytes(source.encode())
    item = dict(stage='host', source='host/source.kav', code=sha(source))
    write(out/'attempts.json', [item])
    try:
        forge['check_source'](source)
        forge['validate'](source, out/'host-film', width, height, seconds)
    except Exception as exc:
        item.update(error=str(exc))
        write(out/'attempts.json', [item])
        raise
    item.update(accepted=True)
    write(out/'attempts.json', [item])
    film = out/'host-film/film.mp4'
    receipt = dict(mode='forge', provider='host', selected='host', engine='Rex Video Forge',
                   prompt=prompt, width=width, height=height, seconds=seconds,
                   elapsed=round(time.monotonic()-start, 3),
                   rights=forge['rights_record'](source, 'host submission', provider='host'),
                   file='host-film/film.mp4', preview='host-film/preview.jpg',
                   film_sha256=hashlib.sha256(film.read_bytes()).hexdigest())
    write(out/'receipt.json', receipt)
    return receipt


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('prompt', type=Path)
    parser.add_argument('source', type=Path)
    args = parser.parse_args()
    try:
        info = render_host(args.out, args.prompt.read_text(encoding='utf-8'),
                           args.source.read_bytes().decode('utf-8'))
        print(args.out/info['file'])
    except (ValueError, OSError, RuntimeError) as exc:
        parser.error(str(exc))

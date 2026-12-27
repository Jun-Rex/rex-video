"""本机图转镜头。入口仅用标准库，视频保留原引用，Pillow 在独立进程内工作。"""
from pathlib import Path
import hashlib
import json
import re
import subprocess
import time

PHOTO = {'.jpg', '.jpeg', '.png', '.webp'}
VIDEO = {'.mp4', '.mov'}
WORKER = Path(__file__).resolve().with_name('still.py')


def canvas(prompt):
    text = re.sub(r'\s+', '', prompt or '')
    matches = re.findall(r'[横竖](?:[屏版]|向(?:视频|画幅))|16[:：/]9|9[:：/]16', text)
    return (1280, 720) if matches and matches[-1].startswith(('横', '16')) else (720, 1280)


def motion(prompt, index):
    choices = {'推近': 'in', '推进': 'in', '拉近': 'in', '放大': 'in',
               '拉远': 'out', '拉开': 'out', '缩小': 'out',
               '从右到左': 'left', '向左平移': 'left', '左移': 'left',
               '从左到右': 'right', '向右平移': 'right', '右移': 'right',
               '上移': 'up', '下移': 'down', '平移': 'pan',
               '固定镜头': 'still', '不运镜': 'still', '静止照片': 'still',
               '不要运镜': 'still', '保持静止': 'still'}
    text = re.sub(r'(从左到右|从右到左)(?:慢慢|缓慢)?平移', r'\1', prompt or '')
    wanted = re.findall(r'(不要|禁止|避免|别|不)?(' + '|'.join(choices) + ')', text)
    excluded = {choices[word] for negative, word in wanted if negative}
    options = [choices[word] for negative, word in wanted if not negative]
    if not options:
        options = [mode for mode in ('in', 'out', 'pan') if mode not in excluded] or ['still']
    return options[index % len(options)]


def metadata(image, dest, shares_video_stem):
    """同名标注随生成镜头走，保持源视频和图片原件只读。"""
    burned = False
    for extensions in (('.rex-video.json',), ('.srt', '.SRT')):
        # A.mp4 owns A.srt. A.jpg may still provide A.jpg.srt.
        options = [image.with_name(image.name + ext) for ext in extensions]
        if not shares_video_stem:
            options.extend(image.with_suffix(ext) for ext in extensions)
        side = next((p for p in options if p.is_symlink() or p.is_file()), None)
        if side is None:
            continue
        if side.is_symlink():
            raise ValueError(f'不接受软链接标注 {side.name}')
        if side.stat().st_size > 1024 * 1024:
            raise ValueError(f'照片标注过大 {side.name}')
        data = side.read_bytes()
        if extensions[0] == '.rex-video.json':
            public = json.loads(data.decode('utf-8-sig'))
            if not isinstance(public, dict):
                raise ValueError('同名 .rex-video.json 需要一个对象')
            burned = public.get('burned_in', False)
        with dest.with_suffix(extensions[0]).open('xb') as stream:
            stream.write(data)
    return burned


def prepare(src_dir, out_dir, prompt, *, size=None, fps=30, seconds=8):
    """返回可直接合并扫描的绝对路径列表。输出为新的照片镜头目录。"""
    src = Path(src_dir).expanduser().resolve(strict=True)
    files = sorted(p for p in src.iterdir() if not p.name.startswith('.') and
                   p.suffix.casefold() in PHOTO | VIDEO and not p.is_symlink() and p.is_file())
    if not any(p.suffix.casefold() in PHOTO for p in files):
        return files
    size = tuple(size or canvas(prompt))
    if len(size) != 2 or any(type(n) != int or n < 16 or n % 2 for n in size):
        raise ValueError('照片画幅需为宽高均不小于 16 的偶数像素')
    if fps not in (24, 30) or not 6 <= seconds <= 9:
        raise ValueError('照片镜头支持每秒 24 或 30 帧，时长 6 至 9 秒')
    frames = round(seconds * fps)
    out = Path(out_dir).expanduser().resolve()
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise FileExistsError('照片镜头请用空目录')
    paths, rows = [], []
    video_stems = {p.stem.casefold() for p in files if p.suffix.casefold() in VIDEO}
    for p in files:
        if p.suffix.casefold() in VIDEO:
            paths.append(p)
            continue
        started = time.monotonic()
        dst = out / (p.stem + '.mp4')
        if dst.exists():
            # 同主名的多种图像格式使用独立子目录，保留标注脱敏检查的主名。
            dst = out / p.suffix.lower()[1:] / dst.name
            dst.parent.mkdir(exist_ok=True)
        burned = metadata(p, dst, p.stem.casefold() in video_stems)
        mode = motion(prompt, len(rows))
        guard = bool(burned or re.search('文字|截图|原图|图表|海报|证据|文档|不裁', prompt or ''))
        spec = dict(source=str(p), output=str(dst), size=size, fps=fps, frames=frames,
                    mode=mode, guard=guard)
        with p.open('rb') as f:
            digest = hashlib.file_digest(f, 'sha256').hexdigest()
        proc = subprocess.run(['python3', '-EBP', str(WORKER)], input=json.dumps(spec),
                              stdout=subprocess.PIPE, text=True, check=True)
        rows.append(dict(**spec, sha256=digest, **json.loads(proc.stdout),
                         elapsed=round(time.monotonic() - started, 3)))
        paths.append(dst)
    manifest = dict(paths=list(map(str, paths)), photos=rows)
    with (out / 'photo.json').open('x', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
        f.write('\n')
    return paths


if __name__ == '__main__':
    import argparse
    p = argparse.ArgumentParser(description='将顶层照片转为可剪辑的本地镜头，保留原视频路径')
    p.add_argument('source')
    p.add_argument('output')
    p.add_argument('prompt')
    p.add_argument('--fps', type=int, default=30)
    p.add_argument('--seconds', type=float, default=8)
    a = p.parse_args()
    print(json.dumps(list(map(str, prepare(a.source, a.output, a.prompt,
                                          fps=a.fps, seconds=a.seconds))), ensure_ascii=False))

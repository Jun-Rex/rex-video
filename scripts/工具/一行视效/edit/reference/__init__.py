"""参考调色。主进程只用标准库，统计和 .cube 生成在独立进程运行。"""
import argparse
import json
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent
STILLS = {'.jpg', '.jpeg', '.png', '.webp'}
MOVIES = {'.mov', '.mp4', '.m4v', '.mkv', '.webm', '.avi'}


def local(value):
    p = Path(value).expanduser()
    if p.suffix.casefold() not in STILLS | MOVIES or p.is_symlink() or not p.is_file():
        raise ValueError('参考调色需要本地普通图片或视频文件')
    return str(p.resolve(strict=True))


def filter_graph(lut, rgb_only=False):
    # Two quoting layers: av_opt_set_from_string, then the filtergraph parser.
    name = str(Path(lut).resolve())
    for special in ("\\':", "\\'[],;"):
        name = ''.join(('\\' if c in special else '') + c for c in name)
    graph = f'format=gbrp16le,lut3d=file={name}:interp=tetrahedral'
    if rgb_only:
        return graph + ',format=rgb24'
    return (graph + ',scale=out_color_matrix=bt709:out_range=tv,format=yuv444p,'
            'setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709')


def build(rows, reference, out, strength, standalone=False):
    if not 0 <= strength <= 1:
        raise ValueError('参考调色强度应在 0 至 1 之间')
    folder = Path(out).resolve() / 'reference'
    spec = dict(rows=rows, reference=local(reference), folder=str(folder),
                strength=strength, standalone=standalone)
    folder.mkdir(parents=True)
    subprocess.run(['python3', '-EBP', str(HERE/'match.py')], check=True,
                   input=json.dumps(spec), text=True)
    lut = folder / 'look.cube'
    return dict(filter=filter_graph(lut), lut=str(lut), report=str(folder/'report.json'),
                comparison=str(folder/'comparison.jpg'))


def prepare(edit, clips, reference, out, *, strength=.85):
    """供 layers.prepare 调用。只在所选镜头的源时间范围内采样。"""
    rows = [dict(path=local(clips[seg['id']]['path']), start=seg['start'], end=seg['end'],
                 duration=seg['frames']/edit['fps']) for seg in edit['timeline']]
    return build(rows, reference, out, strength)


def main():
    cli = argparse.ArgumentParser(description='提取本机参考片色调，导出 LUT、左右对照与无声预览')
    cli.add_argument('source', type=Path)
    cli.add_argument('--reference', required=True, type=Path)
    cli.add_argument('--out', required=True, type=Path)
    cli.add_argument('--strength', type=float, default=.85)
    a = cli.parse_args()
    result = build([dict(path=local(a.source))], a.reference, a.out, a.strength, standalone=True)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    main()

"""用获准的 MP4/MOV 头帧验证照片链，保留原视频路径，结果留在新目录。"""
import hashlib
import io
import json
from pathlib import Path
import runpy
import subprocess
import sys

from PIL import Image, ImageCms

HERE = Path(__file__).resolve().parent
prepare = runpy.run_path(str(HERE / '__init__.py'))['prepare']
scanner = runpy.run_path(str(HERE.parent / 'make_catalog.py'))


def verify(movie, out):
    if movie.suffix.casefold() not in ('.mp4', '.mov') or movie.is_symlink():
        raise ValueError('请指定有权使用的普通 MP4 或 MOV 文件')
    movie = movie.resolve(strict=True)
    out.mkdir(parents=True)
    src = out / 'images'
    src.mkdir()
    raw = subprocess.check_output(['ffmpeg', '-nostdin', '-v', 'error', '-threads', '1',
                                   '-protocol_whitelist', 'file', '-i', str(movie), '-an',
                                   '-vf', 'scale=512:-2', '-frames:v', '1', '-f', 'image2pipe',
                                   '-c:v', 'png', 'pipe:1'])
    im = Image.open(io.BytesIO(raw)).convert('RGB')
    exif = Image.Exif()
    exif[274] = 6
    icc = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
    im.transpose(Image.Transpose.ROTATE_90).save(src / 'a.JPG', exif=exif, icc_profile=icc)
    im.save(src / 'b.webp', lossless=True)
    im.save(src / 'c.png')
    (src / 'a.srt').write_text('1\n00:00:01,000 --> 00:00:02,500\n字幕测试\n', encoding='utf8')
    (src / 'c.rex-video.json').write_text('{"burned_in":true}', encoding='utf8')
    before = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in src.iterdir()}
    paths = prepare(src, out / 'clips', '横屏，从左到右平移、推近、拉远', size=(320, 180), fps=24, seconds=6)
    info = json.loads((out / 'clips/photo.json').read_text(encoding='utf8'))['photos']
    assert [s['mode'] for s in info] == ['right', 'in', 'out']
    assert info[0]['orientation'] == 6 and tuple(info[0]['corrected']) == im.size
    assert info[0]['icc'] == 'converted_to_sRGB' and info[2]['guard']
    assert before == {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in src.iterdir()}
    for p in paths:
        probe = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_streams',
                                                    '-of', 'json', str(p)]))
        v, = probe['streams']
        assert v['codec_name'] == 'h264' and v['nb_frames'] == '144'
        assert v['width'] == 320 and v['height'] == 180 and v['color_range'] == 'tv'
        assert all(v[key] == 'bt709' for key in ('color_primaries', 'color_transfer', 'color_space'))
    result = scanner['catalog']([*paths, movie, movie])
    assert result['duplicates'] >= 1
    assert any(p['path'] == str(movie) for p in result['clips'])
    # A black first frame can make multiple camera moves byte-identical after encoding.
    assert scanner['catalog']([paths[0]])['clips'][0]['event_source'] == 'srt'
    assert scanner['catalog']([paths[2]])['clips'][0]['burned_in']
    assert all('path' not in p for p in scanner['for_model'](result)['clips'])
    (out / 'catalog.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf8')
    print('三种照片、EXIF、ICC、标注、混合清单和视频去重通过。')


if __name__ == '__main__':
    verify(Path(sys.argv[1]), Path(sys.argv[2]))

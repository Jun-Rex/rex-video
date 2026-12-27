"""用一份本机短片和另一份已获准的图或视频，核对编辑器接口与实际 LUT 读取。"""
from pathlib import Path
import hashlib
import json
import runpy
import subprocess
import sys

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
worker = runpy.run_path(str(HERE/'match.py'))
api, grade = worker['entry'], worker['grade']


def verify(source, reference, out):
    duration, _, _ = worker['probe'](str(source.resolve(strict=True)))
    edit = dict(fps=24, timeline=[dict(id='shot', frames=max(1, round(duration*24)), start=0, end=duration)])
    clips = dict(shot=dict(path=source))
    result = api['prepare'](edit, clips, reference, out)
    lut = Path(result['lut'])
    data = json.loads(Path(result['report']).read_text())
    assert hashlib.sha256(lut.read_bytes()).hexdigest() == data['lut_sha256']
    with reference.open('rb') as f:
        assert hashlib.file_digest(f, 'sha256').hexdigest() == data['reference_sha256']
    cube = np.loadtxt(lut, skiprows=4)
    assert cube.shape == (33**3, 3) and np.isfinite(cube).all()
    assert 0 <= cube.min() <= cube.max() <= 1
    assert np.array_equal(cube[0], [0, 0, 0]) and np.array_equal(cube[-1], [1, 1, 1])
    # Drift check on decoded frames before lossy export. Reuse one input frame eight times.
    cmd = worker['FF'] + ['-protocol_whitelist', 'file', '-i', str(source.resolve()),
                           '-map', '0:v:0', '-an', '-vf', 'scale=128:72,loop=7:1:0,'+result['filter'],
                           '-frames:v', '8', '-f', 'framemd5', 'pipe:1']
    rows = [s for s in subprocess.check_output(cmd, text=True).splitlines() if not s.startswith('#')]
    assert len(rows) == 8 and len({s.rsplit(',', 1)[1].strip() for s in rows}) == 1
    # Black or white leader and a flat reference must not force a new exposure.
    ramp = np.repeat(np.linspace(0,1,256)[:,None], 3, axis=1)
    for level in (0., .5, 1.):
        spec = grade['fit'](ramp, np.full_like(ramp, level), .85)
        assert np.allclose(grade['transform'](ramp, spec), ramp)
    img = Image.fromarray(np.uint8(np.repeat(ramp[None]*255, 8, axis=0)))
    applied = np.asarray(worker['apply_image'](img, lut), dtype=float)[0]
    steps = np.diff(applied @ grade['LUMA'])
    assert steps.min() > -1
    print('通过。已核对 33³ 个采样点、恒等映射、灰阶、真实滤镜连续 8 帧和参考文件摘要。')


if __name__ == '__main__':
    verify(*(Path(a) for a in sys.argv[1:]))

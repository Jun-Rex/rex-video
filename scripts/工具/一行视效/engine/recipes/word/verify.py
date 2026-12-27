"""Read the 24 rendered switch LEDs from a raw recipe MP4 and check its UTF-8."""
import json
from math import atan2, cos, radians, sin, tan
from pathlib import Path
import subprocess
import sys

import numpy as np


def verify(plan, video):
    c = plan['controls']
    char = c['char']
    raw = char.encode('utf-8')
    expected = [f'{value:08b}' for value in raw]
    if (len(char) != 1 or len(raw) != 3 or c['bytes'] != list(raw)
            or c['codePoint'] != f'U+{ord(char):X}' or c['hex'] != [f'{v:02X}' for v in raw]
            or c['bits'] != ''.join(expected) or c['groups'] != expected):
        raise ValueError('参数中的码点、字节或二进制不匹配')
    cmd = ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
           'stream=width,height,nb_frames', '-of', 'json', video]
    stream = json.loads(subprocess.check_output(cmd))['streams'][0]
    w, h = stream['width'], stream['height']
    if sorted((w, h)) != [1080, 1920]:
        raise ValueError('仅限原始 1080p 竖版或横版')
    # Decode the final frame without overlays. Do not read a script-produced screenshot.
    f = int(stream['nb_frames']) - 1
    data = subprocess.check_output([
        'ffmpeg', '-threads', '2', '-v', 'error', '-i', video,
        '-vf', f'select=eq(n\\,{f})', '-frames:v', '1', '-pix_fmt', 'rgb24',
        '-f', 'rawvideo', '-'])
    frame = np.frombuffer(data, np.uint8).reshape(h, w, 3)
    # Project LED centres from the final board dimensions and camera in scene.mjs.
    wide = w > h
    k = min(w, h)*.5/tan(radians(23.5))
    tilt = atan2(.56 if wide else .87, 20.85)
    a, b = cos(tilt), sin(tilt)
    codes, samples = [], []
    for row in range(3):
        digits = []
        for j in range(8):
            x = (row-1)*8.33+(j-3.5)*.93 if wide else (j-3.5)*1.105+1.44
            y = (-1.38-1.24 if wide else 1.19-row*3.41)-.59
            z = 20.85-.24-.39
            ppu = k/(z*a-y*b)
            u, v = round(w/2+x*ppu), round(h/2-(y*a+z*b)*ppu)
            rgb = frame[v-2:v+3, u-7:u+8].mean((0, 1))
            score = rgb[1]-rgb[0]
            samples.append(dict(x=u, y=v, greenMinusRed=round(float(score), 2)))
            digits.append('1' if score > 35 else '0')
        codes.append(''.join(digits))
    return dict(character=char, expected=expected, observed=codes,
                samples=samples, exact=codes == expected)


if __name__ == '__main__':
    plan_path, video_path = map(Path, sys.argv[1:])
    result = verify(json.loads(plan_path.read_text(encoding='utf-8')), video_path)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    sys.exit(0 if result['exact'] else 1)

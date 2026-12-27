"""照片预处理、锚点和亚像素运镜。读取单份本机 JSON 作业。"""
import io
import json
import math
import subprocess
import sys

from PIL import Image, ImageCms, ImageEnhance, ImageFilter, ImageOps


def read_image(path, size):
    with Image.open(path, formats=('JPEG', 'PNG', 'WEBP')) as im:
        if getattr(im, 'is_animated', False):
            raise ValueError('仅支持静态图片，动画请先转为视频')
        original = im.size
        orientation = im.getexif().get(274, 1)
        profile = im.info.get('icc_profile')
        im.draft(None, (max(size) * 2,) * 2)
        ImageOps.exif_transpose(im, in_place=True)
        corrected = original[::-1] if orientation in (5, 6, 7, 8) else original
        if im.mode.startswith('I;16'):
            im = im.point(lambda x: x * (1 / 257)).convert('L')
        im.thumbnail((max(size) * 2,) * 2, Image.Resampling.LANCZOS)
        alpha = im.convert('RGBA').getchannel('A') if im.has_transparency_data else None
        if profile:
            src = ImageCms.ImageCmsProfile(io.BytesIO(profile))
            base = im if im.mode in ('RGB', 'CMYK', 'L') else im.convert('L' if im.mode == 'LA' else 'RGB')
            picture = ImageCms.profileToProfile(base, src, ImageCms.createProfile('sRGB'), outputMode='RGB')
        else:
            picture = im.convert('RGB')
        if alpha is not None:
            picture = Image.composite(picture, Image.new('RGB', im.size, (24, 30, 40)), alpha)
        return picture, dict(original=original, corrected=corrected, orientation=orientation,
                             icc='converted_to_sRGB' if profile else 'assumed_sRGB',
                             alpha=alpha is not None)


# Python adaptation of smartcrop.js edgeDetect, saturationDetect, downSample, score
# and importance. Copyright (C) 2018 Jonas Wagner, MIT, see LICENSE.smartcrop.
def anchor(image):
    """评分只决定镜头锚点，不按候选框裁掉画面。"""
    # 32×32 cells, four samples per dimension. Preserve some peak detail in each cell.
    thumb = image.resize((128, 128), Image.Resampling.BILINEAR)
    edges = thumb.convert('L').filter(ImageFilter.Kernel((3, 3), (0,-1,0,-1,4,-1,0,-1,0), 1))
    rgb, edge = thumb.load(), edges.load()
    cells = []
    for y in range(0, 128, 4):
        for x in range(0, 128, 4):
            sd = peak = color = 0
            for j in range(max(1, y), min(y + 4, 127)):
                for i in range(max(1, x), min(x + 4, 127)):
                    lo, _, hi = sorted(rgb[i, j])
                    brightness = lo + hi
                    if 25 < brightness < 459:
                        saturation = (hi - lo) / min(brightness, 510 - brightness)
                        color += max(0, (saturation - .4) / .6)
                    sd += edge[i, j]
                    peak = max(peak, edge[i, j])
            detail = (.7 * sd / 16 + .3 * peak) / 255
            weight = .2 * detail + .1 * (color / 16) * (detail + .2)
            if weight:
                cells.append(((x + 2) / 128, (y + 2) / 128, weight))

    def importance(x, y):
        px, py = abs(x) / .33, abs(y) / .33
        if max(px, py) >= 1:
            return -.5
        edge = -20 * (max(px - .6, 0)**2 + max(py - .6, 0)**2)
        value = 1.41 - math.hypot(px, py) + edge
        thirds = max(1 - 64 * (px - 1/3)**2, 0) + max(1 - 64 * (py - 1/3)**2, 0)
        return value + max(0, value + .5) * 1.2 * thirds

    def score(pos):
        x, y = pos
        return sum(v * importance(i-x, j-y) for i, j, v in cells) - .1 * math.hypot(x-.5, y-.5)

    grid = [.5 + i / 16 for i in range(-4, 5)]
    return max(((x, y) for x in grid for y in grid), key=score)


def windows(mode, focus, guard, picture, size):
    """起终取景窗坐标归一化。两窗交集装下整张图，余量用于平移。"""
    x, y = focus
    if mode == 'still':
        return [(0, 0, 1)] * 2
    if mode in ('in', 'out'):
        margin = .055 if guard else .12
        tight = (margin * (.5 + .68 * (x - .5)), margin * (.5 + .68 * (y - .5)), 1 - margin)
        pair = [(0, 0, 1), tight]
        return pair if mode == 'in' else pair[::-1]
    if mode == 'pan':
        # Move along the axis with extra space so a portrait in a wide frame stays large.
        if picture.width * size[1] > picture.height * size[0]:
            mode = 'up' if y < .5 else 'down'
        else:
            mode = 'left' if x < .5 else 'right'
    d = .04 if guard else .075
    delta = (d, 0) if mode in ('left', 'right') else (0, d)
    pair = [(d/2 + sign*delta[0]/2, d/2 + sign*delta[1]/2, 1-d) for sign in (-1, 1)]
    return pair[::-1] if mode in ('left', 'up') else pair


def compose(picture, size, focus, pair, guard):
    w, h = size
    mini = (max(1, w // 6), max(1, h // 6))
    bg = ImageOps.fit(picture, mini, centering=focus)
    bg = bg.filter(ImageFilter.GaussianBlur(max(2, min(mini) * .07)))
    bg = ImageEnhance.Color(bg).enhance(.68)
    bg = ImageEnhance.Brightness(bg).enhance(.48).resize(size, Image.Resampling.BILINEAR)
    lo = [math.ceil(max(p[k] for p in pair) * n) for k, n in enumerate(size)]
    hi = [math.floor(min(p[k] + p[2] for p in pair) * n) for k, n in enumerate(size)]
    space = [max(1, math.floor((b-a) * (.965 if guard else 1))) for a, b in zip(lo, hi)]
    scale = min(space[0] / picture.width, space[1] / picture.height)
    dims = tuple(max(1, round(n * scale)) for n in picture.size)
    box = tuple((a+b-n)//2 for a, b, n in zip(lo, hi, dims))
    fg = picture.resize(dims, Image.Resampling.LANCZOS)
    bg.paste(fg, box)
    return bg, (*box, *dims)


def encode(frame, output, pair, frames, fps):
    # Evaluate fractional crop corners on every frame. No integer zoompan crop steps.
    # vf_perspective starts its output count at 1, unlike zoompan.
    ease = f'(0.5-0.5*cos(PI*(on-1)/{frames-1}))'
    corners = []
    for i in range(4):
        for name, axis, dim, right in [('x', 0, 'W', i % 2), ('y', 1, 'H', i // 2)]:
            a, b = [p[axis] + p[2]*right for p in pair]
            corners.append(f"{name}{i}='{dim}*({a:.9f}+({b-a:.9f})*{ease})'")
    filt = ('scale=out_color_matrix=bt709:out_range=tv,format=yuv444p,'
            f'loop=loop={frames-1}:size=1:start=0,setpts=N,'
            'perspective=' + ':'.join(corners) + ':eval=frame:interpolation=cubic,'
            'format=yuv420p,setsar=1,'
            'setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709')
    cmd = ['ffmpeg','-hide_banner','-v','error','-nostdin','-n','-threads','1',
           '-f','rawvideo','-pixel_format','rgb24','-video_size',f'{frame.width}x{frame.height}',
           '-framerate',str(fps),'-i','pipe:0','-filter_threads','2','-vf',filt,
           '-map_metadata','-1','-frames:v',str(frames),'-an','-c:v','libx264','-threads','2',
           '-preset','veryfast','-crf','15','-color_range','tv','-colorspace','bt709',
           '-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',output]
    subprocess.run(cmd, input=frame.tobytes(), check=True)


def run(source, output, size, fps, frames, mode, guard):
    picture, info = read_image(source, size)
    focus = anchor(picture)
    pair = windows(mode, focus, guard, picture, size)
    frame, box = compose(picture, size, focus, pair, guard)
    encode(frame, output, pair, frames, fps)
    return dict(**info, focus=focus, windows=pair, foreground=box)


if __name__ == '__main__':
    print(json.dumps(run(**json.load(sys.stdin))))

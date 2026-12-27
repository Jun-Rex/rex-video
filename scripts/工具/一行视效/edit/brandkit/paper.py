"""纸纤维及片基。simplex() 改写自 Ashima Arts 的 noise2D.glsl，见 LICENSE.webgl-noise。"""
from math import floor
from random import Random

from PIL import Image, ImageChops


def _permute(x):
    return ((x * 34 + 10) * x) % 289


def simplex(x, y):
    """Ian McEwan / Ashima Arts, Copyright (C) 2011. GLSL -> Python scalar."""
    skew, unskew = .366025403784439, .211324865405187
    s = (x + y) * skew
    i, j = floor(x+s), floor(y+s)
    u, v = x-i+(i+j)*unskew, y-j+(i+j)*unskew
    a, b = (1, 0) if u > v else (0, 1)
    total = 0
    for dx, dy in ((0, 0), (a, b), (1, 1)):
        px = u-dx+(dx+dy)*unskew
        py = v-dy+(dx+dy)*unskew
        radius = .5-px*px-py*py
        if radius <= 0:
            continue
        p = _permute(_permute(j % 289 + dy) + i % 289 + dx)
        s = 2*(p % 41)/41 - 1
        gy = abs(s)-.5
        gx = s-floor(s+.5)
        norm = 1.79284291400159-.85373472095314*(gx*gx+gy*gy)
        total += radius**4*norm*(px*gx+py*gy)
    return 130*total


def torn(width, height, seed):
    """实际纸边的慢曲线和短纤维用三种空间频率叠出。"""
    return [(x, height*(.7*simplex(seed, x/56)+.29*simplex(seed+4, x/11)+
                        .18*simplex(seed+3, x/3.3))) for x in range(0, round(width)+2, 2)]


def develop(image, grain, relief):
    """同一片幅复印颗粒固定；底色是三通道同明度微扰，不改变透明度。"""
    rng = Random(47)
    w, h = image.size
    data = Image.frombytes("L", image.size, rng.randbytes(w*h))
    noise = data.point(lambda i: round(127 + (i-127)*grain/128))
    if relief:
        x, y = (max(4, round(n*74/min(w,h))) for n in (w,h))
        cloud = Image.frombytes("L", (x,y), bytes(
            round(127+relief*simplex(i*.11+8,j*.15+1))
            for j in range(y) for i in range(x)))
        noise = ImageChops.add(noise, cloud.resize((w,h), Image.Resampling.BILINEAR), offset=-127)
    return ImageChops.add(image, noise.convert("RGB"), offset=-127)

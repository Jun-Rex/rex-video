"""Offline video looks for the SDR picture pass. Apply before adding Rex Video subtitles.

Ported coefficients and shader operations: see licenses/ and upstream.json.
The filter strings are constants computed here, never expressions from a prompt.
"""

import runpy
from pathlib import Path
ART=runpy.run_path(str(Path(__file__).resolve().parents[1]/'artdirection/__init__.py'))
LOOKS = {
    **ART['NAMES'],
    "film": "暖调胶片",
    "noir": "黑白电影",
    "comic": "漫画描边",
    "retro": "复古录像",
    "duotone": "双色海报",
}

# PixiJS ColorMatrixFilter.vintage, RGB rows and their normalized translations.
# The alpha column is zero. Rex Video's input is opaque.
_VINTAGE = (
    (0.6279345635605994, 0.3202183420819367, -0.03965408211312453, 0.037848179746251466),
    (0.02578397704808868, 0.6441188644374771, 0.03259127616149294, 0.029265996770472907),
    (0.0466055556782719, -0.0851232987247891, 0.5241648018700465, 0.020232119953863904),
)
_BW = (0.3, 0.6, 0.1)  # PixiJS ColorMatrixFilter.blackAndWhite
_LUMA = (0.2125, 0.7154, 0.0721)  # GPUImageFalseColorFilter


def _matrix(rows):
    return "format=gbrp,colorchannelmixer=" + ":".join(
        f"{a}{b}={coefficient:.10f}"
        for a, row in zip("rgb", rows)
        for b, coefficient in zip("rgb", row)
    )


def _curves(rows):
    return "curves=interp=pchip:" + ":".join(
        f"{channel}='{row}'" for channel, row in zip("rgb", rows)
    )


def _film():
    # Blend Pixi's affine matrix with I. Fold each bias into the curve input.
    strength = 0.52
    matrix = [[(1-strength)*(a == b) + strength*row[b] for b in range(3)]
              for a, row in enumerate(_VINTAGE)]
    points = ((0, .032), (.14, .128), (.40, .458), (.72, .827), (1, .981))
    curves = [" ".join(f"{x:.6f}/{min(1, y+strength*row[3]):.6f}" for x, y in points)
              for row in _VINTAGE]
    return ",".join([_matrix(matrix), _curves(curves), "format=yuv444p",
                     "vignette=angle=PI/8:dither=0", "noise=c0s=6:c0f=t+u:c0_seed=73"])


def _duotone():
    # GPUImageFalseColorFilter: dot(rgb, weights), then mix two color stops.
    # Bake the mix into three 8-bit curves, adding a custom soft contrast ramp.
    low, high = (16, 20, 58), (255, 191, 117)
    ramp = ((0, 0), (.18, .121), (.49, .616), (.84, .946), (1, 1))
    curves = [" ".join(f"{x}/{(a + t*(b-a))/255:.8f}" for x, t in ramp)
              for a, b in zip(low, high)]
    return ",".join([_matrix([_LUMA]*3), _curves(curves), "format=yuv444p"])


def _comic():
    # Use Y for the contour to avoid color fringes. Keep a little continuous tone
    # inside each discrete band to tame crawls when the camera moves.
    band = "0.15*val+0.85*round(val/31.875)*31.875"
    return (
        "format=yuv444p,gblur=sigma=1.2,split[ka_paint][ka_contour];"
        "[ka_contour]extractplanes=y,sobel=scale=1.1,format=gray,"
        "lut=y='255-239*clip((val-42)/52,0,1)',format=gray,format=gbrp[ka_ink];"
        "[ka_paint]eq=saturation=1.22:gamma=1.12,format=gbrp,"
        f"lutrgb=r='{band}':g='{band}':b='{band}'[ka_flat];"
        "[ka_flat][ka_ink]blend=all_mode=multiply:shortest=1,"
        "curves=all='0/0.046 0.5/0.546 1/1',format=yuv444p"
    )


def _retro():
    # Pixi Filters RGBSplit plus a four-row CRT raster. Keep geometry intact.
    return (
        "format=gbrp,rgbashift=rh=3:bh=-3:edge=smear,"
        "curves=r='0/0.026 0.5/0.49 1/0.975':g='0/0.023 0.5/0.59 1/1':"
        "b='0/0.06 0.5/0.64 1/1',format=yuv444p,"
        "gblur=sigma=1.5:sigmaV=0.5:planes=6,"
        "drawgrid=w=iw+2:h=4:x=-1:t=1:c=black@0.235,"
        "noise=c0s=8:c0f=t+u:c0_seed=73,vignette=angle=PI/6:dither=0"
    )


_CHAINS = {
    "none": "null",
    "film": _film(),
    "noir": _matrix([_BW]*3) + ",curves=interp=pchip:all='0/0.012 .14/.077 .37/.42 "
            ".68/.808 1/.99',format=yuv444p,unsharp=7:7:0.64,vignette=angle=PI/7:dither=0",
    "comic": _comic(),
    "retro": _retro(),
    "duotone": _duotone(),
}


def filters(name):
    """Return one FFmpeg video-in/video-out graph. Reject all other user input."""
    if name in ART['NAMES']:return ART['filters'](name)
    if name not in _CHAINS:
        raise ValueError(f"不支持的画面风格 {name!r}")
    return _CHAINS[name]

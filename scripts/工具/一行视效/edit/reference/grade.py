"""静态 SDR 3D LUT。输入与输出均为编码态 RGB [0,1]，红色通道最快变化。"""
import numpy as np

LUMA = np.array([.2126, .7152, .0722])
N = 33


def smooth(lo, hi, x):
    x = np.clip((x-lo)/(hi-lo), 0, 1)
    return x*x*(3-2*x)


def cdf_curve(source, reference):
    # Adapted from scikit-image 0.25.2 _match_cumulative_cdf.
    # Copyright 2009-2022 the scikit-image team, BSD-3-Clause, LICENSE.scikit-image.
    x, counts = np.unique(np.rint(source * 255), return_counts=True)
    y, target = np.unique(np.rint(reference * 255), return_counts=True)
    q = np.cumsum(counts) / counts.sum()
    qref = np.cumsum(target) / target.sum()
    mapped = np.interp(q, qref, y)
    # Change a robust, smoothed fraction of the distribution. Avoid pushing a
    # nearly solid reference or a dark source up to a new, unrelated exposure.
    knots = np.linspace(0, 1, 17)
    delta = np.interp(knots, x/255, (mapped-x)/255)
    delta = np.clip(delta * .55, -.115, .115)
    delta[[0, -1]] = 0
    for _ in range(3):
        delta[1:-1] = .25 * (delta[:-2] + 2*delta[1:-1] + delta[2:])
    delta = np.clip(delta, -.33*knots, .24*knots)
    delta = np.clip(delta, -.45*(1-knots), .30*(1-knots))
    # Limit local contrast in either direction.
    for order in (range(1, 17), range(15, -1, -1)):
        for j in order:
            prev = delta[j-order.step]
            delta[j] = np.clip(delta[j], prev-.028, prev+.028)
    return delta


def palette(pixels, luma):
    # Smooth shadows, midtones and highlights. Weak bins borrow the pooled mean.
    chroma = pixels - luma[:, None]
    average = chroma.mean(axis=0)
    result = []
    for center in (.18, .48, .78):
        weight = np.exp(-.5*((luma-center)/.18)**2)
        regularizer = len(luma)*.09
        m = ((weight[:, None]*chroma).sum(axis=0) + regularizer*average)/(weight.sum()+regularizer)
        result.append(m)
    return np.asarray(result)


def fit(src, ref, strength):
    source, target = src @ LUMA, ref @ LUMA
    scale = np.percentile(np.ptp(src, axis=1), 72)
    goal = np.percentile(np.ptp(ref, axis=1), 72)
    sat = np.clip((goal+.12)/(scale+.12), .61, 1.38)
    a, b = palette(src, source), palette(ref, target)
    shift = (b-a) * .9
    shift *= np.minimum(1, .14/(np.max(np.abs(shift), axis=1, keepdims=True)+1e-8))
    # A black leader, white flash, or single-colour chart is not an exposure reference.
    span = np.percentile(target, 95) - np.percentile(target, 5)
    reliability = float(smooth(.015, .13, span))
    return dict(curve=cdf_curve(source, target).tolist(), chroma=shift.tolist(),
                saturation=float(sat), strength=strength, reliability=reliability)


def transform(rgb, spec):
    y = rgb @ LUMA
    r, g, b = rgb.T
    # Warm hue protection is purely chromatic. No person detection, embedding or tracking.
    spread = np.ptp(rgb, axis=1)
    warm = smooth(.02, .12, r-b) * (1-smooth(.55, .88, spread))
    ratio = (g-b)/np.maximum(r-b, .001)
    warm *= smooth(-.15, .20, ratio) * (1-smooth(.60, .93, ratio))
    warm *= smooth(.075, .25, y) * (1-smooth(.82, .99, y))
    amount = (spec['strength'] * spec['reliability'] *
              smooth(.016, .16, y) * (1-smooth(.83, 1, y)))
    light = np.interp(y, np.linspace(0, 1, 17), spec['curve'])
    yy = y + amount * light * (1-.70*warm)
    t = smooth(.115, .85, y)[:, None]
    low, mid, high = np.asarray(spec['chroma'])
    tint = low*(1-t)**2 + mid*2*t*(1-t) + high*t*t
    delta = ((spec['saturation']-1)*(rgb-y[:, None]) + tint)
    adjust = amount * smooth(.055, .22, y) * (1-.91*warm) * (1-.65*smooth(.38,.95,spread))
    c = rgb-y[:, None] + adjust[:, None]*delta
    # Preserve hue at the display boundary by scaling all chroma channels together.
    # Leave some of the original headroom in every channel instead of clipping
    # textured shadows to flat single-channel zeroes.
    top = 1-yy-.35*(1-rgb.max(axis=1))
    bottom = yy-.35*rgb.min(axis=1)
    factor = np.minimum(1, np.minimum(top/np.maximum(c.max(axis=1), 1e-9),
                                     bottom/np.maximum(-c.min(axis=1), 1e-9)))
    return np.clip(yy[:, None]+c*factor[:, None], 0, 1)


def export(path, spec):
    axis = np.linspace(0, 1, N)
    b, g, r = np.meshgrid(axis, axis, axis, indexing='ij')
    cube = transform(np.stack((r,g,b), axis=-1).reshape(-1,3), spec)
    with path.open('x', encoding='ascii') as f:
        f.write(f'TITLE "Rex Video SDR reference"\nLUT_3D_SIZE {N}\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 1 1\n')
        np.savetxt(f, cube, fmt='%.6f')

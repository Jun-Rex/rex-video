"""Rex Video bilingual graphics. Input glyphs are measured using the same fonts as the original plates."""
from PIL import Image, ImageDraw, ImageFilter

# The "punch" size and outline adapt OpenCaptions heavy-caps (see LICENSE.opencaptions).
# Preserve the original case and bilingual timing. No packaged fonts or speech model.
SIZES = {"news": (56, 34), "punch": (88, 38), "cinema": (48, 32)}


def largest_size(min_font_size, max_font_size, width, measure):
    """MoviePy TextClip.__find_optimum_font_size, MIT, adapted for one line and a hard minimum."""
    if measure(max_font_size) <= width:
        return max_font_size
    # Upper end is now known to be too wide. Keep the failed case separate from the minimum.
    while min_font_size < max_font_size:
        avg_font_size = (max_font_size + min_font_size) // 2
        if measure(avg_font_size) <= width:
            min_font_size = avg_font_size + 1
        else:
            max_font_size = avg_font_size
    return min_font_size - 1


def outlined(text, font, origin, size, color, stroke, shadow):
    """Use FreeType's round stroke joins. Composite the shadow below the real ink."""
    image = Image.new("RGBA", size)
    if shadow:
        shade = Image.new("L", size)
        x, y = origin
        ImageDraw.Draw(shade).text((x, y + shadow), text, font=font, fill=210,
                                   stroke_width=stroke + shadow, stroke_fill=210)
        image.putalpha(shade.filter(ImageFilter.GaussianBlur(shadow)))
    ImageDraw.Draw(image).text(origin, text, font=font, fill=color, stroke_width=stroke,
                               stroke_fill=(9, 13, 20, 255 if not shadow else 215))
    return image


def render(style, px, lines, rows, masks, origins, safe_width, portrait):
    """Make the new plates in real ink coordinates. x/y placement stays with Rex Video."""
    news = style == "news"
    punch = style == "punch"
    pad = px(24)
    width = max(mask.width for mask in masks) + 2 * pad
    if news:
        # Label and translation share a left edge, even when the translation is longer.
        width = max(width, safe_width - 4 if portrait else round(safe_width * .48))
    gap = px(30 if news else 21)
    inset = px(16)
    tops = [inset]
    if len(masks) > 1:
        tops.append(inset + masks[0].height + gap)
    height = tops[-1] + masks[-1].height + inset
    width += width % 2
    height += height % 2
    im = Image.new("RGBA", (width, height))
    bounds = []
    if news:
        pen = ImageDraw.Draw(im)
        split = tops[1] - gap // 2 if len(tops) > 1 else height
        pen.rectangle((0, 0, width-1, split-1), fill=(250, 249, 245, 250))
        if split < height:
            pen.rectangle((0, split, width-1, height-1), fill=(9, 26, 49, 241))
        pen.rectangle((0, 0, px(9)-1, split-1), fill="#f34238")
        colors = ("#0b1b31", "#deebfa")
    else:
        colors = ("#ffe459", "#ffffff") if punch else ("#fff9ed", "#efede7")

    for i, (mask, color, y) in enumerate(zip(masks, colors, tops)):
        x = pad if news else (width - mask.width) // 2
        box = [x, y, x + mask.width, y + mask.height]
        bounds.append(box)
        if news:
            im.paste(color, box, mask)
            continue
        dx, dy = origins[i]
        # Shrink the outline with the fitted glyph size on long cues.
        size = rows[i][0].size
        stroke = max(2, round(size * 7 / 88)) if punch else max(1, round(size * .035))
        layer = outlined(lines[i], rows[i][0], (x+dx, y+dy), im.size, color,
                         stroke, 0 if punch else px(1.5))
        actual = layer.getbbox()
        if not actual or min(actual[0], actual[1], width - actual[2], height - actual[3]) <= 0:
            raise ValueError("caption outline touches plate edge")
        if i == 0:
            first_bottom = actual[3]
        elif actual[1] < first_bottom:
            raise ValueError("caption outlines overlap")
        im.alpha_composite(layer)
    return im, bounds

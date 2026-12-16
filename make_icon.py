#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Bannote 图标：暗底 + 淡斑马斜纹 + 粉色 B"""
import math
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

S = 1024
BG = (11, 13, 18)
PINK = (255, 158, 196)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def draw():
    img = Image.new("RGB", (S, S), BG)

    # 中心柔光
    glow = Image.new("RGB", (S, S), BG)
    g = ImageDraw.Draw(glow)
    g.ellipse([S * 0.16, S * 0.16, S * 0.84, S * 0.84], fill=(48, 22, 34))
    glow = glow.filter(ImageFilter.GaussianBlur(140))
    img = Image.blend(img, glow, 0.9)

    # 斑马斜纹（很淡），只铺在中间一圈，别让边缘发脏
    stripe = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stripe)
    for i in range(-S, S * 2, 132):
        sd.line([(i, 0), (i + S, S)], fill=(255, 158, 196, 13), width=46)
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).ellipse([-S * 0.1, -S * 0.1, S * 1.1, S * 1.1], fill=255)
    img = Image.alpha_composite(img.convert("RGBA"), Image.composite(stripe, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask)).convert("RGB")

    d = ImageDraw.Draw(img)

    # 大写 B
    font = ImageFont.truetype(FONT, 700)
    bbox = d.textbbox((0, 0), "B", font=font)
    w = bbox[2] - bbox[0]
    h = bbox[3] - bbox[1]
    x = (S - w) / 2 - bbox[0]
    y = (S - h) / 2 - bbox[1] - 10
    d.text((x, y), "B", font=font, fill=PINK)

    # B 上打三道背景色斜纹，做出斑马感（只在字身上）
    band = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bd = ImageDraw.Draw(band)
    for i in range(-S, S * 2, 210):
        bd.line([(i, 0), (i + S, S)], fill=(11, 13, 18, 120), width=26)
    letters = Image.new("L", (S, S), 0)
    ImageDraw.Draw(letters).text((x, y), "B", font=font, fill=255)
    img = Image.alpha_composite(img.convert("RGBA"), Image.composite(band, Image.new("RGBA", (S, S), (0, 0, 0, 0)), letters)).convert("RGB")
    return img


if __name__ == "__main__":
    base = draw()
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "res")
    for dpi, px in (("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
        p = os.path.join(out, "mipmap-" + dpi, "ic_launcher.png")
        os.makedirs(os.path.dirname(p), exist_ok=True)
        base.resize((px, px), Image.LANCZOS).save(p)
        print("wrote", p, px)
    base.resize((512, 512), Image.LANCZOS).save(
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "icon-preview.png"))

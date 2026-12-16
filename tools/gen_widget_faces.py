#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 BanNote 小组件的表情背景图。

角色直接用航航的表情包（/workspace/stickers/pics5，300px 真人版），
不再自己画脸。做法是「渐变背景 + 圆角照片卡 + 一句文案」：
表情包本身是白底照片，抠图会把发丝和浅色衣服一起吃掉，所以不抠，
直接做成一张圆角小相片贴在背景上，反而更像贴纸摆件。

用法：
    python3 tools/gen_widget_faces.py

产物（res/drawable-nodpi/）：
    wg_face_<mood>.webp      方形 480×480（1×1 用）
    wg_face_<mood>_w.webp    横版 960×480（2×1 用）

换表情：改下面的 MOODS 表（mood 名 → 表情包文件名），再跑一遍。
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'res', 'drawable-nodpi')
STICKERS = '/workspace/stickers/pics5'
FONT_PATH = '/usr/share/fonts/truetype/wqy/wqy-microhei.ttc'

# mood, 表情包文件名, 背景起色, 背景止色, 文案, 文案色
MOODS = [
    ('morning', '早上好',   '#FFD98F', '#FF9EC4', '早上好呀',   '#4A2418'),
    ('day',     '开心',     '#FFB0CE', '#C56BE3', '记一笔',     '#FFFFFF'),
    ('evening', '思考',     '#9B7BF0', '#4B3B8F', '今天记了没', '#FFFFFF'),
    ('night',   '困了',     '#3D2F72', '#16152C', '还醒着？',   '#E9E4FF'),
    ('away',    '委屈', '#FFC978', '#F5766B', '三天没写了', '#421F17'),
    ('busy',    '真棒',     '#7BE0C8', '#35A98F', '今天很勤快', '#0E3A32'),
]

RADIUS_CANVAS = (88, 76)   # 画布圆角（方/横）
RADIUS_PHOTO = 0.16        # 照片圆角 = 照片宽 × 这个值


def hex_rgb(c):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))


def gradient(w, h, c1, c2):
    a, b = hex_rgb(c1), hex_rgb(c2)
    im = Image.new('RGB', (w, h))
    px = im.load()
    for y in range(h):
        t = y / (h - 1)
        row = tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
        for x in range(w):
            px[x, y] = row
    return im.convert('RGBA')


def rounded(img, radius):
    m = Image.new('L', img.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, img.size[0] - 1, img.size[1] - 1],
                                        radius=radius, fill=255)
    img.putalpha(m)
    return img


def make(sticker, c1, c2, text, tc, wide):
    W, H = (960, 480) if wide else (480, 480)
    bg = gradient(W, H, c1, c2)

    photo = Image.open(os.path.join(STICKERS, sticker + '.png')).convert('RGBA')
    th = H * (0.72 if wide else 0.60)
    s = th / photo.size[1]
    photo = photo.resize((int(photo.size[0] * s), int(photo.size[1] * s)), Image.LANCZOS)
    photo = rounded(photo, int(photo.size[0] * RADIUS_PHOTO))

    cx = W * 0.24 if wide else W * 0.5
    cy = H * 0.50 if wide else H * 0.42
    bg.paste(photo, (int(cx - photo.size[0] / 2), int(cy - photo.size[1] / 2)), photo)

    fsize = 58 if wide else 40
    f = ImageFont.truetype(FONT_PATH, fsize)
    d = ImageDraw.Draw(bg)
    tw = d.textlength(text, font=f)
    if wide:
        d.text((W - 56 - tw, H / 2 - fsize * 0.66), text, font=f, fill=tc)
    else:
        d.text(((W - tw) / 2, H - fsize - 34), text, font=f, fill=tc)

    return rounded(bg, RADIUS_CANVAS[1] if wide else RADIUS_CANVAS[0])


def main():
    os.makedirs(OUT, exist_ok=True)
    missing = [s for _, s, *_ in MOODS if not os.path.exists(os.path.join(STICKERS, s + '.png'))]
    if missing:
        print('缺表情包：' + '、'.join(missing), file=sys.stderr)
        return 1

    for mood, sticker, c1, c2, text, tc in MOODS:
        # 存 webp：同样画质下体积只有 png 的三分之一，APK 不至于被图撑爆
        make(sticker, c1, c2, text, tc, False).save(
            os.path.join(OUT, f'wg_face_{mood}.webp'), 'WEBP', quality=88, method=6)
        make(sticker, c1, c2, text, tc, True).save(
            os.path.join(OUT, f'wg_face_{mood}_w.webp'), 'WEBP', quality=88, method=6)
    print(f'出了 {len(MOODS) * 2} 张 → {OUT}')
    return 0


if __name__ == '__main__':
    sys.exit(main())

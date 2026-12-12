"""Prepare character/mod2 PNGs for the shared WebGL rig.

Run with a temporary Python environment containing pillow, numpy and scipy:
    python tools/prep-mod2.py
Original PNGs are stored with Git LFS; only generated assets under public/rigs/mod2 are served.
Based on the color-key/patch procedure in reiple/robot-rig-2 tools/prep.py (5d7569f).
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'character' / 'mod2'
OUT = ROOT / 'public' / 'rigs' / 'mod2' / 'assets'
EXPRS = [
    ('01-무표정.png', 'neutral', '무표정'),
    ('02-옅은-미소.png', 'smile', '옅은 미소'),
    ('03-밝은-웃음.png', 'laugh', '밝은 웃음'),
    ('04-윙크.png', 'wink', '윙크'),
    ('05-살짝-놀람.png', 'surprise', '살짝 놀람'),
    ('06-수줍음.png', 'shy', '수줍음'),
    ('07-삐침.png', 'pout', '삐침'),
    ('08-화남.png', 'angry', '화남'),
    ('09-울먹임.png', 'teary', '울먹임'),
]


def matte(rgb):
    """Remove connected crimson background, preserving red skin and lips."""
    c = rgb.astype(np.float32)
    yy, xx = np.indices(rgb.shape[:2])
    key = np.array([214, 5, 70], dtype=np.float32)
    seed = np.linalg.norm(c - key, axis=2) < 65
    seed &= ((xx - 697) / 120) ** 2 + ((yy - 650) / 90) ** 2 > 1
    labels, count = ndimage.label(seed)
    sizes = np.bincount(labels.ravel(), minlength=count + 1)
    background = (sizes > 30)[labels] & (labels != 0)
    _, (iy, ix) = ndimage.distance_transform_edt(~background, return_indices=True)
    bg_color = ndimage.uniform_filter(c[iy, ix], size=(15, 15, 1))
    spill = c[..., 0] - np.maximum(c[..., 1], c[..., 2])
    bg_spill = np.maximum(bg_color[..., 0] - np.maximum(bg_color[..., 1], bg_color[..., 2]), 60)
    alpha = np.clip(1 - spill / bg_spill, 0, 1)
    edge = ndimage.binary_dilation(background, iterations=4)
    alpha = np.where(edge, alpha, 1.)
    alpha[background] = 0
    alpha[alpha < 0.05] = 0
    color = (c - (1 - alpha[..., None]) * bg_color) / np.maximum(alpha[..., None], 1e-3)
    color = np.where((alpha[..., None] > 0.995) | ~edge[..., None], c, color)
    return np.dstack((np.clip(color, 0, 255), alpha * 255)).astype(np.uint8)


def patch(image, box):
    x0, y0, x1, y1 = box
    crop = image[y0:y1, x0:x1].copy()
    h, w = crop.shape[:2]
    yy, xx = np.indices((h, w))
    distance = np.sqrt(((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2)
    t = np.clip((1 - distance) / 0.45, 0, 1)
    crop[..., 3] = (crop[..., 3] * t * t * (3 - 2 * t)).astype(np.uint8)
    return crop


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    mattes = {}
    for filename, key, _ in EXPRS:
        rgba = matte(np.asarray(Image.open(SOURCE / filename).convert('RGB')))
        mattes[key] = rgba
        Image.fromarray(rgba).save(OUT / f'expr-{key}.webp', quality=92, method=6)
        print(f'{key}: alpha-zero pixels {(rgba[..., 3] == 0).mean():.1%}', flush=True)

    eye_box = (500, 430, 675, 535)
    left = patch(mattes['wink'], eye_box)
    patches = {
        'eyeClosedL': (left, eye_box[0], eye_box[1]),
        'eyeClosedR': (left[:, ::-1].copy(), 720, eye_box[1]),
        'mouthO': (patch(mattes['surprise'], (625, 608, 770, 696)), 625, 608),
        'mouthBig': (patch(mattes['laugh'], (610, 605, 785, 700)), 610, 605),
    }
    width = max(img.shape[1] for img, _, _ in patches.values())
    height = sum(img.shape[0] + 2 for img, _, _ in patches.values())
    atlas = np.zeros((height, width, 4), dtype=np.uint8)
    metadata = {}
    y = 0
    for name, (img, x, pos_y) in patches.items():
        h, w = img.shape[:2]
        atlas[y:y + h, :w] = img
        metadata[name] = {'atlas': [0, y, w, h], 'pos': [x, pos_y]}
        y += h + 2
    Image.fromarray(atlas).save(OUT / 'patches.png', optimize=True)
    h, w = mattes['neutral'].shape[:2]
    rig = {
        'size': [w, h], 'faceCenter': [697.5, 560], 'neck': [697, 820],
        'eyes': [[585, 478], [810, 478]], 'mouth': [697, 650],
        'tails': [[390, 300], [990, 300]],
        'expressions': [{'key': key, 'label': label, 'file': f'assets/expr-{key}.webp'}
                        for _, key, label in EXPRS],
        'patches': metadata, 'atlasSize': [width, height],
    }
    (OUT / 'rig.json').write_text(json.dumps(rig, ensure_ascii=False, indent=1) + '\n')


if __name__ == '__main__':
    main()

"""Build mod3's transparent WebGL rig assets from character/mod3/*.png.

Requires pillow, numpy, scipy. Run: python tools/prep-mod3.py
Originals are stored with Git LFS; only generated public/rigs/mod3/assets are served.
Adapted from reiple/robot-rig-2 tools/prep.py at 5d7569f.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'character' / 'mod3'
OUT = ROOT / 'public' / 'rigs' / 'mod3' / 'assets'
EXPRS = [
    ('01-무표정.png', 'neutral', '무표정'),
    ('02-다정한-미소.png', 'smile', '다정한 미소'),
    ('03-활짝-웃음.png', 'laugh', '활짝 웃음'),
    ('04-윙크.png', 'wink', '윙크'),
    ('05-살짝-놀람.png', 'surprise', '살짝 놀람'),
    ('06-수줍음.png', 'shy', '수줍음'),
    ('07-토라짐.png', 'pout', '토라짐'),
    ('08-살짝-화남.png', 'angry', '살짝 화남'),
    ('09-울먹임.png', 'teary', '울먹임'),
]


def matte(rgb):
    """Remove the border-connected lavender background without erasing purple irises."""
    c = rgb.astype(np.float32)
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    lavender = (b > r + 27) & (b > g + 43) & (r > g + 10) & (r < 205)
    labels, _ = ndimage.label(lavender)
    border = np.unique(np.concatenate((labels[0], labels[-1], labels[:, 0], labels[:, -1])))
    areas = np.bincount(labels.ravel())
    yy, xx = np.indices(lavender.shape)
    face = ((xx - 687) / 235) ** 2 + ((yy - 520) / 220) ** 2 < 1
    # Hair strands enclose background islands; small purple iris details must remain.
    background = lavender & (np.isin(labels, border[border != 0]) |
                             ((areas[labels] > 250) & ~face))
    _, (iy, ix) = ndimage.distance_transform_edt(~background, return_indices=True)
    bg_color = ndimage.uniform_filter(c[iy, ix], size=(15, 15, 1))
    edge = ndimage.binary_dilation(background, iterations=4)
    distance = np.linalg.norm(c - bg_color, axis=2)
    alpha = np.where(edge, np.clip(distance / 40, 0, 1), 1.)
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

    eye_box = (465, 410, 645, 530)
    left = patch(mattes['wink'], eye_box)
    patches = {
        'eyeClosedL': (left, eye_box[0], eye_box[1]),
        'eyeClosedR': (left[:, ::-1].copy(), 729, eye_box[1]),
        'mouthO': (patch(mattes['surprise'], (620, 570, 750, 675)), 620, 570),
        'mouthBig': (patch(mattes['laugh'], (605, 565, 770, 690)), 605, 565),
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
        'size': [w, h], 'faceCenter': [687, 540], 'neck': [687, 810],
        'eyes': [[565, 475], [805, 475]], 'mouth': [687, 620],
        'tails': [[430, 330], [945, 330]],
        'expressions': [{'key': key, 'label': label, 'file': f'assets/expr-{key}.webp'}
                        for _, key, label in EXPRS],
        'patches': metadata, 'atlasSize': [width, height],
    }
    (OUT / 'rig.json').write_text(json.dumps(rig, ensure_ascii=False, indent=1) + '\n')


if __name__ == '__main__':
    main()

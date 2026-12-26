"""Recolours the Rocketbox figure pictures (MIT): browner skin, dark hair and brighter clothes, two sets per person.
python3 game/tools/recolour_people.py <folder with *.webp> game/people"""
import sys, os
import numpy as np
from PIL import Image

src, out = sys.argv[1:3]
SETS = {
    'Female_Adult_03': ['#c2185b', '#1f8a70'], 'Female_Adult_07': ['#e07a1f', '#7a2fa0'], 'Female_Adult_12': ['#d4a017', '#b3202c'],
    'Male_Adult_02': ['#f3f0e6', '#4f86b8'], 'Male_Adult_08': ['#e8e4d4', '#c96f3a'], 'Male_Adult_12': [None, '#8a8f98'],
    'Security_Male_01': ['#c8a86a'],
}
COATS = [('#c08a52', 0.85), ('#3a3029', 0.9), ('#e6d8bf', 0.6)]              # street dogs: tan, black and cream
rgb = lambda c: np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
for name, sets in SETS.items():
    im = np.asarray(Image.open(os.path.join(src, name + '.webp')).convert('RGBA')).astype(np.float32)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    hi, lo = im[..., :3].max(-1), im[..., :3].min(-1)
    hue, sat = 60 * (g - b) / np.maximum(hi - lo, 1), (hi - lo) / np.maximum(hi, 1)
    skin = (r >= g) & (g >= b) & (hue > 5) & (hue < 33) & (sat > 0.22) & (hi > 120)
    skin[:200, 128:384] = False                                    # the middle of the body picture is the shirt
    head = np.zeros(skin.shape, bool); head[:256, 512:768] = True
    for k, cloth in enumerate(sets):
        o = im.copy()
        if name != 'Male_Adult_12': o[..., :3] = np.where((skin | head)[..., None], o[..., :3] * [0.68, 0.56, 0.47], o[..., :3])
        if cloth:
            grey = im[:, :512, :3].mean(-1); own = ~skin[:, :512] & (grey > 8)
            top = own.copy()
            if name.startswith('Male'): top[:, :] = own & ((np.arange(512)[None] > 128) & (np.arange(512)[None] < 384) | (np.arange(512)[:, None] > 215))
            level = np.clip(grey / max(np.percentile(grey[top], 70), 1), 0.25, 1.25)[..., None] * rgb(cloth)
            o[:, :512, :3] = np.where(top[..., None], level, o[:, :512, :3])
        Image.fromarray(np.clip(o, 0, 255).astype(np.uint8)).save(os.path.join(out, f'{name}{"ab"[k]}.webp'), quality=82)

dog = np.asarray(Image.open(os.path.join(src, 'Dog_Beagle_01.webp')).convert('RGB')).astype(np.float32)
level = dog.mean(-1, keepdims=True); mouth = np.zeros(level.shape, bool); mouth[390:, 190:320] = True
for k, (coat, much) in enumerate(COATS):
    o = np.where(mouth, dog, dog * (1 - much) + much * rgb(coat) * np.clip(0.45 + level / 260, 0.4, 1.25))
    Image.fromarray(np.clip(o, 0, 255).astype(np.uint8)).save(os.path.join(out, f'Dog_Beagle_01{"abc"[k]}.webp'), quality=82)
cow = np.asarray(Image.open(os.path.join(src, 'Cow_Black_01.webp')).convert('RGB')).astype(np.float32)
hide = 34 + 0.16 * cow.mean(-1, keepdims=True)                      # a water buffalo is dark grey all over
Image.fromarray(np.clip(hide * [1.08, 1.0, 0.95], 0, 255).astype(np.uint8)).save(os.path.join(out, 'Cow_Black_01a.webp'), quality=82)

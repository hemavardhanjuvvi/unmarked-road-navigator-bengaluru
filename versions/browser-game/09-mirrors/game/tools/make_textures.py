"""Prepares the photo-based surfaces in game/textures from Poly Haven and ambientCG downloads (both CC0).
python3 game/tools/make_textures.py <folder with the downloads> game/textures"""
import os, random, sys
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

src, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
rnd = random.Random(4)
load = lambda *p: Image.open(os.path.join(src, *p))
def save(im, name, size=None, q=80): (im.resize(size, Image.LANCZOS) if size else im).save(os.path.join(out, name + '.webp'), quality=q)
def level(im, mean, contrast=1.0):
    """Even out large light and dark patches, so that repeats do not show, and set the average colour."""
    a = np.asarray(im.convert('RGB')).astype(np.float32); w, h = im.size
    soft = np.asarray(im.convert('RGB').resize((8, 8), Image.BOX).resize((w, h), Image.BICUBIC)).astype(np.float32)
    return Image.fromarray(np.clip((a - soft * 0.7 - a.mean((0, 1)) * 0.3) * contrast + np.array(mean), 0, 255).astype(np.uint8))

for name, id_, mean, contrast in [('asphalt', 'asphalt_02', (112, 111, 109), 1.0), ('paving', 'concrete_pavers_02', (158, 148, 136), 1.1), ('grass', 'leafy_grass', (104, 118, 62), 1.1),
                                  ('asphalt2', 'asphalt_04', (108, 107, 105), 1.2), ('earth', 'brown_mud_leaves_01', (134, 104, 74), 0.9), ('plaster', 'painted_plaster_wall', (228, 226, 222), 1.5), ('bark', 'japanese_camphor_bark', (118, 100, 82), 1.0)]:
    save(level(load(id_, 'Diffuse.jpg'), mean, contrast), name)
    if name != 'asphalt2': save(load(id_, 'nor_gl.jpg').convert('RGB'), name + '_n', q=84)
save(load('painted_metal_shutter', 'Diffuse.jpg').convert('RGB'), 'shutter', (512, 512))
for name, id_ in [('tower0', 'Facade018A'), ('tower1', 'Facade019A'), ('tower2', 'Facade020A'), ('tower3', 'Facade006')]:
    part = lambda k: load('fac', id_, f'{id_}_1K-JPG_{k}.jpg').convert('RGB')
    save(ImageEnhance.Brightness(part('Color')).enhance(1.35), name); save(part('NormalGL'), name + '_n', (512, 512), 84)
    rough, metal = part('Roughness').split()[0], part('Metalness').split()[0]
    save(Image.merge('RGB', (Image.new('L', rough.size), rough, metal)), name + '_r', (512, 512))
# Eight real windows, some with blinds, to set into the painted walls.
sheet, wall = Image.new('RGB', (1024, 256)), load('fac', 'Facade018A', 'Facade018A_1K-JPG_Color.jpg').convert('RGB')
for i, (c, r) in enumerate([(0, 0), (1, 0), (0, 1), (2, 1), (1, 2), (3, 2), (2, 3), (4, 3)]):
    x, y = 108 + c * 170.7, 113 + r * 170.7
    sheet.paste(ImageEnhance.Brightness(wall.crop((int(x), int(y), int(x + 126), int(y + 120)))).enhance(1.25).resize((256, 256), Image.LANCZOS).resize((128, 256)), (i * 128, 0))
save(sheet, 'windows', q=86)
# One dense spray of leaves, put together from two photographed branches.
card, twigs = Image.new('RGBA', (1024, 1024)), [load(n).convert('RGBA') for n in ('leafA.png', 'leafB.png')]
for i in range(46):
    t = rnd.choice(twigs).rotate(rnd.uniform(0, 360), Image.BICUBIC); s = int(rnd.uniform(380, 560)); t = t.resize((s, s), Image.LANCZOS)
    a, r = rnd.uniform(0, 6.283), 300 * rnd.random() ** 0.6
    light = 0.55 + 0.65 * i / 46
    t = Image.merge('RGBA', [c.point(lambda v, k=k: min(255, int(v * k * light))) for c, k in zip(t.split()[:3], (1.25, 1.45, 1.1))] + [t.split()[3]])
    card.alpha_composite(t, (max(0, min(1024 - s, int(512 + r * np.cos(a) - s / 2))), max(0, min(1024 - s, int(512 + r * np.sin(a) - s / 2)))))
rgb, alpha = card.convert('RGB'), card.split()[3]
back = Image.composite(rgb, Image.new('RGB', card.size, (52, 66, 28)), alpha.point(lambda v: 255 if v > 200 else 0))
save(Image.merge('RGBA', (*back.split(), alpha)), 'leaves', (1024, 1024), 84)
for name, id_, size in [('sky_day', 'kloofendal_48d_partly_cloudy_puresky', 4096), ('sky_evening', 'qwantani_late_afternoon_puresky', 4096), ('sky_rain', 'kloofendal_overcast_puresky', 2048)]:
    im = load(id_ + '.jpg').convert('RGB').resize((size, size // 2), Image.LANCZOS); save(im, name, q=82)
    line = np.asarray(im)[int(size * 0.235):int(size * 0.248)].mean((0, 1)); print(name, '#%02x%02x%02x' % tuple(int(v) for v in line))

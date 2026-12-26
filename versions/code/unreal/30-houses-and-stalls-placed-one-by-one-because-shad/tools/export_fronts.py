"""Makes Source_Assets/Fronts.road, houses from free models: python3 export_fronts.py DIR   (DIR holds the GLB files by the names below; needs numpy and Pillow).
The middle of the front wall is 0,0 and the house stands behind it (-X); sizes match MODELS in fronts.mjs. Sources and licences are in ../MODELS.md."""
import hashlib, json, struct, zlib
import numpy as np
from PIL import Image
from export_models import OUT, SRC, bake, load, to_lin, to_srgb
# name: which way the front looks, where the front wall is (model's units), width to the outside and in metres, picture size, colours
WHITE = (1, 1, 1)
SPEC = dict(
    flats=('+x', 5.95, 26.2, 1024, [WHITE, (1, 0.86, 0.62), (0.72, 0.86, 0.95)]), block=('+x', 274, 50, 1024, [WHITE, (0.86, 0.93, 1)]), corner=('+z', 0, 12.9, 2048, [WHITE, (1, 0.84, 0.5), (0.62, 0.86, 0.86), (1, 0.72, 0.66)]),
    bank=('+z', 1600, 32, 1024, [WHITE]), office=('+z', 1600, 32, 1024, [WHITE]), glass=('+z', 1640, 33, 1024, [WHITE]), long=('+z', 1600, 64.7, 1024, [WHITE]), band=('+z', 1570, 47, 1024, [WHITE]), tower=('+z', 1600, 32, 1024, [WHITE]),
    white=('+z', 0.08, 20.7, 1024, [WHITE, (1, 0.88, 0.66), (0.8, 0.88, 0.92)]), pair=('+z', 2.11, 10.7, 1024, [WHITE, (1, 0.85, 0.6), (0.7, 0.9, 0.85)]), brick=('+z', 300, 10.5, 1024, [None, (0.86, 0.66, 0.3), (0.72, 0.72, 0.68), (0.3, 0.5, 0.52)]))


def repaint(im, colour):
    """Paints the red bricks another colour and leaves the rest."""
    a = np.asarray(im).astype(float); rgb = to_lin(a[..., :3] / 255); red = np.clip((rgb[..., 0] / np.maximum(rgb[..., 1:3].max(-1), 1e-3) - 1.5) / 1.0, 0, 1)[..., None]; light = rgb.mean(-1, keepdims=True); light = np.clip(light / np.median(light[red[..., 0] > 0.8]), 0.3, 1.8)
    a[..., :3] = to_srgb(rgb * (1 - red) + light * np.array(colour) * 0.75 * red) * 255; return Image.fromarray(np.round(np.clip(a, 0, 255)).astype('u1'), 'RGBA')


head, body, mats = [], [], []
for name, (front, wall, wide, size, colours) in SPEC.items():
    parts = [m for m in load(SRC / f'{name}.glb') if m['name'] != 'gravel']; a = np.pi / 2 if front == '+z' else 0; r = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    for m in parts: m['p'] = m['p'] @ r.T; m['n'] = m['n'] @ r.T; m['metal'] = min(m['metal'], 0.3); m['rough'] = max(m['rough'], 0.35)
    p, n, uv, atlas = bake(parts, [], size); lo, hi = p.min(0), p.max(0); k = wide / (hi[2] - lo[2]); p = (p - [wall, lo[1], (lo[2] + hi[2]) / 2]) * k; two = name == 'corner'
    index = None
    for t, colour in enumerate(colours):
        im = repaint(atlas, colour) if name == 'brick' and colour else atlas; own = name == 'brick' or t == 0; wears = f'front_{name}{t if own else 0}'
        if own:
            pic = f"T_{hashlib.sha1(im.tobytes()).hexdigest()[:10]}.png"; im.save(OUT / 'textures' / pic, optimize=True)
            mats.append(dict(name=wears, source=name, colour=[1, 1, 1], roughness=1, metalness=0.0, twoSided=two, cutout=0, glow=0, clear=1, repeat=None, map=pic, normalMap=None, glowMap=None, gloss=True))
        tint = np.round(np.array(WHITE if name == 'brick' else colour) * 255); rows = np.concatenate([np.round(p * 1000), np.round(n * 1000), np.round(uv * 2048), np.tile(tint, (len(p), 1))], 1).astype('<i4'); rows, index = np.unique(rows, axis=0, return_inverse=True); index = index.reshape(-1).astype('<i4')
        head.append(dict(name=f'front_{name}{t}', material=wears, corners=len(rows), index=len(index))); body.append(np.diff(rows, axis=0, prepend=0).T.astype('<i4').tobytes() + np.diff(index, prepend=0).astype('<i4').tobytes())
    print(name, len(p) // 3, 'triangles; x', p[:, 0].min().round(1), p[:, 0].max().round(1), 'wide', round(wide, 1), 'top', p[:, 1].max().round(1))
h = json.dumps(dict(road='Fronts', materials=mats, fine=True, meshes=head)).encode(); (OUT / 'Fronts.road').write_bytes(zlib.compress(struct.pack('<I', len(h)) + h + b''.join(body), 9)); print((OUT / 'Fronts.road').stat().st_size // 1024, 'KB')

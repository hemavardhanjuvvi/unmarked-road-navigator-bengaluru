"""Saves the browser game's people, cattle and dogs (Microsoft Rocketbox, MIT) for Unreal: each figure standing and in ten steps of a walk.
python3 export_people.py   (needs numpy). Makes Source_Assets/People.road and its pictures; the front of a figure is +X."""
import base64, hashlib, json, pathlib, struct, zlib
import numpy as np
from PIL import Image
ROOT = pathlib.Path(__file__).resolve().parents[2]; FROM = ROOT / 'game/people'; OUT = ROOT / 'unreal/Source_Assets'
WANT = {'Female_Adult_03': 'ab', 'Female_Adult_07': 'ab', 'Female_Adult_12': 'a', 'Male_Adult_02': 'ab', 'Male_Adult_08': 'ab', 'Male_Adult_12': 'ab', 'Cow_Black_01': 'a', 'Cow_Brown_01': 'a', 'Dog_Beagle_01': 'abc'}
raw = lambda s, t: np.frombuffer(base64.b64decode(s), t); head, body, mats, count = [], [], [], {}
for d in json.loads((FROM / 'people.json').read_text()):
    kind = 'cow' if 'Cow' in d['id'] else 'dog' if 'Dog' in d['id'] else 'person'; P = raw(d['p'], '<i2').reshape(d['frames'], d['n'], 3).astype('i4'); index = raw(d['index'], '<u2').astype('<i4')
    uv = raw(d['uv'], '<u2').reshape(-1, 2) / 65535; uv = np.round(np.stack([uv[:, 0], 1 - uv[:, 1]], 1) * 2048).astype('i4')          # GLB counts from the top of the picture
    for look in WANT.get(d['id'], ''):
        k = count[kind] = count.get(kind, -1) + 1; im = Image.open(FROM / f"{d['id']}{look}.webp"); clear = im.mode == 'RGBA'; im = im if kind == 'person' else im.resize((256, 256))
        file = f"T_{hashlib.sha1(im.tobytes()).hexdigest()[:10]}.{'png' if clear else 'jpg'}"; im.save(OUT / 'textures' / file, **({} if clear else dict(quality=88)))
        name = f'walker_{kind}_{k:02d}'; mats.append(dict(name=name, source=d['id'], colour=[1, 1, 1], roughness=0.85, metalness=0, twoSided=True, cutout=0.4 if clear else 0, glow=0, clear=1, repeat=None, map=file, normalMap=None, glowMap=None))
        for f in range(d['frames']):
            p = P[f]; t = p[index].reshape(-1, 3, 3).astype('f8'); face = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); _, same = np.unique(p, axis=0, return_inverse=True); same = same.reshape(-1); n = np.zeros((same.max() + 1, 3))
            np.add.at(n, same[index], np.repeat(face, 3, 0)); n = n[same]; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
            rows = np.concatenate([p, np.round(n * 1000).astype('i4'), uv, np.full((d['n'], 3), 255, 'i4')], 1).astype('<i4')
            head.append(dict(name=f'{name}_{f:02d}', material=name, corners=len(rows), index=len(index))); body.append(np.diff(rows, axis=0, prepend=0).T.astype('<i4').tobytes() + np.diff(index, prepend=0).astype('<i4').tobytes())
h = json.dumps(dict(road='People', materials=mats, fine=True, meshes=head)).encode(); (OUT / 'People.road').write_bytes(zlib.compress(struct.pack('<I', len(h)) + h + b''.join(body), 9))
print(count, len(head), 'shapes', (OUT / 'People.road').stat().st_size // 1024, 'KB')

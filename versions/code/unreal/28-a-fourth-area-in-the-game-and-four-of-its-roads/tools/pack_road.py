"""Packs what export_street.mjs and shrink.py made into unreal/Source_Assets: one small file for each road, and pictures that the roads share.
python3 pack_road.py EXPORT_DIR...   (needs numpy). Content/Python/roadfile.py reads it in the editor."""
import json, pathlib, struct, sys, zlib
import numpy as np
from PIL import Image
OUT = pathlib.Path(__file__).resolve().parents[1] / 'Source_Assets'; (OUT / 'textures').mkdir(parents=True, exist_ok=True)
PARTS = (('POSITION', 3, 100), ('NORMAL', 3, 100), ('TEXCOORD_0', 2, 2048), ('COLOR_0', 3, 255))


def smooth(at, n, limit=0.68):
    """Rounds the shading of the car: each corner takes the mean direction of the faces round it that turn less than about 47 degrees."""
    tri = at.reshape(-1, 3, 3); face = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); size = np.linalg.norm(face, axis=1, keepdims=True); unit = face / np.maximum(size, 1e-12)
    corner = np.round(at * 2000).astype('i8'); _, group = np.unique(corner, axis=0, return_inverse=True); group = group.reshape(-1); owner = np.arange(len(at)) // 3; out = n.copy()
    order = np.argsort(group, kind='stable'); cuts = np.flatnonzero(np.diff(group[order])) + 1
    for members in np.split(order, cuts):
        f = owner[members]; near = (unit[f] @ unit[f].T) > limit; mean = near @ face[f]; length = np.linalg.norm(mean, axis=1, keepdims=True); good = length[:, 0] > 1e-12; out[members[good]] = (mean / np.maximum(length, 1e-12))[good]
    return out


def pack(glb, name, extra):
    d = glb.read_bytes(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); b = d[28 + n:]; head, body = [], []; fine = True          # millimetres, or thin bands sink into what they are painted on
    for node in j['nodes']:
        if 'mesh' not in node: continue
        at, cols, first = j['meshes'][node['mesh']]['primitives'][0]['attributes'], [], None
        for key, size, scale in PARTS:
            if fine and key in ('POSITION', 'NORMAL'): scale *= 10
            a = j['accessors'][at[key]]; v = j['bufferViews'][a['bufferView']]
            values = np.frombuffer(b, '<f4', a['count'] * size, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, size)
            if key == 'POSITION': first = values
            if name == 'Car' and key == 'NORMAL': values = smooth(first.astype('f8'), values)
            cols.append(np.round(values * scale).astype('<i4'))
        rows, index = np.unique(np.concatenate(cols, 1), axis=0, return_inverse=True); index = index.reshape(-1).astype('<i4')
        head.append(dict(name=node['name'], corners=len(rows), index=len(index))); body.append(np.diff(rows, axis=0, prepend=0).T.astype('<i4').tobytes() + np.diff(index, prepend=0).astype('<i4').tobytes())
    h = json.dumps(dict(extra, fine=fine, meshes=head), ensure_ascii=False).encode(); (OUT / f'{name}.road').write_bytes(zlib.compress(struct.pack('<I', len(h)) + h + b''.join(body), 9))
    print(name, sum(m['index'] for m in head) // 3, 'triangles', (OUT / f'{name}.road').stat().st_size // 1024, 'KB')


for folder in map(pathlib.Path, sys.argv[1:]):
    doc = json.loads((folder / 'materials.json').read_text()); mats = doc.pop('materials')
    pack(folder / 'street.glb', doc['road'], dict(doc, materials=[m for m in mats if m['name'].startswith('street')]))
    if not (OUT / 'Car.road').exists(): pack(folder / 'car.glb', 'Car', dict(road='Car', materials=[m for m in mats if m['name'].startswith('car')]))
    for p in (folder / 'textures').iterdir():
        q = OUT / 'textures' / p.name
        if not q.exists():
            im = Image.open(p)
            if p.suffix == '.png': im.save(q)
            else: im.save(q, quality=88)

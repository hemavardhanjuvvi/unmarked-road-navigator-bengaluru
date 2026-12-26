"""Reads the packed roads of tools/pack_road.py and writes them as GLB, which Unreal can import. Only the standard library, as in the editor."""
import array, itertools, json, struct, sys, zlib
PARTS = (('POSITION', 3, 100, 'VEC3'), ('NORMAL', 3, 100, 'VEC3'), ('TEXCOORD_0', 2, 2048, 'VEC2'), ('COLOR_0', 3, 255, 'VEC3'))


def read(path):
    d = zlib.decompress(open(path, 'rb').read()); n = struct.unpack('<I', d[:4])[0]; return json.loads(d[4:4 + n]), memoryview(d)[4 + n:]


def write_glb(path, out):
    doc, data = read(path); at, blob, views, acc, meshes, nodes = 0, bytearray(), [], [], [], []

    def ints(count):
        nonlocal at
        a = array.array('i'); a.frombytes(data[at:at + 4 * count]); at += 4 * count
        if sys.byteorder == 'big': a.byteswap()
        return list(itertools.accumulate(a))

    def put(values, code, kind, size, bounds=False, target=34962):
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=4 * len(values), target=target)); blob.extend(array.array(code, values).tobytes())
        a = dict(bufferView=len(views) - 1, componentType=5126 if code == 'f' else 5125, count=len(values) // size, type=kind)
        if bounds: a.update(min=[min(values[k::size]) for k in range(size)], max=[max(values[k::size]) for k in range(size)])
        acc.append(a); return len(acc) - 1

    for m in doc['meshes']:
        attributes = {}
        for key, size, scale, kind in PARTS:
            if doc['fine'] and key in ('POSITION', 'NORMAL'): scale *= 10
            cols = [ints(m['corners']) for _ in range(size)]
            if key == 'NORMAL':
                rows = []
                for row in zip(*cols): l = sum(x * x for x in row) ** 0.5 or 1; rows.extend(x / l for x in row)
            else: rows = [x / scale for row in zip(*cols) for x in row]
            attributes[key] = put(array.array('f', rows).tolist(), 'f', kind, size, key == 'POSITION')
        index = put(ints(m['index']), 'I', 'SCALAR', 1, target=34963)
        nodes.append(dict(mesh=len(meshes), name=m['name'])); meshes.append(dict(name=m['name'], primitives=[dict(attributes=attributes, indices=index)]))
    j = json.dumps(dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])).encode(); j += b' ' * (-len(j) % 4)
    with open(out, 'wb') as f: f.write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(j) + len(blob), len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942)); f.write(blob)
    return doc

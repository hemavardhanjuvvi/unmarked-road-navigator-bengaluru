"""Makes Source_Assets/Traffic.road and Props.road from free models: python3 export_models.py DIR   (DIR holds NAME.glb, made by slim_model.mjs; needs numpy and Pillow).
Each vehicle becomes one mesh with one picture: colour in RGB and roughness in A. Front is +X, wheels stand on y = 0. Sources and licences are in ../MODELS.md."""
import base64, colorsys, hashlib, io, json, pathlib, re, struct, sys, zlib
import numpy as np
from PIL import Image
ROOT = pathlib.Path(__file__).resolve().parents[2]; OUT = ROOT / 'unreal/Source_Assets'; SRC = pathlib.Path(sys.argv[1])
to_lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4); to_srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
KIND = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; SIZE = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)


def load(path):
    """Triangles by material: name -> dict(p, n, uv, picture, factor, rough, metal)."""
    d = path.read_bytes(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); b = d[28 + n:]; out = []
    def get(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = np.dtype(KIND[a['componentType']]); k = SIZE[a['type']]; at = v.get('byteOffset', 0) + a.get('byteOffset', 0); step = v.get('byteStride') or t.itemsize * k
        rows = np.lib.stride_tricks.as_strided(np.frombuffer(b, 'u1', offset=at)[:step * (a['count'] - 1) + t.itemsize * k], (a['count'], t.itemsize * k), (step, 1)).copy().view(t).reshape(a['count'], k)
        return rows / np.iinfo(t).max if a.get('normalized') else rows
    def image(info):
        if not info: return None
        v = j['bufferViews'][j['images'][j['textures'][info['index']]['source']]['bufferView']]; o = v.get('byteOffset', 0); return Image.open(io.BytesIO(b[o:o + v['byteLength']])).convert('RGBA')
    def matrix(nd):
        if 'matrix' in nd: return np.array(nd['matrix'], float).reshape(4, 4).T
        m = np.eye(4); x, y, z, w = nd.get('rotation', [0, 0, 0, 1]); s = nd.get('scale', [1, 1, 1])
        m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * s; m[:3, 3] = nd.get('translation', [0, 0, 0]); return m
    def walk(i, up):
        nd = j['nodes'][i]; m = up @ matrix(nd)
        if 'mesh' in nd:
            for q in j['meshes'][nd['mesh']]['primitives']:
                at = q['attributes']; p = get(at['POSITION']).astype(float); idx = get(q['indices']).reshape(-1).astype(int) if 'indices' in q else np.arange(len(p)); r = m[:3, :3]
                if np.linalg.det(r) < 0: idx = idx.reshape(-1, 3)[:, ::-1].reshape(-1)
                p = p @ r.T + m[:3, 3]; tri = p[idx].reshape(-1, 3, 3)
                if 'NORMAL' in at: nn = get(at['NORMAL']).astype(float) @ np.linalg.inv(r)
                else: nn = np.zeros_like(p); np.add.at(nn, idx, np.repeat(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), 3, 0))
                nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9); mat = j['materials'][q['material']] if 'material' in q else {}; pbr = mat.get('pbrMetallicRoughness', {})
                uv = get(at['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in at else np.zeros((len(p), 2))
                out.append(dict(name=mat.get('name', ''), p=p[idx], n=nn[idx], uv=uv[idx], picture=image(pbr.get('baseColorTexture')), orm=image(pbr.get('metallicRoughnessTexture')), factor=np.array(pbr.get('baseColorFactor', [1, 1, 1, 1]), float), rough=pbr.get('roughnessFactor', 1), metal=pbr.get('metallicFactor', 1), blend=mat.get('alphaMode') == 'BLEND', two=mat.get('doubleSided', False)))
        for c in nd.get('children', []): walk(c, m)
    for i in j['scenes'][j.get('scene', 0)]['nodes']: walk(i, np.eye(4))
    return out


def rider(who, look, seat, lean=0.12, reach=(0.42, 0.95), knee=None):
    """One of the walking people, bent to sit: seat is where the hips go (x, y); hands reach to a point ahead of the hips."""
    d = next(q for q in json.loads((ROOT / 'game/people/people.json').read_text()) if q['id'] == who); raw = lambda s, t: np.frombuffer(base64.b64decode(s), t)
    p = raw(d['p'], '<i2').reshape(d['frames'], d['n'], 3)[0] / 1000; idx = raw(d['index'], '<u2').astype(int); uv = raw(d['uv'], '<u2').reshape(-1, 2) / 65535; uv = np.stack([uv[:, 0], 1 - uv[:, 1]], 1)
    x, y, z = p.T.copy(); H = y.max() / 1.78; hip, knee_y, shoulder = 0.93 * H, 0.5 * H, 1.42 * H; side = np.sign(z)
    arm = (np.abs(z) > 0.165 * H + 0.03 * np.clip((shoulder - y) / 0.4, 0, 1)) & (y < shoulder + 0.03) & (y > 0.68 * H) | ((np.abs(z) > 0.2 * H) & (y > 0.6 * H) & (y < shoulder)); leg = np.clip((hip + 0.03 - y) / 0.16, 0, 1) * ~arm
    def turn(px, py, cx, cy, a): c, s = np.cos(a), np.sin(a); return cx + (px - cx) * c - (py - cy) * s, cy + (px - cx) * s + (py - cy) * c
    # shin first, about the knee, then the whole leg about the hip; the feet end a little ahead of the knees
    shin = np.clip((knee_y + 0.05 - y) / 0.1, 0, 1) * ~arm; X, Y = turn(x, y, 0.02, knee_y, -shin * 1.15); X, Y = turn(X, Y, 0, hip, leg * 1.32); z = z + side * leg * np.clip((hip - y) / 0.4, 0, 1) * 0.1
    el = 1.12 * H; fore = np.clip((el + 0.04 - y) / 0.08, 0, 1) * arm; ax, ay = turn(x, y, -0.02, el, fore * 0.75); up = arm * np.clip((shoulder + 0.03 - y) / 0.1, 0, 1); ax, ay = turn(ax, ay, -0.02, shoulder - 0.03, up * 0.72); X, Y = np.where(arm, ax, X), np.where(arm, ay, Y)
    body = 1 - leg; LX, LY = turn(X, Y, 0, hip, -lean * np.ones_like(X)); X, Y = X * (1 - body) + LX * body, Y * (1 - body) + LY * body
    q = np.stack([X + seat[0], Y - hip + seat[1] + 0.09, z], 1); tri = q[idx].reshape(-1, 3, 3); f = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); _, same = np.unique(np.round(p * 1000).astype(int), axis=0, return_inverse=True); same = same.reshape(-1); n = np.zeros((same.max() + 1, 3)); np.add.at(n, same[idx], np.repeat(f, 3, 0)); n = n[same]; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    im = Image.open(ROOT / f'game/people/{who}{look}.webp').convert('RGBA'); return dict(name='rider', p=q[idx], n=n[idx], uv=uv[idx], picture=im.resize((512, 256)), orm=None, factor=np.ones(4), rough=0.85, metal=0, blend=False, two=False, solid=True)


def helmet(at, colour):
    """A half shell over the rider's head."""
    t, u = np.meshgrid(np.linspace(0, 2 * np.pi, 19), np.linspace(0, 1.75, 8)); s = np.stack([np.sin(u) * np.cos(t), np.cos(u), np.sin(u) * np.sin(t)], -1); r = np.array([0.15, 0.15, 0.125]); quads = []
    for a in range(7):
        for b in range(18): quads += [s[a, b], s[a + 1, b + 1], s[a + 1, b], s[a, b], s[a, b + 1], s[a + 1, b + 1]]
    n = np.array(quads); return dict(name='helmet', p=n * r + at, n=n, uv=np.zeros((len(n), 2)), picture=None, orm=None, factor=np.array([*colour, 1.0]), rough=0.2, metal=0, blend=False, two=True)


def tile(m, paint):
    """The picture of one material as it will look, with its roughness in A."""
    im = m['picture']; small = im is None
    if small: im = Image.new('RGBA', (16, 16), (255,) * 4)
    a = np.asarray(im, float) / 255; rgb = to_lin(a[..., :3]) * m['factor'][:3]; rough = np.full(a.shape[:2], float(m['rough']))
    if m['orm'] is not None: q = np.asarray(m['orm'].resize(im.size), float) / 255; rough = q[..., 1] * m['rough']; rgb = rgb * (1 - 0.45 * q[..., 2:3] * m['metal'])
    elif m['metal'] > 0.8: rgb = rgb * 0.5
    if m['name'] in ('rider',): rgb = rgb * a[..., 3:] + 0.02 * (1 - a[..., 3:])
    for pattern, how in paint:
        if re.search(pattern, m['name'], re.I): rgb = how(rgb); break
    return Image.fromarray(np.round(np.concatenate([to_srgb(rgb), np.clip(rough, 0.12, 1)[..., None]], -1) * 255).astype('u1'), 'RGBA')


def bake(parts, paint, size=1024):
    """All materials side by side in one picture; gives positions, normals, new texture places."""
    jobs = []
    for m in parts:
        uv = m['uv'].reshape(-1, 3, 2); uv = uv - np.floor(uv.min(1, keepdims=True) + 1e-4); im = tile(m, paint); reps = np.clip(np.ceil(uv.max((0, 1)) - 1e-3), 1, 4).astype(int); uv = np.minimum(uv / reps, 1)
        if im.width > 16 and reps.max() > 1: w, h = im.size; big = Image.new('RGBA', (w * reps[0], h * reps[1])); [big.paste(im, (x * w, y * h)) for x in range(reps[0]) for y in range(reps[1])]; im = big
        lo, hi = uv.min((0, 1)), uv.max((0, 1))                                 # only the part that is used
        if im.width > 16: w, h = im.size; box = (int(lo[0] * w), int(lo[1] * h), max(int(np.ceil(hi[0] * w)), int(lo[0] * w) + 2), max(int(np.ceil(hi[1] * h)), int(lo[1] * h) + 2)); im = im.crop(box); uv = (uv * [w, h] - box[:2]) / [box[2] - box[0], box[3] - box[1]]
        t = m['p'].reshape(-1, 3, 3); area = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1).sum(); jobs.append([m, uv, im, area])
    big = [q for q in jobs if q[2].width > 16]; scale = 1.0; pad = 3
    for q in big: q.append(min(1, 900 * (q[3] / max(x[3] for x in big)) ** 0.35 / max(q[2].size)))
    while True:
        x = y = row = 0; put = []; ok = True
        for q in sorted(jobs, key=lambda q: -q[2].height * (q[4] if len(q) > 4 else 1)):
            k = q[4] * scale if len(q) > 4 else 1; w, h = max(8, int(q[2].width * k)), max(8, int(q[2].height * k))
            if w + 2 * pad > size: ok = False; break
            if x + w + 2 * pad > size: x, y, row = 0, y + row, 0
            if y + h + 2 * pad > size: ok = False; break
            put.append((q, x + pad, y + pad, w, h)); x += w + 2 * pad; row = max(row, h + 2 * pad)
        if ok: break
        scale *= 0.94
    atlas = Image.new('RGBA', (size, size), (90, 90, 90, 200)); P, N, U = [], [], []
    for (m, uv, im, *_), x, y, w, h in put:
        s = im.resize((w, h), Image.LANCZOS); atlas.paste(Image.fromarray(np.pad(np.asarray(s), ((pad, pad), (pad, pad), (0, 0)), 'edge'), 'RGBA'), (x - pad, y - pad))
        u = (uv.reshape(-1, 2) * [w - 1, h - 1] + [x + 0.5, y + 0.5]) / size; p, n = m['p'], m['n']; P.append(p); N.append(n); U.append(u)
        if m['two'] and not m.get('solid') and m.get('both', True) and re.search('canopy|visor|leather|mirror|wing', m['name'], re.I): P.append(p.reshape(-1, 3, 3)[:, ::-1].reshape(-1, 3)); N.append(-n); U.append(u.reshape(-1, 3, 2)[:, ::-1].reshape(-1, 2))
    return np.concatenate(P), np.concatenate(N), np.concatenate(U), atlas


def place(parts, front, length, drop=''):
    """Turns the front to +X, scales to the wanted length and stands it on the ground in the middle."""
    a = {'+x': 0, '-x': np.pi, '+z': np.pi / 2, '-z': -np.pi / 2}[front]; r = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]]); parts = [m for m in parts if not (drop and re.search(drop, m['name'], re.I))]
    for m in parts: m['p'] = m['p'] @ r.T; m['n'] = m['n'] @ r.T
    every = np.concatenate([m['p'] for m in parts]); lo, hi = every.min(0), every.max(0); k = length / (hi[0] - lo[0]); mid = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]
    for m in parts: m['p'] = (m['p'] - mid) * k
    return parts, (hi - lo) * k


set_to = lambda *c: lambda rgb: np.broadcast_to(np.array(c, float), rgb.shape) * np.clip(rgb.max(-1, keepdims=True) / max(np.percentile(rgb.max(-1), 90), 0.02), 0.25, 1.15)
GREEN, YELLOW, WHITE, SILVER, GREY, RED, BLUE = (0.01, 0.16, 0.045), (0.82, 0.46, 0.01), (0.75, 0.75, 0.73), (0.42, 0.43, 0.45), (0.05, 0.055, 0.06), (0.35, 0.012, 0.012), (0.012, 0.06, 0.26); BLACK = (0.012, 0.012, 0.013); GLASS = ('glass(?!.*rim)', set_to(0.012, 0.016, 0.018))
auto = dict(front='-z', length=2.75, drop='windscreens|headlight_glass'); BODY = r'solar_body|bodycolor|body$|paint|bmcntry|lancia'
SPEC = [  # kind, file, how it stands, colours, who rides
    *[('auto', 'auto', auto, [('^body$', set_to(*GREEN)), ('canopy(?!_)|conopy', set_to(*YELLOW))], w) for w in ('Male_Adult_08a', 'Male_Adult_02b', 'Male_Adult_12a')], ('auto', 'auto', auto, [], 'Male_Adult_02a'),
    ('bike', 'scooter', dict(front='-z', length=1.85), [('LegoPlastic', set_to(*WHITE))], 'Female_Adult_03a'), ('bike', 'scooter', dict(front='-z', length=1.85), [('LegoPlastic', set_to(*RED))], 'Male_Adult_02a'), ('bike', 'scooter', dict(front='-z', length=1.85), [('LegoPlastic', set_to(*GREY))], 'Female_Adult_07b'), ('bike', 'scooter', dict(front='-z', length=1.85), [('LegoPlastic', set_to(*BLUE))], 'Male_Adult_12b'),
    ('bike', 'honda', dict(front='+z', length=2.05), [('^boby', set_to(*BLACK))], 'Male_Adult_08a'), ('bike', 'honda', dict(front='+z', length=2.05), [('^boby', set_to(*RED))], 'Male_Adult_02b'), ('bike', 'triumph', dict(front='-z', length=2.1), [], 'Male_Adult_08b'),
    *[('car', 'sedan', dict(front='-x', length=4.25), [GLASS, ('solar_body', set_to(*c))], None) for c in (WHITE, SILVER, GREY, RED)], *[('car', 'hatch', dict(front='-x', length=3.85), [GLASS, (BODY, set_to(*c))], None) for c in (WHITE, BLUE, RED)], ('car', 'jap86', dict(front='-x', length=4.2), [GLASS, (BODY, set_to(*SILVER))], None), ('car', 'pickup', dict(front='-x', length=4.6), [GLASS], None),
    ('cycle', 'cycle', dict(front='+z', length=1.75), [], 'Male_Adult_12a'), ('cycle', 'cycle', dict(front='+z', length=1.75), [('.', lambda q: q[..., [1, 0, 0]] * 0.5)], 'Male_Adult_08b'),
    ('bus', 'bus', dict(front='+z', length=10.4), [], None), ('bus', 'bus', dict(front='+z', length=10.4), [('Bus_mat', lambda q: np.where((q[..., 1:2] > q[..., :1] * 1.15) & (q[..., 1:2] > q[..., 2:] * 1.02), q[..., [0, 0, 1]] * [0.8, 1.2, 1.7], q))], None),
    ('truck', 'truck', dict(front='+x', length=7.0), [GLASS, ('bodycolor', set_to(0.55, 0.2, 0.02))], None), ('truck', 'truck07', dict(front='-x', length=7.0), [GLASS], None)]
# Street things look along +X. The far ones are the same vehicles with fewer triangles, for parking.
PROPS = [('chaat', 'chaat', '+z', 1.35, []), ('thela', 'thela', '-z', 1.0, []), ('box', 'box', '+z', 0.4, []), ('pole', 'pole', '+x', 2.4, []), ('bags', 'bags', '+z', 1.3, []), ('chairs', 'chair', '+z', 0.55, []), ('dish', 'dish', '-z', 0.8, []),
    ('scooter0', 'scooter_far', '-z', 1.85, [('LegoPlastic', set_to(*WHITE))]), ('scooter1', 'scooter_far', '-z', 1.85, [('LegoPlastic', set_to(*GREY))]), ('scooter2', 'scooter_far', '-z', 1.85, [('LegoPlastic', set_to(*RED))]), ('honda', 'honda_far', '+z', 2.05, [('^boby', set_to(*BLACK))]), ('triumph', 'triumph_far', '-z', 2.1, []),
    ('car0', 'sedan_far', '-x', 4.25, [GLASS, ('solar_body', set_to(*WHITE))]), ('car1', 'sedan_far', '-x', 4.25, [GLASS, ('solar_body', set_to(*SILVER))]), ('car2', 'hatch_far', '-x', 3.85, [GLASS, (BODY, set_to(*RED))]), ('car3', 'jap86_far', '-x', 4.2, [GLASS, (BODY, set_to(*WHITE))])]
SEAT = dict(cycle=(-0.2, 0.88), auto=(0.28, 0.72), scooter=(-0.28, 0.78), honda=(-0.3, 0.8), triumph=(-0.28, 0.8)); HATS = [(0.02, 0.02, 0.02), (0.5, 0.5, 0.5), (0.3, 0.01, 0.01), None]


def plain(name, tri, colour, rough=0.6):
    tri = np.array(tri, float).reshape(-1, 3); t = tri.reshape(-1, 3, 3); n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    return dict(name=name, p=tri, n=np.repeat(n, 3, 0), uv=np.zeros((len(tri), 2)), picture=None, orm=None, factor=np.array([*colour, 1.0]), rough=rough, metal=0, blend=False, two=False)
def box(lo, hi):
    x, y, z = zip(lo, hi); c = lambda a, b, d: (x[a], y[b], z[d]); q = lambda a, b, d, e: [a, b, d, a, d, e]
    return q(c(1,0,1), c(1,0,0), c(1,1,0), c(1,1,1)) + q(c(0,0,0), c(0,0,1), c(0,1,1), c(0,1,0)) + q(c(0,1,1), c(1,1,1), c(1,1,0), c(0,1,0)) + q(c(0,0,0), c(1,0,0), c(1,0,1), c(0,0,1)) + q(c(0,0,1), c(1,0,1), c(1,1,1), c(0,1,1)) + q(c(1,0,0), c(0,0,0), c(0,1,0), c(1,1,0))
def spin(profile, n=18):
    """A turned shape from (radius, height) points."""
    out = []; at = lambda r, y, k: (r * np.cos(2 * np.pi * k / n), y, -r * np.sin(2 * np.pi * k / n))
    for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
        for k in range(n): a, b, c, d = at(r0, y0, k), at(r0, y0, k + 1), at(r1, y1, k + 1), at(r1, y1, k); out += [a, b, c, a, c, d]
    return out
def disc(x, y, r, n=20): return [q for k in range(n) for q in ((x, y, 0), (x, y + r * np.sin(2 * np.pi * k / n), -r * np.cos(2 * np.pi * k / n)), (x, y + r * np.sin(2 * np.pi * (k + 1) / n), -r * np.cos(2 * np.pi * (k + 1) / n)))]
def leaves(lo, hi, count=70):
    """A clipped bush of leaf cards; they wear the browser game's leaf picture."""
    rng = np.random.default_rng(5); mid, half = (np.array(lo) + hi) / 2, (np.array(hi) - lo) / 2; P, N, U = [], [], []
    for _ in range(count):
        d = rng.normal(size=3); d /= np.linalg.norm(d); d[1] = abs(d[1]) * 0.9 - 0.15; c = mid + d * half * 0.92; a = np.cross(d, rng.normal(size=3)); a /= np.linalg.norm(a); b = np.cross(d, a); b /= np.linalg.norm(b); w = 0.2 + 0.08 * rng.random()
        for u, v in ((-1, -1), (1, -1), (1, 1), (-1, -1), (1, 1), (-1, 1)): P.append(c + a * u * w + b * v * w); N.append(d + [0, 0.5, 0]); U.append((u / 2 + 0.5, v / 2 + 0.5))
    N = np.array(N); return np.array(P), N / np.linalg.norm(N, axis=1, keepdims=True), np.array(U)
HOME = {  # small things made here
    'ac': lambda: [plain('case', box((-0.17, 0, -0.42), (0.17, 0.58, 0.42)), (0.55, 0.54, 0.5)), plain('fan', disc(0.175, 0.3, 0.23), (0.03, 0.03, 0.035)), plain('hub', disc(0.18, 0.3, 0.06), (0.4, 0.4, 0.38)), plain('foot', box((-0.2, -0.06, -0.36), (0.2, 0, -0.3)) + box((-0.2, -0.06, 0.3), (0.2, 0, 0.36)), (0.1, 0.08, 0.06))],
    'tank': lambda: [plain('tank', spin([(0.62, 0.25), (0.62, 0.5), (0.58, 0.53), (0.62, 0.56), (0.62, 0.85), (0.58, 0.88), (0.62, 0.91), (0.62, 1.25), (0.3, 1.45), (0.25, 1.45), (0.25, 1.55), (0, 1.55)]), (0.012, 0.012, 0.014), 0.45), plain('base', box((-0.75, 0, -0.75), (0.75, 0.25, 0.75)), (0.32, 0.3, 0.27), 0.9)],
    'planter': lambda: [plain('trough', box((-0.35, 0, -0.9), (0.35, 0.5, 0.9)), (0.36, 0.13, 0.07), 0.85)]}


def main():
    for file, jobs in (('Traffic', SPEC), ('Props', [('prop', (n, src), dict(front=f, length=l), paint, None) for n, src, f, l, paint in PROPS] + [('prop', (n, None), None, [], None) for n in HOME])):
        head, body, mats, count = [], [], [], {}
        for turn, (kind, src, how, paint, who) in enumerate(jobs):
            label, src = src if kind == 'prop' else (src, src); parts, size = place(load(SRC / f'{src}.glb'), **how) if src else (HOME[label](), 0)
            for m in parts: m['blend'] and re.search('glass', m['name'], re.I) and m.update(rough=0.08, factor=np.ones(4))
            if who:
                person = rider(who[:-1], who[-1], SEAT[src], lean=0.05 if src == 'auto' else 0.14); parts.append(person)
                if kind == 'bike' and HATS[turn % 4]: top = person['p'][person['p'][:, 1] > person['p'][:, 1].max() - 0.2]; parts.append(helmet([top[:, 0].mean(), person['p'][:, 1].max() - 0.11, 0], HATS[turn % 4]))
            p, n, uv, atlas = bake(parts, paint, 1024 if kind != 'prop' else 512 if src else 64); k = count[kind] = count.get(kind, -1) + 1; name = f'traffic_{kind}_{k:02d}' if kind != 'prop' else f'prop_{label}'
            data = atlas.tobytes(); pic = f"T_{hashlib.sha1(data).hexdigest()[:10]}.png"; atlas.save(OUT / 'textures' / pic, optimize=True)
            shade = np.clip(0.5 + p[:, 1] / 0.7, 0.5, 1) if kind != 'prop' else np.ones(len(p)); shade = np.where(n[:, 1] < -0.5, shade * 0.75, shade)
            rows = np.concatenate([np.round(p * 1000), np.round(n * 1000), np.round(uv * 2048), np.repeat(np.round(shade * 255)[:, None], 3, 1)], 1).astype('<i4'); rows, index = np.unique(rows, axis=0, return_inverse=True); index = index.reshape(-1).astype('<i4')
            head.append(dict(name=name, corners=len(rows), index=len(index))); body.append(np.diff(rows, axis=0, prepend=0).T.astype('<i4').tobytes() + np.diff(index, prepend=0).astype('<i4').tobytes())
            mats.append(dict(name=name, source=src, colour=[1, 1, 1], roughness=1, metalness=0.0, twoSided=False, cutout=0, glow=0, clear=1, repeat=None, map=pic, normalMap=None, glowMap=None, gloss=True)); print(name, src, np.round(size, 2), len(index) // 3)
        if file == 'Props':
            p, n, uv = leaves((-0.42, 0.42, -1.0), (0.42, 1.15, 1.0)); green = Image.open(ROOT / 'game/textures/leaves.webp').convert('RGBA').resize((512, 512)); pic = f"T_{hashlib.sha1(green.tobytes()).hexdigest()[:10]}.png"; green.save(OUT / 'textures' / pic, optimize=True)
            rows = np.concatenate([np.round(p * 1000), np.round(n * 1000), np.round(uv * 2048), np.tile([120, 150, 90], (len(p), 1))], 1).astype('<i4'); rows, index = np.unique(rows, axis=0, return_inverse=True); index = index.reshape(-1).astype('<i4')
            head.append(dict(name='prop_leaves', corners=len(rows), index=len(index))); body.append(np.diff(rows, axis=0, prepend=0).T.astype('<i4').tobytes() + np.diff(index, prepend=0).astype('<i4').tobytes()); mats.append(dict(name='prop_leaves', source='leaves', colour=[1, 1, 1], roughness=0.9, metalness=0, twoSided=True, cutout=0.4, glow=0, clear=1, repeat=None, map=pic, normalMap=None, glowMap=None))
        h = json.dumps(dict(road=file, materials=mats, fine=True, meshes=head)).encode(); (OUT / f'{file}.road').write_bytes(zlib.compress(struct.pack('<I', len(h)) + h + b''.join(body), 9)); print(file, (OUT / f'{file}.road').stat().st_size // 1024, 'KB')


if __name__ == '__main__': main()

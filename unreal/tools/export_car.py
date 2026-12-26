"""Makes Source_Assets/Car.road from the detailed Model Y (see ../MODELS.md) after slim_car.mjs: python3 export_car.py modely.glb   (needs numpy). No badges."""
import importlib.util, json, pathlib, re, struct, sys, zlib
import numpy as np
here = pathlib.Path(__file__).resolve().parent; OUT = here.parent / 'Source_Assets'


def borrow(file, *names):
    """Takes functions from a neighbouring script without running it."""
    import ast; tree = ast.parse((here / file).read_text()); tree.body = [n for n in tree.body if isinstance(n, (ast.Import, ast.ImportFrom)) or isinstance(n, ast.FunctionDef) and n.name in names or isinstance(n, ast.Assign) and any(getattr(t, 'id', '') in ('KIND', 'SIZE') for t in ast.walk(n))]
    space = {}; exec(compile(tree, file, 'exec'), space); return [space[n] for n in names]


load, place = borrow('export_models.py', 'load', 'place')
WEARS = [('car_00', r'^body$', (0.42, 0.008, 0.012), 0.22, 0.25), ('car_01', r'^glass_body$', (0.008, 0.01, 0.012), 0.04, 0.0), ('car_02', r'^(black2?|fenders|tires)$', (0.014, 0.014, 0.015), 0.6, 0.0), ('car_03', r'^glass_(lights|front_lights)$', (0.8, 0.8, 0.82), 0.1, 0.0),
         ('car_04', r'^chrome_rear_lights$', (0.5, 0.01, 0.015), 0.15, 0.0), ('car_05', r'^(chrome|chrome_dark|chrome_rear_2|wheels|brakedsk)$', (0.32, 0.32, 0.34), 0.28, 0.9), ('car_07', r'^calipers$', (0.5, 0.01, 0.01), 0.4, 0.0)]


def pieces(p):
    """A number for each triangle: which connected piece it belongs to."""
    _, v = np.unique(np.round(p * 2000).astype(int), axis=0, return_inverse=True); v = v.reshape(-1, 3); up = np.arange(v.max() + 1)
    while True:
        low = up[v].min(1); new = up.copy(); np.minimum.at(new, v.reshape(-1), np.repeat(low, 3)); new = new[new]
        if (new == up).all(): return up[v[:, 0]]
        up = new


if __name__ == '__main__':
    parts, size = place(load(pathlib.Path(sys.argv[1])), sys.argv[2] if len(sys.argv) > 2 else '+z', 4.751); print('size', size.round(2))
    for m in list(parts):                                                    # the same clear covers sit on the headlights and on the tail lights
        if m['name'] == 'glass_lights': t = m['p'].reshape(-1, 3, 3); rear = t[:, :, 0].mean(1) < 0; parts.append(dict(m, name='chrome_rear_lights', p=t[rear].reshape(-1, 3), n=m['n'].reshape(-1, 3, 3)[rear].reshape(-1, 3))); m['p'] = t[~rear].reshape(-1, 3); m['n'] = m['n'].reshape(-1, 3, 3)[~rear].reshape(-1, 3)
    for m in list(parts):                                                    # the glass of the side mirrors: as polished metal it reflects the whole sky and looks like a white lamp
        if m['name'] == 'chrome' and len(m['p']):
            t = m['p'].reshape(-1, 3, 3); at = t.mean(1); side = (np.abs(at[:, 2]) > 0.75) & (at[:, 1] > 1.0) & (np.abs(at[:, 0] - 0.62) < 0.1)
            if side.any(): parts.append(dict(m, name='glass_body', p=t[side].reshape(-1, 3), n=m['n'].reshape(-1, 3, 3)[side].reshape(-1, 3))); m['p'] = t[~side].reshape(-1, 3); m['n'] = m['n'].reshape(-1, 3, 3)[~side].reshape(-1, 3); print('mirror glass', side.sum())
    head, body, mats = [], [], []
    BADGE = lambda name, lo, hi: name.startswith('chrome') and max(hi - lo) < 0.16 and abs(lo[2] + hi[2]) < 0.01 and lo[1] > 0.55         # small, on the middle line: the badges on the nose and the tail
    for name, pattern, colour, rough, metal in WEARS:
        P, N = [], []
        for m in parts:
            if not len(m['p']) or not re.search(pattern, m['name']): continue
            p = m['p']; piece = pieces(p); keep = np.ones(len(piece), bool)
            for k in np.unique(piece):
                q = p.reshape(-1, 3, 3)[piece == k].reshape(-1, 3); lo, hi = q.min(0), q.max(0)
                if '-v' in sys.argv and max(hi - lo) < 0.3 and abs(lo[2] + hi[2]) < 0.1: print(m['name'], lo.round(3), hi.round(3), (piece == k).sum())
                if BADGE(m['name'], lo, hi): keep &= piece != k; print('left out', m['name'], lo.round(2), hi.round(2))
            if keep.any(): P.append(p.reshape(-1, 3, 3)[keep].reshape(-1, 3)); N.append(m['n'].reshape(-1, 3, 3)[keep].reshape(-1, 3))
        p = np.concatenate(P); t = p.reshape(-1, 3, 3); f = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); ok = np.linalg.norm(f, axis=1) > 1e-10; p = t[ok].reshape(-1, 3); n = np.concatenate(N).reshape(-1, 3, 3)[ok].reshape(-1, 3)         # the shading of the full model
        rows = np.concatenate([np.round(p * 1000), np.round(n * 1000), np.zeros((len(p), 2)), np.full((len(p), 3), 255)], 1).astype('<i4'); rows, index = np.unique(rows, axis=0, return_inverse=True); index = index.reshape(-1).astype('<i4')
        head.append(dict(name=name, corners=len(rows), index=len(index))); body.append(np.diff(rows, axis=0, prepend=0).T.astype('<i4').tobytes() + np.diff(index, prepend=0).astype('<i4').tobytes())
        mats.append(dict(name=name, source='modely', colour=colour, roughness=rough, metalness=metal, twoSided=name in ('car_01', 'car_02'), cutout=0, glow=0, clear=1, repeat=None, map=None, normalMap=None, glowMap=None)); print(name, len(index) // 3)
    h = json.dumps(dict(road='Car', materials=mats, fine=True, meshes=head)).encode(); (OUT / 'Car.road').write_bytes(zlib.compress(struct.pack('<I', len(h)) + h + b''.join(body), 9)); print((OUT / 'Car.road').stat().st_size // 1024, 'KB')

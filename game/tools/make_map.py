"""Real central Bengaluru for the game, from Overture Maps (mostly OpenStreetMap, ODbL).
python fetch_map.py segment|building|land_use DIR AREA saves the parquet files; python make_map.py DIR ../maps/bengaluru-AREA.json AREA builds this."""
import sys, json, math, collections, numpy as np, pyarrow.parquet as pq, shapely, shapely.ops, networkx as nx
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union, linemerge
from skimage.morphology import skeletonize
from PIL import Image, ImageDraw
from areas import MARKS, pick
D, OUT = sys.argv[1], sys.argv[2]
LON, LAT, W, H, KX, KY = pick(sys.argv[3])
def load(t):
    r = pq.read_table(f'{D}/{t}.parquet').to_pylist()
    for q in r: q['g'] = shapely.transform(shapely.from_wkb(q['geometry']), lambda a: (a - [LON, LAT]) * [KX, KY])
    return r
def name(q):
    n = q.get('names') or {}; c = dict(n.get('common') or [])
    return c.get('en') or n.get('primary') or ''
seg = load('segment'); area = box(-W, -H, W, H)
print(collections.Counter((s['subtype'], s['class']) for s in seg).most_common(24))
WIDTH = dict(motorway=8, trunk=8, primary=7.6, secondary=7, tertiary=6, residential=4.9, unclassified=5, living_street=4.6)
roads = [s for s in seg if s['subtype'] == 'road' and s['class'] in WIDTH and s['g'].length > 5]
roads = [s for s in roads if not (s['class'] in ('residential', 'unclassified', 'living_street') and not name(s))]     # nameless lanes are mostly driveways
def flagged(q, what):
    """The parts of a road or railway that carry a flag such as is_bridge."""
    out = []
    for f in (q.get('road_flags') or []) + (q.get('rail_flags') or []):
        if what in f['values']: a, b = f.get('between') or (0, 1); out.append(shapely.ops.substring(q['g'], a, b, normalized=True))
    return out
# A flyover passes over the streets below, so it is drawn but is not part of the street network.
over = [s for s in roads if 'Flyover' in name(s) and any(g.length > 60 for g in flagged(s, 'is_bridge'))]
roads = [s for s in roads if not any(s is o for o in over)]
# Two carriageways and junctions close together melt into one centre line.
R = 1.0; w, h = int(2 * W / R), int(2 * H / R)
def raster(geom):
    im = Image.new('L', (w, h)); d = ImageDraw.Draw(im); f = lambda c: [((x + W) / R, (H - y) / R) for x, y in c.coords]
    for p in getattr(geom, 'geoms', [geom]):
        d.polygon(f(p.exterior), fill=1)
        for i in p.interiors: d.polygon(f(i), fill=0)
    return np.ascontiguousarray(np.array(im) > 0)
MERGE = 13
blob = unary_union([s['g'].intersection(area).buffer(MERGE) for s in roads]).buffer(4).buffer(-4)
sk = skeletonize(raster(blob))
pts = {(r, c) for r, c in zip(*np.nonzero(sk))}
G = nx.Graph()
for r, c in pts:
    for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
        q = (r + dr, c + dc)
        if q in pts and not (dr and dc and ((r, c + dc) in pts or (r + dr, c) in pts)): G.add_edge((r, c), q)
xy = lambda n: (n[1] * R - W, H - n[0] * R)
import warnings; warnings.filterwarnings('ignore')
def simplify(edges, pos):
    """Join lines meeting in twos, drop dead ends, pull junctions closer than NEAR together. edges: [u, v, coords]"""
    NEAR = 42
    while True:
        deg = collections.Counter(n for e in edges for n in e[:2])
        dead = [e for e in edges if deg[e[0]] == 1 or deg[e[1]] == 1 or (e[0] == e[1] and True)]
        if dead: edges = [e for e in edges if not any(e is d for d in dead)]; continue
        two = next((n for n, k in deg.items() if k == 2), None)
        if two is not None:
            a, b = [e for e in edges if two in e[:2]]
            la = a[2] if a[1] == two else a[2][::-1]; lb = b[2] if b[0] == two else b[2][::-1]
            u = a[0] if a[1] == two else a[1]; v = b[1] if b[0] == two else b[0]
            edges = [e for e in edges if e is not a and e is not b] + [[u, v, la + lb[1:]]]; continue
        L = lambda e: sum(math.dist(p, q) for p, q in zip(e[2], e[2][1:]))
        short = min(edges, key=L); short_len = L(short)
        if short_len < NEAR:
            u, v, _ = short; m = tuple(np.mean([pos[u], pos[v]], 0)); pos[u] = m; new = []
            for e in edges:
                if e is short: continue
                a, b, c = e
                if a in (u, v): a = u; c = [m] + c[1:]
                if b in (u, v): b = u; c = c[:-1] + [m]
                new.append([a, b, c])
            edges = new; continue
        # one of two near-identical links between the same pair goes
        seen, drop = {}, None
        for e in edges:
            k = frozenset(e[:2])
            if k in seen and LineString(seen[k][2]).hausdorff_distance(LineString(e[2])) < 34: drop = e; break
            seen.setdefault(k, e)
        if drop is None: return edges, pos
        edges = [e for e in edges if e is not drop]
nodes = [n for n in G if G.degree(n) != 2]; pos = {n: xy(n) for n in nodes}; edges = []; done = set()
for n in nodes:
    for q in G[n]:
        if (n, q) in done: continue
        path = [n, q]
        while G.degree(path[-1]) == 2: path.append(next(x for x in G[path[-1]] if x != path[-2]))
        done |= {(n, q), (path[-1], path[-2])}
        edges.append([n, path[-1], [xy(p) for p in path]])
edges, pos = simplify(edges, pos)
g = nx.MultiGraph([(e[0], e[1]) for e in edges]); big = max(nx.connected_components(g), key=len); edges = [e for e in edges if e[0] in big]
def smooth(c):
    l = LineString(c).simplify(3.0); n = max(2, round(l.length / 6)); a = np.array([l.interpolate(i / n, normalized=True).coords[0] for i in range(n + 1)])
    for _ in range(14): b = a.copy(); b[1:-1] = (a[:-2] + 2 * a[1:-1] + a[2:]) / 4; a = b
    return a
tree = shapely.STRtree([s['g'] for s in roads]); ids = {n: i for i, n in enumerate(sorted({x for e in edges for x in e[:2]}))}
streets = []
for u, v, c in edges:
    a = smooth(c); l = LineString(a); mid = l.interpolate(.2, normalized=True), l.interpolate(.35, normalized=True), l.interpolate(.5, normalized=True), l.interpolate(.65, normalized=True), l.interpolate(.8, normalized=True)
    near = [min(tree.query(p.buffer(30)), key=lambda i: roads[i]['g'].distance(p), default=None) for p in mid]; near = [roads[i] for i in near if i is not None]
    nm = collections.Counter(name(s) for s in near if name(s)).most_common(1); hw = float(np.median([WIDTH[s['class']] for s in near])) if near else 5
    streets.append(dict(a=ids[u], b=ids[v], n=nm[0][0] if nm else '', w=round(hw, 1), p=[round(float(q), 1) for q in a.ravel()]))
J = [[round(q, 1) for q in pos[n]] for n in sorted(ids, key=ids.get)]
# buildings, cut back from the streets
clear = unary_union([LineString(np.array(s['p']).reshape(-1, 2)).buffer(s['w'] + 3.3) for s in streets] + [Point(j).buffer(17) for j in J])
net = shapely.prepared.prep(clear); B = []
span = unary_union([LineString(np.array(s['p']).reshape(-1, 2)) for s in streets]).buffer(95); inspan = shapely.prepared.prep(span)
for b in load('building'):
    if not inspan.intersects(b['g']) and name(b) not in ('Bangalore Junction', 'Entrance A'): continue
    if 'Metro Station' in name(b) and sys.argv[3] != 'centre': continue     # the game builds the station itself
    p = b['g'].difference(clear) if net.intersects(b['g']) else b['g']
    for q in getattr(p, 'geoms', [p]):
        if q.geom_type != 'Polygon': continue
        q = Polygon(q.exterior).simplify(1.2)
        if q.is_empty or q.geom_type != 'Polygon' or q.area < 28 or q.buffer(-1.6).is_empty: continue
        t = b['height'] or (b['num_floors'] or 0) * 3.3 or 0
        B.append(dict(h=round(t), n=name(b), p=[round(v, 1) for c in shapely.geometry.polygon.orient(q).exterior.coords[:-1] for v in c]))
green = [dict(n=name(l), c=l['class'], p=[round(v, 0) for c in Polygon(l['g'].exterior).simplify(3).exterior.coords[:-1] for v in c]) for l in load('land_use') if l['g'].geom_type == 'Polygon' and l['class'] in ('park', 'garden', 'pitch', 'stadium', 'grass', 'playground', 'recreation_ground', 'golf_course') and l['g'].area > 300 and l['g'].intersects(area)]
rail = [s for s in seg if s['subtype'] == 'rail']; print(collections.Counter((s['class'], name(s)) for s in rail))
metro = linemerge([s['g'] for s in rail if 'Reach 1' in name(s) or 'ಮೆಟ್ರೋ' in name(s)]).intersection(area)
metro = [[round(v, 1) for c in l.simplify(1).coords for v in c] for l in getattr(metro, 'geoms', [metro]) if l.length > 150]
flat = lambda g, tol: [[round(v, 1) for c in l.simplify(tol).coords for v in c] for l in getattr(g, 'geoms', [g]) if l.geom_type == 'LineString' and l.length > 60]
if sys.argv[3] != 'centre':                                            # one line for each track, only where it is above the ground
    metro = []
    for q in rail:
        up = [g for g in flagged(q, 'is_bridge')] if 'ಮೆಟ್ರ' in name(q) else []
        if not up: continue
        up = unary_union(up).intersection(area); metro += flat(linemerge(up) if up.geom_type == 'MultiLineString' else up, 1)
    metro = [m for m in metro if LineString(np.array(m).reshape(-1, 2)).length > 400]                    # not a corner that only touches the area
    if len(metro) == 1: metro.append([round(v, 1) for c in LineString(np.array(metro[0]).reshape(-1, 2)).parallel_offset(4.2, 'left').coords for v in c])      # both tracks mapped as one line
flyovers = [l for g in [unary_union([g for s in over for g in flagged(s, 'is_bridge')]).intersection(area)] for l in flat(linemerge(g) if g.geom_type == 'MultiLineString' else g, 1)] if over else []
tracks = unary_union([s['g'] for s in rail if s['class'] == 'standard_gauge']).intersection(area); tracks = flat(linemerge(tracks) if tracks.geom_type == 'MultiLineString' else tracks, 1) if sys.argv[3] != 'centre' else []
print('flyovers', [(len(l) // 2, l[:2], l[-2:]) for l in flyovers], 'tracks', len(tracks))
json.dump(dict(centre=[LAT, LON], junctions=J, streets=streets, buildings=B, green=green, metro=metro, flyovers=flyovers, tracks=tracks, marks=MARKS[sys.argv[3]]), open(OUT, 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(J), 'junctions', len(streets), 'streets', round(sum(LineString(np.array(s['p']).reshape(-1, 2)).length for s in streets) / 1000, 1), 'km', len(B), 'buildings', len(green), 'green', len(metro))
print(collections.Counter(s['n'] for s in streets).most_common(60)); print([b['n'] for b in B if any(k in b['n'] for k in ('Soudha','Court','Stadium','Church','Cathedral','Library','Museum','Metro'))])
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
f, a = plt.subplots(figsize=(16, 9.6))
for l in green: a.fill(l['p'][::2], l['p'][1::2], c='#9c8')
for b in B: a.fill(b['p'][::2], b['p'][1::2], c='#c9a')
for s in streets: a.plot(s['p'][::2], s['p'][1::2], c='k', lw=s['w'] / 2); k = len(s['p']) // 4 * 2; a.text(s['p'][k], s['p'][k + 1], s['n'][:18], fontsize=6, c='b')
for m in metro + tracks: a.plot(m[::2], m[1::2], c='purple', lw=.6)
for m in flyovers: a.plot(m[::2], m[1::2], c='orange', lw=3)
a.plot([j[0] for j in J], [j[1] for j in J], 'r.'); a.set_xlim(-W, W); a.set_ylim(-H, H); a.set_aspect('equal'); f.tight_layout(); f.savefig(f'{D}/map.jpg', dpi=95)

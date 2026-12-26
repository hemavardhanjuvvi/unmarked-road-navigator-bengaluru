"""Which ground around the car can the cameras see? Rays are blocked by the car's own body.
Run: python coverage.py OUT_DIR   (writes camera_layout.json, coverage_results.json, coverage.png)"""
import sys, json, math, pathlib, numpy as np, trimesh
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
import cadquery as cq
from OCP.ShapeUpgrade import ShapeUpgrade_ShapeDivideArea
import build_cad as B, car_spec as S
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
bodies = B.build(B.from_spec())
def split(shape):
    """Cut big curved faces into small patches first: the mesher misses curvature on the long lofted faces."""
    if shape.Area() < 3e6: return shape
    d = ShapeUpgrade_ShapeDivideArea(shape.wrapped); d.MaxArea = 20000; d.Perform(); return cq.Shape.cast(d.Result())
V, T, n = [], [], 0
for k, (b, c) in bodies.items():
    if c in (S.GLASS, S.CAMERA): continue                       # cameras look through glass
    v, t = split(b).tessellate(1, .2); V += [(p.x, -p.z, p.y) for p in v]; T += [[i + n for i in f] for f in t]; n += len(v)
car = trimesh.Trimesh(np.array(V) / 1000, np.array(T), process=False)
from trimesh.ray.ray_pyembree import RayMeshIntersector
RAY = RayMeshIntersector(car)

def basis(yaw, pitch):
    y, p = math.radians(yaw), math.radians(pitch)
    f = np.array([math.cos(p) * math.cos(y), math.cos(p) * math.sin(y), math.sin(p)])
    l = np.array([-math.sin(y), math.cos(y), 0]); return f, l, np.cross(f, l)
def sees(cam, P):
    _, x, y, z, yaw, pit, h, rng, _ = cam
    o = np.array([x, -z, y]) / 1000; f, l, u = basis(yaw, pit)
    d = P - o; r = np.linalg.norm(d, axis=1); d = d / r[:, None]
    a = np.degrees(np.arctan2(d @ l, d @ f)); e = np.degrees(np.arcsin(np.clip(d @ u, -1, 1)))
    ok = (abs(a) <= h / 2) & (abs(e) <= S.vfov(h) / 2) & (r <= rng)
    i = np.where(ok)[0]
    if len(i):
        s = o + f * .006                                        # start just clear of the housing
        dd = P[i] - s; q = np.linalg.norm(dd, axis=1); dd /= q[:, None]
        tri, ray, loc = RAY.intersects_id(np.repeat(s[None], len(i), 0), dd, return_locations=True, multiple_hits=False)
        blocked = np.zeros(len(i), bool); hit = np.linalg.norm(loc - s, axis=1) < q[ray] - .02
        blocked[ray[hit]] = True; ok[i[blocked]] = False
    return ok
xs, ys = np.arange(-6, 9.001, .05), np.arange(-6, 6.001, .05)
gx, gy = np.meshgrid(xs, ys); lo, hi, hw = S.TAIL_X / 1000, S.NOSE / 1000, S.WIDTH / 2
# plan outline of the car: painted nose and tail curves, limited to the body width; (x forward, y left) in metres
zs = np.linspace(-hw, hw, 241)
outline = np.array([(S.plan_x(z, True), -z) for z in zs] + [(x, -hw) for x in np.linspace(S.plan_x(hw, True), S.plan_x(hw, False), 400)]
                   + [(S.plan_x(z, False), -z) for z in zs[::-1]] + [(x, hw) for x in np.linspace(S.plan_x(hw, False), S.plan_x(hw, True), 400)]) / 1000
from matplotlib.path import Path
from scipy.spatial import cKDTree
grid = np.stack([gx.ravel(), gy.ravel()], 1)
dist = np.where(Path(outline).contains_points(grid), 0, cKDTree(outline).query(grid)[0]).reshape(gx.shape)     # distance from the car
def count(cams, h):
    P = np.stack([gx.ravel(), gy.ravel(), np.full(gx.size, h)], 1)
    return sum(sees(c, P).astype(int) for c in cams).reshape(gx.shape)
res = {}
for h in (0.1, 0.5, 1.0):
    c = count(S.CAMERAS, h); near = (dist > .02) & (dist <= 3)
    ahead = (abs(gy) < .03) & (gx > hi); seen = gx[ahead & (c > 0)]
    # first distance beyond which everything straight ahead is seen
    line = np.array([(x, k) for x, k in zip(gx[ahead], c[ahead])]); line = line[line[:, 0].argsort()]
    blind = line[line[:, 1] == 0]; gap = (blind[-1, 0] - hi + .05) if len(blind) else 0
    side = (gx > lo) & (gx < hi) & (dist > .02) & (dist <= 1)
    res[f"{h}m"] = dict(seen_within_3m_pct=round(100 * (c[near] > 0).mean(), 1), beside_car_within_1m_pct=round(100 * (c[side] > 0).mean(), 1), blind_ahead_of_bumper_m=round(max(0, gap), 2))
# all-round check on a 20 m circle, 1 m high
t = np.radians(np.arange(0, 360, .5)); R = np.stack([1.3 + 20 * np.cos(t), 20 * np.sin(t), np.ones_like(t)], 1)
ring = sum(sees(c, R).astype(int) for c in S.CAMERAS); res["ring_20m"] = dict(min_cameras=int(ring.min()), two_or_more_pct=round(100 * (ring >= 2).mean(), 1))
for k, v in res.items(): print(k, v)
json.dump(res, open(out / "coverage_results.json", "w"), indent=1)

fig, a = plt.subplots(figsize=(8, 8), constrained_layout=True)
from matplotlib.colors import ListedColormap, BoundaryNorm
cm = ListedColormap(["#c8452d", "#cfe3f3", "#8fbfe0", "#4a90c4", "#1f5f94"]); nb = BoundaryNorm([-.5, .5, 1.5, 2.5, 3.5, 20], 5)
im = a.pcolormesh(gy, gx, count(S.CAMERAS, .1), cmap=cm, norm=nb, shading="nearest", rasterized=True)
a.fill(outline[:, 1], outline[:, 0], fc="white", ec="#222", lw=1.2, zorder=3)
for k in S.CAMERAS: a.plot(-k[3] / 1000, k[1] / 1000, "o", ms=5, color="#222", zorder=4)
a.set_aspect("equal"); a.invert_xaxis()
a.set_title(f"Eight cameras: {res['0.1m']['seen_within_3m_pct']}% of points 0.1 m above the road\nwithin 3 m of the car are visible", fontsize=12)
a.set_xlabel("metres to the left of the car's centre line"); a.set_ylabel("metres ahead of the rear axle"); a.spines[["top", "right"]].set_visible(False)
cb = fig.colorbar(im, ax=a, shrink=.7); cb.ax.set_yticks([0, 1, 2, 3, 11.75]); cb.ax.set_yticklabels(["blind", "1", "2", "3", "4+"]); cb.set_label("cameras that see the point (dots: camera positions)")
fig.savefig(out / "coverage.png", dpi=130)

layout = dict(vehicle=dict(name=S.NAME, length=S.LENGTH / 1000, width=S.WIDTH / 1000, height=round(max(b.BoundingBox().ymax for b, _ in bodies.values()) / 1000, 3), wheelbase=S.WHEELBASE / 1000, track=S.TRACK / 1000,
      rear_overhang=S.REAR_OVERHANG / 1000, ground_clearance=S.CLEARANCE / 1000, tyre_radius=S.TYRE_R / 1000),
  frame="metres and degrees; x forward, y left, z up; origin on the ground below the rear axle centre; yaw positive to the left, pitch positive up",
  cameras=[dict(name=c[0], x=c[1] / 1000, y=-c[3] / 1000 + 0.0, z=c[2] / 1000, yaw=c[4], pitch=c[5], hfov=c[6], vfov=S.vfov(c[6]), range=c[7], mount=c[8]) for c in S.CAMERAS])
json.dump(layout, open(out / "camera_layout.json", "w"), indent=1)

# speed hump (IRC 99: 100 mm high, 3.7 m long, parabolic): smallest gap under the car while driving over it
hump = lambda x: np.maximum(0, .1 * (1 - (2 * x / 3.7) ** 2)) * (abs(x) < 1.85)
WB, cl = S.WHEELBASE / 1000, S.CLEARANCE / 1000
prof = np.array([(lo, .40), (-.985, .272), (-.98, .195), (-.40, .195), (-.399, cl), (3.289, cl), (3.29, .185), (3.69, .185), (3.695, .272), (hi, .56)])
X = np.linspace(lo, hi, 960); Z = np.interp(X, *prof.T); worst = 9
RR = S.TYRE_R / 1000; u = np.linspace(-RR, RR, 201)
axle = lambda c: (hump(c + u) + np.sqrt(np.maximum(0, RR**2 - u**2))).max() - RR          # lift of a round tyre
for r in np.arange(-6, 3, .01):
    a, b = axle(r), axle(r + WB); worst = min(worst, (Z + a + (b - a) * X / WB - hump(r + X)).min())
res["hump_gap_mm"] = round(worst * 1000); json.dump(res, open(out / "coverage_results.json", "w"), indent=1)
print("smallest gap over IRC 99 hump: %.0f mm" % (worst * 1000))

"""Pictures of the model. Run: python render.py OUT_DIR"""
import sys, math, pathlib, numpy as np, pyvista as pv
import build_cad as B, car_spec as S
pv.OFF_SCREEN = True
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
bodies = B.build(B.from_spec())
def mesh(shape, tol=1.5):
    v, t = shape.tessellate(tol, .15)
    p = np.array([(a.x, -a.z, a.y) for a in v])          # view frame: X fwd, Y left, Z up
    return pv.PolyData(p, np.hstack([[3, *f] for f in t]))
M = {k: (mesh(b), c) for k, (b, c) in bodies.items()}
def scene(size=(1600, 900)):
    p = pv.Plotter(off_screen=True, window_size=size, lighting="three lights"); p.set_background("#eef1f4", top="#ffffff")
    for k, (m, c) in M.items():
        p.add_mesh(m.compute_normals(split_vertices=True, feature_angle=25), color=S.COLOURS[c], opacity=S.ALPHA[c], specular=.35 if c == S.PAINT else .1, specular_power=20, smooth_shading=True)
    p.enable_anti_aliasing("ssaa"); return p
def shot(p, name, pos, focus=(1300, 0, 700), up=(0, 0, 1), scale=None):
    p.camera_position = [pos, focus, up]
    if scale: p.enable_parallel_projection(); p.camera.parallel_scale = scale
    else: p.camera.view_angle = 26
    p.screenshot(str(out / name)); p.close()
shot(scene(), "hero_front.png", (6900, 4700, 2100), (1450, 0, 680))
shot(scene(), "hero_rear.png", (-4100, 4700, 2300), (1150, 0, 680))
shot(scene((1600, 760)), "side.png", (1307, 9000, 800), (1307, 0, 800), scale=1050)
shot(scene((1600, 760)), "_top.png", (1307, 0, 9000), (1307, 0, 0), up=(0, 1, 0), scale=1050)
# labelled layout: side view above, plan view below
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
fig, ax = plt.subplots(2, 1, figsize=(12, 11.4), constrained_layout=True); k = 1050
half = k * 1600 / 760
LAB = {"front_narrow": "Front narrow 35°", "front_main": "Front main 50°", "front_wide": "Front wide 120°", "pillar_left": "Left pillar 90°", "pillar_right": "Right pillar 90°",
       "fender_left": "Left fender 90°", "fender_right": "Right fender 90°", "rear": "Rear 150°", "front_bumper": "Bumper 120°"}
def tag(a, txt, at, to): a.annotate(txt, at, to, fontsize=11, ha="center", va="center", arrowprops=dict(arrowstyle="-", color="#333", lw=.9, shrinkB=2), bbox=dict(fc="white", ec="#999", boxstyle="round,pad=.3"))
a = ax[0]; a.imshow(plt.imread(out / "side.png"), extent=(1307 + half, 1307 - half, 800 - k, 800 + k))
tag(a, "Three windscreen cameras", (1575, 1440), (2150, 1700)); tag(a, "Pillar camera", (950, 1350), (620, 1760)); tag(a, "Fender camera", (2010, 860), (2900, 1270))
tag(a, "Rear camera", (-692, 830), (-930, 1200)); tag(a, "Bumper camera", (3307, 560), (3270, 1050))
for x0, x1, y, t in ((0, 2500, -90, "wheelbase 2500"), (-690, 3305, -210, "length 3995")):
    a.annotate("", (x0, y), (x1, y), arrowprops=dict(arrowstyle="<->", color="#333")); a.text((x0 + x1) / 2, y, t + " mm", ha="center", va="center", fontsize=10, bbox=dict(fc="white", ec="none", pad=1.5))
a = ax[1]; a.imshow(plt.imread(out / "_top.png")[:, ::-1][::-1], extent=(1307 + half, 1307 - half, -k, k))   # seen from above, nose to the left
for c in S.CAMERAS:
    if c[0] in ("front_narrow", "front_main", "front_wide"): continue
    X, Y = c[1], c[3]; off = {"pillar_left": (0, 340), "pillar_right": (0, -340), "fender_left": (0, 190), "fender_right": (0, -190), "rear": (-60, 520), "front_bumper": (60, 620)}[c[0]]
    a.plot(X, Y, "o", color="#1183c4", ms=6); tag(a, LAB[c[0]], (X, Y), (X + off[0], Y + off[1]))
for i, n in enumerate(("front_narrow", "front_main", "front_wide")):
    c = next(q for q in S.CAMERAS if q[0] == n); a.plot(c[1], c[3], "o", color="#1183c4", ms=5); tag(a, LAB[n], (c[1], c[3]), (2380, -330 + 330 * i))
tag(a, "Drive computer", (1840, -420), (1500, -760)); a.plot(1840, -420, "s", color="#2b9e4c", ms=9)
for a in ax: a.set_xlim(3700, -1150); a.axis("off")
ax[0].set_ylim(-280, 1900); ax[1].set_ylim(-1230, 1230)
fig.savefig(out / "layout.png", dpi=120); (out / "_top.png").unlink()

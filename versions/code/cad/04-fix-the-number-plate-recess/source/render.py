"""Pictures of the model. Run: python render.py OUT_DIR"""
import sys, math, pathlib, numpy as np, pyvista as pv
from OCP.BRep import BRep_Tool
from OCP.BRepLib import BRepLib_ToolTriangulatedShape
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.TopAbs import TopAbs_REVERSED
from OCP.TopLoc import TopLoc_Location
import cadquery as cq
from OCP.ShapeUpgrade import ShapeUpgrade_ShapeDivideArea
import build_cad as B, car_spec as S
pv.OFF_SCREEN = True
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
bodies = B.build(B.from_spec())
def split(shape):
    """Cut big curved faces into small patches first: the mesher misses curvature on the long lofted faces."""
    if shape.Area() < 3e6: return shape
    d = ShapeUpgrade_ShapeDivideArea(shape.wrapped); d.MaxArea = 20000; d.Perform(); return cq.Shape.cast(d.Result())
def mesh(shape, tol=.5):
    """Triangles with exact CAD surface normals, face by face, so long thin triangles still shade smoothly."""
    shape = split(shape); BRepMesh_IncrementalMesh(shape.wrapped, tol, False, .06, True)
    P, N, T, n = [], [], [], 0
    for f in shape.Faces():
        loc = TopLoc_Location(); t = BRep_Tool.Triangulation_s(f.wrapped, loc)
        if t is None: continue
        BRepLib_ToolTriangulatedShape.ComputeNormals_s(f.wrapped, t)
        tr = loc.Transformation(); rev = f.wrapped.Orientation() == TopAbs_REVERSED; k = t.NbNodes()
        for i in range(1, k + 1):
            p = t.Node(i).Transformed(tr); d = t.Normal(i).Transformed(tr); s = -1 if rev else 1
            P.append((p.X(), -p.Z(), p.Y())); N.append((s * d.X(), -s * d.Z(), s * d.Y()))   # view frame: X fwd, Y left, Z up
        for i in range(1, t.NbTriangles() + 1):
            a, b, c = t.Triangle(i).Get()
            if rev: b, c = c, b
            T.append((3, a - 1 + n, b - 1 + n, c - 1 + n))
        n += k
    m = pv.PolyData(np.array(P, float), np.hstack(T)); m.point_data.active_normals = np.array(N, np.float32); return m
M = {k: (mesh(b), c) for k, (b, c) in bodies.items()}
PTS = np.vstack([m.points for m, _ in M.values()])
def scene(size=(1600, 900), plain=False):
    p = pv.Plotter(off_screen=True, window_size=size, lighting="three lights"); p.set_background("#ffffff" if plain else "#e3e8ed", top="#ffffff")
    p.add_light(pv.Light(light_type="headlight", intensity=.25))
    for m, c in M.values():
        p.add_mesh(m, color=S.COLOURS[c], opacity=S.ALPHA[c], specular=.35 if c == S.PAINT else .1, specular_power=20, smooth_shading=True)
    p.enable_depth_peeling(8); p.enable_anti_aliasing("ssaa"); return p
def shot(p, name, pos, focus, up=(0, 0, 1), scale=None):
    p.camera_position = [pos, focus, up]
    if scale: p.enable_parallel_projection(); p.camera.parallel_scale = scale
    far = np.linalg.norm(PTS - np.array(pos), axis=1); p.camera.clipping_range = (max(100, far.min() * .5), far.max() * 1.1)
    p.screenshot(str(out / name)); p.close()
def hero(name, pos, fill=.75):
    """Perspective view aimed and zoomed so the car is centred and fills the given part of the width."""
    pos = np.array(pos, float); f = np.array([1384, 0, 700.]) - pos; f /= np.linalg.norm(f)
    for _ in range(8):
        r = np.cross(f, (0, 0, 1)); r /= np.linalg.norm(r); u = np.cross(r, f); d = PTS - pos; q = d @ f
        a, b = d @ r / q, d @ u / q; f = f + r * (a.max() + a.min()) / 2 + u * (b.max() + b.min()) / 2; f /= np.linalg.norm(f)
    p = scene(); p.camera.view_angle = 2 * math.degrees(math.atan(np.ptp(a) / 2 / fill * 900 / 1600))
    shot(p, name, tuple(pos), tuple(pos + f * 9000))
hero("hero_front.png", (9600, 5600, 2300))
hero("hero_rear.png", (-6300, 5600, 2500))
MID, K = (S.NOSE + S.TAIL_X) / 2, 1360; SIZE = (1800, 760); half = K * SIZE[0] / SIZE[1]
shot(scene(SIZE, True), "side.png", (MID, 9000, 800), (MID, 0, 800), scale=K)
shot(scene(SIZE, True), "_top.png", (MID, 0, 9000), (MID, 0, 0), up=(0, -1, 0), scale=K)     # nose left, car's left side at the bottom

# labelled layout: side view above, plan view below
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
fig, ax = plt.subplots(2, 1, figsize=(13, 12), constrained_layout=True)
C = {c[0]: c for c in S.CAMERAS}
WORD = dict(front_main="Front main", front_wide="Front wide", pillar_left="Left pillar", pillar_right="Right pillar",
            fender_left="Left fender", fender_right="Right fender", rear="Rear", front_bumper="Bumper")
LAB = {n: f"{WORD[n]} {c[6]}°" for n, c in C.items()}
def tag(a, txt, at, to): a.annotate(txt, at, to, fontsize=11, ha="center", va="center", arrowprops=dict(arrowstyle="-", color="#333", lw=.9, shrinkB=2), bbox=dict(fc="white", ec="#999", boxstyle="round,pad=.3"))
a = ax[0]; a.imshow(plt.imread(out / "side.png"), extent=(MID + half, MID - half, 800 - K, 800 + K))
for n, txt, to in (("front_main", "Two windscreen cameras", (2350, 1720)), ("pillar_left", "Pillar camera", (900, 1800)), ("fender_left", "Fender camera", (2950, 1370)),
                   ("rear", "Rear camera", (-1150, 1430)), ("front_bumper", "Bumper camera", (3800, 1070))):
    a.plot(C[n][1], C[n][2], "o", color="#1183c4", ms=6); tag(a, txt, C[n][1:3], to)
for x0, x1, y, t in ((0, S.WHEELBASE, -100, f"wheelbase {S.WHEELBASE}"), (S.TAIL_X, S.NOSE, -230, f"length {S.LENGTH}")):
    a.annotate("", (x0, y), (x1, y), arrowprops=dict(arrowstyle="<->", color="#333", shrinkA=0, shrinkB=0)); a.text((x0 + x1) / 2, y, t + " mm", ha="center", va="center", fontsize=11, bbox=dict(fc="white", ec="none", pad=1.5))
a = ax[1]; a.imshow(plt.imread(out / "_top.png"), extent=(MID + half, MID - half, -K, K))
TO = dict(front_main=(2500, -230), front_wide=(2500, 230), pillar_left=(1010, -1180), pillar_right=(1010, 1180), fender_left=(2550, -1180), fender_right=(2550, 1180), rear=(-1330, 330), front_bumper=(4120, 330))
for n, c in C.items(): a.plot(c[1], c[3], "o", color="#1183c4", ms=6); tag(a, LAB[n], (c[1], c[3]), TO[n])
a.plot(2090, -430, "s", color="#2b9e4c", ms=9); tag(a, "Drive computer", (2090, -430), (1300, -430))
a.text(MID, -1330, "car's left side", ha="center", va="center", fontsize=10, color="#555"); a.text(MID, 1330, "car's right side", ha="center", va="center", fontsize=10, color="#555")
for a in ax: a.set_xlim(4400, -1620); a.axis("off")
ax[0].set_ylim(-320, 1930); ax[1].set_ylim(-1400, 1400)
fig.savefig(out / "layout.png", dpi=120); (out / "_top.png").unlink()

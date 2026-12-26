"""Light real-time mesh of the Model Y. Needs cadquery. Run: python make_car.py ../car.json"""
import sys, json, base64, pathlib, numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "cad/source"))
from OCP.BRep import BRep_Tool
from OCP.BRepLib import BRepLib_ToolTriangulatedShape
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.TopAbs import TopAbs_REVERSED
from OCP.TopLoc import TopLoc_Location
import build_cad as B, car_spec as S

def mesh(shape):
    BRepMesh_IncrementalMesh(shape.wrapped, 4, False, .25, True)
    P, N, T, n = [], [], [], 0
    for f in shape.Faces():
        loc = TopLoc_Location(); t = BRep_Tool.Triangulation_s(f.wrapped, loc)
        if t is None: continue
        BRepLib_ToolTriangulatedShape.ComputeNormals_s(f.wrapped, t)
        tr = loc.Transformation(); rev = f.wrapped.Orientation() == TopAbs_REVERSED; k = t.NbNodes(); s = -1 if rev else 1
        for i in range(1, k + 1):
            p = t.Node(i).Transformed(tr); d = t.Normal(i).Transformed(tr)
            P.append((p.X(), p.Y(), p.Z())); N.append((s * d.X(), s * d.Y(), s * d.Z()))
        for i in range(1, t.NbTriangles() + 1):
            a, b, c = t.Triangle(i).Get()
            if rev: b, c = c, b
            T.append((a - 1 + n, b - 1 + n, c - 1 + n))
        n += k
    return np.array(P), np.array(N), np.array(T)

groups = {}
for name, (body, colour) in B.build(B.from_spec()).items():
    wheel = name.endswith(("tyre", "rim"))
    if wheel and not name.startswith("Front left"): continue          # one wheel, drawn four times
    groups.setdefault(("wheel" if wheel else "body", colour), []).append(mesh(body))
out = []
b64 = lambda a: base64.b64encode(a.tobytes()).decode()
for (part, colour), ms in groups.items():
    P, N, T, n = [], [], [], 0
    for p, q, t in ms: P.append(p); N.append(q); T.append(t + n); n += len(p)
    P = np.vstack(P); P[:, 0] -= S.WHEELBASE if part == "wheel" else S.WHEELBASE / 2 - 0
    if part == "wheel": P[:, 1] -= S.TYRE_R; P[:, 2] += S.TRACK / 2
    out.append(dict(part=part, colour=colour, p=b64(np.round(P).astype("<i2")), n=b64(np.round(np.vstack(N) * 127).astype("i1")), i=b64(np.vstack(T).astype("<u4" if n > 65535 else "<u2")), wide=n > 65535))
    print(part, colour, n, len(np.vstack(T)))
json.dump(dict(units="mm, x forward, y up, z right, origin between the axles", groups=out), open(sys.argv[1], "w"))

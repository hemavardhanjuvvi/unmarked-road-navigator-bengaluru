"""Builds the car with CadQuery and writes STEP + STL. Run: python build_cad.py OUT_DIR"""
import sys, json, math, pathlib
import cadquery as cq
from cadquery import exporters
import car_spec as S

PLANES = {  # local axes chosen so local (a, b) matches car_spec; normal = extrusion axis
    "Front": cq.Plane((0, 0, 0), (1, 0, 0), (0, 0, 1)),     # (x, y), normal +Z
    "Top":   cq.Plane((0, 0, 0), (1, 0, 0), (0, -1, 0)),    # (x, z), normal -Y
    "Right": cq.Plane((0, 0, 0), (0, 0, 1), (-1, 0, 0)),    # (z, y), normal -X
}
SIGN = {"Front": 1, "Top": -1, "Right": -1}

def wire(segs):
    if segs[0][0] == "circle":
        return cq.Wire.makeCircle(segs[0][2], cq.Vector(*segs[0][1], 0), cq.Vector(0, 0, 1))
    V = lambda p: cq.Vector(p[0], p[1], 0)
    if any(s[0] == "spline" for s in segs):
        return cq.Wire.assembleEdges([cq.Edge.makeSpline([V(p) for p in s[1]]) if s[0] == "spline" else cq.Edge.makeLine(V(s[1]), V(s[2])) if s[0] == "line" else
                                      cq.Edge.makeThreePointArc(V(s[1]), V(s[3]), V(s[2])) for s in segs])
    return cq.Wire.assembleEdges([cq.Edge.makeLine(V(s[1]), V(s[2])) if s[0] == "line" else
                                  cq.Edge.makeThreePointArc(V(s[1]), V(s[3]), V(s[2])) for s in segs])

def prism(plane, seglists, lo, hi):
    """Outline(s) extruded lo..hi along the model axis normal to the plane."""
    ws = [wire(s) for s in seglists]
    fs = [cq.Face.makeFromWires(w) for w in ws]
    big = max(range(len(ws)), key=lambda i: fs[i].Area()); bb = fs[big].BoundingBox()
    inside = lambda f: bb.xmin <= f.Center().x <= bb.xmax and bb.ymin <= f.Center().y <= bb.ymax
    if len(ws) > 1 and all(inside(f) for i, f in enumerate(fs) if i != big):
        faces = [cq.Face.makeFromWires(ws[big], [w for i, w in enumerate(ws) if i != big])]
    else: faces = fs
    s = SIGN[plane]; z0, z1 = sorted((s * lo, s * hi))
    out = None
    for f in faces:
        b = cq.Solid.extrudeLinear(f.moved(cq.Location(cq.Vector(0, 0, z0))), cq.Vector(0, 0, z1 - z0))
        out = b if out is None else out.fuse(b)
    return out.located(PLANES[plane].location)

def loft(stations):
    """Smooth solid through outlines on planes at the given x."""
    ws = [wire(s).located(cq.Plane((x, 0, 0), (0, 0, 1), (-1, 0, 0)).location) for x, s in sorted(stations, key=lambda q: q[0])]
    return cq.Solid.makeLoft(ws, False)

def build(recipe):
    """recipe rows: kind, name, plane, seglists, lo, hi, merge, colour. Returns {name: (shape, colour)}"""
    bodies = {}
    for kind, name, plane, segs, lo, hi, merge, col in recipe:
        t = loft(segs) if "loft" in kind else prism(plane, segs, lo, hi)
        if "cut" in kind:
            tb = t.BoundingBox()
            for k, (b, c) in list(bodies.items()):
                if "@" in name and k != name.split("@")[1]: continue
                bb = b.BoundingBox()
                if tb.xmin < bb.xmax and tb.xmax > bb.xmin and tb.ymin < bb.ymax and tb.ymax > bb.ymin and tb.zmin < bb.zmax and tb.zmax > bb.zmin:
                    bodies[k] = (b.cut(t), c)
        elif merge:
            k = next(iter(bodies)); bodies[k] = (bodies[k][0].fuse(t).clean(), bodies[k][1])
        else: bodies[name] = (t, col)
    return bodies

def from_spec():
    return [(k, n, pl, [(o[0], S.segments(o[1])) for o in outs] if "loft" in k else [S.segments(o) for o in outs], a, b, m, c) for k, n, pl, outs, _, a, b, m, c in S.features()]

def info(bodies):
    d = {}
    for k, (b, _) in bodies.items():
        bb = b.BoundingBox()
        d[k] = dict(vol=b.Volume(), solids=len(b.Solids()), valid=b.isValid(),
                    box=[round(v, 1) for v in (bb.xmin, bb.ymin, bb.zmin, bb.xmax, bb.ymax, bb.zmax)])
    return d

if __name__ == "__main__":
    out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
    bodies = build(from_spec()); inf = info(bodies)
    asm = cq.Assembly(name=S.NAME)
    for k, (b, c) in bodies.items():
        asm.add(b, name=k.replace(" ", "_"), color=cq.Color(*S.COLOURS[c], S.ALPHA[c]))
    asm.export(str(out / "model_y.step"))
    comp = cq.Compound.makeCompound([b for b, _ in bodies.values()])
    # STL turned Z-up so GitHub's viewer shows the car the right way up
    exporters.export(cq.Workplane(comp.rotate(cq.Vector(0,0,0), cq.Vector(1,0,0), 90)), str(out / "model_y.stl"), tolerance=1.0, angularTolerance=0.15)
    for k, v in inf.items(): print(f"{k:26s} vol={v['vol']/1e9:.5f} m3 solids={v['solids']} valid={v['valid']} {v['box']}")

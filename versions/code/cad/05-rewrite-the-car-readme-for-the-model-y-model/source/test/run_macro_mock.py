"""Runs ModelY.bas for real in LibreOffice Basic against a stand-in for SolidWorks, then
rebuilds the car from the API calls it made. This checks syntax, flow, argument counts and geometry.
It does NOT prove that SolidWorks itself accepts every call."""
import sys, pathlib, subprocess, html, shutil, json, math
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent))
import build_cad as B, car_spec as S
FLIP = "--flip" in sys.argv      # pretend SolidWorks measures offsets the opposite way, to exercise the retry
bas = pathlib.Path(sys.argv[1]).read_text().replace("\r", "")
W = pathlib.Path("/tmp/lomock"); shutil.rmtree(W, ignore_errors=True); L = W / "prof/user/basic/Standard"; W.mkdir()
SO = ["timeout", "60", "soffice", f"-env:UserInstallation=file://{W}/prof", "--headless", "--norestore"]
subprocess.run(SO + ["--terminate_after_init"], capture_output=True); L.mkdir(parents=True, exist_ok=True)   # create the profile first
log = W / "calls.txt"
code = "\n".join(l for l in bas.split("\n") if not l.startswith("Attribute"))
code = code.replace("Application.SldWorks", 'MakeMock("app")').replace("MsgBox ", "LogIt \"MSG|\" & ").replace("Sub main()", "Sub RealMain()")
code = "Option VBASupport 1\n" + code
std = f'''Option VBASupport 1
Global LogN As Integer, gLo(2) As Double, gHi(2) As Double, gAny As Boolean, gPlane As Integer, gDrawing As Boolean, gBodies(200) As Object, gNB As Integer, gLast As Object
Function MakeMock(k As String) As Object
  Dim m As Object
  Set m = New Mock
  m.Kind = k
  Set MakeMock = m
End Function
Sub LogIt(s As String)
  Open "{log}" For Append As #1
  Print #1, Replace(s, Chr(13) & Chr(10), " / ")
  Close #1
End Sub
Sub Go()
  On Error GoTo Bad
  RealMain
  LogIt "DONE"
  Exit Sub
Bad:
  LogIt "ERROR|" & Err & "|" & Error$ & "|line " & Erl
End Sub
'''
def fn(name, args, body): return f"Function {name}({', '.join('ByVal ' + a for a in args)}) As Variant\n{body}\nEnd Function\n"
def rec(name, n, ret=None, pre=""):
    a = [f"a{i}" for i in range(n)]
    s = ' & "," & '.join(f"CStr({x})" for x in a) if a else '""'
    return fn(name, a, f'  LogIt "{name}|" & {s}\n{pre}' + (f"\n  Set {name} = MakeMock(\"{ret}\")" if ret else f"\n  {name} = True"))
grow = lambda pts: "".join(f"  Grow {a}, {b}\n" for a, b in pts)
mock = '''Option VBASupport 1
Option ClassModule
Public Kind As String, Name As String, AddToDB As Boolean, Idx As Integer, Mark As Integer, EnableFeatureTree As Boolean, EnableGraphicsUpdate As Boolean
Public x As Double, y As Double, z As Double
Public b0 As Double, b1 As Double, b2 As Double, b3 As Double, b4 As Double, b5 As Double
Private Sub Grow(ByVal u As Double, ByVal v As Double)
  Dim m(2) As Double, i As Integer
  If gPlane = 0 Then
    m(0) = u : m(1) = v
  ElseIf gPlane = 1 Then
    m(0) = u : m(2) = -v
  Else
    m(2) = -u : m(1) = v
  End If
  For i = 0 To 2
    If Not gAny Or m(i) < gLo(i) Then gLo(i) = m(i)
    If Not gAny Or m(i) > gHi(i) Then gHi(i) = m(i)
  Next i
  gAny = True
End Sub
''' + rec("GetUserPreferenceStringValue", 1) + rec("NewDocument", 4, "part") + fn("SketchManager", [], '  Set SketchManager = MakeMock("skm")') \
 + fn("FeatureManager", [], '  Set FeatureManager = MakeMock("fm")') + fn("Extension", [], '  Set Extension = MakeMock("ext")') + fn("GetMathUtility", [], '  Set GetMathUtility = MakeMock("mu")') \
 + fn("FirstFeature", [], '  Dim m As Object\n  Set m = MakeMock("Origin")\n  m.Idx = -2\n  Set FirstFeature = m') \
 + fn("GetTypeName2", [], '  If Idx >= 0 Then GetTypeName2 = "RefPlane" Else GetTypeName2 = "Other"') \
 + fn("GetNextFeature", [], '  Dim m As Object\n  Set m = MakeMock("plane")\n  m.Idx = Idx + 1\n  Set GetNextFeature = m') \
 + fn("ClearSelection2", ["a0"], "  ClearSelection2 = True") \
 + fn("Select2", ["a0", "a1"], '  If Kind = "plane" Then gPlane = Idx\n  LogIt "Select2|" & Kind & "," & Idx\n  Select2 = True') \
 + rec("InsertSketch", 1, pre="  gDrawing = Not gDrawing\n  If gDrawing Then gAny = False\n") + fn("ActiveSketch", [], '  Set ActiveSketch = MakeMock("sketch")') + fn("ModelToSketchTransform", [], '  Set ModelToSketchTransform = MakeMock("xf")') \
 + fn("CreatePoint", ["v"], '  Dim m As Object\n  Set m = MakeMock("pt")\n  m.x = v(0) : m.y = v(1) : m.z = v(2)\n  Set CreatePoint = m') \
 + fn("MultiplyTransform", ["t"], '  Dim m As Object\n  Set m = MakeMock("pt")\n  If gPlane = 0 Then\n    m.x = x : m.y = y : m.z = z\n  ElseIf gPlane = 1 Then\n    m.x = x : m.y = -z : m.z = y\n  Else\n    m.x = -z : m.y = y : m.z = x\n  End If\n  Set MultiplyTransform = m') \
 + fn("ArrayData", [], "  Dim r(15) As Double\n  r(0) = x : r(1) = y : r(2) = z : r(9) = x\n  ArrayData = r") \
 + rec("CreateLine", 6, "seg", grow([("a0", "a1"), ("a3", "a4")])) + rec("Create3PointArc", 9, "seg", grow([("a0", "a1"), ("a3", "a4"), ("a6", "a7")])) \
 + rec("CreateCircleByRadius", 4, "seg", grow([("a0-a3", "a1-a3"), ("a0+a3", "a1+a3")])) \
 + fn("FeatureByPositionReverse", ["a0"], '  Set FeatureByPositionReverse = MakeMock("sketchfeat")') + rec("DeleteSelection2", 1) + rec("Insert3DSketch", 1) + rec("ForceRebuild3", 1) + rec("ShowNamedView2", 2) + rec("ViewZoomtofit2", 0) \
 + fn("InsertRefPlane", ["a0", "a1", "a2", "a3", "a4", "a5"], '  Dim m As Object\n  Set m = MakeMock("plane")\n  m.Idx = 2\n  m.x = a1\n  If (a0 > 200) <> RPFLIP Then m.x = -a1\n  LogIt "InsertRefPlane|" & CStr(m.x)\n  Set InsertRefPlane = m') \
 + fn("GetSpecificFeature2", [], "  Set GetSpecificFeature2 = Me") + fn("Transform", [], "  Dim m As Object\n  Set m = MakeMock(\"tf\")\n  m.x = x\n  Set Transform = m") + rec("BlankRefGeom", 0) \
 + fn("FeatureByName", ["a0"], '  LogIt "Scope|" & a0\n  Set FeatureByName = Me') + fn("SelectionManager", [], '  Set SelectionManager = MakeMock("sm")') + fn("CreateSelectData", [], '  Set CreateSelectData = MakeMock("sd")') + fn("ActiveView", [], '  Set ActiveView = MakeMock("view")') \
 + fn("CreateSpline2", ["v", "n"], '  Dim i As Integer, s As String\n  For i = 0 To UBound(v) Step 3\n    s = s & CStr(v(i)) & "," & CStr(v(i + 1)) & ","\n    Grow v(i), v(i + 1)\n  Next i\n  LogIt "CreateSpline2|" & s\n  Set CreateSpline2 = MakeMock("seg")') \
 + rec("InsertProtrusionBlend2", 18, "feat") + rec("InsertCutBlend", 12, "feat") \
 + rec("FeatureExtrusion3", 23, pre='''  Dim ax As Integer, s0 As Double, s1 As Double
  Set gLast = MakeMock("feat")
  ax = Array(2, 1, 0)(gPlane)
  If a3 = 6 Then
    s0 = -a5 / 2 : s1 = a5 / 2
  Else
    s0 = a21 : If a22 Then s0 = -a21
    s1 = s0 + a5 : If a2 Then s1 = s0 - a5
  End If
  If s1 < s0 Then
    gLo(ax) = s1 : gHi(ax) = s0
  Else
    gLo(ax) = s0 : gHi(ax) = s1
  End If
  gLast.b0 = gLo(0) : gLast.b1 = gLo(1) : gLast.b2 = gLo(2) : gLast.b3 = gHi(0) : gLast.b4 = gHi(1) : gLast.b5 = gHi(2)
''').replace("  FeatureExtrusion3 = True", "  Set FeatureExtrusion3 = gLast") + rec("FeatureCut4", 27, "feat") \
 + fn("GetFaces", [], "  Dim r(0) As Variant\n  Set r(0) = Me\n  GetFaces = r") + fn("GetBody", [], "  Set GetBody = Me") \
 + fn("GetBodyBox", [], "  GetBodyBox = Array(b0, b1, b2, b3, b4, b5)") + rec("SetMaterialPropertyValues2", 3).replace("CStr(a0)", '"c"').replace("CStr(a2)", '""') \
 + fn("GetBodies2", ["a0", "a1"], "  GetBodies2 = Array(gLast)")
mock = mock.replace('RPFLIP', str(FLIP))
if FLIP: mock = mock.replace('If a22 Then', 'If Not CBool(a22) Then').replace('If a2 Then', 'If Not CBool(a2) Then')
std = std.replace("Global gLast", "")
X = lambda n, t: f'<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE script:module PUBLIC "-//OpenOffice.org//DTD OfficeDocument 1.0//EN" "module.dtd">\n<script:module xmlns:script="http://openoffice.org/2000/script" script:name="{n}" script:language="StarBasic">{html.escape(t, quote=True)}</script:module>'
for n, t in (("Module1", std), ("Mock", mock), ("Car", code)): (L / f"{n}.xba").write_text(X(n, t))
(L / "script.xlb").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE library:library PUBLIC "-//OpenOffice.org//DTD OfficeDocument 1.0//EN" "library.dtd">\n<library:library xmlns:library="http://openoffice.org/2000/library" library:name="Standard" library:readonly="false" library:passwordprotected="false">' + "".join(f'<library:element library:name="{n}"/>' for n in ("Module1", "Mock", "Car")) + "</library:library>")
(L.parent / "script.xlc").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE library:libraries PUBLIC "-//OpenOffice.org//DTD OfficeDocument 1.0//EN" "libraries.dtd">\n<library:libraries xmlns:library="http://openoffice.org/2000/library" xmlns:xlink="http://www.w3.org/1999/xlink"><library:library library:name="Standard" xlink:href="$(USER)/basic/Standard/script.xlb/" xlink:type="simple" library:link="false"/></library:libraries>')
r = subprocess.run(SO + ["macro:///Standard.Module1.Go"], capture_output=True, text=True)
lines = log.read_text().splitlines() if log.exists() else []
print(len(lines), "logged calls;", [l for l in lines if l[:3] in ("MSG", "ERR", "DON")], r.stderr[-300:])
if not lines or lines[-1] != "DONE": sys.exit("macro did not finish")
# ---- replay the calls as geometry
rec_, segs, plane, retries = [], [], None, 0
sections, station, sk_station, scope, base = [], None, None, '', None
spec = B.from_spec()
num = lambda s: 1.0 if s == "True" else 0.0 if s == "False" else float(s)
conv = lambda u, v: {0: (u, v), 1: (u, -v), 2: (-u, v)}[plane]
i3d = False
for l in lines:
    k, _, a = l.partition("|")
    if k == "Select2" and a.startswith("plane"): plane = int(a.split(",")[1]); segs = []
    if k == "Insert3DSketch": i3d = not i3d
    if i3d: continue
    if k == "Scope": scope = a
    if k == "InsertRefPlane": station = num(a) * 1000; sk_station = station
    if k == "InsertSketch" and sk_station is not None:
        if segs: sections.append((sk_station, segs)); sk_station = None; segs = []
    if k in ("InsertProtrusionBlend2", "InsertCutBlend"):
        rec_.append(("loftcut" if "Cut" in k else "loft", spec[len(rec_)][1], "Right", sections, 0, 0, False, 0)); sections = []; segs = []
    if k == "CreateSpline2":
        n = [num(q) * 1000 for q in a.strip(",").split(",")]; segs.append(("spline", [conv(n[i], n[i + 1]) for i in range(0, len(n), 2)]))
    if k in ("CreateLine", "Create3PointArc", "CreateCircleByRadius"):
        n = [num(q) * 1000 for q in a.split(",")]
        if k[6:7] == "L": segs.append(("line", conv(n[0], n[1]), conv(n[3], n[4])))
        elif k[6:7] == "3": segs.append(("arc", conv(n[0], n[1]), conv(n[3], n[4]), conv(n[6], n[7])))
        else: segs.append(("circle", conv(n[0], n[1]), n[3]))
    if k in ("FeatureExtrusion3", "FeatureCut4"):
        n = [num(q) for q in a.split(",")]; d = n[5] * 1000
        if n[3] == 6: lo, hi = -d / 2, d / 2
        else:
            s = -1 if n[22] else 1; lo = s * n[21] * 1000; hi = lo + (-d if n[2] else d)
            if FLIP: lo, hi = -lo, -hi
        loops, cur = [], []
        for q in segs:                                     # split the sketch into closed loops
            if q[0] == "circle": loops.append([q]); continue
            cur.append(q)
            if math.dist(cur[0][1][0] if cur[0][0] == 'spline' else cur[0][1], cur[-1][1][-1] if cur[-1][0] == 'spline' else cur[-1][2]) < 2e-3: loops.append(cur); cur = []
        assert not cur, "open sketch"
        want = (spec[len(rec_)][1] + " @").split(" @")[1]
        if k == "FeatureCut4": assert (n[19] == 0) == bool(want) and scope == want, "wrong cut scope"; scope = ""
        rec_.append(("cut" if k == "FeatureCut4" else "boss", spec[len(rec_)][1], ["Front", "Top", "Right"][plane], loops, lo, hi, k != "FeatureCut4" and bool(n[17]), 0))
    if k == "DeleteSelection2":
        retries += 1
        if sk_station is None: rec_.pop()
for p, q in zip(spec, rec_):
    if 'loft' in p[0]: continue
    a, c = (B.prism(*r[2:6]).Volume() for r in (p, q))
    if abs(a - c) > 1e-4 * a or [len(l) for l in p[3]] != [len(l) for l in q[3]]: print("tool differs:", p[1], a / 1e9, c / 1e9, [len(l) for l in p[3]], [len(l) for l in q[3]])
A, C = B.info(B.build(spec)), B.info(B.build(rec_))
bad = [k for k in A if k not in C or abs(A[k]["vol"] - C[k]["vol"]) > 1e-3 * A[k]["vol"] or max(abs(p - q) for p, q in zip(A[k]["box"], C[k]["box"])) > .2]
for k in bad: print(k, A[k], C.get(k))
print(f"features {len(rec_)}/{len(spec)}, bodies {len(C)}/{len(A)}, direction retries {retries}, bodies that differ: {bad or 'none'}")
sys.exit(bool(bad))

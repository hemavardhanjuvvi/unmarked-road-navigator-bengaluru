"""Single source of truth for the Navigator concept car. Units: mm, degrees.

Model frame (same as SolidWorks): X forward, Y up, Z to the car's RIGHT.
Origin: on the ground, below the centre of the rear axle.
Profiles are lists of (a, b, corner_radius); (a, b) means
  Front plane -> (x, y)    Top plane -> (x, z)    Right plane -> (z, y)
"""
import math

NAME = "Navigator"
WHEELBASE, REAR_OVERHANG, LENGTH = 2500, 690, 3995
WIDTH, HEIGHT, CLEARANCE = 1800, 1610, 200
TYRE_W, TYRE_R, RIM_R = 215, 332, 203           # 215/60 R16
TRACK = 1550
NOSE = LENGTH - REAR_OVERHANG                   # x of the front bumper

PAINT, DARK, GLASS, RUBBER, ALLOY, LAMP, TAIL, CAMERA, COMPUTER = range(9)
COLOURS = [(0.80, 0.33, 0.12), (0.10, 0.11, 0.12), (0.16, 0.24, 0.30), (0.06, 0.06, 0.06),
           (0.70, 0.72, 0.74), (0.95, 0.97, 1.0), (0.75, 0.04, 0.05), (0.05, 0.55, 0.85), (0.15, 0.62, 0.30)]
ALPHA = [1, 1, 0.55, 1, 1, 1, 1, 1, 1]

# ---- cameras: name, x, y, z, yaw (+ = to the car's LEFT, 0 = ahead), pitch (+ = up), hfov, range m, basis
CAMERAS = [
    ("front_narrow",  1575, 1440,  -50,    0,   0,  35, 250, "windscreen"),
    ("front_main",    1575, 1440,    0,    0,   0,  50, 150, "windscreen"),
    ("front_wide",    1575, 1440,   50,    0,  -5, 120,  60, "windscreen"),
    ("pillar_left",    950, 1350, -708,   60,  -5,  90,  80, "B-pillar"),
    ("pillar_right",   950, 1350,  708,  -60,  -5,  90,  80, "B-pillar"),
    ("fender_left",   2010,  860, -908,  130,  -5,  90, 100, "front fender"),
    ("fender_right",  2010,  860,  908, -130,  -5,  90, 100, "front fender"),
    ("rear",          -692,  830,    0,  180, -15, 150,  50, "above number plate"),
    ("front_bumper",  NOSE + 2, 560, 0,    0, -10, 120,  60, "front bumper"),
]
CAM_BOX = (30, 34, 30)      # housing: along lens axis, across, tall
def vfov(h):
    """4:3 sensor. Rectilinear up to 100 deg; wider lenses treated as equidistant fisheye."""
    return round(math.degrees(2 * math.atan(math.tan(math.radians(h / 2)) * .75)), 1) if h <= 100 else h * .75

# ---- outlines
def on(p, q, t): return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
def strip(p, q, t0, t1, d0, d1):
    """Quadrilateral along line pq between t0..t1, offset d0..d1 to its left."""
    L = math.dist(p, q); n = (-(q[1] - p[1]) / L, (q[0] - p[0]) / L)
    a, b = on(p, q, t0), on(p, q, t1)
    f = lambda s, d: (s[0] + n[0] * d, s[1] + n[1] * d, 0)
    return [f(a, d0), f(b, d0), f(b, d1), f(a, d1)]
def sym(half):   # half outline with positive first (Right) coordinate -> closed symmetric outline
    return half + [(-a, b, r) for a, b, r in reversed(half)]
def symz(half):  # same for (x, z)
    return half + [(a, -b, r) for a, b, r in reversed(half)]
def rect(a0, b0, a1, b1, r=0): return [(a0, b0, r), (a1, b0, r), (a1, b1, r), (a0, b1, r)]

WS0, WS1 = (2330, 1000), (1480, 1545)           # windscreen base, top
BL0, BL1 = (-230, 1530), (-600, 1050)           # rear glass top, base
CABIN = [(2405, 950, 0), (*WS0, 0), (*WS1, 500), (750, HEIGHT + 9, 6000), (*BL0, 260), (*BL1, 0), (-600, 950, 0)]
CABIN_FRONT = sym([(812, 940, 0), (800, 1000, 0), (640, 1560, 90), (300, 1640, 300)])
SPLIT = 380                                     # painted body above, dark cladding below
LOWER = [(-690, SPLIT, 0), (NOSE, SPLIT, 0), (NOSE, 720, 120), (3170, 890, 260), (2330, 1010, 400), (1200, 1030, 0),
         (-560, 1060, 120), (-690, 960, 90)]
CLAD_FRONT = [(WHEELBASE, CLEARANCE, 0), (3040, CLEARANCE, 80), (3270, 300, 60), (NOSE, SPLIT, 0), (WHEELBASE, SPLIT, 0)]
CLAD_SILL = rect(0, CLEARANCE, WHEELBASE, SPLIT)
CLAD_REAR = [(0, CLEARANCE, 0), (0, SPLIT, 0), (-690, SPLIT, 0), (-650, 290, 60), (-470, CLEARANCE, 80)]
ARCH_R = 385
def arch(cx):   # wheel-arch circle clipped just above the floor
    y0, cy = CLEARANCE + 5, TYRE_R + 10; dx = math.sqrt(ARCH_R ** 2 - (cy - y0) ** 2)
    return [("raw", [("line", (cx - dx, y0), (cx + dx, y0)), ("arc", (cx + dx, y0), (cx - dx, y0), (cx, cy + ARCH_R))])]
LOWER_FRONT = sym([(800, 150, 0), (880, 330, 80), (904, 520, 80), (904, 800, 80), (855, 990, 60), (830, 1030, 0), (830, 1800, 0)])
LOWER_PLAN = symz([(-715, 725, 160), (-420, 900, 500), (2650, 900, 700), (NOSE + 25, 682, 200)])   # overshoots both ends so no faces coincide
WIN_FRONT = [(2075, 1065, 40), (1010, 1065, 30), (1010, 1515, 30), (1420, 1490, 60)]
WIN_REAR = [(890, 1065, 30), (-410, 1080, 60), (-190, 1450, 90), (200, 1512, 900), (890, 1520, 30)]
CAVITY_LOW = [(-540, 780, 30), (480, 780, 60), (560, 420, 30), (2000, 420, 30), (2140, 1020, 0), (-540, 1020, 0)]
CAVITY_UP = [(-540, 1019, 0), (2140, 1019, 0), (1440, 1482, 100), (750, 1550, 900), (-210, 1478, 100), (-535, 1060, 0)]

LENS = lambda c: (math.cos(math.radians(c[4])), -math.sin(math.radians(c[4])))  # unit (x, z) aim in plan
def cam_outline(c):
    ux, uz = LENS(c); L, W, _ = CAM_BOX
    # housing sits behind the lens point
    return [(c[1] + ux * a - uz * b, c[3] + uz * a + ux * b, 0) for a, b in ((-L, -W/2), (0, -W/2), (0, W/2), (-L, W/2))]

def features():
    """Ordered recipe shared by the STEP builder and the SolidWorks macro.
    boss: (kind, name, plane, outlines, 'mid', 0, depth, merge, colour) or 'off' with signed start and end
    cut:  mid-plane cut of the given total depth through everything it touches"""
    F = []
    mid = lambda n, pl, o, d, merge, col: F.append(("boss", n, pl, o, "mid", -d / 2, d / 2, merge, col))
    off = lambda n, pl, o, a, b, col: F.append(("boss", n, pl, o, "off", a, b, False, col))
    cut = lambda n, pl, o, d, col=PAINT: F.append(("cut", n, pl, o, "mid", -d / 2, d / 2, False, col))
    BIG = 12000
    mid("Cabin", "Front", [CABIN], 1800, False, PAINT)
    cut("Cabin tumblehome", "Right", [rect(-1500, 700, 1500, 2200), CABIN_FRONT], BIG)
    cut("Front door windows", "Front", [WIN_FRONT], BIG)
    cut("Rear door windows", "Front", [WIN_REAR], BIG)
    cut("Windscreen opening", "Front", [strip(WS0, WS1, .10, .90, -80, 200)], 1190)
    cut("Rear glass opening", "Front", [strip(BL0, BL1, .12, .90, -80, 200)], 1080)
    mid("Lower body", "Front", [LOWER], 2000, True, PAINT)
    mid("Cladding sill", "Front", [CLAD_SILL], 2000, False, DARK)
    mid("Cladding front", "Front", [CLAD_FRONT], 2000, False, DARK)
    mid("Cladding rear", "Front", [CLAD_REAR], 2000, False, DARK)
    cut("Lower body section", "Right", [rect(-1500, 100, 1500, 2300), LOWER_FRONT], BIG)
    cut("Plan shape", "Top", [rect(-1200, -1500, 3800, 1500), LOWER_PLAN], BIG)
    for n, x in (("Rear", 0), ("Front", WHEELBASE)):
        cut(n + " wheel arch", "Front", [[("circle", x, TYRE_R + 10, ARCH_R)]], BIG, DARK)
    for n, x in (("Rear", 0), ("Front", WHEELBASE)):
        mid(n + " arch liner", "Front", [arch(x)], 1120, False, DARK)
    for side, sg in (("left", -1), ("right", 1)):
        off(f"Front window {side}", "Front", [WIN_FRONT], sg * 600, sg * 900, GLASS)
        off(f"Rear window {side}", "Front", [WIN_REAR], sg * 600, sg * 900, GLASS)
    h = lambda y: 800 - 160 * (y - 1000) / 560          # same slope as CABIN_FRONT
    side = [(1500, 1062, 0), (h(1062), 1062, 0), (h(1560), 1560, 0), (1500, 1560, 0)]
    cut("Glass tumblehome", "Right", [side, [(-a, b, r) for a, b, r in side]], BIG, GLASS)
    cut("Cabin cavity low", "Front", [CAVITY_LOW], 1440, DARK)
    cut("Cabin cavity high", "Front", [CAVITY_UP], 1180, DARK)
    mid("Windscreen", "Front", [strip(WS0, WS1, .10, .90, 4, 10)], 1190, False, GLASS)
    mid("Rear glass", "Front", [strip(BL0, BL1, .12, .90, 4, 10)], 1080, False, GLASS)
    for n, o, d, col in (("Front light bar", rect(NOSE - 25, 690, NOSE - 2, 722), 1180, LAMP),
                         ("Tail light bar", rect(-688, 900, -660, 935), 1240, TAIL),
                         ("Lower intake", rect(NOSE - 40, 455, NOSE - 6, 535), 1000, DARK),
                         ("Number plate recess", rect(-684, 700, -665, 790), 520, DARK)):
        far = [(a if abs(a - (NOSE if a > 0 else -690)) > 12 else a + (60 if a > 0 else -60), b, r) for a, b, r in o]
        cut(n + " slot", "Front", [far], d, DARK); mid(n, "Front", [o], d, False, col)
    for ax, x in (("Rear", 0), ("Front", WHEELBASE)):
        for side, s in (("left", -1), ("right", 1)):
            a, b = TRACK / 2 - TYRE_W / 2, TRACK / 2 + TYRE_W / 2
            off(f"{ax} {side} tyre", "Front", [[("circle", x, TYRE_R, TYRE_R)], [("circle", x, TYRE_R, RIM_R)]], s * a, s * b, RUBBER)
            spoke = [(38, 72, 10), (72, 172, 22), (-72, 172, 22), (-38, 72, 10)]      # window between two spokes
            holes = []
            for k in range(5):
                c, q = math.cos(k * math.tau / 5), math.sin(k * math.tau / 5)
                holes.append([(x + u * c + v * q, TYRE_R - u * q + v * c, r) for u, v, r in spoke])
            off(f"{ax} {side} rim", "Front", [[("circle", x, TYRE_R, RIM_R)]] + holes, s * (a + 40), s * (b - 15), ALLOY)
    for side, s in (("left", -1), ("right", 1)):
        off(f"Mirror {side}", "Front", [rect(1960, 1060, 2060, 1170, 25)], s * 790, s * 960, PAINT)
        for n, x in (("front", 1090), ("rear", 80)):
            off(f"Door handle {n} {side}", "Front", [rect(x, 905, x + 190, 928, 9)], s * 850, s * 893, DARK)
    off("Drive computer", "Top", [rect(1740, -550, 1940, -290, 10)], 425, 515, COMPUTER)
    for c in CAMERAS:
        off("Camera " + c[0], "Top", [cam_outline(c)], c[2] - CAM_BOX[2] / 2, c[2] + CAM_BOX[2] / 2, CAMERA)
    return F

def segments(outline):
    """Rounded polygon -> [('line', a, b)] / [('arc', a, b, mid)] / [('circle', c, r)]"""
    if outline[0][0] == "raw": return outline[0][1]
    if outline[0][0] == "circle": return [("circle", outline[0][1:3], outline[0][3])]
    n, fil = len(outline), []
    for i, (a, b, r) in enumerate(outline):
        p, q = outline[i - 1], outline[(i + 1) % n]
        if not r: fil.append(((a, b),) * 2 + (None,)); continue
        u = (p[0] - a, p[1] - b); v = (q[0] - a, q[1] - b); lu, lv = math.hypot(*u), math.hypot(*v)
        u = (u[0] / lu, u[1] / lu); v = (v[0] / lv, v[1] / lv)
        half = math.acos(max(-1, min(1, u[0] * v[0] + u[1] * v[1]))) / 2
        if half > math.pi / 2 - 1e-4: fil.append(((a, b),) * 2 + (None,)); continue
        t = r / math.tan(half); lim = .49 * min(lu, lv)
        if t > lim: t = lim; r = t * math.tan(half)
        w = (u[0] + v[0], u[1] + v[1]); lw = math.hypot(*w); d = r / math.sin(half) - r
        fil.append(((a + u[0] * t, b + u[1] * t), (a + v[0] * t, b + v[1] * t), (a + w[0] / lw * d, b + w[1] / lw * d)))
    out = []
    for i, (s, e, m) in enumerate(fil):
        if m: out.append(("arc", s, e, m))
        nxt = fil[(i + 1) % n][0]
        if math.dist(e, nxt) > 1e-6: out.append(("line", e, nxt))
    return out

"""Single source of truth for the independent Tesla Model Y (2025 on, five-seat) model. mm and degrees.

Overall sizes come from Tesla's owner's manual. The surfaces are our own approximation, not Tesla CAD.
Model frame (same as SolidWorks): X forward, Y up, Z to the car's RIGHT.
Origin: on the ground, below the centre of the rear axle.
Outline = list of (a, b, corner_radius), or ("raw", [segments]); (a, b) means
  Front plane -> (x, y)    Top plane -> (x, z)    Right plane -> (z, y)
"""
import math

NAME = "Model_Y_model"
WHEELBASE, REAR_OVERHANG, LENGTH = 2890, 1011, 4790
WIDTH, HEIGHT, CLEARANCE = 1920, 1624, 167
TYRE_W, TYRE_R, RIM_R = 255, 356, 243           # 255/45 R19
TRACK = 1636
NOSE = LENGTH - REAR_OVERHANG                   # x of the front bumper (3779)
TAIL_X = -REAR_OVERHANG

PAINT, DARK, GLASS, RUBBER, ALLOY, LAMP, TAIL, CAMERA, COMPUTER = range(9)
COLOURS = [(0.72, 0.05, 0.07), (0.07, 0.07, 0.08), (0.07, 0.09, 0.11), (0.05, 0.05, 0.05),
           (0.36, 0.38, 0.41), (0.95, 0.97, 1.0), (0.85, 0.05, 0.05), (0.05, 0.60, 0.95), (0.15, 0.62, 0.30)]
ALPHA = [1, 1, 0.82, 1, 1, 1, 1, 1, 1]

# ---- helpers
def interp(tab, x):
    """Smooth (monotone cubic) interpolation through (x, value) pairs."""
    tab = sorted(tab)
    if x <= tab[0][0]: return tab[0][1]
    if x >= tab[-1][0]: return tab[-1][1]
    n = len(tab); d = [(tab[i+1][1] - tab[i][1]) / (tab[i+1][0] - tab[i][0]) for i in range(n - 1)]
    m = [d[0]] + [0 if d[i-1] * d[i] <= 0 else 2 * d[i-1] * d[i] / (d[i-1] + d[i]) for i in range(1, n - 1)] + [d[-1]]
    i = max(k for k in range(n - 1) if tab[k][0] <= x); h = tab[i+1][0] - tab[i][0]; t = (x - tab[i][0]) / h
    return ((2*t**3 - 3*t**2 + 1) * tab[i][1] + (t**3 - 2*t**2 + t) * h * m[i] + (3*t**2 - 2*t**3) * tab[i+1][1] + (t**3 - t**2) * h * m[i+1])
def sym(half): return half + [(-a, b, r) for a, b, r in reversed(half)]
def rect(a0, b0, a1, b1, r=0): return [(a0, b0, r), (a1, b0, r), (a1, b1, r), (a0, b1, r)]
def closed_spline(pts):
    """Spline through pts, closed by a straight line."""
    return ("raw", [("spline", pts), ("line", pts[-1], pts[0])])

# ---- lower body: lofted sections
DECK = [(-1100, 1205), (-900, 1200), (-600, 1138), (0, 1062), (900, 1012), (1800, 1012), (2450, 1062), (2900, 1042), (3300, 985), (3600, 930), (3850, 885)]
HALF = [(-1100, 860), (-600, 938), (-50, 958), (900, 957), (1900, 955), (2890, 954), (3400, 932), (3850, 900)]
FLOOR = 272                                     # painted body stops here; dark trim below
SECTION = [(.935, 0), (.972, .13), (.994, .32), (1.0, .50), (.990, .67), (.962, .81), (.905, .91), (.74, .975), (.38, .997)]
BODY_X = [-1100, -650, 60, 900, 1800, 2450, 2900, 3350, 3850]
def body_section(x):
    w, top = interp(HALF, x), interp(DECK, x)
    right = [(w * a, FLOOR + (top - FLOOR) * b) for a, b in SECTION]
    return closed_spline(right + [(0, top)] + [(-a, b) for a, b in reversed(right)])
def body_half_width(x, y):
    top = interp(DECK, x); f = (y - FLOOR) / (top - FLOOR)
    return interp(HALF, x) * interp([(b, a) for a, b in SECTION], f)

# ---- greenhouse (glass and roof rails): lofted sections
ROOF = [(-905, 1207), (-800, 1296), (-620, 1408), (-300, 1523), (200, 1603), (850, 1633), (1250, 1615), (1600, 1530), (2050, 1341), (2450, 1138), (2680, 1005)]   # the glass sits 10 mm below
BASE = [(-905, 660), (-620, 735), (-200, 785), (500, 815), (1300, 825), (2000, 812), (2450, 765), (2680, 715)]
CAB_X = [-905, -620, -250, 250, 800, 1250, 1650, 2050, 2450, 2680]
GH0, CAB_N = 880, 4.4
def cabin_section(x, d):
    """d = offset outward (negative = inward)."""
    H, b = interp(ROOF, x) + d, interp(BASE, x) + d
    N, lean = CAB_N, .185 * min(1, (H - GH0) / 560)
    right = []
    for t in (0, 14, 28, 42, 55, 67, 79):
        t = math.radians(t); v = math.sin(t) ** (2 / N); right.append((b * math.cos(t) ** (2 / N) * (1 - lean * v), GH0 + (H - GH0) * v))
    return closed_spline(right + [(0, H)] + [(-a, y) for a, y in reversed(right)])

def cabin_half_width(x, y):
    H, b = interp(ROOF, x), interp(BASE, x); v = min(1, max(0, (y - GH0) / (H - GH0)))
    return b * (1 - v ** CAB_N) ** (1 / CAB_N) * (1 - .185 * min(1, (H - GH0) / 560) * v)

# ---- trimming outlines
SIDE = [(-900, 200, 0), (3640, 200, 0), (3752, 380, 100), (NOSE + 4, 560, 60), (3762, 740, 120), (3655, 880, 200), (3350, 1060, 0),
        (3350, 1500, 0), (-935, 1500, 0), (-945, 1192, 0), (-985, 1165, 18), (-958, 985, 70), (TAIL_X - 4, 790, 60), (-998, 400, 100)]
FRONT_EDGE = [(272, 3688), (380, 3748), (560, 3779), (740, 3758), (800, 3715), (880, 3645), (960, 3520)]      # nose x at height y
REAR_EDGE = [(272, -985), (400, -998), (600, -1005), (790, -1008), (985, -966), (1080, -970), (1165, -984)]
def edge_x(y, front): return interp(FRONT_EDGE if front else REAR_EDGE, y)
FRONT_PLAN = [(NOSE, 0), (3764, 330), (3712, 580), (3602, 770), (3410, 890), (3000, 985)]
REAR_PLAN = [(TAIL_X, 0), (-1000, 380), (-960, 650), (-862, 815), (-680, 915), (-300, 990)]
def plan_x(z, front): return interp([(q, p) for p, q in (FRONT_PLAN if front else REAR_PLAN)], abs(z))
def surface_x(y, z, front):
    """x of the painted nose or tail at height y and offset z: the body is the overlap of three shapes."""
    s = 1 if front else -1; x = s * min(s * plan_x(z, front), s * edge_x(y, front))
    while y > interp(DECK, x) - 4 or body_half_width(x, y) < abs(z): x -= s * 2
    return x
def full(half): return [(a, -b) for a, b in reversed(half[1:])] + half
PLAN = ("raw", [("spline", full(FRONT_PLAN)), ("line", FRONT_PLAN[-1], REAR_PLAN[-1]), ("spline", full(REAR_PLAN)[::-1]),
                ("line", (REAR_PLAN[-1][0], -REAR_PLAN[-1][1]), (FRONT_PLAN[-1][0], -FRONT_PLAN[-1][1]))])
def crescent(z0, z1, y, front, out, depth):
    """Strip that follows the painted bumper between z0 and z1 at height y."""
    s = 1 if front else -1; zs = [z0 + (z1 - z0) * i / 12 for i in range(13)]
    xs = [surface_x(y, z, front) for z in zs]
    f = [(x + s * out, z) for x, z in zip(xs, zs)]; b = [(x - s * depth, z) for x, z in zip(xs, zs)][::-1]
    return ("raw", [("spline", f), ("line", f[-1], b[0]), ("spline", b), ("line", b[-1], f[0])])

ROOF_EDGE = [(2600, 650), (2050, 640), (1500, 606), (900, 590), (200, 580), (-400, 565), (-880, 525)]    # (x, half width) of the dark roof and windscreen
def rail_y(x, drop):
    """Height of the roof rail's lower edge: a given distance along the skin below the edge of the glass roof."""
    H = interp(ROOF, x); z0 = interp(ROOF_EDGE, x); y = H - .5
    while cabin_half_width(x, y) < z0: y -= 1
    d = 0
    while d < drop: d += math.hypot(1, cabin_half_width(x, y - 1) - cabin_half_width(x, y)); y -= 1
    return y
_up = [(x, rail_y(x, 62)) for x in (1950, 1650, 1300, 900, 400, -100, -480)]
_low = [(x, interp(DECK, x) + 14) for x in (-480, 0, 700, 1400, 2020)]
WINDOWS = ("raw", [("spline", [(2130, 1055)] + _up + [(-700, 1222)]), ("line", (-700, 1222), (-672, 1184)),
                   ("spline", [(-672, 1184)] + _low + [(2110, 1036)]), ("line", (2110, 1036), (2130, 1055))])
TOPGLASS = ("raw", [("spline", ROOF_EDGE), ("line", (-880, 525), (-880, -525)), ("spline", [(a, -b) for a, b in reversed(ROOF_EDGE)]), ("line", (2600, -650), (2600, 650))])
ARCH_R, ARCH_Y = 398, TYRE_R + 8
def arch(cx):   # wheel-arch circle clipped just above the floor
    y0 = CLEARANCE + 25; dx = math.sqrt(ARCH_R ** 2 - (ARCH_Y - y0) ** 2)
    return ("raw", [("line", (cx - dx, y0), (cx + dx, y0)), ("arc", (cx + dx, y0), (cx - dx, y0), (cx, ARCH_Y + ARCH_R))])
def skirt(front, inset=10):     # dark lower trim ahead of / behind the wheels
    ax, s = (WHEELBASE, 1) if front else (0, -1); x0 = ax + s * 402; zs = [-850 + 1700 * i / 12 for i in range(13)]
    f = [(surface_x(FLOOR + 4, z, front) - s * inset, z) for z in zs]
    return ("raw", [("spline", f), ("line", f[-1], (x0, 850)), ("line", (x0, 850), (x0, -850)), ("line", (x0, -850), f[0])])

# ---- cameras: name, x, y, z, yaw (+ = to the car's LEFT, 0 = ahead), pitch (+ = up), hfov, range m, basis
CAMERAS = [
    ("front_main",    1700, 1395,  -35,    0,   0,  50, 150, "windscreen, above the mirror"),
    ("front_wide",    1700, 1395,   35,    0,  -5, 120,  60, "windscreen, above the mirror"),
    ("pillar_left",   1010, 1330, -round(cabin_half_width(1010, 1330) + 6),   60,  -5,  90,  80, "door pillar"),
    ("pillar_right",  1010, 1330,  round(cabin_half_width(1010, 1330) + 6),  -60,  -5,  90,  80, "door pillar"),
    ("fender_left",   2360,  850, -round(body_half_width(2360, 850) + 4),  130,  -5,  90, 100, "front fender"),
    ("fender_right",  2360,  850,  round(body_half_width(2360, 850) + 4), -130,  -5,  90, 100, "front fender"),
    ("rear",         round(surface_x(850, 0, False)) - 4,   850,    0,  180, -15, 150,  50, "above rear number plate"),
    ("front_bumper",  NOSE + 1, 540, 0,    0, -10, 120,  60, "front bumper"),
]
CAM_BOX = (28, 30, 26)      # housing: along lens axis, across, tall
def vfov(h):
    """4:3 sensor. Rectilinear up to 100 deg; wider lenses treated as equidistant fisheye."""
    return round(math.degrees(2 * math.atan(math.tan(math.radians(h / 2)) * .75)), 1) if h <= 100 else h * .75
LENS = lambda c: (math.cos(math.radians(c[4])), -math.sin(math.radians(c[4])))  # unit (x, z) aim in plan
def cam_outline(c):
    ux, uz = LENS(c); L, W, _ = CAM_BOX
    return [(c[1] + ux * a - uz * b, c[3] + uz * a + ux * b, 0) for a, b in ((-L, -W/2), (0, -W/2), (0, W/2), (-L, W/2))]

def features():
    """Ordered recipe shared by the STEP builder and the SolidWorks macro.
    boss/cut: (kind, name, plane, outlines, mode, start, end, merge, colour); 'mid' is centred on the plane, 'off' has signed start and end; a cut named 'X @Body' cuts only that body
    loft/loftcut: (kind, name, 'Right', [(x, outline), ...], 'loft', 0, 0, False, colour)"""
    F = []; BIG = 12000
    mid = lambda n, pl, o, d, col, merge=False: F.append(("boss", n, pl, o, "mid", -d / 2, d / 2, merge, col))
    off = lambda n, pl, o, a, b, col: F.append(("boss", n, pl, o, "off", a, b, False, col))
    cut = lambda n, pl, o, d, col=PAINT: F.append(("cut", n, pl, o, "mid", -d / 2, d / 2, False, col))
    loft = lambda n, st, col: F.append(("loft", n, "Right", st, "loft", 0, 0, False, col))
    loftcut = lambda n, st, col: F.append(("loftcut", n, "Right", st, "loft", 0, 0, False, col))
    cabin = lambda d: [(x, cabin_section(x, d)) for x in CAB_X]
    # painted lower body, trimmed while it is the only body
    loft("Body", [(x, body_section(x)) for x in BODY_X], PAINT)
    cut("Nose and tail shape", "Front", [rect(-1400, 100, 4100, 1700), SIDE], BIG)
    cut("Plan shape", "Top", [rect(-1500, -1500, 4200, 1500), PLAN], BIG)
    loftcut("Greenhouse pocket", cabin(3), DARK)
    cut("Cabin floor well", "Front", [[(-330, 800, 30), (560, 800, 60), (660, 430, 40), (2280, 430, 40), (2360, 905, 0), (-330, 905, 0)]], 1360, DARK)
    for n, x in (("Rear", 0), ("Front", WHEELBASE)):
        cut(n + " wheel arch", "Front", [[("circle", x, ARCH_Y, ARCH_R)]], BIG, DARK)
    seams = []
    for x in (2180, 1120, 440):
        w = 894
        seams += [rect(x - 3, w, x + 3, 1100), rect(x - 3, -1100, x + 3, -w)]
    cut("Door seams", "Top", seams, BIG, DARK)
    # roof rails and pillars
    loft("Roof frame", cabin(0), PAINT)
    loftcut("Roof frame hollow", cabin(-9), DARK)
    cut("Side window openings @Roof frame", "Front", [WINDOWS], BIG, DARK)
    cut("Glass roof opening @Roof frame", "Top", [TOPGLASS], BIG, DARK)
    loft("Glass", cabin(-10), GLASS)
    loftcut("Glass hollow", cabin(-16), GLASS)
    # dark lower trim and wheel-arch liners
    off("Lower trim front", "Top", [skirt(True)], 185, FLOOR - 1, DARK)
    off("Lower trim rear", "Top", [skirt(False)], 195, FLOOR - 1, DARK)
    off("Lower trim sill", "Top", [rect(402, -888, WHEELBASE - 402, 888, 0)], CLEARANCE, FLOOR - 1, DARK)
    for n, x in (("Rear", 0), ("Front", WHEELBASE)):
        mid(n + " arch liner", "Front", [arch(x)], 1150, DARK)
    # lamps and bumper details, sunk into the body
    off("Front light bar", "Top", [crescent(-760, 760, 822, True, 4, 45)], 814, 829, LAMP)
    for side, sg in (("left", -1), ("right", 1)):
        off(f"Headlamp {side}", "Top", [crescent(sg * 500, sg * 790, 655, True, 4, 45)], 622, 688, DARK)
        off(f"Headlamp lens {side}", "Top", [crescent(sg * 580, sg * 690, 655, True, 7, 45)], 640, 670, LAMP)
        off(f"Tail lamp {side}", "Top", [crescent(sg * 640, sg * 850, 1000, False, 9, 45)], 935, 1065, TAIL)
    off("Lower intake", "Top", [crescent(-600, 600, 370, True, 14, 60)], 322, 418, DARK)
    off("Tail panel", "Top", [crescent(-636, 636, 1010, False, 4, 40)], 985, 1040, ALLOY)
    off("Tail light bar", "Top", [crescent(-636, 636, 1055, False, 6, 40)], 1044, 1060, TAIL)
    off("Rear number plate recess", "Top", [crescent(-262, 262, 750, False, 3, 40)], 695, 805, DARK)
    off("Rear bumper insert", "Top", [crescent(-620, 620, 390, False, 10, 60)], 320, 450, DARK)
    # wheels
    for ax, x in (("Rear", 0), ("Front", WHEELBASE)):
        for side, sg in (("left", -1), ("right", 1)):
            a, b = TRACK / 2 - TYRE_W / 2, TRACK / 2 + TYRE_W / 2
            off(f"{ax} {side} tyre", "Front", [[("circle", x, TYRE_R, TYRE_R)], [("circle", x, TYRE_R, RIM_R)]], sg * a, sg * b, RUBBER)
            slot = [(17, 78, 6), (52, 212, 14), (-22, 219, 14), (-17, 78, 6)]
            holes = []
            for k in range(10):
                c, q = math.cos(k * math.tau / 10), math.sin(k * math.tau / 10)
                holes.append([(x + u * c + v * q, TYRE_R - u * q + v * c, r) for u, v, r in slot])
            off(f"{ax} {side} rim", "Front", [[("circle", x, TYRE_R, RIM_R)]] + holes, sg * (a + 60), sg * (b - 12), ALLOY)
    for side, sg in (("left", -1), ("right", 1)):
        off(f"Mirror {side}", "Front", [[(1925, 1052, 40), (2065, 1070, 45), (2050, 1185, 45), (1935, 1195, 40)]], sg * 860, sg * 1064, PAINT)
        off(f"Mirror foot {side}", "Front", [rect(1960, 1025, 2030, 1095, 8)], sg * 770, sg * 915, DARK)
        for n, x in (("front", 1240), ("rear", 560)):
            w = body_half_width(x + 90, 868)
            off(f"Door handle {n} {side}", "Front", [rect(x, 858, x + 205, 880, 10)], sg * (w - 30), sg * (w + 5), DARK)
    off("Drive computer", "Top", [rect(1990, -560, 2190, -300, 10)], 440, 530, COMPUTER)
    for c in CAMERAS:
        off("Camera " + c[0], "Top", [cam_outline(c)], c[2] - CAM_BOX[2] / 2, c[2] + CAM_BOX[2] / 2, CAMERA)
    return F

def segments(outline):
    """Rounded polygon -> [('line', a, b)] / [('arc', a, b, mid)] / [('circle', c, r)] / [('spline', pts)]"""
    if outline[0] == "raw": return outline[1]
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

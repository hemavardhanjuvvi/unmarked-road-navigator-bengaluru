"""Step 3. Put what was seen on a flat map in metres, and follow each road user over time.

    python track.py [clip ...]        writes data/<clip>/scene.json
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.optimize import linear_sum_assignment

from fetch import DATA, RATE
from geometry import POCO_X3 as LENS, Road
from route import OpenGround, Turning, corridor, spoken_turns

HERE = Path(__file__).parent
# Name used by the predictor and planner, usual length, width and height in metres, and
# how sharply it may change speed (m/s2, used by the filter).
SIZE = {
    "auto-rickshaw": ("auto", 2.7, 1.35, 1.75, 2.0), "two-wheeler": ("bike", 1.9, 0.75, 1.55, 2.5),
    "car": ("car", 4.0, 1.7, 1.55, 2.0), "bus": ("bus", 10, 2.5, 3.1, 1.2), "truck": ("truck", 7, 2.3, 2.7, 1.2),
    "person": ("pedestrian", 0.6, 0.6, 1.62, 1.0), "cattle": ("cow", 2.2, 0.9, 1.4, 0.8), "animal": ("cow", 2.2, 0.9, 1.4, 0.8),
    "cycle-rickshaw": ("cycle", 2.4, 1.0, 1.6, 1.0), "cart": ("cart", 1.8, 1.1, 1.4, 0.6),
}
VEHICLES = {"auto", "bike", "car", "bus", "truck", "cycle"}
TILT_ERROR = 0.008                      # rad: road slope and leftover nodding
STATIONS = np.arange(4, 41, 2.0)        # metres ahead at which the road's edges are looked for
ACROSS = np.arange(-9, 9.01, 0.2)       # metres to the side, positive left
FORGET = 1.0
PAVED_ENOUGH = 3.5                      # metres
SIZE_ERROR = 0.18                       # how much road users of one kind differ in height
DOUBT = 1.5                             # speeds below this many of their own error sizes count as standing still


def combined(users, trained):
    """The trained detector names autos better; the first one finds more people and cars. Use each for its strength."""
    autos = [u for u in trained if u["kind"] == "auto-rickshaw"]
    out = list(autos)
    for u in users:
        if u["kind"] != "person" and any(overlap(u["box"], a["box"]) > 0.5 for a in autos):
            continue                                             # the same auto, whatever it was called
        if u["kind"] == "auto-rickshaw":                         # called an auto by the first detector only
            same = [v for v in trained if v["kind"] not in ("person", "animal") and overlap(u["box"], v["box"]) > 0.5]
            # With no second opinion, "cart": of 22 such boxes that could be judged by eye, 19 were not autos, mostly handcarts.
            u = {**u, "kind": max(same, key=lambda v: v["score"])["kind"] if same else "cart"}
        out.append(u)
    return out


def riders_removed(users):
    """A person inside a vehicle's box is its rider or passenger, not someone on foot."""
    def inside(p, v):
        w, h = min(p[2], v[2]) - max(p[0], v[0]), min(p[3], v[3]) - max(p[1], v[1])
        return w > 0 and h > 0 and w * h > 0.55 * (p[2] - p[0]) * (p[3] - p[1])
    # A "person" wider than tall is nearly always a vehicle in glare.
    wide = lambda u: (u["box"][2] - u["box"][0]) * 1280 > 0.9 * (u["box"][3] - u["box"][1]) * 720
    users = [{**u, "kind": "car"} if u["kind"] == "person" and wide(u) else u for u in users]
    hosts = [u["box"] for u in users if u["kind"] not in ("person", "cattle", "animal")]
    return [u for u in users if u["kind"] != "person" or not any(inside(u["box"], v) for v in hosts)]


def too_dark(picture):
    """Whether it is too dark to trust what is seen under someone's feet."""
    return np.asarray(picture.convert("L").reduce(8))[:62].mean() < 80


def stands(user, users, ground, floor):
    """Whether there is ground under a person, within their own height below the box. A face on a poster has more wall there.

    Someone behind a parked motorcycle or a low wall is boxed from the waist up, so the look goes that far down.
    None when it cannot be told, because the feet are out of the picture or behind a vehicle or animal.
    """
    if user["kind"] != "person":
        return None
    x0, y0, x1, y1 = np.array(user["box"]) * [1280, 720, 1280, 720]
    if y1 > floor - 10:
        return None
    for o in users:
        a0, b0, a1, b1 = np.array(o["box"]) * [1280, 720, 1280, 720]
        if o["kind"] != "person" and b0 < y1 + 4 < b1 and min(a1, x1) - max(a0, x0) > 0.3 * (x1 - x0):
            return None
    under = ground[int(y1 / 2):int((y1 + max(y1 - y0, 8)) / 2), int(x0 / 2):int(x1 / 2) + 1]
    return bool((under > 0).mean() >= 0.1) if under.size else None


def place(user, users, road, floor):
    """Where a road user is. Two separate clues give its distance:

    road   the bottom of its box touches the road, whose shape is known
    size   its height in the picture, if it is as tall as usual for its kind
    Returns None, or the middle of the road user [ahead, left], error sizes along and across the
    view, whether the road clue was used, and the size clue (distance, relative error) or None.
    """
    x0, y0, x1, y1 = np.array(user["box"]) * [1280, 720, 1280, 720]
    if (x1 - x0) > 1000 and y1 > floor - 15:
        return None                                              # our own bonnet or dashboard
    _, length, width, tall, _ = SIZE[user["kind"]]
    middle, whole = (x0 + x1) / 2, y1 < floor - 10
    guesses, size = [], None
    if whole:
        ahead, _ = road.locate([[middle, y1]])[0]
        hidden = any(o is not user and o["box"][3] * 720 > y1 + 4 and o["box"][1] * 720 < y1 - 4
                     and min(o["box"][2], user["box"][2]) - max(o["box"][0], user["box"][0]) > 0.4 * (user["box"][2] - user["box"][0]) for o in users)
        if np.isfinite(ahead) and ahead > 0 and not hidden:
            guesses.append((ahead, 0.3 + ahead ** 2 / road.height * TILT_ERROR + ahead * 0.05))
    grounded = bool(guesses)
    if y0 > 6 and whole:
        depth = LENS.K[1, 1] * tall / max(y1 - y0, 1)
        size = (depth, float(np.hypot(0.05, 2.5 / max(y1 - y0, 1))))
        guesses.append((depth, SIZE_ERROR * depth + 0.3))
    if not guesses:
        if whole:
            return None
        guesses.append((road.locate([[middle, floor]])[0, 0] * 0.9, 1.0))    # cut off by the dashboard: right in front
        grounded = True
    weight = np.array([1 / s ** 2 for _, s in guesses])
    near = float(np.array([g for g, _ in guesses]) @ weight / weight.sum())
    if near > 45:
        return None
    ray = LENS.rays([[middle, (y0 + y1) / 2]])[0]
    side = near * (ray @ road.left) / (ray @ road.forward)
    if x0 < 6 or x1 > 1274:                                      # cut off at the side: use the edge we do see
        ray = LENS.rays([[x1 if x0 < 6 else x0, (y0 + y1) / 2]])[0]
        side = near * (ray @ road.left) / (ray @ road.forward) + (1 if x0 < 6 else -1) * width / 2
    by_road = guesses[0][0] if grounded else near
    return {"where": np.array([near + length / 2, side]), "along": float(weight.sum() ** -0.5), "across": 0.2 + 0.015 * near,
            "road": (np.array([by_road + length / 2, side * by_road / near]), guesses[0][1]) if grounded else None, "size": size, "half": length / 2}


def turned(angle):
    return np.array([[np.cos(angle), -np.sin(angle)], [np.sin(angle), np.cos(angle)]])


class Track:
    count = 0

    def __init__(self, user, spot, where, cov, pose, t):
        Track.count += 1
        self.id, self.t, self.seen, self.hits = Track.count, t, t, 1
        self.votes, self.box = {user["kind"]: user["score"]}, user["box"]
        # Position, speed, and how much taller (log) than usual this one looks.
        self.x = np.r_[where, 0, 0, 0]
        fast = 5.0 if SIZE[user["kind"]][0] in VEHICLES else 1.2
        self.P = np.zeros((5, 5)); self.P[:2, :2] = cov; self.P[2:4, 2:4] = np.eye(2) * fast ** 2; self.P[4, 4] = SIZE_ERROR ** 2
        self.face, self.feet = None, []

    @property
    def pictured(self):
        """A person who never had ground below in any look that could tell. In doubt, it is a real person."""
        return self.kind == "person" and len(self.feet) >= 5 and not any(self.feet)

    @property
    def kind(self):
        return max(self.votes, key=self.votes.get)

    def move(self, t):
        dt = t - self.t
        F = np.eye(5); F[0, 2] = F[1, 3] = dt
        a = SIZE[self.kind][4] ** 2
        G = np.array([[dt * dt / 2, 0], [0, dt * dt / 2], [dt, 0], [0, dt], [0, 0]])
        self.x, self.P, self.t = F @ self.x, F @ self.P @ F.T + G @ G.T * a, t

    def learn(self, H, miss, noise):
        S = H @ self.P @ H.T + noise
        K = self.P @ H.T @ np.linalg.inv(S)
        self.x, self.P = self.x + K @ miss, self.P - K @ H @ self.P

    def correct(self, user, spot, where, cov, pose):
        spin = turned(pose[2])
        # The road clue errs the same way for a while, so each picture counts for less than it seems.
        if spot["road"]:
            place, along = spot["road"]
            sight = turned(pose[2] + np.arctan2(place[1], place[0]))
            noise = sight @ np.diag([(1.5 * along) ** 2, spot["across"] ** 2]) @ sight.T
            self.learn(np.eye(2, 5), pose[:2] + spin @ place - self.x[:2], noise)
        else:                                                    # only the direction is known
            sight = turned(pose[2] + np.arctan2(spot["where"][1], spot["where"][0]))
            self.learn(sight.T[1:] @ np.eye(2, 5), sight.T[1:] @ (where - self.x[:2]), np.array([[spot["across"] ** 2]]))
        if spot["size"]:
            # The height in the picture tells how the distance changes far better than how large it is.
            depth, error = spot["size"]
            forward = spin[:, 0]
            now = max(2.0, float((self.x[:2] - pose[:2]) @ forward) - spot["half"])
            H = np.r_[forward / now, 0, 0, 1][None]
            self.learn(H, np.array([np.log(depth) - np.log(now) - self.x[4]]), np.array([[error ** 2]]))
        self.votes[user["kind"]] = self.votes.get(user["kind"], 0) + user["score"]
        self.box, self.seen, self.hits = user["box"], self.t, self.hits + 1

    def report(self, forward):
        kind, length, width, _, _ = SIZE[self.kind]
        v = self.x[2:4]
        speed = np.hypot(*v)
        # Speeds no larger than their own error are pulled towards standing still.
        error = np.sqrt(max(v @ self.P[2:4, 2:4] @ v, 1e-9)) / max(speed, 1e-6)
        v = v * max(0, 1 - (DOUBT * error / max(speed, 1e-6)) ** 2)
        if np.hypot(*v) > 1.5 or self.face is None:
            self.face = float(np.arctan2(v[1], v[0])) if np.hypot(*v) > 1.5 else forward
        if kind == "pedestrian" and np.hypot(*v) > 3.5:          # nobody walks this fast: a rider whose vehicle was missed
            kind, length, width, _, _ = SIZE["two-wheeler"]
        return {"id": self.id, "kind": kind, "L": length, "W": width, "x": round(self.x[0], 3), "y": round(self.x[1], 3),
                "vx": round(v[0], 3), "vy": round(v[1], 3), "heading": round(self.face, 4), "fresh": self.seen == self.t,
                "box": self.box if self.seen == self.t else None}


def overlap(a, b):
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    if w <= 0 or h <= 0:
        return 0.0
    return w * h / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - w * h)


def expected_box(track, pose, road):
    """Where the track's box should be now: its last box, moved and resized as its place on the map has changed."""
    spot = to_car(track.x[:2], pose)[0]
    if spot[0] < 1.5:
        return None
    tall = SIZE[track.kind][3]
    now, then = road.show([spot], tall / 2)[0], track.sight
    if not np.isfinite(now).all() or not np.isfinite(then[0]).all():
        return track.box
    grow = np.clip(then[1] / spot[0], 0.5, 2)
    x0, y0, x1, y1 = track.box
    cx, cy = np.array([(x0 + x1) / 2, (y0 + y1) / 2]) + (now - then[0]) / [1280, 720]
    w, h = (x1 - x0) * grow / 2, (y1 - y0) * grow / 2
    return [cx - w, cy - h, cx + w, cy + h]


def match(tracks, found, pose, road):
    if not tracks or not found:
        return []
    cost = np.full((len(tracks), len(found)), 9.0)
    for i, tr in enumerate(tracks):
        box = expected_box(tr, pose, road)
        if box is None:
            continue
        for j, (user, _, where, cov, _) in enumerate(found):
            e = where - tr.x[:2]
            far = np.sqrt(e @ np.linalg.inv(tr.P[:2, :2] + cov) @ e)
            both, b = overlap(box, user["box"]), user["box"]
            apart = np.hypot((box[0] + box[2] - b[0] - b[2]) / 2 / max(box[2] - box[0], b[2] - b[0]),
                             (box[1] + box[3] - b[1] - b[3]) / 2 / max(box[3] - box[1], b[3] - b[1]))
            taller = (b[3] - b[1]) / max(box[3] - box[1], 1e-6)
            if far > 4 or (both < 0.15 and (apart > 0.8 or not 0.65 < taller < 1.5)):
                continue
            cost[i, j] = 0.7 * (1 - both) + 0.05 * far + (0.2 if user["kind"] != tr.kind else 0)
    return [(i, j) for i, j in zip(*linear_sum_assignment(cost)) if cost[i, j] < 1.1]


def called_pavement(ground, road, floor):
    """Whether the ground model calls the road right in front of the car pavement."""
    spots = np.stack(np.meshgrid(np.arange(4, 14.1, 1), np.arange(-1, 1.1, 0.4), indexing="ij"), -1).reshape(-1, 2)
    px = road.show(spots) / 2
    px = px[np.isfinite(px).all(1) & (px[:, 1] < (floor - 8) / 2) & (px >= 0).all(1) & (px[:, 0] < 640)].astype(int)
    return len(px) > 0 and (ground[px[:, 1], px[:, 0]] == 3).mean() > 0.3


def road_edges(ground, users, road, floor):
    """Left and right edge of the free ground at each station, or None where it cannot be seen.

    Ground hidden behind a road user is unknown: it is bridged if open ground shows beyond it,
    and otherwise the edge carries on from the station before. Also returns how far to
    each side the ground is open where it runs out of the picture, and how far ahead the ground stops at something that is not a road user, such as a wall across a junction.
    """
    h, w = ground.shape
    grid = np.stack(np.meshgrid(STATIONS, ACROSS, indexing="ij"), -1)
    px = road.show(grid.reshape(-1, 2)).reshape(*grid.shape[:2], 2) * [w / 1280, h / 720]
    inside = np.isfinite(px).all(-1) & (px[..., 0] >= 0) & (px[..., 0] < w) & (px[..., 1] >= 0) & (px[..., 1] < (floor - 8) * h / 720)
    u, v = (np.where(inside, px[..., k], 0).astype(int) for k in (0, 1))
    # The ground model sometimes calls the road itself pavement. What lies right in front of the car is road.
    front = inside & (STATIONS[:, None] <= 14) & (np.abs(ACROSS) < 1.1)
    kinds = (1, 2, 3) if front.any() and (ground[v, u][front] == 3).mean() > 0.3 else (1, 2)
    free = inside & np.isin(ground[v, u], kinds)
    paved = free & (ground[v, u] != 2)
    hidden = np.zeros_like(free)
    for q in users:
        x0, y0, x1, y1 = np.array(q["box"]) * [w, h, w, h]
        if x1 - x0 < 0.8 * w:
            hidden |= inside & (px[..., 0] > x0) & (px[..., 0] < x1) & (px[..., 1] > y0) & (px[..., 1] < y1)
    out, reach, centre, end = [], [], 0.0, None
    for i in range(len(STATIONS)):
        state = np.where(hidden[i], 2, np.where(free[i], 1, np.where(inside[i], 0, 3)))      # 3: outside the picture
        k = int(np.argmin(np.abs(ACROSS - centre)))
        # Dirt beside a paved road wide enough to drive on is not counted as road.
        firm = np.where(state == 1, np.where(paved[i], 1, 0), state)
        if firm[k] == 1:
            a = b = k
            while a > 0 and firm[a - 1] in (1, 2):
                a -= 1
            while b < len(ACROSS) - 1 and firm[b + 1] in (1, 2):
                b += 1
            if ACROSS[b] - ACROSS[a] >= PAVED_ENOUGH:
                state = firm
        if state[k] == 3 and all(p == (None, None) for p in out):
            out.append((None, None)); reach.append((None, None))                             # still too near: below the picture or our dashboard
            continue
        if state[k] in (0, 3):
            near = [j for j in np.flatnonzero((state == 1) | (state == 2)) if abs(ACROSS[j] - centre) < 1.2]
            if not near and STATIONS[i] < 13 and all(p == (None, None) for p in out):
                out.append((None, None)); reach.append((None, None))                         # the ground model often misses the strip by the dashboard
                continue
            if not near:
                end = float(STATIONS[i]) if state[k] == 0 else None
                break                                            # the road ends, bends away or is blocked from view
            k = min(near, key=lambda j: abs(ACROSS[j] - centre))
        edges = []
        for step in (1, -1):
            j, last, gap = k, k, 0
            while 0 <= j < len(ACROSS) and gap <= 2 and state[j] != 3:
                if state[j] == 1:
                    last, gap = j, 0
                elif state[j] == 0:
                    gap += 1
                j += step
            seen = float(ACROSS[last])
            beyond = last + step
            if j < 0 or j >= len(ACROSS) or state[j] == 3:
                edges.append((seen, state[min(max(beyond, 0), len(ACROSS) - 1)] == 0))
            elif state[min(max(beyond, 0), len(ACROSS) - 1)] == 2 and out and out[-1][0 if step > 0 else 1] is not None:
                far = last
                while 0 <= far + step < len(ACROSS) and state[far + step] == 2:
                    far += step
                lo, hi = sorted((ACROSS[last], ACROSS[far]))
                edges.append((float(np.clip(out[-1][0 if step > 0 else 1], lo, hi)), True))
            else:
                edges.append((seen, True))
        left, right = (e if sure else None for e, sure in edges)
        open_to = tuple(None if sure else e for e, sure in edges)
        if left is not None and right is not None and left - right < 1.5:
            break
        out.append((left, right)); reach.append(open_to)
        a, b = (left if left is not None else centre + 3), (right if right is not None else centre - 3)
        centre = 0.5 * centre + 0.25 * (a + b)
    return out, reach, end


def to_world(spots, pose):
    x, y, h = pose
    spots = np.asarray(spots, float).reshape(-1, 2)
    c, s = np.cos(h), np.sin(h)
    return np.c_[x + spots[:, 0] * c - spots[:, 1] * s, y + spots[:, 0] * s + spots[:, 1] * c]


def to_car(points, pose):
    x, y, h = pose
    d = np.asarray(points, float).reshape(-1, 2) - [x, y]
    c, s = np.cos(h), np.sin(h)
    return np.c_[d[:, 0] * c + d[:, 1] * s, -d[:, 0] * s + d[:, 1] * c]


class Edges:
    """Smooths the road's edges over the last second and fills the parts not seen."""

    def __init__(self):
        self.memory, self.opened = [], []

    def update(self, seen, reach, pose, t):
        pts = [[], []]
        for station, pair in zip(STATIONS, seen):
            for side in (0, 1):
                if pair[side] is not None:
                    pts[side].append((station, pair[side]))
        self.memory = [m for m in self.memory if t - m[0] < 1.5] + [(t, [to_world(p, pose) for p in pts])]
        wide = [np.array([(s, p[side]) for s, p in zip(STATIONS, reach) if p[side] is not None]).reshape(-1, 2) for side in (0, 1)]
        self.opened = self.opened[-2:] + [[to_world(w, pose) for w in wide]]
        depth = max([s for s, p in zip(STATIONS, seen) if p != (None, None)], default=0)
        at = np.arange(-12, 62.1, 2.5)
        result = []
        for side in (0, 1):
            old = [to_car(m[1][side], pose) for m in self.memory if len(m[1][side])]
            values = []
            for a in at:
                close = [np.interp(a, o[:, 0], o[:, 1]) for o in old if o[0, 0] - 1.5 <= a <= o[-1, 0] + 1.5]
                values.append(np.median(close) if close else np.nan)
            values = np.array(values)
            ok = np.isfinite(values)
            values = np.interp(at, at[ok], values[ok]) if ok.any() else np.full(len(at), 3.5 if side == 0 else -3.5)
            # Open ground seen now, in two of the last three looks, beats an edge remembered from before.
            sign = 1 if side == 0 else -1
            bounds = np.full((len(self.opened), len(at)), -np.inf)
            for row, o in zip(bounds, self.opened):
                for ahead, across in to_car(o[side], pose) if len(o[side]) else []:
                    near = np.abs(at - ahead) <= 1.5
                    row[near] = np.maximum(row[near], sign * across)
            if len(bounds) == 3:
                values = sign * np.maximum(sign * values, np.sort(bounds, axis=0)[1])
            result.append(values)
        left, right = result
        tight = left - right < 2.6                               # never narrower than the car can use
        mid = (left + right) / 2
        left, right = np.where(tight, mid + 1.3, left), np.where(tight, mid - 1.3, right)
        return [to_world(np.c_[at, side], pose) for side in (left, right)], float(depth)


def nodding(turns):
    """Quick nods of the car, from the small up and down turns. Slow drift is forgotten."""
    nod, out = 0.0, []
    for w in turns:
        nod = (nod + w[0]) * np.exp(-1 / RATE / 1.0)
        out.append(float(np.clip(nod, -0.03, 0.03)))
    return out


def scene(name, follow_route=True, drop_pictured=True):
    frames = json.loads((DATA / name / "seen.json").read_text())["frames"]
    data = json.loads((DATA / name / "motion.json").read_text())
    travel, plane = np.array(data["travel"]), np.array(data["plane"])
    speed = np.array(data["speed"])                              # phone GPS, standing in for the car's own speedometer
    speed[speed < 0.25] = 0
    nod = nodding(data["turns"])
    flat = Road(LENS, travel, plane)
    pose, tracks, edges, ends, out = np.array([0, 0, np.pi / 2]), [], Edges(), [], []
    clip = json.loads((HERE / "clips.json").read_text())["clips"][name]
    open_ground = OpenGround()
    turning = Turning(spoken_turns(clip["recording"], clip["start"], clip["seconds"]))
    driven = np.r_[0, np.cumsum(speed) / RATE]
    for i, f in enumerate(frames):
        if i:
            change = float(-np.array(data["turns"][i]) @ flat.up)
            step = speed[i] / RATE
            h = pose[2] + change / 2
            pose = pose + [step * np.cos(h), step * np.sin(h), change]
        if "users" not in f:
            continue
        t = f["t"]
        road = Road(LENS, travel, plane, nod[i])
        users = riders_removed(combined(f["users"], f["trained"]) if "trained" in f else f["users"])
        ground = np.asarray(Image.open(DATA / name / "ground" / f"{i + 1:04d}.png"))
        dark = too_dark(Image.open(DATA / name / f"{i + 1:04d}.jpg"))
        found = []
        for u in users:
            spot = place(u, users, road, data["floor"])
            if spot is None:
                continue
            where = spot["where"]
            R = turned(pose[2] + np.arctan2(where[1], where[0]))
            found.append((u, spot, to_world(where, pose)[0], R @ np.diag([spot["along"] ** 2, spot["across"] ** 2]) @ R.T, pose))
        for tr in tracks:
            tr.move(t)
        pairs = match(tracks, found, pose, road)
        for a, b in pairs:
            tracks[a].correct(*found[b])
        used = {b for _, b in pairs}
        tracks = [tr for tr in tracks if t - tr.seen <= (FORGET if tr.hits > 2 else 0.25)]
        tracks += [Track(*q, t) for j, q in enumerate(found) if j not in used]
        for tr in tracks:
            if tr.seen == t:
                on = None if dark else stands({"kind": tr.kind, "box": tr.box}, [u for u in users if u["box"] is not tr.box], ground, data["floor"])
                tr.feet += [] if on is None else [on]
                spot = to_car(tr.x[:2], pose)[0]
                tr.sight = road.show([spot], SIZE[tr.kind][3] / 2)[0], max(spot[0], 1.5)
        found_edges, reach, end = road_edges(ground, users, road, data["floor"])
        sides, depth = edges.update(found_edges, reach, pose, t)
        ends = ends[-4:] + [None if end is None else to_world([end, 0], pose)[0]]
        sure = [to_car(e, pose)[0, 0] for e in ends if e is not None]
        end = float(np.median(sure)) if len(sure) >= 3 else None  # seen in three of the last five looks
        world = lambda p: to_world(p, pose)
        open_ground.look(ground, users, road, data["floor"], world, called_pavement(ground, road, data["floor"]))
        open_ground.drove(pose[:2])

        def metres_until(when):
            """Distance the car goes until then. After the clip's end, at its last speed."""
            if when < t - 1:
                return None
            j = int(when * RATE)
            return float(driven[min(max(j, 0), len(driven) - 1)] + max(0, j - len(driven) + 1) * max(speed[-1], 2) / RATE - driven[i])

        say, way = turning.instruction(t, pose, speed[i], metres_until), None
        if say and follow_route:
            way = turning.path(say, pose, open_ground, world)
            if way is not None:
                sides, end = [to_world(e, pose) for e in corridor(way, open_ground, world)], None
                depth = float(way[-1, 0])
        out.append({"t": t, "turn": say and {"side": say["side"], "in_m": round(say["ahead"]), "way": None if way is None else np.round(to_world(way[:, :2], pose), 2).tolist()}, "ego": {"x": pose[0], "y": pose[1], "heading": pose[2], "v": float(speed[i])},
                    "nod": float(nod[i]), "seen": depth, "end": end, "left": np.round(sides[0], 3).tolist(), "right": np.round(sides[1], 3).tolist(),
                    "tracks": [tr.report(pose[2]) for tr in tracks if tr.hits > 2 and not (tr.pictured and drop_pictured)]})
    (DATA / name / "scene.json").write_text(json.dumps({"travel": travel.tolist(), "plane": plane.tolist(), "frames": out}))
    return out


if __name__ == "__main__":
    plain = "--plain" in sys.argv                                # without the route and the check for pictures of people
    for name in [a for a in sys.argv[1:] if a != "--plain"] or json.loads((HERE / "clips.json").read_text())["clips"]:
        s = scene(name, not plain, not plain)
        print(name, len(s), "moments,", sum(len(f["tracks"]) for f in s) // len(s), "road users at a time")

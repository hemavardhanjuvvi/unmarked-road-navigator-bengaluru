"""Following a route: when to turn, and how to turn into a side road that has no markings.

The route says only what a phone's navigation would: "turn left in 15 m", and roughly the direction of the
road afterwards. As no route was recorded, it is worked out from where the phone's GPS says the car went.
Which path to take through the turn is then found on a map of open ground built up from the pictures.
"""
import csv

import numpy as np

from fetch import DATA

CLOCK = 2.75            # as in move.py
GPS_LATE = 1.0          # seconds the phone's GPS heading lags behind the turn seen in the video (clips up to g4)
CELL = 0.5              # metres
NOTICE = 25.0           # metres before the turn at which the instruction is given


def spoken_turns(recording, start, seconds):
    """[(time in the clip, change of direction)]: left positive, rounded to 15 degrees as from a street map."""
    rows = list(csv.DictReader(open(DATA / f"{recording}.csv")))
    t = np.array([int(r["Timestamp"]) for r in rows]) / 1000 - int(recording) / 1000 - CLOCK - start
    heading = -np.unwrap(np.radians([float(r["heading"] or 0) for r in rows]))
    at = np.arange(-4, seconds + 8, 0.25)
    change = np.interp(at + 3, t, heading) - np.interp(at - 3, t, heading)
    turns = []
    for i in np.argsort(-np.abs(change)):
        if abs(change[i]) < np.radians(40):
            break
        if all(abs(at[i] - other) > 6 for other, _ in turns):
            total = np.interp(at[i] + 4.5, t, heading) - np.interp(at[i] - 4.5, t, heading)
            turns.append((float(at[i]), float(np.radians(15 * round(np.degrees(total) / 15)))))
    return sorted((when - GPS_LATE, angle) for when, angle in turns)


class OpenGround:
    """A map, fixed to the street, of where open ground has been seen. Above 0 is open, below 0 is not, 0 is unknown."""

    def __init__(self, half=260):
        self.n = int(2 * half / CELL)
        self.grid, self.half = np.zeros((self.n, self.n), np.float32), half
        self.spots = np.stack(np.meshgrid(np.arange(3, 30, 0.4), np.arange(-16, 16.1, 0.4), indexing="ij"), -1).reshape(-1, 2)

    def cells(self, points):
        return np.clip(((np.asarray(points) + self.half) / CELL).astype(int), 0, self.n - 1)

    def look(self, ground, users, road, floor, to_world, pavement_is_road):
        h, w = ground.shape
        px = road.show(self.spots) * [w / 1280, h / 720]
        ok = np.isfinite(px).all(1) & (px[:, 0] >= 0) & (px[:, 0] < w) & (px[:, 1] >= 0) & (px[:, 1] < (floor - 8) * h / 720)
        for u in users:                                          # ground behind a road user is not seen
            x0, y0, x1, y1 = np.array(u["box"]) * [w, h, w, h]
            ok &= ~((px[:, 0] > x0) & (px[:, 0] < x1) & (px[:, 1] > y0) & (px[:, 1] < y1))
        u, v = px[ok].astype(int).T
        kind = ground[v, u]
        # Pavement counts half: the ground model often mistakes side roads for it.
        value = np.select([np.isin(kind, (1, 2)), kind == 3], [1.0, 1.0 if pavement_is_road else 0.3], -1.0)
        trust = np.clip(12 / self.spots[ok][:, 0], 0.3, 1)       # far cells are placed less surely
        cell = self.cells(to_world(self.spots[ok]))
        total, count = np.zeros_like(self.grid), np.zeros_like(self.grid)
        np.add.at(total, (cell[:, 0], cell[:, 1]), value * trust)
        np.add.at(count, (cell[:, 0], cell[:, 1]), 1)
        seen = count > 0
        self.grid[seen] = np.clip(0.9 * self.grid[seen] + total[seen] / count[seen], -4, 4)

    def drove(self, point):
        cell = self.cells(np.asarray(point) + np.stack(np.meshgrid([-1, -.5, 0, .5, 1], [-1, -.5, 0, .5, 1]), -1).reshape(-1, 2))
        self.grid[cell[:, 0], cell[:, 1]] = 4

    def at(self, points):
        cell = self.cells(points)
        return self.grid[cell[..., 0], cell[..., 1]]


def arc(before, radius, angle, step=1.0, after=14.0):
    """Points [ahead, left, direction] of: straight on, an arc, straight on again."""
    bend = abs(angle) * radius
    s = np.arange(0, before + bend + after + 1e-6, step)
    a = np.clip(s - before, 0, bend) / radius * np.sign(angle)
    ds = np.diff(s, prepend=0)
    middle = a - np.diff(a, prepend=0) / 2
    return np.c_[np.cumsum(ds * np.cos(middle)), np.cumsum(ds * np.sin(middle)), a]


class Turning:
    def __init__(self, turns):
        self.turns, self.now, self.last = turns, None, None

    def instruction(self, t, pose, speed, left_to_go):
        """The turn being made or coming up, or None. left_to_go(time): metres until then, from GPS speed."""
        if self.now is None:
            for turn in self.turns:
                metres = left_to_go(turn[0])
                if metres is not None and metres < NOTICE:
                    self.turns.remove(turn)
                    metres = 5 * round(metres / 5)               # a phone would not know it better
                    self.now = {"point": pose[:2] + metres * np.array([np.cos(pose[2]), np.sin(pose[2])]), "to": pose[2] + turn[1],
                                "side": "left" if turn[1] > 0 else "right", "from": pose[2], "start": t, "headings": []}
                    break
        if self.now:
            rest = self.now["to"] - pose[2]
            d = self.now["point"] - pose[:2]
            ahead = d[0] * np.cos(self.now["from"]) + d[1] * np.sin(self.now["from"])
            before = self.now["headings"]
            before.append(pose[2])
            # The angle from a street map is rough: driving straight again after most of it also means the turn is over.
            done = abs(pose[2] - self.now["from"]) > 0.45 * abs(self.now["to"] - self.now["from"])
            straight = len(before) > 6 and abs(before[-1] - before[-7]) < np.radians(6)
            if (done and straight) or abs(rest) < np.radians(20) or ahead < -20 or t - self.now["start"] > 25:
                self.now = self.last = None
                return None
            return {"side": self.now["side"], "rest": rest, "ahead": float(ahead)}
        return None

    def path(self, say, pose, ground, to_world):
        """Best path through the turn, in the car's frame, or None if no way through can be seen."""
        best = None
        for off in np.radians([-25, -12, 0, 12, 25]):
            angle = say["rest"] + off
            if abs(angle) < np.radians(10) or np.sign(angle) != np.sign(say["rest"]):
                continue
            for radius in (5.5, 7, 9, 12, 17, 24):
                reach = radius * np.tan(min(abs(angle), 2.2) / 2)   # from the start of the arc to the corner
                for before in np.arange(0, 28, 1.0):
                    p = arc(before, radius, angle)
                    side = np.c_[-np.sin(p[:, 2]), np.cos(p[:, 2])]
                    value = np.stack([ground.at(to_world(p[:, :2] + k * side)) for k in (-1.2, 0, 1.2)])
                    shut, unknown = np.clip(-value, 0, 1).mean(0), (np.abs(value) < 0.2).mean(0)
                    near = np.interp(np.arange(len(p)), [0, 15, 35], [1, 1, 0.5])
                    cost = (near * (1.5 * shut + 0.5 * unknown)).sum() + ((before + reach - say["ahead"]) / 4) ** 2 + (off / 0.35) ** 2
                    if self.last is not None:                    # do not jump between two ways through
                        cost += 0.03 * np.square(to_world(p[[len(p) // 2, -1], :2]) - self.last).sum() ** 0.5
                    if best is None or cost < best[0]:
                        best = cost, before, radius, angle, float((near * shut).sum() / near.sum()), float(shut[int(before):].mean())
        if best is None or best[4] > 0.35 or best[5] > 0.6:   # no way through, or no side road
            return None
        self.last = to_world(arc(*best[1:4])[[len(arc(*best[1:4])) // 2, -1], :2])
        return arc(*best[1:4], step=1.25)


def corridor(path, ground, to_world, widest=4.5, narrowest=1.4):
    """Left and right edges along the path, in the car's frame, from 12 m behind to about 60 m on."""
    end = path[-1]
    far = np.arange(1.25, 62 - 1.25 * len(path), 1.25)
    ways = np.r_[np.c_[np.arange(-12.5, 0, 1.25), np.zeros((10, 2))], path,
                 np.c_[end[0] + far * np.cos(end[2]), end[1] + far * np.sin(end[2]), np.full(len(far), end[2])]]
    offsets, edges = np.arange(0, widest + 0.01, 0.25), []
    for sign in (1, -1):
        side = sign * np.c_[-np.sin(ways[:, 2]), np.cos(ways[:, 2])]
        value = np.stack([ground.at(to_world(ways[:, :2] + o * side)) for o in offsets])
        shut = value < 0.3
        shut[: int(narrowest / 0.25) + 1] = False
        width = np.where(shut.any(0), offsets[np.argmax(shut, 0)] - 0.25, widest)
        width = np.array([np.median(width[max(0, i - 2):i + 3]) for i in range(len(width))])
        width[:10] = width[10]
        edges.append(ways[:, :2] + width[:, None] * side)
    return edges

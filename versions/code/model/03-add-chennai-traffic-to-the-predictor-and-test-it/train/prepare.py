"""Turn pNEUMA drone tracks into training examples.

python prepare.py RECORDING.csv OUT.npz

Every example is centred on one vehicle at one moment. Positions are in metres
in a frame with x along the vehicle's direction of travel and y to its left.
"""
import sys
import numpy as np

STEP = 0.3        # must match STEP in src/predict.js
PAST = 5          # 5 past moves = 1.5 s
FUTURE = 15       # 4.5 s, STEPS in src/predict.js
EVERY = 2         # one example per vehicle every 0.6 s
NEIGHBOURS, RADIUS = 8, 30.0
CLASSES = {"Motorcycle": 0, "Car": 1, "Taxi": 1, "Bus": 2, "Medium Vehicle": 3, "Heavy Vehicle": 3}
LAT0, LON0 = 37.98, 23.735
M_LAT = 110996.0                                        # metres per degree at this latitude
M_LON = 111320.0 * np.cos(np.radians(LAT0))


TICK = 0.1                                              # spacing of the points the inputs are fitted to


def causal_weights(width=0.6):
    """Weights that read the 6 input positions off the last 1.5 s of points.

    Each is the value of a parabola fitted within `width` seconds, using nothing
    later than the present. model/learned.js does the same in the browser.
    """
    ago = np.arange(-15, 1) * TICK
    rows = []
    for t in (np.arange(PAST + 1) - PAST) * STEP:
        near = np.abs(ago - t) < width + 0.01
        A = np.stack([np.ones(near.sum()), ago[near] - t, (ago[near] - t) ** 2], 1)
        row = np.zeros(16)
        row[near] = np.linalg.pinv(A)[0]
        rows.append(row)
    return np.array(rows)


WEIGHTS = causal_weights()


def load(path):
    """Yield (id, class, first grid step, true positions, positions as seen at each step).

    True positions are smoothed over 0.36 s, because coordinates are rounded to
    1e-6 degrees (about 10 cm). The inputs come from the raw points up to that step.
    """
    with open(path) as f:
        next(f)
        for line in f:
            head = line.split(";", 4)
            if len(head) < 5:
                continue
            v = np.array([x for x in head[4].split(";") if x.strip()], float)
            v = v[: len(v) // 6 * 6].reshape(-1, 6)
            t = v[:, 5]
            if len(t) < 60:
                continue
            raw = np.stack([(v[:, 1] - LON0) * M_LON, (v[:, 0] - LAT0) * M_LAT], 1)
            pad = np.pad(raw, ((4, 4), (0, 0)), mode="reflect", reflect_type="odd")
            xy = np.stack([np.convolve(pad[:, i], np.ones(9) / 9, "valid") for i in (0, 1)], 1)
            a, b = int(np.ceil(t[0] / STEP - 1e-6)), int(np.floor(t[-1] / STEP + 1e-6))
            g = np.arange(a, b + 1) * STEP
            true = np.stack([np.interp(g, t, xy[:, i]) for i in (0, 1)], 1)
            fine = g[:, None] + np.arange(-15, 1) * TICK
            seen = np.stack([WEIGHTS @ np.interp(fine, t, raw[:, i])[..., None] for i in (0, 1)], -1)[:, :, 0]
            yield int(head[0]), CLASSES[head[1].strip()], a, true, seen


def main(src, out):
    tracks = list(load(src))
    at = {}
    for i, (_, _, a, p, _) in enumerate(tracks):
        for k in range(PAST, len(p)):                   # seen for 1.5 s
            at.setdefault(a + k, []).append(i)
    past, nb, mask, fut, cls, vid, when = [], [], [], [], [], [], []
    for i, (tid, c, a, p, seen) in enumerate(tracks):
        heading = None
        for k in range(PAST, len(p)):
            now = seen[k]
            move = now[-1] - now[-4]
            if np.hypot(*move) > 0.6:                   # keep the last heading while standing
                heading = np.arctan2(move[1], move[0])
            if k + FUTURE >= len(p) or heading is None or (a + k) % EVERY:
                continue
            co, si = np.cos(heading), np.sin(heading)
            R = np.array([[co, -si], [si, co]])         # v @ R is v in the local frame
            v0 = (now[-1] - now[-2]) / STEP
            rows = []
            for j in at[a + k]:
                if j == i:
                    continue
                q = tracks[j][4][a + k - tracks[j][2]]
                d = q[-1] - now[-1]
                r = np.hypot(*d)
                if r > RADIUS:
                    continue
                rows.append((r, *(d @ R), *(((q[-1] - q[-2]) / STEP - v0) @ R), tracks[j][1]))
            rows = sorted(rows)[:NEIGHBOURS]
            n = np.zeros((NEIGHBOURS, 5), np.float32)
            if rows:
                n[: len(rows)] = np.array(rows)[:, 1:]
            past.append(np.diff(now, axis=0) @ R)
            fut.append((p[k + 1 : k + 1 + FUTURE] - now[-1]) @ R)
            nb.append(n); mask.append(np.arange(NEIGHBOURS) < len(rows))
            cls.append(c); vid.append(tid); when.append((a + k) * STEP)
    np.savez(out, past=np.array(past, np.float32), nb=np.array(nb), mask=np.array(mask), fut=np.array(fut, np.float32),
             cls=np.array(cls, np.int8), vid=np.array(vid), t=np.array(when, np.float32))
    print(out, len(past), "examples", len(set(vid)), "vehicles", "classes", np.bincount(cls))


if __name__ == "__main__":
    main(*sys.argv[1:])

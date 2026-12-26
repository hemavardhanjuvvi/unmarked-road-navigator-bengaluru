"""Turn the recordings from Surat and Chennai, India, into training examples.

python prepare_india.py surat Trajectorydatadumasroad.xlsx OUT.npz
python prepare_india.py chennai ChennaiTrajectoryData2.45-3.00PM.xlsx OUT.npz

Same examples as prepare.py. Positions come every 0.5 s, already smoothed by the
authors. "Now" is always one of those moments, so the inputs use nothing later.
"""
import sys

import numpy as np
import pandas as pd

from prepare import FUTURE, NEIGHBOURS, PAST, RADIUS, STEP

TICK = 0.5
# Columns for id, time, type, distance along and across the road; type numbers as the
# network's classes (0 bike, 1 car, 2 bus, 3 truck or light goods vehicle, 4 auto); and
# the change of speed, in m/s2, beyond which a track is taken to have jumped.
#
# Surat: joined from four cameras, about 15% of joins are wrong by the authors' account.
# Chennai: one camera, so no joins, but the positions jitter more. The types are read off
# the vehicle sizes in the file. Its speed columns are about half the speed at which the
# positions move, and only the positions keep vehicles from overlapping, so speed is
# always worked out from the positions.
PLACES = {
    "surat": ([0, 1, 2, 3, 4], {1: 4, 2: 0, 3: 2, 4: 1, 5: 3, 6: 3}, 9),
    "chennai": ([0, 2, 1, 5, 8], {1: 0, 2: 1, 3: 2, 4: 3, 5: 3, 6: 4}, 25),
}


def load(place, path):
    columns, classes, most = PLACES[place]
    d = pd.read_excel(path, header=None)[columns].apply(pd.to_numeric, errors="coerce").dropna()
    d.columns = ["id", "t", "kind", "x", "y"]
    pieces = []
    for vid, g in d.groupby("id"):
        g = g.sort_values("t")
        t, p = g["t"].to_numpy(), g[["x", "y"]].to_numpy()
        # Cut a track wherever it moves in a way no vehicle can.
        v = np.diff(p, axis=0) / TICK
        jump = np.zeros(len(t), bool)
        jump[1:] = (np.abs(np.diff(t) - TICK) > 1e-6) | (np.abs(v[:, 1]) > 4) | (v[:, 0] < -1) | (v[:, 0] > 32)
        jump[2:] |= np.abs(np.diff(v[:, 0])) / TICK > most
        for piece in np.split(np.arange(len(t)), np.where(jump)[0]):
            if len(piece) >= 5:
                pieces.append((int(vid), classes[int(g["kind"].iloc[0])], int(round(t[piece[0]] / TICK)), p[piece]))
    return pieces, len(d)


def main(place, src, out):
    tracks, rows_read = load(place, src)
    at = {}
    for i, (_, _, a, p) in enumerate(tracks):
        for k in range(3, len(p)):                      # seen for 1.5 s
            at.setdefault(a + k, []).append(i)
    ago = (np.arange(PAST + 1) - PAST) * STEP
    ahead = np.arange(1, FUTURE + 1) * STEP

    def read(p, k, when):
        t = (np.arange(len(p)) - k) * TICK
        return np.stack([np.interp(when, t, p[:, i]) for i in (0, 1)], 1)

    past, nb, mask, fut, cls, vid, when = [], [], [], [], [], [], []
    for i, (tid, c, a, p) in enumerate(tracks):
        heading = None
        for k in range(3, len(p)):
            now = read(p, k, ago)
            move = now[-1] - now[-4]
            if np.hypot(*move) > 0.6:
                heading = np.arctan2(move[1], move[0])
            if k + 9 >= len(p) or heading is None:      # 9 ticks = 4.5 s
                continue
            co, si = np.cos(heading), np.sin(heading)
            R = np.array([[co, -si], [si, co]])
            v0 = (now[-1] - now[-2]) / STEP
            rows = []
            for j in at[a + k]:
                if j == i:
                    continue
                q = read(tracks[j][3], a + k - tracks[j][2], ago[-2:])
                d = q[1] - now[-1]
                r = np.hypot(*d)
                if r <= RADIUS:
                    rows.append((r, *(d @ R), *(((q[1] - q[0]) / STEP - v0) @ R), tracks[j][1]))
            rows = sorted(rows)[:NEIGHBOURS]
            n = np.zeros((NEIGHBOURS, 5), np.float32)
            if rows:
                n[: len(rows)] = np.array(rows)[:, 1:]
            past.append(np.diff(now, axis=0) @ R)
            fut.append((read(p, k, ahead) - now[-1]) @ R)
            nb.append(n); mask.append(np.arange(NEIGHBOURS) < len(rows))
            cls.append(c); vid.append(tid); when.append((a + k) * TICK)
    np.savez(out, past=np.array(past, np.float32), nb=np.array(nb), mask=np.array(mask), fut=np.array(fut, np.float32),
             cls=np.array(cls, np.int8), vid=np.array(vid), t=np.array(when, np.float32))
    print(out, rows_read, "rows", len(tracks), "pieces", len(past), "examples", len(set(vid)), "vehicles", "classes", np.bincount(cls))


if __name__ == "__main__":
    main(*sys.argv[1:])

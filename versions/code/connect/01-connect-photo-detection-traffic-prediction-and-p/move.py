"""Step 2. Measure how the camera sits in the car, and how the car turned and nodded in each clip.

    python move.py [clip ...]        writes data/mount_<recording>.json and data/<clip>/motion.json
"""
import csv
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from fetch import DATA, RATE
from geometry import POCO_X3 as LENS, Slide, corners, find_height, find_travel, follow, turn

HERE = Path(__file__).parent
CLOCK = 2.75        # seconds the video starts after the time in its file name (turns seen and felt line up best)
CHAIN = 8           # road points are also followed over 0.8 s, to check distances


def gps(recording, start, count):
    """Speed in m/s from the phone's log at each picture. The file name is the recording's start time."""
    rows = list(csv.DictReader(open(DATA / f"{recording}.csv")))
    t = np.array([int(r["Timestamp"]) for r in rows]) / 1000 - int(recording) / 1000 - CLOCK
    return np.interp(start + np.arange(count) / RATE, t, [float(r["speed"] or 0) for r in rows])


def grey(path):
    return cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)


def dashboard(paths):
    """The row where our own dashboard begins: it stays dark while the road above it is bright."""
    mean = np.mean([grey(p) for p in paths[::12]], axis=0)
    rows = np.median(mean[:, 200:1080], axis=1)
    dark = np.flatnonzero(rows[600:] < 0.65 * np.median(rows[570:630]))
    return int(600 + dark[0]) if len(dark) else 720


def slid(p, q, speed):
    """Marks on the windscreen do not move while the car does. They are not part of the street."""
    return np.linalg.norm(p - q, axis=1) > (0.3 if speed > 2.5 else -1)


def open_road(path):
    """Mask of drivable ground in a calibration picture, kept on disk."""
    kept = path.with_suffix(".png")
    if not kept.exists():
        global ground_model
        if ground_model is None:
            sys.path.insert(0, str(HERE.parent / "vision"))
            from models import Ground
            ground_model = Ground()
        Image.fromarray(np.isin(ground_model(Image.open(path)), (1, 2))).save(kept)
    return np.asarray(Image.open(kept))


def measure_mount(recording, start):
    target = DATA / f"mount_{recording}.json"
    if target.exists():
        m = json.loads(target.read_text())
        return np.array(m["travel"]), np.array(m["plane"]), m["floor"]
    paths = sorted((DATA / f"mount_{recording}").glob("*.jpg"))
    speed = gps(recording, start, len(paths))
    floor = dashboard(paths)
    above = np.full((720, 1280), 255, np.uint8)
    above[floor - 8:] = 0
    # Steady driving only, because the phone's GPS speed lags behind when it changes.
    steady = [i for i in range(16, len(paths) - 15) if speed[i] > 3 and np.ptp(speed[i - 15:i + 15]) < 1.2]
    steady = steady[::max(1, len(steady) // 40)]
    pairs, metres = [], []
    for i in steady:
        before, now = grey(paths[i - 1]), grey(paths[i])
        p = corners(before, above, 700)
        q, ok = follow(before, now, p)
        ok &= slid(p, q, speed[i])
        pairs.append([LENS.rays(p[ok]), LENS.rays(q[ok])])
        metres.append(speed[i] / RATE)
    travel = find_travel(pairs, metres)
    slide, steps = Slide(LENS, travel, floor), []
    still = np.median([slide.texture(grey(p)) for p in paths[::8]], axis=0)      # reflections and dirt on the windscreen
    for i, pair in zip(steady, pairs):
        clear = open_road(paths[i - 1])
        steps.append((slide.texture(grey(paths[i - 1])) - still, slide.texture(grey(paths[i])) - still, slide.usable(clear), turn(*pair, travel)))
    plane, how = find_height(slide, steps, metres)
    target.write_text(json.dumps({"travel": travel.tolist(), "plane": plane.tolist(), "floor": floor, "steps": len(steps), **how}))
    return travel, plane, floor


def motion(name, clip):
    folder = DATA / name
    travel, plane, floor = measure_mount(clip["recording"], clip["calibrate_from"])
    looks = json.loads((folder / "seen.json").read_text())["frames"]
    paths = sorted(folder.glob("*.jpg"))
    speed = gps(clip["recording"], clip["start"], len(paths))
    turns, chains, alive, before = [], [], [], None
    for i, path in enumerate(paths):
        now, w = grey(path), None
        if before is not None:
            p = corners(before, allowed, 700)
            q, ok = follow(before, now, p)
            ok &= slid(p, q, speed[i])
            w = turn(LENS.rays(p[ok]), LENS.rays(q[ok]), travel) if ok.any() else None
            going, alive = alive, []
            for c in going:
                nxt, ok = follow(before, now, c["at"])
                c["at"], c["from"] = nxt[ok], c["from"][ok]
                if i - c["start"] == CHAIN:
                    chains.append({"start": c["start"], "from": np.round(c["from"], 1).tolist(), "to": np.round(c["at"], 1).tolist()})
                elif len(c["at"]):
                    alive.append(c)
        turns.append([0, 0, 0] if w is None else [round(float(v), 6) for v in w])
        if "users" in looks[i]:
            allowed = np.full(now.shape, 255, np.uint8)
            allowed[floor - 8:] = 0
            for u in looks[i]["users"]:
                x0, y0, x1, y1 = u["box"]
                allowed[int(y0 * 720):int(y1 * 720) + 8, max(0, int(x0 * 1280) - 8):int(x1 * 1280) + 8] = 0
        if i % CHAIN == 0:
            ground = cv2.resize(cv2.imread(str(folder / "ground" / f"{path.stem}.png"), cv2.IMREAD_GRAYSCALE), (1280, 720), interpolation=cv2.INTER_NEAREST)
            p = corners(now, allowed * np.isin(ground, (1, 2)), 150)
            alive.append({"start": i, "from": p, "at": p})
        before = now
    (folder / "motion.json").write_text(json.dumps({"travel": travel.tolist(), "plane": plane.tolist(), "floor": floor,
                                                    "speed": np.round(speed, 3).tolist(), "turns": turns, "chains": chains}))
    print(f"{name}: camera {1 / np.linalg.norm(plane):.2f} m above the road", flush=True)


ground_model = None

if __name__ == "__main__":
    clips = json.loads((HERE / "clips.json").read_text())["clips"]
    for name in sys.argv[1:] or clips:
        motion(name, clips[name])

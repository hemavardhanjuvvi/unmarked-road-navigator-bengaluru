"""Step 5. Draw what the system saw, what it expects and the path it would take, beside a map in metres.

    python draw.py [clip ...] [--mode foresight|learned|reactive]     writes data/<clip>/<clip>.mp4
"""
import argparse
import json
import subprocess
from pathlib import Path

import cv2
import numpy as np

from fetch import DATA
from geometry import POCO_X3 as LENS, Road
from track import to_car

HERE = Path(__file__).parent
COLOUR = {"auto": (0, 225, 255), "bike": (255, 200, 0), "pedestrian": (90, 90, 255), "cow": (255, 255, 255)}
PATH, OTHER, EDGE = (120, 255, 60), (200, 160, 255), (0, 170, 255)
WORDS = {"auto": "auto", "bike": "two-wheeler", "pedestrian": "person", "cow": "animal", "cycle": "cycle", "hidden": "parked vehicle"}
ACTION = {"wait": "WAIT", "brake": "BRAKE", "slow": "SLOW DOWN", "left": "MOVE LEFT", "right": "MOVE RIGHT", "go": "GO"}
MAY = {"hold": "hold its line", "inward": "drift inwards", "outward": "pull to its edge", "brake": "stop suddenly", "turn": "take the same turn", "cross": "cross",
       "along": "stay at the edge", "left": "wander left", "right": "wander right", "stay": "stay put", "still": "stay put",
       "steps": "hide someone", "nobody": "hide nobody"}


def ribbon(image, road, spots, half, colour, strength):
    """A strip of the given half width painted on the road."""
    spots = np.asarray(spots, float)
    if len(spots) < 2:
        return
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(spots, axis=0).T))]
    keep = np.r_[True, np.diff(s) > 1e-3]
    s, spots = s[keep], spots[keep]
    if s[-1] < 0.8:
        return
    at = np.arange(0, s[-1], 0.4)
    way = np.c_[np.interp(at, s, spots[:, 0]), np.interp(at, s, spots[:, 1])]
    way = way[way[:, 0] > 3.2]
    if len(way) < 2:
        return
    ahead = np.gradient(way, axis=0)
    across = np.c_[-ahead[:, 1], ahead[:, 0]] / np.maximum(np.hypot(*ahead.T), 1e-6)[:, None] * half
    shape = np.r_[road.show(way + across), road.show(way - across)[::-1]]
    shape = shape[np.isfinite(shape).all(1)]
    if len(shape) > 3:
        layer = image.copy()
        cv2.fillPoly(layer, [np.int32(shape)], colour, cv2.LINE_AA)
        cv2.addWeighted(layer, strength, image, 1 - strength, 0, image)


def text(image, words, at, size=0.6, colour=(255, 255, 255)):
    cv2.putText(image, words, at, cv2.FONT_HERSHEY_SIMPLEX, size, (0, 0, 0), 4, cv2.LINE_AA)
    cv2.putText(image, words, at, cv2.FONT_HERSHEY_SIMPLEX, size, colour, 1, cv2.LINE_AA)


def draw(name, mode, frame, plan, travel, plane):
    image = cv2.imread(str(DATA / name / f"{round(frame['t'] * 10) + 1:04d}.jpg"))
    road = Road(LENS, travel, plane, frame["nod"])
    e = frame["ego"]
    pose = (e["x"], e["y"], e["heading"])
    local = lambda pts: to_car(pts, pose)
    for side in ("left", "right"):
        edge = local(frame[side])
        edge = edge[(edge[:, 0] > 3) & (edge[:, 0] <= frame["seen"] + 0.1)]
        ribbon(image, road, edge, 0.07, EDGE, 0.8)
    for other in plan["others"]:
        ribbon(image, road, local(other), 0.12, OTHER, 0.6)
    start = [[0, 0]]
    ribbon(image, road, np.r_[start, local([p[:2] for p in plan["path"]])], 0.8, PATH, 0.4)
    for g in plan["guesses"]:
        for o in g["options"][:3]:
            way = local(o["path"])
            if way[0, 0] > 2 and o["p"] > 0.05:
                pts = road.show(way)
                pts = pts[np.isfinite(pts).all(1)]
                if len(pts) > 1:
                    cv2.polylines(image, [np.int32(pts)], False, (255, 255, 255), 2 if o is g["options"][0] else 1, cv2.LINE_AA)
    for t in frame["tracks"]:
        if t["box"]:
            colour = COLOUR.get(t["kind"], (255, 150, 90))
            x0, y0, x1, y1 = np.int32(np.array(t["box"]) * [1280, 720, 1280, 720])
            cv2.rectangle(image, (x0, y0), (x1, y1), colour, 2)
            ahead = local([[t["x"], t["y"]]])[0, 0] - t["L"] / 2
            text(image, f"{WORDS.get(t['kind'], t['kind'])} {ahead:.0f} m", (x0, max(14, y0 - 5)), 0.45, colour)
    r = plan["reason"]
    line = f"{ACTION[r['action']]}"
    if r["cause"] and r["cause"]["kind"] == "end":
        line += ": the road ends or turns off ahead"
    elif r["cause"]:
        line += f": {WORDS.get(r['cause']['kind'], r['cause']['kind'])} may {MAY.get(r['cause']['guess'], r['cause']['guess'])}"
    cv2.rectangle(image, (0, 0), (1280, 44), (30, 25, 20), -1)
    text(image, line, (14, 31), 0.85)
    if frame["turn"]:
        near = max(0, frame["turn"]["in_m"])
        text(image, f"Route: turn {frame['turn']['side']}" + (f" in {near} m" if near > 3 else " now"), (640, 31), 0.75, (120, 255, 255))
    text(image, f"{e['v'] * 3.6:.0f} km/h in the video", (1000, 30), 0.6)

    chart = np.full((720, 400, 3), (38, 32, 28), np.uint8)
    at = lambda pts: np.int32(np.c_[200 - np.asarray(pts)[:, 1] * 16, 640 - np.asarray(pts)[:, 0] * 14])
    for m in range(0, 41, 10):
        cv2.line(chart, (0, 640 - m * 14), (400, 640 - m * 14), (62, 54, 48), 1)
        text(chart, f"{m} m", (4, 636 - m * 14), 0.4, (170, 170, 170))
    for side in ("left", "right"):
        edge = local(frame[side])
        near = edge[:, 0] <= frame["seen"] + 0.1
        cv2.polylines(chart, [at(edge)], False, (80, 95, 105), 1, cv2.LINE_AA)
        if near.sum() > 1:
            cv2.polylines(chart, [at(edge[near])], False, EDGE, 2, cv2.LINE_AA)
    for other in plan["others"]:
        cv2.polylines(chart, [at(local(other))], False, OTHER, 1, cv2.LINE_AA)
    cv2.polylines(chart, [at(np.r_[start, local([p[:2] for p in plan["path"]])])], False, PATH, 4, cv2.LINE_AA)
    for g in plan["guesses"]:
        for k, o in enumerate(g["options"][:3]):
            if o["p"] > 0.05:
                cv2.polylines(chart, [at(local(o["path"]))], False, (255, 255, 255) if k == 0 else (140, 140, 140), 1, cv2.LINE_AA)
    for t in frame["tracks"]:
        c, s = np.cos(t["heading"]), np.sin(t["heading"])
        l, w = t["L"] / 2, t["W"] / 2
        box = [[t["x"] + a * c - b * s, t["y"] + a * s + b * c] for a, b in ((l, w), (l, -w), (-l, -w), (-l, w))]
        cv2.fillPoly(chart, [at(local(box))], COLOUR.get(t["kind"], (255, 150, 90)), cv2.LINE_AA)
    cv2.rectangle(chart, (186, 640), (214, 696), PATH, 2)
    text(chart, "flat map, metres", (250, 708), 0.4)
    return np.hstack([image, chart])


def film(name, mode):
    scene = json.loads((DATA / name / "scene.json").read_text())
    plans = json.loads((DATA / name / "plan.json").read_text())[mode]
    travel, plane = np.array(scene["travel"]), np.array(scene["plane"])
    target = DATA / name / f"{name}.mp4"
    pipe = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1680x720", "-r", "5",
                             "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "25", "-r", "15", "-movflags", "+faststart", str(target)], stdin=subprocess.PIPE)
    for frame, plan in zip(scene["frames"], plans):
        pipe.stdin.write(draw(name, mode, frame, plan, travel, plane)[:, :, ::-1].tobytes())
    pipe.stdin.close()
    pipe.wait()
    return target


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("names", nargs="*")
    parser.add_argument("--mode", default="foresight")
    args = parser.parse_args()
    for name in args.names or json.loads((HERE / "clips.json").read_text())["clips"]:
        print(film(name, args.mode))

"""Step 6. Check the results against what can be known without hand labels.

    python measure.py setup|test|fresh|fresh2|fresh3|fresh4|fresh5 [ending for the name of the results file]

distance    position of road points on the flat map against triangulation from the car's own motion (GPS scale)
prediction  where each followed road user was expected to be against where it was later seen
turning     where a plan with a turn instruction ends, against the way the person driving went
path        planned path against what the person driving did, and against where others really went
"""
import json
import sys
from pathlib import Path

import numpy as np

from fetch import DATA, RATE
from geometry import POCO_X3 as LENS, Road
from track import nodding, to_car

HERE = Path(__file__).parent
AHEAD = {1.5: 5, 3.0: 10}               # seconds: steps of 0.3 s in a path


def motion(name):
    data = json.loads((DATA / name / "motion.json").read_text())
    travel, plane, gps, nod = np.array(data["travel"]), np.array(data["plane"]), np.array(data["speed"]), nodding(data["turns"])
    rows = []
    for chain in data["chains"]:
        if not chain["from"]:
            continue
        i = chain["start"]
        window = slice(i + 1, i + 9)
        dist = gps[window].sum() / RATE
        turns = np.array(data["turns"][window])
        if dist < 2.5 or np.abs(turns[:, 1].sum()) > 0.12:
            continue
        # Join the eight small movements into one: X_end = R X_start - offset.
        R, offset = np.eye(3), np.zeros(3)
        for w, v in zip(turns, gps[window]):
            step = np.eye(3) + np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]])
            R, offset = step @ R, step @ offset + travel * v / RATE
        r1, r2 = LENS.rays(chain["from"]), LENS.rays(chain["to"])
        p = r1 @ R.T
        c = np.cross(r2, offset)
        inverse = np.einsum("ij,ij->i", np.cross(r2, p), c) / np.maximum(np.einsum("ij,ij->i", c, c), 1e-9)
        off = np.abs(np.einsum("ij,ij->i", r2, np.cross(p, offset))) / np.maximum(np.linalg.norm(np.cross(p, offset), axis=1), 1e-9)
        road = Road(LENS, travel, plane, nod[i])
        k = r1 @ road.plane
        good = (off < 0.002) & (k > 1 / 45) & (inverse > 1 / 60)
        rows += np.c_[(1 / inverse)[good], (1 / k)[good]].tolist()
    return {"gps_m": gps.sum() / RATE, "points": np.array(rows).reshape(-1, 2)}


def later(frames, i, seconds):
    j = i + round(seconds * 5)
    return frames[j] if j < len(frames) else None


def predictions(frames, plans):
    rows = []
    for i, f in enumerate(frames):
        now = {t["id"]: t for t in f["tracks"] if t["fresh"]}
        for seconds, k in AHEAD.items():
            g = later(frames, i, seconds)
            if g is None:
                continue
            then = {t["id"]: t for t in g["tracks"] if t["fresh"]}
            by = {m: {q["id"]: q["options"] for q in plans[m][i]["guesses"]} for m in ("foresight", "learned")}
            for id_, t in now.items():
                if id_ not in then or t["kind"] == "cart":
                    continue
                where = np.array([then[id_]["x"], then[id_]["y"]])
                miss = lambda p: float(np.hypot(*(np.array(p) - where)))
                here = np.array([t["x"], t["y"]])
                row = {"s": seconds, "kind": t["kind"], "moving": np.hypot(t["vx"], t["vy"]) > 1.5, "still": miss(here),
                       "constant": miss(here + np.array([t["vx"], t["vy"]]) * seconds)}
                for m in by:
                    row[m] = miss(by[m][id_][0]["path"][k])
                    row[m + "_best"] = min(miss(o["path"][k]) for o in by[m][id_])
                row["trained_used"] = t["kind"] in ("auto", "bike", "car", "bus", "truck") and len(by["learned"][id_]) == 5
                rows.append(row)
    return rows


def paths(frames, plans):
    rows = []
    for i, f in enumerate(frames):
        g = later(frames, i, 3.0)
        if g is None:
            continue
        pose = (f["ego"]["x"], f["ego"]["y"], f["ego"]["heading"])
        real = to_car([[g["ego"]["x"], g["ego"]["y"]]], pose)[0]
        for m, plan in ((m, p[i]) for m, p in plans.items()):
            mine = to_car([plan["path"][9][:2]], pose)[0]
            track = np.array([to_car([p[:2]], pose)[0] for p in plan["path"][:10]])
            side = np.interp(min(real[0], track[-1, 0]), np.r_[0, track[:, 0]], np.r_[0, track[:, 1]]) - real[1]
            touch = False
            for k in range(1, 10):
                h = later(frames, i, 0.3 * k)
                if abs(0.3 * k * 5 - round(0.3 * k * 5)) > 0.01 and k % 2:
                    continue
                x, y = plan["path"][k - 1][:2]
                back = plan["path"][k - 2][:2] if k > 1 else [f["ego"]["x"], f["ego"]["y"]]
                head = np.arctan2(y - back[1], x - back[0]) if np.hypot(x - back[0], y - back[1]) > 0.1 else f["ego"]["heading"]
                for t in h["tracks"]:
                    if t["fresh"]:
                        q = to_car([[t["x"], t["y"]]], (x, y, head))[0]
                        touch |= abs(q[0]) < (t["L"] + 4) / 2 - 0.3 and abs(q[1]) < (t["W"] + 1.75) / 2 - 0.2
            rows.append({"mode": m, "side": abs(side), "ahead": mine[0] - real[0], "touch": touch, "end": f["end"] is not None and 4 < f["end"] < 25,
                         "past": f["end"] is not None and to_car([plan["path"][-1][:2]], pose)[0, 0] > f["end"], "action": plan["reason"]["action"]})
    return rows


def edges_crossed(frames):
    """Share of moments when the person's own way over the next 3 s ran outside, or within 0.6 m of, the road edges
    believed at the time. The car was on the road, so the edges were wrong."""
    wrong = []
    for i, f in enumerate(frames[:-15]):
        pose = (f["ego"]["x"], f["ego"]["y"], f["ego"]["heading"])
        left, right = to_car(f["left"], pose), to_car(f["right"], pose)
        way = np.array([to_car([[g["ego"]["x"], g["ego"]["y"]]], pose)[0] for g in frames[i:i + 16:3]])
        way = way[way[:, 0] <= max(f["seen"], 1)]
        wrong.append(any(y > np.interp(x, left[:, 0], left[:, 1]) - 0.6 or y < np.interp(x, right[:, 0], right[:, 1]) + 0.6 for x, y in way))
    return float(np.mean(wrong))


def turning(frames, plans):
    """At each moment with a turn instruction when the person really turns (over 20 degrees within 4 s): how far the
    end of the plan is from the way the person then drove, and how differently it points there."""
    way = np.array([[f["ego"]["x"], f["ego"]["y"]] for f in frames])
    rows = []
    for i, f in enumerate(frames[:-20]):
        if not f.get("turn") or abs(frames[i + 20]["ego"]["heading"] - f["ego"]["heading"]) < 0.35:
            continue
        plan = plans["foresight"][i]
        path = np.r_[way[i:i + 1], [p[:2] for p in plan["path"]]]
        along = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
        row = {"stops": along[-1] < 4, "brake": plan["accel"] <= -4, "miss": np.nan, "angle": np.nan}
        rows.append(row)
        if row["stops"]:                                         # too short to say where it is going
            continue
        rest = way[i:]
        a, step = rest[:-1], np.diff(rest, axis=0)
        moved = (step ** 2).sum(1) > 1e-9
        a, step = a[moved], step[moved]
        reach = min(along[-1], np.hypot(*step.T).sum())
        end, before = (np.array([np.interp(s, along, path[:, k]) for k in (0, 1)]) for s in (reach, reach - 1.5))
        share = np.clip(((end - a) * step).sum(1) / (step ** 2).sum(1), 0, 1)
        gap = np.hypot(*(a + share[:, None] * step - end).T)
        k = int(np.argmin(gap))
        turn = np.arctan2(step[k, 1], step[k, 0]) - np.arctan2(*(end - before)[::-1])
        row["miss"], row["angle"] = float(gap[k]), float(np.degrees(abs((turn + np.pi) % (2 * np.pi) - np.pi)))
    return rows


def median_ci(values, clips, rng):
    """Middle value, and a 95% range from resampling whole clips."""
    names = sorted(set(clips))
    values, clips = np.array(values), np.array(clips)
    draws = [np.median(np.concatenate([values[clips == c] for c in rng.choice(names, len(names))])) for _ in range(400)]
    return [round(float(v), 2) for v in (np.median(values), *np.percentile(draws, [2.5, 97.5]))]


def main(role):
    clips = {k: v for k, v in json.loads((HERE / "clips.json").read_text())["clips"].items() if v["role"] == role}
    clips = [c for c in clips if (DATA / c / "plan.json").exists()]
    out, points, guess, route, turns = {"clips": {}}, [], [], [], []
    for name in clips:
        frames = json.loads((DATA / name / "scene.json").read_text())["frames"]
        plans = json.loads((DATA / name / "plan.json").read_text())
        m, p, r = motion(name), predictions(frames, plans), paths(frames, plans)
        near = m["points"][m["points"][:, 0] < 20]
        out["clips"][name] = {
            "gps_metres": round(float(m["gps_m"]), 1),
            "road_point_error_under_20m": round(float(np.median(np.abs(near[:, 1] / near[:, 0] - 1))), 3) if len(near) > 20 else None,
            "road_seen_m": float(np.median([f["seen"] for f in frames])), "edges_crossed": round(edges_crossed(frames), 3), "road_users": round(float(np.mean([len(f["tracks"]) for f in frames])), 1),
            "touch_share": {k: round(float(np.mean([q["touch"] for q in r if q["mode"] == k])), 3) for k in plans},
            "side_gap_m": round(float(np.median([q["side"] for q in r if q["mode"] == "foresight"])), 2),
            "trained_miss_3s_moving": round(float(np.median([q["learned"] for q in p if q["s"] == 3 and q["moving"]] or [np.nan])), 2)}
        turns += [{**q, "clip": name} for q in turning(frames, plans)]
        points.append(m["points"])
        guess += [{**q, "clip": name} for q in p]
        route += [{**q, "clip": name} for q in r]
    points, rng = np.concatenate(points), np.random.default_rng(0)
    out["distance"] = {}
    for lo, hi in ((4, 8), (8, 12), (12, 20), (20, 30)):
        q = points[(points[:, 0] >= lo) & (points[:, 0] < hi)]
        e = q[:, 1] / q[:, 0] - 1
        if len(e) > 20:
            out["distance"][f"{lo}-{hi} m"] = {"points": len(e), "bias": round(float(np.median(e)), 3), "typical_error": round(float(np.median(np.abs(e))), 3), "worst_tenth": round(float(np.percentile(np.abs(e), 90)), 3)}
    out["prediction"] = {}
    for s in AHEAD:
        for label, test in (("moving vehicles", lambda q: q["moving"] and q["trained_used"]), ("people", lambda q: q["kind"] == "pedestrian")):
            q = [x for x in guess if x["s"] == s and test(x)]
            if len(q) > 20:
                out["prediction"][f"{label}, {s} s"] = {"cases": len(q), **{m: median_ci([x[m] for x in q], [x["clip"] for x in q], rng)
                    for m in ("still", "constant", "foresight", "learned", "foresight_best", "learned_best")}}
    out["path"] = {}
    for mode in ("foresight", "learned", "reactive"):
        q = [x for x in route if x["mode"] == mode]
        out["path"][mode] = {"moments": len(q), "touch_share": round(float(np.mean([x["touch"] for x in q])), 3),
                             "road_ends_moments": sum(x["end"] for x in q),
                             "drives_past_road_end": round(float(np.mean([x["past"] for x in q if x["end"]] or [np.nan])), 3),
                             "side_gap_to_driver_m": median_ci([x["side"] for x in q], [x["clip"] for x in q], rng),
                             "ahead_of_driver_after_3s_m": median_ci([x["ahead"] for x in q], [x["clip"] for x in q], rng),
                             "actions": {a: round(float(np.mean([x["action"] == a for x in q])), 2) for a in ("go", "left", "right", "slow", "brake", "wait")}}
    q = [x for x in turns if not x["stops"]]
    if q:
        out["turning"] = {"moments": len(turns), "clips": len({x["clip"] for x in turns}), "plan_under_4_m": round(1 - len(q) / len(turns), 3),
                          "brakes_hard": round(float(np.mean([x["brake"] for x in turns])), 3),
                          "end_of_plan_to_persons_way_m": median_ci([x["miss"] for x in q], [x["clip"] for x in q], rng),
                          "angle_deg": median_ci([x["angle"] for x in q], [x["clip"] for x in q], rng),
                          "within_1.5_m_and_25_deg": round(sum(x["miss"] < 1.5 and x["angle"] < 25 for x in q) / len(turns), 3)}
    return out


if __name__ == "__main__":
    role = sys.argv[1]
    result = main(role)
    if role != "setup":
        (HERE / f"results_{role}{'_' + sys.argv[2] if len(sys.argv) > 2 else ''}.json").write_text(json.dumps(result, indent=1) + "\n")
    print(json.dumps(result).replace('"clips": {', '\n"clips": {').replace('}, "t', '},\n "t').replace('"distance"', '\n"distance"').replace('"prediction"', '\n"prediction"').replace('"path"', '\n"path"'))

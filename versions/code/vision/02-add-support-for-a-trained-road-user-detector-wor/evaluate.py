"""Score the photo demo on photos it was not adjusted on.

    python evaluate.py predict   # download photos, run the models and the baselines (about 6 minutes on 4 cores)
    python evaluate.py score     # compare the stored predictions with the labels
    python evaluate.py predict --users checkpoint.pth   # add the detector trained on IDD ("trained"), keep the rest

Labels are in eval/test_photos.json. Ground points and auto-rickshaw boxes were labelled for this
project by an AI assistant, by eye, before any model was run on these photos. All other boxes are Open Images V7.
"""
import argparse
import json
import urllib.request
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image

from models import PAVED, PAVEMENT, UNPAVED, WEIGHTS, Ground, RoadUsers, iou, suppress
from detect import load

HERE = Path(__file__).parent / "eval"
PHOTOS = Path(__file__).parent / "photos"
YOLOX = "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx"
COCO = {0: "person", 1: "two-wheeler", 2: "car", 3: "two-wheeler", 5: "bus", 7: "truck", 19: "cattle"}
KINDS = ["person", "two-wheeler", "car", "bus", "truck", "cattle"]


def photo(entry):
    PHOTOS.mkdir(exist_ok=True)
    path = PHOTOS / f"{entry['id']}.jpg"
    if not path.exists():
        urllib.request.urlretrieve(f"https://open-images-dataset.s3.amazonaws.com/{entry['split']}/{entry['id']}.jpg", path)
    return path


class Yolox:
    """Baseline: a normal detector with the 80 COCO classes, which have no auto-rickshaw."""

    def __init__(self):
        import onnxruntime
        path = WEIGHTS / "yolox_s.onnx"
        if not path.exists():
            urllib.request.urlretrieve(YOLOX, path)
        self.net = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])
        grids, strides = [], []
        for s in (8, 16, 32):
            n = 640 // s
            y, x = np.mgrid[:n, :n]
            grids.append(np.stack([x, y], -1).reshape(-1, 2))
            strides.append(np.full((n * n, 1), s))
        self.grid, self.stride = np.concatenate(grids), np.concatenate(strides)

    def __call__(self, image, threshold=0.30):
        r = 640 / max(image.size)
        w, h = (round(v * r) for v in image.size)
        canvas = np.full((640, 640, 3), 114, np.uint8)
        canvas[:h, :w] = np.asarray(image.resize((w, h), Image.BILINEAR))[:, :, ::-1]
        out = self.net.run(None, {self.net.get_inputs()[0].name: canvas.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
        centre, size = (out[:, :2] + self.grid) * self.stride, np.exp(out[:, 2:4]) * self.stride
        scores = out[:, 4:5] * out[:, 5:]
        found = []
        for i in np.nonzero(scores.max(1) > threshold)[0]:
            c = int(scores[i].argmax())
            if c in COCO:
                (cx, cy), (bw, bh) = centre[i], size[i]
                box = [(cx - bw / 2) / w, (cy - bh / 2) / h, (cx + bw / 2) / w, (cy + bh / 2) / h]
                found.append({"kind": COCO[c], "score": round(float(scores[i, c]), 3), "box": [float(np.clip(v, 0, 1)) for v in box]})
        return suppress(sorted(found, key=lambda f: -f["score"]), 0.45)


def predict(weights=None):
    """Run every model on every photo. With weights, add the trained detector and reuse the saved predictions."""
    entries = json.loads((HERE / "test_photos.json").read_text(encoding="utf-8"))
    path, result = HERE / "predictions.json", {}
    if weights and path.exists():
        result = json.loads(path.read_text())
    needed = lambda e: {"ours", "yolox"} | ({"ade20k", "cityscapes"} if "points" in e else set())
    missing = [e for e in entries if not needed(e) <= result.get(e["id"], {}).keys()]
    if missing:
        predict_pretrained(missing, result)
    if weights:
        from models import TrainedUsers
        users = TrainedUsers(weights)
        for n, e in enumerate(entries):
            result[e["id"]]["trained"] = users(load(photo(e)))
            print(f"trained {n + 1}/{len(entries)}", flush=True)
    path.write_text(json.dumps(result))


def predict_pretrained(entries, result):
    WEIGHTS.mkdir(parents=True, exist_ok=True)
    ade, city, users, yolox = Ground("ade20k"), Ground("cityscapes"), RoadUsers(), Yolox()
    for n, e in enumerate(entries):
        image = load(photo(e))
        r = result[e["id"]] = {"ours": users(image), "yolox": yolox(image)}
        if "points" in e:
            for name, net in (("ade20k", ade), ("cityscapes", city)):
                ground = net(image)
                h, w = ground.shape
                r[name] = [int(ground[min(h - 1, int(y * h)), min(w - 1, int(x * w))]) for x, y, _ in e["points"]]
        print(f"{n + 1}/{len(entries)}", flush=True)


def ground_scores(rows):
    """rows: one list of (truth, guess) per photo. Returns the scores with a 95% interval over photos."""
    def measure(sample):
        t, g = np.array([p for row in sample for p in row], bool).T
        tp, fp, fn = (t & g).sum(), (~t & g).sum(), (t & ~g).sum()
        return [(t == g).mean(), tp / max(1, tp + fp + fn), tp / max(1, tp + fp), tp / max(1, tp + fn)]
    rng = np.random.default_rng(0)
    draws = [measure([rows[i] for i in rng.integers(0, len(rows), len(rows))]) for _ in range(2000)]
    low, high = np.percentile(draws, [2.5, 97.5], axis=0)
    names = ["accuracy", "iou", "precision", "recall"]
    return {n: [round(float(v), 3) for v in triple] for n, triple in zip(names, zip(measure(rows), low, high))}


def match(truth, found):
    """Greedy one-to-one matching at IoU 0.5, strongest detection first. Returns hits and leftover detections."""
    free, extra = list(truth), []
    for f in sorted(found, key=lambda f: -f["score"]):
        best = max(free, key=lambda t: iou(t, f["box"]), default=None)
        if best is not None and iou(best, f["box"]) >= 0.5:
            free.remove(best)
        else:
            extra.append(f)
    return len(truth) - len(free), extra


def user_scores(entries, predictions, model):
    tally = {k: defaultdict(int) for k in KINDS}
    for e in entries:
        for kind in KINDS:
            boxes = [b for b in e["boxes"] if b["kind"] == kind]
            if not boxes:
                continue  # Open Images did not confirm this kind here, so a detection cannot be judged
            crowds = [b["box"] for b in boxes if b["group"]]
            truth = []
            for b in boxes:  # the same person can be boxed as both "Person" and "Man"
                if not b["group"] and all(iou(b["box"], t) < 0.8 for t in truth):
                    truth.append(b["box"])
            hits, extra = match(truth, [f for f in predictions[e["id"]][model] if f["kind"] == kind])
            inside = lambda f, c: c[0] <= (f["box"][0] + f["box"][2]) / 2 <= c[2] and c[1] <= (f["box"][1] + f["box"][3]) / 2 <= c[3]
            t = tally[kind]
            t["photos"] += 1
            t["labelled"] += len(truth)
            t["found"] += hits
            t["extra"] += sum(not any(inside(f, c) for c in crowds) for f in extra)
    return {k: dict(t, recall=round(t["found"] / max(1, t["labelled"]), 3),
                    precision=round(t["found"] / max(1, t["found"] + t["extra"]), 3)) for k, t in tally.items()}


def score():
    entries = json.loads((HERE / "test_photos.json").read_text(encoding="utf-8"))
    predictions = json.loads((HERE / "predictions.json").read_text())
    detectors = ["ours", "yolox"]
    if all("trained" in predictions[e["id"]] for e in entries):
        detectors.append("trained")
        for e in entries:
            for f in predictions[e["id"]]["trained"]:
                if f["kind"] == "animal":  # IDD has one class for all animals; these photos have labels for cattle
                    f["kind"] = "cattle"
    road = [e for e in entries if "points" in e]
    drivable = {"ours (ADE20K, paved + unpaved)": lambda e, i: predictions[e["id"]]["ade20k"][i] in (PAVED, UNPAVED),
                "ours, also counting pavement": lambda e, i: predictions[e["id"]]["ade20k"][i] in (PAVED, UNPAVED, PAVEMENT),
                "ADE20K, paved road only": lambda e, i: predictions[e["id"]]["ade20k"][i] == PAVED,
                "baseline: Cityscapes model, road": lambda e, i: predictions[e["id"]]["cityscapes"][i] == PAVED,
                "baseline: lower 40% of the photo": lambda e, i: e["points"][i][1] > 0.6}
    out = {"ground": {}, "photos": len(entries), "road_photos": len(road)}
    for part, chosen in (("all", road), ("no lane markings", [e for e in road if not e["markings"]])):
        out["ground"][part] = {"photos": len(chosen), "points": sum(p[2] != "?" for e in chosen for p in e["points"])}
        for name, guess in drivable.items():
            rows = [[(p[2] == "D", guess(e, i)) for i, p in enumerate(e["points"]) if p[2] != "?"] for e in chosen]
            out["ground"][part][name] = ground_scores(rows)
    out["road_users"] = {m: user_scores(entries, predictions, m) for m in detectors}
    out["autos"] = {}
    for model, suffix in (("ours", ""), ("trained", ", trained")):
        if model in detectors:
            calls = [(f, e) for e in road for f in predictions[e["id"]][model] if f["kind"] == "auto-rickshaw"]
            out["autos"]["called auto-rickshaw on the road photos" + suffix] = {
                "total": len(calls), "on a labelled auto": sum(any(iou(f["box"], b) >= 0.5 for b in e["autos"]) for f, e in calls)}
    for model in detectors:
        labelled = named = boxed = 0
        for e in entries:
            for box in e.get("autos", []):
                near = [f for f in predictions[e["id"]][model] if f["kind"] != "person" and iou(f["box"], box) >= 0.5]
                labelled += 1
                boxed += bool(near)
                named += any(f["kind"] == "auto-rickshaw" for f in near)
        out["autos"][model] = {"labelled": labelled, "boxed as any vehicle": boxed, "named auto-rickshaw": named}
    (HERE / "results.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("step", choices=["predict", "score"])
    parser.add_argument("--users", type=Path, metavar="CHECKPOINT", help="predict: also run the detector trained on IDD")
    args = parser.parse_args()
    if args.step == "predict":
        predict(args.users)
    elif args.users:
        parser.error("--users belongs to predict; score uses the saved predictions")
    else:
        score()

"""Compare Grounding DINO with the detector trained on IDD, on the same labelled IDD images.

    python compare_idd.py --labels test.json --images images --weights checkpoint.pth --out eval/idd.json

--labels is a COCO file. Predictions are saved after every image next to --out, in
<out>.gdino.jsonl and <out>.trained.jsonl, so running the same command again carries on after a stop.
The two models run one after the other, so only one is in memory at a time.

Do not choose --threshold or any other setting by looking at these results. Choose it on other images.

How the numbers are made
  Match      A box counts when its overlap (IoU) with a label of the same kind is at least 0.5. Strongest
             box first, each takes the free label it overlaps most, and each label can be taken once.
  Recall and precision   At each detector's own fixed threshold.
  AP50       As in COCO: all boxes of a kind, from all images, are sorted by score. Precision at each recall
             level is the best precision at that recall or higher, and AP50 is its mean over the 101 recall
             levels 0, 0.01, ... 1. Boxes scoring below LOW are never seen, so recall beyond them counts as
             zero. Unlike COCO there is no limit of 100 boxes per image.
  Intervals  95%, from drawing whole drives again with replacement, because frames of one drive look alike.
"""
import argparse
import gc
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path, PurePosixPath

import numpy as np
from PIL import Image

import models
from detect import load
from models import iou

LOW = 0.01  # lowest score kept for AP50, the same for both detectors
OVERLAP = 0.5
DRAWS = 1000
AUTO = "auto-rickshaw"
KINDS = [AUTO, "two-wheeler", "car", "bus", "truck", "person", "animal"]
LABEL_KINDS = {"autorickshaw": AUTO, **{k: k for k in KINDS[1:]}}  # COCO category name -> kind
# What each detector's own words count as here. Kinds in NO_CLASS have no IDD label: counted, never scored.
AS_KIND = {"cattle": "animal"}
NO_CLASS = ["cycle-rickshaw", "cart"]
NOT_VEHICLES = ("person", "animal")
DETECTORS = {"gdino": "Grounding DINO", "trained": "Trained on IDD"}
NOTES = [
    "Grounding DINO is asked for 'cow' only. Its 'cattle' counts as 'animal', so every labelled animal that is "
    "not a cow (dogs, for example) counts against it. The animal row is unfair to Grounding DINO.",
    "Grounding DINO can also answer 'cycle-rickshaw' and 'cart'. IDD has no such class here, so those boxes are "
    "counted but not scored, even when they lie on a labelled object.",
    "The trained model learned from other drives of the same dataset, with the same cameras and labelling rules. "
    "Grounding DINO has seen neither, so this says how well each works on IDD, not on every Indian road.",
    "Recall and precision use each detector's own fixed threshold, and those thresholds are not equivalent. "
    "AP50 does not depend on that choice.",
]


# ---------------------------------------------------------------- labels and drives

GENERIC = re.compile(r"(train|val|valid|validation|test|images?|imgs?|frames?|leftimg8bit|data|dataset|idd.*)[\W_]*\d*", re.I)


def drive_from_name(stem):
    """'119_frame0029_leftImg8bit' -> '119'. The drive is all but the last part; None if there is none."""
    parts = [p for p in re.split(r"[_\-]+", re.sub(r"_leftImg8bit$", "", stem, flags=re.I)) if p]
    while parts and re.fullmatch(r"train|val|valid|test", parts[0], re.I):
        parts = parts[1:]
    drive = "_".join(parts[:-1])
    return None if not drive or GENERIC.fullmatch(drive) else drive


def read_drives(names):
    """The drive of each file_name: its folder where that tells images apart, otherwise its prefix."""
    paths = [PurePosixPath(n.replace("\\", "/")) for n in names]
    folders = [None if not p.parent.name or GENERIC.fullmatch(p.parent.name) else p.parent.name for p in paths]
    prefixes = [drive_from_name(p.stem) for p in paths]
    if None not in folders and (len(set(folders)) > 1 or None in prefixes):
        drives = folders
    elif None not in prefixes:
        drives = prefixes
    else:
        bad = [n for n, f, p in zip(names, folders, prefixes) if f is None or p is None]
        raise SystemExit("Cannot read which drive each image is from, so no interval can be trusted. file_name must "
                         f"look like '119/frame0029.jpg' or '119_frame0029.jpg'. Unreadable: {bad[:3]}")
    if len(names) > 20 and len(set(drives)) == len(names):
        raise SystemExit(f"Every image seems to be its own drive ({drives[:3]} ...), so the drive was not read "
                         "correctly from file_name.")
    return drives


def read_labels(path, limit=None):
    """{file_name: {'drive', 'size', 'boxes': [(kind, [x0, y0, x1, y1] in 0..1, is a group)]}}"""
    coco = json.loads(Path(path).read_text(encoding="utf-8"))
    names = [i["file_name"] for i in coco["images"]]
    if not names:
        raise SystemExit(f"{path} lists no images.")
    if len(set(names)) < len(names):
        raise SystemExit("Some file_name values in the labels appear twice.")
    category = {c["id"]: c["name"] for c in coco["categories"]}
    used = {category.get(a["category_id"], f"id {a['category_id']}") for a in coco["annotations"]}
    if used - set(LABEL_KINDS):
        raise SystemExit(f"Unknown categories in the labels: {sorted(used - set(LABEL_KINDS))}. Expected {list(LABEL_KINDS)}.")
    by_id = {i["id"]: {"drive": d, "size": (i["width"], i["height"]), "boxes": []}
             for i, d in zip(coco["images"], read_drives(names))}
    for a in coco["annotations"]:
        image = by_id[a["image_id"]]
        (w, h), (x, y, bw, bh) = image["size"], a["bbox"]
        image["boxes"].append((LABEL_KINDS[category[a["category_id"]]],
                               [x / w, y / h, (x + bw) / w, (y + bh) / h], bool(a.get("iscrowd"))))
    truth = dict(sorted((i["file_name"], by_id[i["id"]]) for i in coco["images"]))
    if limit and limit < len(truth):  # spread over the whole list, so a short test still sees many drives
        names = list(truth)
        truth = {names[i]: truth[names[i]] for i in np.linspace(0, len(names) - 1, limit).round().astype(int)}
    return truth


# ---------------------------------------------------------------- running the detectors

class Dino:
    """Grounding DINO at LOW (for AP50) and at its fixed THRESHOLD (for precision and recall).

    suppress() goes from strong to weak, and a weak box never removes a stronger one. So cutting the LOW
    result at THRESHOLD gives what a run at THRESHOLD gives, with one exception: scores are rounded to three
    decimals after the model compared them with the threshold, so a box shown as exactly 0.300 may be on
    either side. Only then is the model run again at THRESHOLD.
    """

    def __init__(self):
        self.users = models.RoadUsers()

    def __call__(self, image):
        low = self.users(image, LOW)
        if any(abs(f["score"] - models.THRESHOLD) <= 0.00051 for f in low):
            return low, self.users(image, models.THRESHOLD)
        return low, [f for f in low if f["score"] > models.THRESHOLD]


class Trained:
    """The trained model. It is fast, so it is simply run twice, and nothing is assumed about how it cuts."""

    def __init__(self, weights, threshold):
        self.users, self.threshold = models.TrainedUsers(weights), threshold

    def __call__(self, image):
        return self.users(image, threshold=LOW), self.users(image, threshold=self.threshold)


def digest(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def saved_files(path, settings):
    """The file_names already in a predictions file. Cuts off a last line that was only half written."""
    if not path.exists():
        return set()
    done, good, first = set(), 0, None
    with path.open("rb") as f:
        for line in f:
            if not line.endswith(b"\n"):
                break
            row = json.loads(line)
            if first is None:
                first = row
                if row != settings:
                    changed = [k for k in settings if row.get(k) != settings[k]]
                    raise SystemExit(f"{path} was made with different settings ({', '.join(changed)}). "
                                     "Delete it to start again, or give another --out.")
            else:
                done.add(row["file"])
            good += len(line)
    if good < path.stat().st_size:
        with path.open("r+b") as f:
            f.truncate(good)
    return done


def run(path, settings, make, truth, folder):
    """Run one detector on every image that is not saved yet."""
    done = saved_files(path, settings)
    todo = [n for n in truth if n not in done]
    print(f"{settings['detector']}: {len(truth) - len(todo)} images already saved, {len(todo)} to do", flush=True)
    if not todo:
        return
    detector = make()
    net = getattr(detector.users, "model", None)
    if hasattr(net, "parameters"):
        device = next(net.parameters()).device
        print(f"  running on {device}", flush=True)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8", newline="\n") as out:
        if not out.tell():
            out.write(json.dumps(settings) + "\n")
        for n, name in enumerate(todo, 1):
            image, (w, h) = load(folder / name.replace("\\", "/")), truth[name]["size"]
            if abs(image.width / image.height / (w / h) - 1) > 0.02:
                raise SystemExit(f"{name} is {image.width}x{image.height}, but the labels are for {w}x{h}.")
            low, fixed = detector(image)
            out.write(json.dumps({"file": name, "low": low, "fixed": fixed}) + "\n")
            out.flush()
            if n % 25 == 0 or n == len(todo):
                print(f"  {n}/{len(todo)}", flush=True)
    del detector, net
    gc.collect()
    if "torch" in sys.modules:
        import torch
        torch.cuda.empty_cache()


# ---------------------------------------------------------------- scoring

def judge(found, labels, groups=()):
    """[(score, right)] for boxes of one kind in one image. Unmatched boxes mostly inside a group are left out."""
    free, out = list(labels), []
    for f in sorted(found, key=lambda f: -f["score"]):
        best = max(free, key=lambda t: iou(t, f["box"]), default=None)
        if best is not None and iou(best, f["box"]) >= OVERLAP:
            free.remove(best)
            out.append((f["score"], True))
        elif not any(inside(f["box"], g) >= 0.5 for g in groups):
            out.append((f["score"], False))
    return out


def inside(box, group):
    """Share of the box that lies in the group."""
    w, h = min(box[2], group[2]) - max(box[0], group[0]), min(box[3], group[3]) - max(box[1], group[1])
    area = (box[2] - box[0]) * (box[3] - box[1])
    return w * h / area if w > 0 and h > 0 and area > 0 else 0.0


def ap50(right, labelled, weight=None):
    """AP as described at the top. right: hit or miss, strongest box first. weight: times each box is counted."""
    if not labelled:
        return float("nan")
    right = np.asarray(right, bool)
    weight = np.ones(len(right)) if weight is None else weight
    right, weight = right[weight > 0], weight[weight > 0]
    if not len(right):
        return 0.0
    hits, boxes = np.cumsum(right * weight), np.cumsum(weight)
    best = np.maximum.accumulate((hits / boxes)[::-1])[::-1]
    at = np.searchsorted(hits / labelled, np.linspace(0, 1, 101), side="left")
    return float(np.append(best, 0.0)[at].mean())


def collect(path, truth, drives):
    """Read one predictions file, an image at a time, into counts per drive and scored boxes per kind."""
    counts = defaultdict(lambda: np.zeros(len(drives)))
    curve = {k: ([], [], []) for k in KINDS}  # score, right, drive
    called, really, unscored, unscored_images = Counter(), Counter(), Counter(), Counter()
    seen = set()
    with path.open(encoding="utf-8") as f:
        next(f)
        for line in f:
            row = json.loads(line)
            if row["file"] not in truth or row["file"] in seen:
                continue
            seen.add(row["file"])
            image = truth[row["file"]]
            d = drives[image["drive"]]
            for name in ("low", "fixed"):
                for f_ in row[name]:
                    f_["kind"] = AS_KIND.get(f_["kind"], f_["kind"])
                    if f_["kind"] not in KINDS + NO_CLASS:
                        raise SystemExit(f"{path}: unknown kind {f_['kind']!r}")
            for kind in KINDS:
                labels = [b for k, b, group in image["boxes"] if k == kind and not group]
                groups = [b for k, b, group in image["boxes"] if k == kind and group]
                counts[kind, "labelled"][d] += len(labels)
                for _, right in judge([f_ for f_ in row["fixed"] if f_["kind"] == kind], labels, groups):
                    counts[kind, "right" if right else "wrong"][d] += 1
                for score, right in judge([f_ for f_ in row["low"] if f_["kind"] == kind], labels, groups):
                    for column, value in zip(curve[kind], (score, right, d)):
                        column.append(value)
            singles = [(k, b) for k, b, group in image["boxes"] if not group]
            vehicles = [f_ for f_ in row["fixed"] if f_["kind"] not in NOT_VEHICLES]
            for kind, box in singles:
                if kind == AUTO:
                    near = [f_ for f_ in vehicles if iou(f_["box"], box) >= OVERLAP]
                    named = any(f_["kind"] == AUTO for f_ in near)
                    counts["autos boxed"][d] += bool(near)
                    counts["autos named"][d] += named
                    if near and not named:
                        called[max(near, key=lambda f_: f_["score"])["kind"]] += 1
            for f_ in row["fixed"]:
                if f_["kind"] == AUTO:
                    overlap, kind = max(((iou(f_["box"], b), k) for k, b in singles), default=(0, None))
                    kind = kind if overlap >= OVERLAP else "nothing labelled"
                    really[kind] += 1
                    counts["called auto"][d] += 1
                    counts["called auto, is auto"][d] += kind == AUTO
            here = Counter(f_["kind"] for f_ in row["fixed"] if f_["kind"] in NO_CLASS)
            unscored.update(here)
            unscored_images.update(here.keys())
    if len(seen) < len(truth):
        raise SystemExit(f"{path} has only {len(seen)} of {len(truth)} images.")
    for kind, (scores, right, drive) in curve.items():
        order = np.argsort(-np.array(scores, float), kind="stable")
        curve[kind] = (np.array(right, bool)[order], np.array(drive, int)[order])
    return {"counts": counts, "curve": curve, "called": called, "really": really,
            "unscored": {k: {"boxes": unscored[k], "images": unscored_images[k]} for k in NO_CLASS}}


def ratio(a, b):
    return a / b if b else float("nan")


def measure(data, times):
    """Every rate, with each drive counted `times` times."""
    out, total = {}, lambda key: float(data["counts"][key] @ times)
    for kind in KINDS:
        labelled, right, wrong = (total((kind, w)) for w in ("labelled", "right", "wrong"))
        hit, drive = data["curve"][kind]
        out[kind, "recall"] = ratio(right, labelled)
        out[kind, "precision"] = ratio(right, right + wrong)
        out[kind, "ap50"] = ap50(hit, labelled, times[drive])
    autos = total((AUTO, "labelled"))
    out["autos", "boxed as any vehicle"] = ratio(total("autos boxed"), autos)
    out["autos", "named auto-rickshaw"] = ratio(total("autos named"), autos)
    out["autos", "called auto-rickshaw and is one"] = ratio(total("called auto, is auto"), total("called auto"))
    return out


def tidy(value):
    return None if np.isnan(value) else round(float(value), 3)


def with_intervals(data, n_drives, draws=DRAWS):
    """{detector or 'difference': {rate: [value, low, high]}}. None where a rate is undefined."""
    def every(times):
        rates = {d: measure(data[d], times) for d in data}
        rates["difference"] = {k: rates["trained"][k] - rates["gdino"][k] for k in rates["gdino"]}
        return rates
    value = every(np.ones(n_drives))
    rng = np.random.default_rng(0)
    drawn = [every(np.bincount(rng.integers(0, n_drives, n_drives), minlength=n_drives).astype(float))
             for _ in range(draws if n_drives > 1 else 0)]
    out = {}
    for who, rates in value.items():
        out[who] = {}
        for key, v in rates.items():
            sample = np.array([d[who][key] for d in drawn])
            sample = sample[~np.isnan(sample)]  # a draw can miss every drive that has this kind
            ends = np.percentile(sample, [2.5, 97.5]) if len(sample) and not np.isnan(v) else [float("nan")] * 2
            out[who][key] = [tidy(v), tidy(ends[0]), tidy(ends[1])]
    return out


def compare(paths, truth):
    drives = {d: i for i, d in enumerate(sorted({t["drive"] for t in truth.values()}))}
    data = {d: collect(p, truth, drives) for d, p in paths.items()}
    rates = with_intervals(data, len(drives))
    out = {"images": len(truth), "drives": len(drives), "classes": {}, "autos": {}, "not scored": {}}
    for kind in KINDS:
        labelled = data["gdino"]["counts"][kind, "labelled"]
        row = out["classes"][kind] = {"labelled": int(labelled.sum()), "drives with it": int((labelled > 0).sum())}
        for who in rates:
            row[who] = {m: rates[who][kind, m] for m in ("recall", "precision", "ap50")}
            if who in data:
                row[who]["boxes right"], row[who]["boxes wrong"] = (int(data[who]["counts"][kind, w].sum()) for w in ("right", "wrong"))
    for who, d in data.items():
        autos, boxed, named = (int(d["counts"][k].sum()) for k in ((AUTO, "labelled"), "autos boxed", "autos named"))
        out["autos"][who] = {
            "labelled": autos, "boxed as any vehicle": boxed, "named auto-rickshaw": named,
            "boxed but called": dict(d["called"].most_common()), "no vehicle box": autos - boxed,
            "boxes called auto-rickshaw": sum(d["really"].values()), "those were really": dict(d["really"].most_common()),
            "rates": {k[1]: v for k, v in rates[who].items() if k[0] == "autos"}}
        out["not scored"][who] = d["unscored"]
    out["autos"]["difference"] = {k[1]: v for k, v in rates["difference"].items() if k[0] == "autos"}
    return out


def show(result):
    def cell(v, signed=False):
        if v[0] is None:
            return "-"
        f = "{:+.0f}" if signed else "{:.0f}"
        ends = "" if v[1] is None else f" ({f.format(100 * v[1])} to {f.format(100 * v[2])})"
        return f.format(100 * v[0]) + "%" + ends
    print(f"\n{result['images']} images from {result['drives']} drives. Brackets are 95% intervals over drives.")
    if result["drives"] < 2:
        print("Only one drive, so no interval can be given.")
    print("An interval from a handful of drives is too narrow to trust; see the 'in drives' column.")
    print(f"\n{'':15}{'labelled':>9}{'in drives':>11}  {'':15}{'recall':>23}{'precision':>23}{'AP50':>23}")
    for kind, row in result["classes"].items():
        for who, name in (*DETECTORS.items(), ("difference", "difference")):
            first = f"{kind:15}{row['labelled']:>9}{row['drives with it']:>11}" if who == "gdino" else " " * 35
            print(f"{first}  {name:15}" + "".join(f"{cell(row[who][m], who == 'difference'):>23}" for m in ("recall", "precision", "ap50")))
    print("\nAuto-rickshaws, at each detector's fixed threshold")
    for who, name in DETECTORS.items():
        a = result["autos"][who]
        words = lambda d: ", ".join(f"{k} {n}" for k, n in d.items()) or "none"
        print(f"  {name}")
        print(f"    labelled autos {a['labelled']}: {a['boxed as any vehicle']} got a vehicle box "
              f"[{cell(a['rates']['boxed as any vehicle'])}], {a['named auto-rickshaw']} were named auto-rickshaw "
              f"[{cell(a['rates']['named auto-rickshaw'])}]")
        print(f"    the other boxed autos were called: {words(a['boxed but called'])}")
        print(f"    boxes called auto-rickshaw {a['boxes called auto-rickshaw']}, really: {words(a['those were really'])}")
        print("    not scored, no IDD class: " + ", ".join(
            f"{k} {v['boxes']} boxes in {v['images']} images" for k, v in result["not scored"][who].items()))
    print("\nRead this with the numbers")
    for note in result["notes"]:
        print("  - " + note)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--labels", type=Path, required=True, help="COCO file")
    parser.add_argument("--images", type=Path, required=True, help="folder that file_name in the labels starts from")
    parser.add_argument("--weights", type=Path, required=True, help="checkpoint of the trained model")
    parser.add_argument("--out", type=Path, required=True, help="JSON file for the results")
    parser.add_argument("--limit", type=int, help="use only N images, spread over the list, to try the script")
    parser.add_argument("--threshold", type=float, help="fixed threshold of the trained model (default: its own)")
    args = parser.parse_args()
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be at least 1")
    if args.threshold is None:  # None only if models.py does not publish its default
        args.threshold = getattr(models, "TRAINED_THRESHOLD", None)
    truth = read_labels(args.labels, args.limit)
    missing = [n for n in truth if not (args.images / n.replace("\\", "/")).is_file()]
    if missing:
        raise SystemExit(f"{len(missing)} of {len(truth)} images are not in {args.images}, for example {missing[0]}")
    shared = {"low": LOW, "images": str(args.images.resolve())}
    settings = {"gdino": {"detector": "gdino", "threshold": models.THRESHOLD, "prompts": models.PROMPTS, **shared},
                "trained": {"detector": "trained", "threshold": args.threshold, "weights": digest(args.weights), **shared}}
    make = {"gdino": Dino, "trained": lambda: Trained(args.weights, args.threshold)}
    paths = {d: args.out.with_name(f"{args.out.stem}.{d}.jsonl") for d in DETECTORS}
    for d, path in paths.items():  # find a mismatch now, not after hours of running the first model
        saved_files(path, settings[d])
    for d, path in paths.items():
        run(path, settings[d], make[d], truth, args.images)
    result = {"labels": args.labels.name, "weights": args.weights.name, "limit": args.limit,
              "thresholds": {"gdino": models.THRESHOLD, "trained": "the model's own default" if args.threshold is None else args.threshold, "lowest for AP50": LOW},
              "notes": NOTES, **compare(paths, truth)}
    args.out.write_text(json.dumps(result, indent=1), encoding="utf-8")
    show(result)
    print(f"\nSaved to {args.out}")


if __name__ == "__main__":
    main()

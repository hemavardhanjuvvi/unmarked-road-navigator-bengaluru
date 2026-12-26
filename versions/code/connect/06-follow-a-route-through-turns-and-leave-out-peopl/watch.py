"""Step 1. Find road users and ground in the pictures of each clip. Slow, so results are kept.

    python watch.py [clip ...] [--trained weights.pth]

With --trained, the detector trained on Indian roads (see vision/README.md) looks as well, and
track.py uses it for auto-rickshaws. It can be added later: what the first detector found is kept.

Writes data/<clip>/seen.json and data/<clip>/ground/*.png. Nothing here is in metres yet.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from fetch import DATA, RATE

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "vision"))
LOOK = 2            # every second picture: 5 times a second


def watch(name, find_ground, find_users):
    folder = DATA / name
    (folder / "ground").mkdir(exist_ok=True)
    frames = []
    for i, path in enumerate(sorted(folder.glob("*.jpg"))):
        frame = {"t": i / RATE}
        if i % LOOK == 0:
            image = Image.open(path).convert("RGB")
            Image.fromarray(find_ground(image)).resize((640, 360), Image.NEAREST).save(folder / "ground" / f"{path.stem}.png")
            frame["users"] = [{**u, "box": [round(v, 4) for v in u["box"]]} for u in find_users(image)]
        frames.append(frame)
    (folder / "seen.json").write_text(json.dumps({"frames": frames}))
    print(f"{name}: {len(frames)} pictures", flush=True)


def look_again(name, find_users):
    folder = DATA / name
    seen = json.loads((folder / "seen.json").read_text())
    for i, (path, frame) in enumerate(zip(sorted(folder.glob("*.jpg")), seen["frames"])):
        if i % LOOK == 0:
            frame["trained"] = [{**u, "box": [round(v, 4) for v in u["box"]]} for u in find_users(Image.open(path).convert("RGB"))]
    (folder / "seen.json").write_text(json.dumps(seen))
    print(f"{name}: looked again with the trained detector", flush=True)


if __name__ == "__main__":
    from models import Ground, RoadUsers, TrainedUsers
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("names", nargs="*")
    parser.add_argument("--trained", type=Path, metavar="PATH", help="RF-DETR weights to look again with")
    parser.add_argument("--again", action="store_true", help="repeat the first look even if its results are there")
    args = parser.parse_args()
    names = args.names or json.loads((HERE / "clips.json").read_text())["clips"]
    todo = [n for n in names if args.again or not (DATA / n / "seen.json").exists()]
    if todo:
        ground, users = Ground(), RoadUsers()
        for name in todo:
            watch(name, ground, users)
    if args.trained:
        trained = TrainedUsers(args.trained)
        for name in names:
            look_again(name, trained)

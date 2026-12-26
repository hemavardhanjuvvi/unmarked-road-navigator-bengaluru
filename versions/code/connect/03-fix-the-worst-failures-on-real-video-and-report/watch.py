"""Step 1. Find road users and ground in the pictures of each clip. Slow, so results are kept.

    python watch.py [clip ...] [--users weights.pth]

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


if __name__ == "__main__":
    from models import Ground, RoadUsers, TrainedUsers
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("names", nargs="*")
    parser.add_argument("--users", type=Path, metavar="PATH", help="RF-DETR weights to find road users with")
    parser.add_argument("--again", action="store_true", help="look again even if results are there")
    args = parser.parse_args()
    ground, users = Ground(), TrainedUsers(args.users) if args.users else RoadUsers()
    for name in args.names or json.loads((HERE / "clips.json").read_text())["clips"]:
        if args.again or not (DATA / name / "seen.json").exists():
            watch(name, ground, users)

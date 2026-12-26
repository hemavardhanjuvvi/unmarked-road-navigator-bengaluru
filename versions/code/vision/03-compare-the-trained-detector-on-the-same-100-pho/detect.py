"""Show where a car could drive in a photo, and who else is on the road. No lane markings used.

    python detect.py photo.jpg [more.jpg ...] --out results
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

from models import PAVED, PAVEMENT, UNPAVED, Ground, RoadUsers, TrainedUsers

GROUND = {PAVED: ("paved road", (0, 200, 110)), UNPAVED: ("unpaved ground", (255, 180, 0)),
          PAVEMENT: ("pavement, not counted as drivable", (200, 60, 220))}
USERS = {"auto-rickshaw": (255, 225, 0), "two-wheeler": (0, 200, 255), "person": (255, 90, 90),
         "cattle": (255, 255, 255), "animal": (255, 255, 255), "car": (90, 150, 255),
         "bus": (90, 150, 255), "truck": (90, 150, 255), "cycle-rickshaw": (255, 150, 220), "cart": (255, 150, 220)}


def load(path, longest=1280):
    image = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    image.thumbnail((longest, longest), Image.LANCZOS)
    return image


def draw(image, ground, users):
    pixels = np.asarray(image).astype(np.uint16)
    pixels = pixels.copy()
    for kind, (_, colour) in GROUND.items():
        where = ground == kind
        pixels[where] = (pixels[where] * 11 + np.array(colour, np.uint16) * 9) // 20
    out = Image.fromarray(pixels.astype(np.uint8))
    pen = ImageDraw.Draw(out)
    unit = max(out.size) / 1280
    font = ImageFont.load_default(size=round(17 * unit))
    for u in reversed(users):
        colour = USERS[u["kind"]]
        x0, y0, x1, y1 = (v * s for v, s in zip(u["box"], out.size * 2))
        pen.rectangle((x0, y0, x1, y1), outline=colour, width=max(2, round(3 * unit)))
        if u["kind"] != "person":  # people are boxed without a label, or crowds become unreadable
            text = f"{u['kind']} {u['score']:.2f}"
            y = max(0, y0 - 21 * unit)
            pen.rectangle((x0, y, x0 + pen.textlength(text, font) + 6 * unit, y + 21 * unit), fill=colour)
            pen.text((x0 + 3 * unit, y), text, fill="black", font=font)
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("photos", nargs="+", type=Path)
    parser.add_argument("--out", type=Path, default=Path("results"))
    parser.add_argument("--users", type=Path, metavar="PATH", help="RF-DETR weights to find road users with")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    find_ground = Ground()
    find_users = TrainedUsers(args.users) if args.users else RoadUsers()
    for path in args.photos:
        image = load(path)
        ground, users = find_ground(image), find_users(image)
        draw(image, ground, users).save(args.out / f"{path.stem}_seen.jpg", quality=88)
        share = {name: round(float((ground == kind).mean()), 3) for kind, (name, _) in GROUND.items()}
        (args.out / f"{path.stem}_seen.json").write_text(json.dumps({"ground_share": share, "road_users": users}, indent=1))
        counts = {}
        for u in users:
            counts[u["kind"]] = counts.get(u["kind"], 0) + 1
        print(f"{path.name}: drivable {share['paved road'] + share['unpaved ground']:.0%} of photo, {counts}")


if __name__ == "__main__":
    main()

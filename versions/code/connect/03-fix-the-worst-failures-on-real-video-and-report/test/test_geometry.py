"""Made-up street with known answers: python connect/test/test_geometry.py"""
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).parents[1]))
from geometry import POCO_X3, Road, Slide, find_height, find_travel, turn

rng = np.random.default_rng(1)
H, TILT, ASIDE = 1.25, 0.06, 0.03
up = -np.array([0, np.cos(TILT), np.sin(TILT)])
plane = -up / H
travel = np.array([ASIDE, 0, 1.0]); travel -= up * (travel @ up); travel /= np.linalg.norm(travel)


def pair(d, w, noise=0.15):
    def see(x):
        x2 = x + np.cross(w, x) - d * travel
        ok = (x[:, 2] > 2) & (x2[:, 2] > 1.5)
        p, q = POCO_X3.pixels(x[ok]), POCO_X3.pixels(x2[ok])
        ok = np.isfinite(p).all(1) & np.isfinite(q).all(1) & (np.abs(p - [640, 360]) < [640, 360]).all(1)
        return [v[ok] + rng.normal(0, noise, (ok.sum(), 2)) for v in (p, q)]
    walls = np.c_[rng.choice([-6, 6], 600) + rng.normal(0, 1, 600), rng.uniform(-5, 1, 600), rng.uniform(5, 40, 600)]
    movers = np.c_[rng.uniform(-3, 3, 80), rng.uniform(-1, 1, 80), rng.uniform(6, 20, 80)]
    (a1, a2), (m1, m2) = see(walls), see(movers)
    return POCO_X3.rays(np.r_[a1, m1]), POCO_X3.rays(np.r_[a2, m2 + [15 * rng.choice([-1, 1]), 0]])


# A road with random texture, painted as the camera would see it.
asphalt = cv2.GaussianBlur(rng.uniform(0, 255, (2000, 800)).astype(np.float32), (0, 0), 1.5) * 3
rays = POCO_X3.rays(np.stack(np.meshgrid(np.arange(1280), np.arange(720)), -1).reshape(-1, 2))


def picture(at, w):
    """The road after driving `at` metres and turning by w."""
    r = rays - np.cross(w, rays)
    k = r @ plane
    x = r / np.where(k > 1 / 60, k, np.nan)[:, None]
    ahead, aside = x @ travel + at, x @ np.cross(up, travel)
    m = np.nan_to_num(np.stack([(aside + 8) * 50, ahead * 50], -1), nan=-1).astype(np.float32).reshape(720, 1280, 2)
    return np.clip(cv2.remap(asphalt, m, None, cv2.INTER_LINEAR) - 250, 0, 255).astype(np.uint8)


steps = rng.uniform(0.4, 1.0, 60)
found_travel = find_travel([pair(d, rng.normal(0, 0.003, 3)) for d in steps], steps)
slide, looks, driven = Slide(POCO_X3, found_travel, 720), [], rng.uniform(0.4, 1.0, 8)
for d in driven:
    w = rng.normal(0, 0.003, 3)
    looks.append((slide.texture(picture(3, w * 0)), slide.texture(picture(3 + d, w)), np.ones(len(slide.cell), bool), w))
found_plane, how = find_height(slide, looks, driven * rng.normal(1, 0.03, 8))
road = Road(POCO_X3, found_travel, found_plane)
angle = lambda a, b: np.degrees(np.arccos(np.clip(a @ b / np.linalg.norm(a) / np.linalg.norm(b), -1, 1)))
print(f"height {road.height:.3f} (true {H}), plane off by {angle(plane, found_plane):.2f} deg, travel by {angle(travel, found_travel):.2f} deg", how)
assert abs(road.height - H) < 0.06 and angle(plane, found_plane) < 0.5 and angle(travel, found_travel) < 0.3
w = np.array([0.004, -0.02, 0.002])
assert np.abs(turn(*pair(0.7, w), found_travel) - w).max() < 0.0015

spots = np.array([[6, 1], [12, -2], [25, 3.0]])
assert np.abs(road.locate(road.show(spots)) - spots).max() < 0.01
# Left is positive, and nodding down brings a fixed pixel nearer.
assert road.show([[10, 2]])[0, 0] < road.show([[10, -2]])[0, 0]
print("ok")

"""Turning into a side road on a made-up street map.   python connect/test/test_route.py"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parents[1]))
from route import CELL, OpenGround, Turning, corridor

ground = OpenGround(half=60)
x, y = np.meshgrid(*[np.arange(ground.n) * CELL - 60 + CELL / 2] * 2, indexing="ij")
street = np.abs(y) < 3
side_road = (np.abs(x - 15) < 3) & (y > 0)                      # on the left, 15 m ahead
ground.grid[:] = np.where(street | side_road, 4, -4)
same = lambda p: np.asarray(p)
pose = np.zeros(3)

turning = Turning([(5.0, np.pi / 2)])
say = turning.instruction(0, pose, 3, lambda when: 14.0)
assert say["side"] == "left" and say["ahead"] == 15             # told to the nearest 5 m
way = turning.path(say, pose, ground, same)
on_street = lambda p: (np.abs(p[:, 1]) < 3) | ((np.abs(p[:, 0] - 15) < 3) & (p[:, 1] > 0))
assert on_street(way).mean() > 0.9 and way[-1, 1] > 8 and abs(way[-1, 0] - 15) < 2.5, way

left, right = corridor(way, ground, same)
gap = np.hypot(*(left - right).T)
assert gap.min() > 2.5 and gap.max() < 9.1, gap

ground.grid[:] = np.where(street, 4, -4)                        # no side road there
assert Turning.path(Turning([]), say, pose, ground, same) is None

turning = Turning([(5.0, -np.pi / 2)])
assert turning.instruction(0, pose, 3, lambda when: 40.0) is None       # too early to say
assert turning.instruction(1, pose, 3, lambda when: 20.0)["side"] == "right"
print("ok")

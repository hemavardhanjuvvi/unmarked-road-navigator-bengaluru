"""From image positions to metres on the road, with one moving camera.

Camera frame: x right, y down, z forward. A "ray" is (x, y, 1) with lens distortion removed.
The road is taken to be flat near the car, so every road point obeys  plane . X = 1  and its
depth is 1 / (plane . ray). `plane` (camera height and tilt) and `travel` (the direction the
car moves in, seen from the camera) are measured once per recording, by find_travel() and find_height().
"""
import cv2
import numpy as np
from scipy.optimize import minimize


USUAL_HEIGHT = 1.08      # metres; where both setup recordings agreed best


class Lens:
    def __init__(self, fx, fy, cx, cy, dist, width, height, size=(1280, 720)):
        k = size[0] / width
        self.K = np.array([[fx * k, 0, cx * k], [0, fy * k, cy * k], [0, 0, 1.0]])
        self.dist = np.array(dist, float)
        self.size = size

    def rays(self, pixels):
        p = cv2.undistortPoints(np.asarray(pixels, np.float64).reshape(-1, 1, 2), self.K, self.dist)[:, 0]
        return np.c_[p, np.ones(len(p))]

    def pixels(self, points):
        """Camera-frame points to pixels. Points behind or right beside the camera become NaN."""
        points = np.asarray(points, float).reshape(-1, 3)
        out = np.full((len(points), 2), np.nan)
        z = np.maximum(points[:, 2], 1e-6)
        # Outside this cone the lens formula is no longer valid.
        ok = (points[:, 2] > 0.3) & (np.abs(points[:, 0]) / z < 1.0) & (np.abs(points[:, 1]) / z < 0.7)
        if ok.any():
            out[ok] = cv2.projectPoints(points[ok], np.zeros(3), np.zeros(3), self.K, self.dist)[0][:, 0]
        return out


# Bengaluru Driving Dataset, Poco X3 phone. The published focal length (1250.6) does not fit these videos:
# with it, a street corner that the phone's own motion sensor puts at 86 degrees and its GPS at 84 degrees
# comes out as 112 degrees, and people come out 2.1 m tall. Phones crop the picture to steady a video, which
# has the effect of a longer lens. 1.3 times the published value gives 85 degrees. It was set on clip s1.
# The published lens distortion belongs to the uncropped picture and made no difference, so it is left out.
POCO_X3 = Lens(1250.6 * 1.3, 1254.8 * 1.3, 960, 540, [0] * 5, 1920, 1080)


def follow(before, after, points):
    """Track pixels from one grey image to the next. Returns new positions and which are reliable."""
    if len(points) == 0:
        return points, np.zeros(0, bool)
    p = points.astype(np.float32).reshape(-1, 1, 2)
    options = dict(winSize=(21, 21), maxLevel=4)
    q, good, _ = cv2.calcOpticalFlowPyrLK(before, after, p, None, **options)
    back, good2, _ = cv2.calcOpticalFlowPyrLK(after, before, q, None, **options)
    ok = (good[:, 0] == 1) & (good2[:, 0] == 1) & (np.linalg.norm(back - p, axis=2)[:, 0] < 0.6)
    return q[:, 0], ok


def corners(grey, mask, count):
    p = cv2.goodFeaturesToTrack(grey, count, 0.004, 8, mask=mask)
    return np.zeros((0, 2), np.float32) if p is None else p[:, 0]


def turn(r1, r2, travel, rounds=8):
    """Camera rotation between two frames (small-angle vector), given the direction of travel.

    Every still point must satisfy  r2 . (travel x R r1) = 0, whatever its distance. For small
    angles that is linear in the rotation. Moving things are outliers and get little weight.
    """
    if len(r1) < 20:
        return None
    a = np.cross(r1, np.cross(r2, travel))          # d(residual)/d(rotation)
    b = np.einsum("ij,ij->i", r2, np.cross(travel, r1))
    weight, w = np.ones(len(a)), np.zeros(3)
    for _ in range(rounds):
        w = np.linalg.solve((a * weight[:, None]).T @ a + 1e-9 * np.eye(3), -(a * weight[:, None]).T @ b)
        e = np.abs(a @ w + b)
        s = max(1.5 * np.median(e), 1e-5)
        weight = 1 / (1 + (e / s) ** 2) ** 2
    return w


def level(travel, height):
    """Road plane for a camera `height` metres up in a car that moves exactly along the road."""
    return np.array([0, travel[2], -travel[1]]) / np.hypot(travel[1], travel[2]) / height


class Slide:
    """How far the road slid between two pictures.

    A patch of road 4.5 to 14 m ahead is looked up in both pictures, moved by a trial distance in the
    second. Only distance / camera height can be seen this way, so with the distance known from GPS
    the texture agrees best at the true height.
    """

    def __init__(self, lens, travel, floor):
        spots = np.stack(np.meshgrid(np.linspace(4.5, 14, 60), np.linspace(-2.2, 2.2, 45), indexing="ij"), -1).reshape(-1, 2)
        pixels = Road(lens, travel, level(travel, USUAL_HEIGHT)).show(spots)
        cell = np.repeat(np.arange(60) // 20, 45) * 3 + np.tile(np.arange(45) // 15, 60)
        ok = np.isfinite(pixels).all(1) & (pixels[:, 1] < floor - 10) & (pixels[:, 0] > 5) & (pixels[:, 0] < 1275)
        self.lens, self.travel, self.pixels, self.cell = lens, travel, pixels[ok].astype(np.float32), cell[ok]
        self.rays = lens.rays(self.pixels)

    @staticmethod
    def texture(grey):
        soft = cv2.GaussianBlur(grey, (0, 0), 1.2).astype(np.float32)
        return soft - cv2.GaussianBlur(soft, (0, 0), 7)

    def look(self, texture, pixels):
        p = pixels.astype(np.float32)
        return cv2.remap(texture, p[None, :, 0], p[None, :, 1], cv2.INTER_LINEAR)[0]

    def usable(self, clear):
        """Which patch points lie on open road. clear: mask of open road in the first picture."""
        x, y = self.pixels.astype(int).T
        return clear[y, x] > 0

    def agreement(self, before, after, use, w, plane, distance):
        """Mean correlation over the patch's nine cells, from -1 to 1. None if too little road is open."""
        x = self.rays / (self.rays @ plane)[:, None]
        x = x + np.cross(w, x) - distance * self.travel
        target = self.lens.pixels(x)
        use = use & np.isfinite(target).all(1)
        if use.sum() < 200:
            return None
        a, b, c = self.look(before, self.pixels)[use], self.look(after, target[use]), self.cell[use]
        stuck = self.look(before, target[use])
        n = np.bincount(c, minlength=9)
        if (n > 60).sum() < 3:
            return None
        mean = lambda v: np.bincount(c, v, 9) / np.maximum(n, 1)
        def alike(p, q):
            mp, mq = mean(p), mean(q)
            return (mean(p * q) - mp * mq) / np.sqrt(np.maximum((mean(p * p) - mp ** 2) * (mean(q * q) - mq ** 2), 1e-6))
        # Reflections on the windscreen and video compression leave some texture standing still.
        # Whatever the later picture shares with the same place in the earlier one is taken out.
        ab, sb, sa = alike(a, b), alike(stuck, b), alike(stuck, a)
        same = np.abs(sa) > 0.9
        r = (ab - sb * sa) / np.sqrt(np.maximum((1 - sb ** 2) * (1 - sa ** 2), 1e-3))
        r[same] = np.maximum(ab, 0)[same]
        return float(r[n > 60].mean())


def find_travel(pairs, metres):
    """Direction the camera moves in when the car drives straight. pairs: [(r1, r2)], metres: distance of each by GPS."""
    fast = [i for i, m in enumerate(metres) if m > 0.35]
    straight = [i for i in fast if (w := turn(*pairs[i], np.array([0, 0, 1.0]))) is not None and abs(w[1]) < 0.012]
    if len(straight) < 10:
        raise ValueError("not enough straight driving to calibrate on")
    straight = straight[::max(1, len(straight) // 40)]

    def misfit(aim):
        """How badly all points fit the best rotation, for one direction of travel."""
        travel, total = np.array([*aim, 1.0]), 0.0
        for i in straight:
            r1, r2 = pairs[i]
            p = r1 + np.cross(turn(r1, r2, travel), r1)
            line = np.cross(p, travel)
            e = np.einsum("ij,ij->i", r2, line) / np.maximum(np.hypot(line[:, 0], line[:, 1]), 0.02)
            total += np.log1p((e / 0.0005) ** 2).mean()          # 0.0005 is about half a pixel
        return total / len(straight)

    best = minimize(misfit, [0, 0], method="Nelder-Mead", options={"initial_simplex": [[-.05, -.05], [.08, 0], [0, .08]], "xatol": 1e-4, "fatol": 1e-6})
    travel = np.array([*best.x, 1.0])
    travel /= np.linalg.norm(travel)

    return travel


def find_height(slide, steps, metres):
    """Camera height that makes the road texture agree best with the distances driven.

    steps: [(texture before, texture after, usable, rotation)], metres: distance of each by GPS.
    When the texture says little, as at night, the result stays near USUAL_HEIGHT.
    """
    heights = np.arange(0.8, 1.41, 0.025)
    each = [[slide.agreement(*s, level(slide.travel, h), m) for h in heights] for s, m in zip(steps, metres)]
    curve = np.mean([e for e in each if None not in e] or [np.zeros(len(heights))], axis=0)
    pull = 0.02 * ((heights - USUAL_HEIGHT) / 0.15) ** 2
    k = int(np.argmax(curve - pull))
    # Best at the very end of the range means there is no real peak.
    height = float(heights[k]) if 0 < k < len(heights) - 1 else USUAL_HEIGHT
    return level(slide.travel, height), {"height": round(height, 3), "agreement": round(float(curve.max()), 3), "flatness": round(float(np.ptp(curve)), 3)}


class Road:
    """Flat road seen from the camera: converts between pixels and metres ahead / to the left."""

    def __init__(self, lens, travel, plane, nod=0.0):
        self.lens, self.nod = lens, nod
        self.plane = plane + nod * np.cross([1, 0, 0], plane)        # nodding turns the camera about its x axis
        travel = travel + nod * np.cross([1, 0, 0], travel)
        self.height = 1 / np.linalg.norm(self.plane)
        self.up = -self.plane * self.height
        forward = travel - self.up * (travel @ self.up)
        self.forward = forward / np.linalg.norm(forward)
        self.left = np.cross(self.up, self.forward)

    def locate(self, pixels):
        """[ahead, left] in metres; NaN at or above the horizon."""
        r = self.lens.rays(pixels)
        k = r @ self.plane
        x = r / np.where(k > 1 / 90, k, np.nan)[:, None]
        return np.c_[x @ self.forward, x @ self.left]

    def show(self, spots, up=0.0):
        """Pixels of [ahead, left] road positions, optionally raised by `up` metres."""
        spots = np.asarray(spots, float).reshape(-1, 2)
        x = spots[:, :1] * self.forward + spots[:, 1:2] * self.left + (up - self.height) * self.up
        return self.lens.pixels(x)

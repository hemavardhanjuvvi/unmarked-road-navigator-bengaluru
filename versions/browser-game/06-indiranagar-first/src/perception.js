import { clamp, segmentHitsBox } from './util.js';

/**
 * Stands in for cameras and a vision network. It turns the true scene into what
 * the car is allowed to know: road-edge points with error, and tracks with noisy
 * positions, for things in range that no large vehicle is hiding.
 * There is no camera image and no neural network here.
 */
export const RANGE = { ahead: 60, behind: 25, pothole: 28 };
const STATION = 2.5;

export class Perception {
  constructor(rng) {
    this.rng = rng;
    this.tracks = new Map();
    this.edgeError = new Map();
  }

  /** Road edges as seen now, and a guide path made only from those points. */
  seeRoad(road, s) {
    const first = Math.max(0, Math.floor((s - 12) / STATION)), last = Math.floor((s + RANGE.ahead) / STATION);
    const left = [], right = [];
    for (let i = first; i <= last; i++) {
      if (!this.edgeError.has(i)) this.edgeError.set(i, [this.rng.normal() * 0.12, this.rng.normal() * 0.12]);
      const [a, b] = this.edgeError.get(i), at = i * STATION;
      left.push(road.pose(at, road.halfWidth(at, 1) + a));
      right.push(road.pose(at, -road.halfWidth(at, -1) - b));
    }
    for (const i of this.edgeError.keys()) if (i < first) this.edgeError.delete(i);
    return new Guide(left, right);
  }

  seeAgents(agents, ego, dt, time) {
    const big = agents.filter((a) => a.L > 3.5);
    const seen = [];
    for (const a of agents) {
      const dx = a.x - ego.x, dy = a.y - ego.y;
      const forward = dx * Math.cos(ego.heading) + dy * Math.sin(ego.heading);
      const dist = Math.hypot(dx, dy);
      const reach = a.kind === 'pothole' ? RANGE.pothole : RANGE.ahead;
      if (forward > reach || forward < -RANGE.behind) continue;
      if (big.some((b) => b !== a && Math.hypot(b.x - ego.x, b.y - ego.y) < dist
        && segmentHitsBox(ego.x, ego.y, a.x, a.y, b))) continue;
      seen.push(a);
      const noise = 0.03 + dist * 0.003;
      const zx = a.x + this.rng.normal() * noise, zy = a.y + this.rng.normal() * noise;
      let t = this.tracks.get(a.id);
      if (!t) {
        // First sight: a rough speed, as a camera would get from a few frames.
        const rough = () => 1 + this.rng.normal() * 0.25;
        t = { id: a.id, kind: a.kind, L: a.L, W: a.W, x: zx, y: zy, vx: a.vx * rough() + this.rng.normal() * 0.3, vy: a.vy * rough() + this.rng.normal() * 0.3, belief: null, looks: 1 };
        this.tracks.set(a.id, t);
      } else {
        // Alpha-beta filter: predict, then correct by a share of the error.
        const px = t.x + t.vx * dt, py = t.y + t.vy * dt;
        const ex = zx - px, ey = zy - py;
        t.x = px + 0.45 * ex; t.y = py + 0.45 * ey;
        // The first few looks count for more, while the speed is still a rough guess.
        const share = Math.max(0.17, 6 / ((t.looks + 2) * (t.looks + 3)));
        t.vx += (share * ex) / dt; t.vy += (share * ey) / dt;
        t.looks++;
      }
      t.heading = a.heading;
      t.lastSeen = time; t.fresh = true;
    }
    for (const [id, t] of this.tracks) {
      if (t.lastSeen === time) continue;
      t.fresh = false;
      if (time - t.lastSeen > 1.5) this.tracks.delete(id);          // forget
      else { t.x += t.vx * dt; t.y += t.vy * dt; }                  // coast while hidden
    }
    this.visible = new Set(seen.map((a) => a.id));
    return [...this.tracks.values()];
  }
}

/** A reference path down the middle of the free space, with the room each side. */
export class Guide {
  constructor(left, right) {
    const n = left.length;
    const mid = left.map((l, i) => ({ x: (l.x + right[i].x) / 2, y: (l.y + right[i].y) / 2 }));
    this.points = mid.map((_, i) => {
      let x = 0, y = 0, w = 0;
      for (let k = -3; k <= 3; k++) {
        const j = i + k;
        if (j < 0 || j >= n || i - Math.abs(k) < 0 || i + Math.abs(k) >= n) continue;
        const g = 4 - Math.abs(k);
        x += mid[j].x * g; y += mid[j].y * g; w += g;
      }
      return { x: x / w, y: y / w };
    });
    this.left = left; this.right = right;
    this.s = [0]; this.heading = [];
    for (let i = 1; i < n; i++) {
      const a = this.points[i - 1], b = this.points[i];
      this.s.push(this.s[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
    }
    for (let i = 0; i < n; i++) {
      const a = this.points[Math.max(0, i - 1)], b = this.points[Math.min(n - 1, i + 1)];
      let h = Math.atan2(b.y - a.y, b.x - a.x);
      if (i) { while (h - this.heading[i - 1] > Math.PI) h -= 2 * Math.PI; while (h - this.heading[i - 1] < -Math.PI) h += 2 * Math.PI; }
      this.heading.push(h);
    }
    this.roomLeft = this.points.map((p, i) => Math.hypot(left[i].x - p.x, left[i].y - p.y));
    this.roomRight = this.points.map((p, i) => Math.hypot(right[i].x - p.x, right[i].y - p.y));
    this.length = this.s[n - 1];
    this.gap = this.length / (n - 1);
  }

  at(s) {
    const n = this.s.length;
    let i = clamp(Math.floor(s / this.gap), 0, n - 2);
    while (i > 0 && this.s[i] > s) i--;
    while (i < n - 2 && this.s[i + 1] < s) i++;
    const f = (s - this.s[i]) / (this.s[i + 1] - this.s[i]);
    return { i, f, g: clamp(f, 0, 1) };
  }

  heading_(s) { const { i, g } = this.at(s); return this.heading[i] + (this.heading[i + 1] - this.heading[i]) * g; }
  curvature(s) { return (this.heading_(s + 4) - this.heading_(s - 4)) / 8; }
  room(s, side) { const { i, g } = this.at(s), r = side > 0 ? this.roomLeft : this.roomRight; return r[i] + (r[i + 1] - r[i]) * g; }

  toWorld(s, d) {
    const { i, f } = this.at(s), a = this.points[i], b = this.points[i + 1], h = this.heading_(s);
    return { x: a.x + (b.x - a.x) * f - Math.sin(h) * d, y: a.y + (b.y - a.y) * f + Math.cos(h) * d, heading: h };
  }

  fromWorld(x, y) {
    let best = 0, dist = Infinity;
    this.points.forEach((p, i) => { const q = (p.x - x) ** 2 + (p.y - y) ** 2; if (q < dist) { dist = q; best = i; } });
    let s = this.s[best];
    for (let k = 0; k < 4; k++) {
      const c = this.toWorld(s, 0);
      s += (x - c.x) * Math.cos(c.heading) + (y - c.y) * Math.sin(c.heading);
    }
    const c = this.toWorld(s, 0);
    return { s, d: -(x - c.x) * Math.sin(c.heading) + (y - c.y) * Math.cos(c.heading), heading: c.heading };
  }
}

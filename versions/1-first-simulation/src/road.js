import { clamp, makeRng } from './util.js';

/**
 * The true road, which only the simulator knows. The planner never sees this
 * object: it gets noisy points along the visible road edges from perception.js.
 *
 * Position is given as s (distance along the road) and d (sideways offset,
 * positive to the left, which is the side India drives on). There are no lanes.
 */
export class Road {
  constructor(seed) {
    const rng = makeRng(seed ^ 0x51ed270b);
    this.bends = [[0.009, 47], [0.007, 83], [0.004, 29]].map(([amp, length]) => ({
      amp: amp * rng.range(0.5, 1.2), length, phase: rng.range(0, 6.28),
    }));
    const wave = () => ({ a: rng.range(23, 41), b: rng.range(9, 15), p: rng.range(0, 6.28), q: rng.range(0, 6.28) });
    this.leftWave = wave();
    this.rightWave = wave();
    this.base = rng.range(3.9, 4.6);
    this.points = [{ x: 0, y: 0, heading: Math.PI / 2 }];
  }

  curvature(s) {
    // The first few metres are straight so every run starts cleanly.
    const ease = clamp(s / 40, 0, 1);
    return ease * this.bends.reduce((k, b) => k + b.amp * Math.sin(s / b.length + b.phase), 0);
  }

  halfWidth(s, side) {
    const w = side > 0 ? this.leftWave : this.rightWave;
    return this.base + 0.75 * Math.sin(s / w.a + w.p) + 0.22 * Math.sin(s / w.b + w.q);
  }

  centre(s) {
    s = Math.max(0, s);
    while (this.points.length < s + 3) {
      const i = this.points.length - 1, p = this.points[i];
      const h = p.heading + this.curvature(i + 0.5) / 2;
      this.points.push({ x: p.x + Math.cos(h), y: p.y + Math.sin(h), heading: p.heading + this.curvature(i + 0.5) });
    }
    const i = Math.floor(s), f = s - i, a = this.points[i], b = this.points[i + 1];
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, heading: a.heading + (b.heading - a.heading) * f };
  }

  pose(s, d) {
    const c = this.centre(s);
    return { x: c.x - Math.sin(c.heading) * d, y: c.y + Math.cos(c.heading) * d, heading: c.heading };
  }

  /** World point to (s, d), searching near a previous s. */
  project(x, y, hint) {
    let s = hint;
    for (let k = 0; k < 6; k++) {
      const c = this.centre(s);
      const step = (x - c.x) * Math.cos(c.heading) + (y - c.y) * Math.sin(c.heading);
      s = Math.max(0, s + step);
      if (Math.abs(step) < 1e-3) break;
    }
    const c = this.centre(s);
    return { s, d: -(x - c.x) * Math.sin(c.heading) + (y - c.y) * Math.cos(c.heading), heading: c.heading };
  }
}

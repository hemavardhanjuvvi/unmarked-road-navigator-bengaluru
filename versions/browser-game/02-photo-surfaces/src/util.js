// Small maths helpers shared by every module. Units are metres and seconds.

export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a, b, t) => a + (b - a) * t;

export function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Seeded random generator (mulberry32), so a seed always gives the same road. */
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng = {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    chance: (p) => next() < p,
    sign: () => (next() < 0.5 ? -1 : 1),
    pick: (list) => list[Math.floor(next() * list.length)],
    /** Pick a key from { key: weight }. */
    weighted(table) {
      const keys = Object.keys(table);
      let r = next() * keys.reduce((sum, k) => sum + table[k], 0);
      for (const k of keys) if ((r -= table[k]) <= 0) return k;
      return keys[keys.length - 1];
    },
    normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()),
  };
  return rng;
}

/** Corners of a rectangle given its centre pose. */
export function corners({ x, y, heading, L, W }) {
  const c = Math.cos(heading), s = Math.sin(heading), l = L / 2, w = W / 2;
  return [[l, w], [l, -w], [-l, -w], [-l, w]].map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]);
}

/** Do two oriented rectangles overlap? (separating axis test) */
export function boxesOverlap(a, b) {
  const pa = corners(a), pb = corners(b);
  for (const h of [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2]) {
    const ux = Math.cos(h), uy = Math.sin(h);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of pa) { const p = x * ux + y * uy; a0 = Math.min(a0, p); a1 = Math.max(a1, p); }
    for (const [x, y] of pb) { const p = x * ux + y * uy; b0 = Math.min(b0, p); b1 = Math.max(b1, p); }
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}

/** Does the segment p-q cross the rectangle? */
export function segmentHitsBox(px, py, qx, qy, box) {
  const c = Math.cos(box.heading), s = Math.sin(box.heading);
  const local = (x, y) => [(x - box.x) * c + (y - box.y) * s, -(x - box.x) * s + (y - box.y) * c];
  const [ax, ay] = local(px, py), [bx, by] = local(qx, qy);
  let t0 = 0, t1 = 1;
  for (const [a, d, h] of [[ax, bx - ax, box.L / 2], [ay, by - ay, box.W / 2]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(a) > h) return false; continue; }
    const u = (-h - a) / d, v = (h - a) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1;
}

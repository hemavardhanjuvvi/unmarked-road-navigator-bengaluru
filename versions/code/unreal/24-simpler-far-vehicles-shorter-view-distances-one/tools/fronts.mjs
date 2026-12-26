// Which houses are drawn as ready-made models (Fronts.road, made by export_fronts.py), and which model goes where.
// A house keeps its real place, width, depth and height from the map; the nearest-sized models are stretched a little to fit. Wide low houses become a row of several.
export const MODELS = {                                                     // width along the street, depth, height to the top of the wall, storeys
  flats: [26.2, 13.2, 12.2, 3], block: [50, 16.3, 33, 11], corner: [12.9, 8.7, 9.6, 3], bank: [32, 30, 24, 6], office: [32, 30, 35, 10], glass: [33, 33, 32.7, 9], long: [64.7, 33, 25, 6], band: [47, 30, 25, 6], white: [20.7, 10.1, 13, 4], pair: [10.7, 6.6, 14, 4], brick: [10.5, 10.5, 10, 2], tower: [32, 33, 49.5, 14],
};
export const TINTS = { flats: 3, corner: 4, white: 3, pair: 3, block: 2, brick: 4 };        // as many colours of each as export_fronts.py makes; the others have one
const SPECIAL = /Soudha|Stadium|High Court|Library|Church|Cathedral|Shrine|Chapel|Temple|Mosque|Masjid|Dargah|Museum|Palace|Market|Station|Metro|Tipu|Statue|Memorial/i;
export const key = (b) => `${b.x.toFixed(1)},${b.y.toFixed(1)}`;

/** The smallest box around a house: middle, heading of its sides, half sizes, and how much of it the house fills. */
function box(P) {
  let best = null, area = 0;
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length], h = Math.atan2(q.y - p.y, q.x - p.x), c = Math.cos(h), n = Math.sin(h), us = P.map((r) => r.x * c + r.y * n), vs = P.map((r) => -r.x * n + r.y * c);
    const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs), size = (u1 - u0) * (v1 - v0); area += (p.x * q.y - q.x * p.y) / 2;
    if (!best || size < best.size) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2; best = { size, h, x: u * c - v * n, y: u * n + v * c, a: (u1 - u0) / 2, b: (v1 - v0) / 2 }; }
  });
  return { ...best, fill: Math.abs(area) / best.size };
}

/** Models that could stand in for a house of this size, best first: [name, how badly it fits]. */
function fits(w, d, h, floors) {
  const out = [];
  for (const [name, [W, D, H, F]] of Object.entries(MODELS)) {
    const kw = w / W, kd = d / D, kh = h / H, storey = floors / F;
    if (kw < 0.6 || kw > 1.6 || kd < 0.25 || kd > 3.2 || kh < 0.45 || kh > 1.6 || kw / kh > 2 || kh / kw > 1.75) continue;
    out.push([name, Math.abs(Math.log(kw / kh)) + 0.4 * Math.abs(Math.log(kh)) + 0.5 * Math.abs(Math.log(storey)) + 0.15 * Math.abs(Math.log(kd))]);
  }
  return out.sort((a, b) => a[1] - b[1]);
}

/** Houses near a road that get models: [{ b, pieces: [{ x, y, h, w, d, tall, fits }] }]. x, y is the middle of the front wall and h looks at the street. */
export function fronts(road, street, reach = 60) {
  const go = (p, q) => ({ x: p.x + Math.cos(p.heading) * q, y: p.y + Math.sin(p.heading) * q }), on = [...Array(30)].map((_, i) => 5 * i + 5), middle = [...road, ...on.map((q) => go(road.at(-1), q)), ...on.map((q) => go(road[0], -q))];      // the city goes on past both ends
  const seen = new Set(), out = [], close = (q) => middle.some((p, i) => i % 3 === 0 && Math.hypot(p.x - q.x, p.y - q.y) < reach);
  for (const p of middle) for (const du of [-60, -36, -12, 12, 36, 60]) for (const dv of [-60, -36, -12, 12, 36, 60]) for (const b of street.houses.near(p.x + du, p.y + dv)) {
    if (seen.has(b)) continue; seen.add(b); if (SPECIAL.test(b.name || '') || !b.poly.some(close)) continue;
    const o = box(b.poly); if (o.fill < 0.78) continue;
    const floors = b.floors + (b.shop ? 1 : 0), tall = (b.shop ? 3.3 : 0) + 3.2 * b.floors + 0.8, c = Math.cos(o.h), n = Math.sin(o.h);
    if ([[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([i, j]) => street.fromStreet(o.x + i * o.a * c - j * o.b * n, o.y + i * o.a * n + j * o.b * c) < 0.5)) continue;
    const sides = [0, 1, 2, 3].map((k) => { const h = o.h + k * Math.PI / 2, deep = k % 2 ? o.b : o.a, wide = k % 2 ? o.a : o.b; return { h, deep, wide, off: Math.min(...middle.map((p) => Math.hypot(p.x - o.x - Math.cos(h) * deep, p.y - o.y - Math.sin(h) * deep))) }; }).sort((a, b) => a.off - b.off);
    const { h, deep, wide } = sides[0];
    for (const parts of [1, 2, 3, 4, 5, 6]) {
      const w = 2 * wide / parts, ok = fits(w, 2 * deep, tall, floors); if (!ok.length || (ok[0][1] > 0.55 && parts < 6 && w > 13)) continue;
      out.push({ b, pieces: [...Array(parts)].map((_, i) => { const t = -wide + w * (i + 0.5); return { x: o.x + Math.cos(h) * deep - Math.sin(h) * t, y: o.y + Math.sin(h) * deep + Math.cos(h) * t, h, w, d: 2 * deep, tall, fits: ok }; }) }); break;
    }
  }
  return out;
}

/** One model for each piece, so that neighbours differ: [name with its colour, x, y, height above the road, heading, [scales: depth, width, height]]. */
export function choose(list) {
  const put = [], used = {};
  for (const { pieces } of list) for (const q of pieces) {
    let best = null;
    for (const [name, bad] of q.fits) for (let t = 0; t < (TINTS[name] || 1); t++) {
      const cost = bad + 0.04 * (used[name + t] || 0) + put.reduce((s, o) => { const far = Math.hypot(o.x - q.x, o.y - q.y); return far > 70 || o.name !== name ? s : s + (o.t === t ? 0.9 : 0.35) * (1 - far / 70); }, 0);
      if (!best || cost < best.cost) best = { cost, name, t };
    }
    used[best.name + best.t] = (used[best.name + best.t] || 0) + 1; put.push({ ...q, ...best });
  }
  return put.map((q) => { const [W, D, H] = MODELS[q.name]; return [`${q.name}${q.t}`, q.x, q.y, 0, q.h, [q.d / D, q.w / W, q.tall / H]]; });
}

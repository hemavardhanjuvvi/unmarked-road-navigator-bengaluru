import { clamp, lerp, makeRng } from './util.js';
import { VEHICLES } from './agents.js';
import { STEPS } from './predict.js';

/** Draws the scene as flat-shaded boxes on a plain 2D canvas. No libraries. */
const SKY = ['#f4c9a0', '#e9a477'], EARTH = '#b9683f', EARTH_DARK = '#a65a35', ROAD = '#5d565b', ROAD_EDGE = '#8d6a56';
const BLUE = '80,190,255', WARM = '255,226,120', RED = '255,70,84';

// Boxes: [x0, x1, y0, y1, z0, z1, colour], x forward, y left, z up.
const wheels = (l, w, r = 0.3) => [[-l, -l + 2 * r, -w, w, 0, 2 * r, '#26222a'], [l - 2 * r, l, -w, w, 0, 2 * r, '#26222a']];
const MODELS = {
  auto: () => [...wheels(1.2, 0.6, 0.2), [-1.3, 0.9, -0.65, 0.65, 0.3, 0.95, '#2e8b45'], [0.9, 1.3, -0.4, 0.4, 0.3, 0.9, '#2e8b45'],
    [-1.25, 0.65, -0.6, 0.6, 0.95, 1.45, '#3b3a35'], [-1.35, 0.8, -0.68, 0.68, 1.45, 1.75, '#f5c518']],
  bike: (t) => [...wheels(1.0, 0.07), [-0.7, 0.6, -0.13, 0.13, 0.45, 0.85, ['#b3202c', '#2b4a9b', '#2a2a2e'][Math.floor(t * 3)]],
    [0.55, 0.7, -0.36, 0.36, 0.95, 1.05, '#222'], [-0.45, 0.05, -0.25, 0.25, 0.8, 1.45, ['#f2f0e6', '#d95f3b', '#4d8fac'][Math.floor(t * 7) % 3]], [-0.3, 0.0, -0.14, 0.14, 1.45, 1.75, t < 0.6 ? '#1f1d22' : '#7a4a30']],
  cycle: (t) => [[-0.9, 0.9, -0.04, 0.04, 0, 0.6, '#333'], [-0.3, 0.1, -0.22, 0.22, 0.8, 1.4, t < 0.5 ? '#e8d9b8' : '#6d8f5a'], [-0.2, 0.05, -0.12, 0.12, 1.4, 1.68, '#5b3826']],
  car: (t) => { const c = ['#f3f1ec', '#b9bec4', '#a8262e', '#3d5a80'][Math.floor(t * 4)]; return [...wheels(1.6, 0.86), [-2, 2, -0.85, 0.85, 0.3, 0.9, c], [-1.5, 0.8, -0.74, 0.74, 0.9, 1.35, '#2f3a44'], [-1.35, 0.6, -0.72, 0.72, 1.35, 1.5, c]]; },
  bus: () => [...wheels(3.8, 1.26, 0.48), [-5, 5, -1.25, 1.25, 0.5, 1.5, '#c8322b'], [-4.95, 4.95, -1.22, 1.22, 1.5, 2.3, '#33404a'], [-5, 5, -1.25, 1.25, 2.3, 2.9, '#f0e2c0']],
  truck: (t) => [...wheels(3.0, 1.2, 0.48), [2.0, 3.7, -1.15, 1.15, 0.6, 1.5, '#e8792b'], [2.0, 3.6, -1.1, 1.1, 1.5, 2.1, '#33404a'], [1.9, 3.75, -1.2, 1.2, 2.1, 2.6, '#f2c230'],
    [-3.75, 1.8, -1.2, 1.2, 0.8, 1.5, '#2b6f8f'], [-3.75, 1.8, -1.2, 1.2, 1.5, 2.4, t < 0.5 ? '#d9542f' : '#8d5a3a']],
  cart: () => [...wheels(0.7, 0.55), [-0.9, 0.9, -0.55, 0.55, 0.6, 0.75, '#8a5a34'], [-0.75, 0.1, -0.45, 0.45, 0.75, 1.0, '#f08a24'], [0.15, 0.75, -0.45, 0.45, 0.75, 0.95, '#6fa53a']],
  pedestrian: (t) => { const c = ['#c2255c', '#f2f0e6', '#1f7a8c', '#e0a030', '#6a4c93'][Math.floor(t * 5)]; return [[-0.13, 0.13, -0.18, 0.18, 0, 0.75, t < 0.5 ? c : '#3a3a44'], [-0.15, 0.15, -0.24, 0.24, 0.75, 1.4, c], [-0.12, 0.12, -0.12, 0.12, 1.4, 1.68, '#5b3826']]; },
  cow: (t) => { const c = t < 0.6 ? '#eee6d8' : '#8b6b4f'; return [[-0.9, -0.7, -0.28, 0.28, 0, 0.7, c], [0.5, 0.7, -0.28, 0.28, 0, 0.7, c], [-1.0, 0.8, -0.38, 0.38, 0.65, 1.3, c], [0.35, 0.7, -0.25, 0.25, 1.3, 1.5, c], [0.8, 1.25, -0.17, 0.17, 0.95, 1.4, c], [0.9, 1.0, -0.32, 0.32, 1.4, 1.55, '#4a3a30']]; },
  ego: () => [...wheels(1.6, 0.89, 0.33), [-2, 2, -0.87, 0.87, 0.32, 0.85, '#f7f9fc'], [-1.7, 0.95, -0.75, 0.75, 0.85, 1.25, '#1c2a3a'], [-1.3, 0.5, -0.7, 0.7, 1.25, 1.42, '#22344a'], [-2.02, -1.96, -0.8, 0.8, 0.62, 0.74, '#ff4654']],
};

const shadeCache = new Map();
function shade(hex, k) {
  const key = hex + k;
  if (!shadeCache.has(key)) {
    const full = hex.length === 4 ? '#' + [...hex.slice(1)].map((c) => c + c).join('') : hex;
    const n = parseInt(full.slice(1), 16);
    shadeCache.set(key, `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(clamp(c * k, 0, 255))).join()})`);
  }
  return shadeCache.get(key);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas; this.g = canvas.getContext('2d');
    this.above = 0; this.camHeading = null;
  }

  resize() {
    const r = this.canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = r.width; this.h = r.height;
    this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  aim(sim, view, still = false) {
    const { ego } = sim;
    this.above += ((view === 'above' ? 1 : 0) - this.above) * (still ? 1 : 0.12);
    const h = sim.guide.heading_(sim.plan.start.s + 10);
    this.camHeading = this.camHeading === null ? h : this.camHeading + (h - this.camHeading) * 0.06;
    const k = this.above, up = clamp(90 / this.h, 0.19, 0.3);        // from above, sit clear of the buttons
    const back = lerp(11, -8.5 + 46 * (up - 0.19), k), height = lerp(8.5, 46, k);
    this.pitch = lerp(0.40, 1.45, k);
    const narrow = clamp(this.w / this.h / 1.1, 0.62, 1);
    this.focal = this.h * lerp(0.95 * narrow, 1.0, k);
    this.horizon = this.h * lerp(0.47, 0.5, k);
    this.cam = { x: ego.x - Math.cos(this.camHeading) * back, y: ego.y - Math.sin(this.camHeading) * back, z: height };
    this.ch = Math.cos(this.camHeading); this.sh = Math.sin(this.camHeading);
    this.cp = Math.cos(this.pitch); this.sp = Math.sin(this.pitch);
  }

  /** World point to [screen x, screen y, depth]. */
  project(x, y, z = 0) {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    const f = dx * this.ch + dy * this.sh, r = dx * this.sh - dy * this.ch;
    const depth = f * this.cp - dz * this.sp, up = f * this.sp + dz * this.cp;
    const k = this.focal / Math.max(depth, 0.3);
    return [this.w / 2 + r * k, this.horizon - up * k, depth];
  }

  /** Screen point to the ground, for dropping things on the road. */
  ground(px, py) {
    const r = (px - this.w / 2) / this.focal, u = (this.horizon - py) / this.focal;
    const down = this.sp - u * this.cp;
    if (down <= 0.02) return null;
    const t = this.cam.z / down, f = (this.cp + u * this.sp) * t, side = r * t;
    return { x: this.cam.x + f * this.ch + side * this.sh, y: this.cam.y + f * this.sh - side * this.ch };
  }

  poly(points, fill) {
    const p = points.map((q) => this.project(...q));
    if (p.some((q) => q[2] < 0.5)) return;
    const g = this.g;
    g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath();
    g.fillStyle = fill; g.fill();
  }

  /** A flat band on the ground along [x, y] points. */
  ribbon(points, width, colour) {
    const left = [], right = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy);
      if (n < 1e-3) continue;
      const w = width / 2 / n, [x, y] = points[i];
      left.push([x - dy * w, y + dx * w, 0.02]); right.push([x + dy * w, y - dx * w, 0.02]);
    }
    if (left.length > 1) this.poly([...left, ...right.reverse()], colour);
  }

  model(name, a, alpha = 1) {
    const g = this.g, boxes = MODELS[name](a.tint || 0), c = Math.cos(a.heading), s = Math.sin(a.heading);
    const at = (x, y, z) => [a.x + x * c - y * s, a.y + x * s + y * c, z];
    const view = Math.atan2(this.cam.y - a.y, this.cam.x - a.x) - a.heading;
    const fromX = Math.cos(view), fromY = Math.sin(view);
    g.globalAlpha = alpha;
    const l = a.L / 2, w = a.W / 2;
    this.poly([[l, w], [l, -w], [-l, -w], [-l, w]].map(([x, y]) => { const p = at(x, y, 0.01); return [p[0] + 0.35, p[1] - 0.25, 0.01]; }), 'rgba(40,20,20,.35)');
    const order = boxes.map((b) => [b, b[4] * 10 + ((b[0] + b[1]) * fromX + (b[2] + b[3]) * fromY)]).sort((p, q) => p[1] - q[1]);
    for (const [[x0, x1, y0, y1, z0, z1, colour]] of order) {
      const X = fromX > 0 ? x1 : x0, Y = fromY > 0 ? y1 : y0;
      this.poly([at(X, y0, z0), at(X, y1, z0), at(X, y1, z1), at(X, y0, z1)], shade(colour, 0.8));
      this.poly([at(x0, Y, z0), at(x1, Y, z0), at(x1, Y, z1), at(x0, Y, z1)], shade(colour, 0.62));
      this.poly([at(x0, y0, z1), at(x1, y0, z1), at(x1, y1, z1), at(x0, y1, z1)], shade(colour, 1.05));
    }
    g.globalAlpha = 1;
  }

  scenery(sim, s0, s1) {
    const items = [];
    for (let i = Math.max(0, Math.floor(s0 / 7)); i < s1 / 7; i++) {
      const r = makeRng(sim.seed * 7919 + i * 104729);
      for (const side of [1, -1]) {
        if (r.chance(0.35)) continue;
        const s = i * 7 + r.range(0, 6), off = side * (sim.road.halfWidth(s, side) + r.range(2.6, 13));
        const p = sim.road.pose(s, off), kind = r.weighted({ tree: 5, bush: 4, stone: 0.6, hut: Math.abs(off) > 10 ? 2 : 0 });
        items.push({ ...p, kind, size: r.range(0.8, 1.35), tone: r.next() });
      }
    }
    return items;
  }

  drawScenery(o) {
    const g = this.g;
    if (o.kind === 'tree' || o.kind === 'bush') {
      const tall = o.kind === 'tree' ? 2.6 * o.size : 0.4, radius = (o.kind === 'tree' ? 1.7 : 0.75) * o.size;
      const base = this.project(o.x, o.y, 0), top = this.project(o.x, o.y, tall);
      if (base[2] < 3) return;
      const k = this.focal / top[2], leaf = o.tone < 0.5 ? '#5f7a3a' : '#7c8a3c';
      const shadow = this.project(o.x + 0.9, o.y - 0.6, 0);
      g.fillStyle = 'rgba(70,30,20,.28)'; g.beginPath(); g.ellipse(shadow[0], shadow[1], radius * k, radius * k * (0.3 + 0.6 * this.above), 0, 0, 7); g.fill();
      if (o.kind === 'tree') { g.strokeStyle = '#5a3a2a'; g.lineWidth = 0.28 * k; g.beginPath(); g.moveTo(base[0], base[1]); g.lineTo(top[0], top[1]); g.stroke(); }
      for (const [dx, dy, r, tone] of [[0, 0, 1, 0.72], [-0.35, -0.3, 0.8, 0.95], [0.25, -0.45, 0.6, 1.12]]) {
        g.fillStyle = shade(leaf, tone); g.beginPath(); g.arc(top[0] + dx * radius * k, top[1] + dy * radius * k, r * radius * k, 0, 7); g.fill();
      }
    } else {
      const c = Math.cos(o.heading), s = Math.sin(o.heading), hut = o.kind === 'hut';
      const boxes = hut ? [[-2.5, 2.5, -1.8, 1.8, 0, 2.6, o.tone < 0.5 ? '#e2c290' : '#6fa3a8'], [-2.8, 2.8, -2.1, 2.1, 2.6, 2.8, '#8a4a34']]
        : [[-0.15, 0.15, -0.3, 0.3, 0, 0.6, '#f3efe4'], [-0.15, 0.15, -0.3, 0.3, 0.6, 0.85, '#f2c230']];
      const at = (x, y, z) => [o.x + x * c - y * s, o.y + x * s + y * c, z];
      const v = Math.atan2(this.cam.y - o.y, this.cam.x - o.x) - o.heading;
      for (const [x0, x1, y0, y1, z0, z1, colour] of boxes) {
        const X = Math.cos(v) > 0 ? x1 : x0, Y = Math.sin(v) > 0 ? y1 : y0;
        this.poly([at(X, y0, z0), at(X, y1, z0), at(X, y1, z1), at(X, y0, z1)], shade(colour, 0.85));
        this.poly([at(x0, Y, z0), at(x1, Y, z0), at(x1, Y, z1), at(x0, Y, z1)], shade(colour, 0.68));
        this.poly([at(x0, y0, z1), at(x1, y0, z1), at(x1, y1, z1), at(x0, y1, z1)], colour);
      }
    }
  }

  drawRoad(sim) {
    const { road, ego } = sim, s0 = Math.max(0, ego.s - 14 - 8 * this.above), left = [], right = [], outerL = [], outerR = [];
    for (let s = s0; s < ego.s + 130; s += 2) {
      const a = road.halfWidth(s, 1), b = road.halfWidth(s, -1), rag = 0.25 * Math.sin(s * 1.7) + 0.2 * Math.sin(s * 0.63);
      const l = road.pose(s, a), r = road.pose(s, -b), L = road.pose(s, a + 0.9 + rag), R = road.pose(s, -b - 0.9 + rag);
      if (this.project(l.x, l.y)[2] < 0.6 || this.project(r.x, r.y)[2] < 0.6 || this.project(L.x, L.y)[2] < 0.6 || this.project(R.x, R.y)[2] < 0.6) continue;
      left.push([l.x, l.y]); right.push([r.x, r.y]); outerL.push([L.x, L.y]); outerR.push([R.x, R.y]);
    }
    this.poly([...outerL, ...outerR.reverse()], ROAD_EDGE);
    this.poly([...left, ...right.reverse()], ROAD);
    for (let i = Math.floor(s0 / 5); i < (ego.s + 80) / 5; i++) {        // patched tarmac and blown sand
      const r = makeRng(sim.seed * 31 + i * 7907), s = i * 5 + r.range(0, 4), d = r.range(-0.9, 0.9) * road.halfWidth(s, 1);
      const l = r.range(0.8, 3.2), w = r.range(0.4, 1.3);
      const tone = r.pick(['rgba(40,34,40,.28)', 'rgba(120,108,108,.25)', 'rgba(185,120,80,.30)']);
      this.poly([[-l, -w], [l * 0.8, -w * 1.1], [l, w * 0.8], [-l * 0.7, w]].map(([a, b]) => { const p = road.pose(s + a / 2, d + b / 2); return [p.x, p.y]; }), tone);
    }
  }

  draw(sim, { view = 'chase', layers = true, flash = 0, still = false } = {}) {
    this.aim(sim, view, still);
    const g = this.g, { ego, plan, guide } = sim;
    // Ground and sky
    g.fillStyle = EARTH; g.fillRect(0, 0, this.w, this.h);
    const far = this.project(this.cam.x + this.ch * 400, this.cam.y + this.sh * 400)[1];
    if (far > 0) {
      const sky = g.createLinearGradient(0, 0, 0, far);
      sky.addColorStop(0, SKY[1]); sky.addColorStop(1, SKY[0]);
      g.fillStyle = sky; g.fillRect(0, 0, this.w, far);
      g.fillStyle = '#d99a74'; g.beginPath(); g.moveTo(0, far);
      for (let i = 0; i <= 40; i++) { const a = i / 40 * 6 - this.camHeading * 3; g.lineTo((this.w * i) / 40, far - this.h * (0.025 + 0.015 * Math.sin(a * 2.1) + 0.012 * Math.sin(a * 4.7 + 1))); }
      g.lineTo(this.w, far); g.fill();
    }
    for (let i = Math.floor((ego.s - 10 - 16 * this.above) / 6); i < (ego.s + 100) / 6; i++) {
      const r = makeRng(i * 6007 + 5), side = r.sign(), p = sim.road.pose(Math.max(0, i * 6), side * r.range(8, 26)), z = r.range(1.5, 5);
      this.poly([[-z, -1], [z, -1.5], [z * 0.8, 1.4], [-z * 0.7, 1]].map(([a, b]) => [p.x + a * Math.cos(p.heading) - b * Math.sin(p.heading), p.y + a * Math.sin(p.heading) + b * Math.cos(p.heading)]), EARTH_DARK);
    }
    this.drawRoad(sim);
    for (const a of sim.agents) if (a.kind === 'pothole') this.pothole(a);

    const cause = plan.reason.cause;
    if (layers) this.foresight(sim, guide, plan, cause);

    // Everything upright, far to near
    const things = [];
    for (const o of this.scenery(sim, ego.s - 8 - 14 * this.above, ego.s + 125)) things.push({ x: o.x, y: o.y, draw: () => this.drawScenery(o) });
    for (const a of sim.agents) {
      if (a.kind === 'pothole') continue;
      const hidden = layers && !sim.perception.visible.has(a.id) && Math.abs(a.s - ego.s) < 60;
      things.push({ x: a.x, y: a.y, draw: () => this.model(a.kind, a, hidden ? 0.3 : 1) });
    }
    things.push({ x: ego.x, y: ego.y, draw: () => this.model('ego', ego) });
    for (const t of things) t.depth = this.project(t.x, t.y)[2];
    things.filter((t) => t.depth > 1).sort((a, b) => b.depth - a.depth).forEach((t) => t.draw());
    if (layers) this.labels(sim, cause);
    if (flash > 0) { g.fillStyle = `rgba(${RED},${0.35 * flash})`; g.fillRect(0, 0, this.w, this.h); }
  }

  pothole(a) {
    const ring = (k, colour) => this.poly(Array.from({ length: 10 }, (_, i) => {
      const t = i * 0.628, r = k * (1 + 0.15 * Math.sin(i * 2.3 + a.tint * 9)), c = Math.cos(a.heading), s = Math.sin(a.heading);
      const x = (a.L / 2) * r * Math.cos(t), y = (a.W / 2) * r * Math.sin(t);
      return [a.x + x * c - y * s, a.y + x * s + y * c];
    }), colour);
    ring(1.15, '#7d6458'); ring(0.95, '#332a2e'); ring(0.6, '#6b4a3c');
  }

  /** What the car expects: warm trails for others, blue for itself. */
  foresight(sim, guide, plan, cause) {
    const g = this.g, world = (s, d) => { const p = guide.toWorld(s, d); return [p.x, p.y]; };
    g.fillStyle = 'rgba(255,255,255,.55)';
    for (const p of [...guide.left, ...guide.right]) {
      const q = this.project(p.x, p.y);
      if (q[2] > 1) { g.beginPath(); g.arc(q[0], q[1], clamp(0.09 * this.focal / q[2], 0.7, 3), 0, 7); g.fill(); }
    }
    for (const p of sim.predictions) {
      if (p.track.kind === 'pothole') continue;
      for (const guess of p.guesses) {
        if (guess.p < 0.04 || guess.empty) continue;
        const pts = [];
        for (let i = 0; i <= STEPS; i++) pts.push(world(guess.path[2 * i], guess.path[2 * i + 1]));
        const hot = cause && cause.id === p.track.id && cause.guess === guess.name;
        this.ribbon(pts, p.track.kind === 'hidden' ? 0.5 : Math.min(0.8, p.m.W * 0.55), `rgba(${hot ? RED : WARM},${(hot ? 0.35 : 0.12) + 0.5 * guess.p})`);
      }
    }
    const trunk = [plan.start, ...plan.trunk];
    const tail = plan.trunk[plan.trunk.length - 1];
    for (const b of [...plan.branches].sort((x, y) => x.p - y.p)) {
      this.ribbon([tail, ...b.states].map((q) => world(q.s, q.d)), 0.35 + 0.9 * b.p, `rgba(${b.danger ? RED : BLUE},${0.22 + 0.6 * b.p})`);
    }
    this.ribbon(trunk.map((q) => world(q.s, q.d)), 1.5, `rgba(${BLUE},.9)`);
  }

  labels(sim, cause) {
    if (!cause) return;
    const p = sim.predictions.find((q) => q.track.id === cause.id);
    if (!p) return;
    const g = this.g, w = sim.guide.toWorld(p.m.s, p.m.d), high = cause.kind === 'hidden' ? 1.9 : { bus: 3.4, truck: 3.1 }[cause.kind] || 2.2;
    const base = this.project(w.x, w.y, 0), q = this.project(w.x, w.y, high);
    if (q[2] < 3) return;
    if (cause.kind === 'hidden') this.model('pedestrian', { x: w.x, y: w.y, heading: w.heading, L: 0.6, W: 0.6, tint: 0.3 }, 0.45);
    const k = this.focal / base[2];
    g.strokeStyle = `rgb(${RED})`; g.lineWidth = 2.5; g.beginPath();
    g.ellipse(base[0], base[1], Math.max(12, (VEHICLES.has(cause.kind) ? 1.5 : 0.9) * k), Math.max(6, 0.6 * k), 0, 0, 7); g.stroke();
    const text = `${Math.max(1, Math.round(cause.p * 100))}%`;
    g.font = '700 16px "Baloo 2", sans-serif';
    const tw = g.measureText(text).width + 16, x = clamp(q[0], tw / 2 + 4, this.w - tw / 2 - 4), y = Math.max(20, q[1] - 14);
    g.fillStyle = `rgb(${RED})`; g.beginPath(); g.roundRect(x - tw / 2, y - 14, tw, 24, 12); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y - 1);
  }
}

// Records what the JavaScript driver saw and decided on real game trips: node record_driver.mjs [trip number] > looks.txt
import fs from 'node:fs'; import { World } from '../../game/world.js'; import { City } from '../../game/city.js'; import { EGO } from '../../src/planner.js';
const KINDS = ['auto', 'bike', 'car', 'bus', 'truck', 'cycle', 'pedestrian', 'cow', 'hidden', 'cart', 'pothole', 'line'], ids = new Map(), id = (k) => { if (!ids.has(k)) ids.set(k, ids.size + 1); return ids.get(k); };
const city = new City(JSON.parse(fs.readFileSync(new URL('../../game/maps/bengaluru-centre.json', import.meta.url)))), out = [];
{
  const seed = Number(process.argv[2] || 0);
  const trip = new World({ seed: 5000 + seed, traffic: 0, city }).randomTrip(), w = new World({ seed: 5000 + seed, traffic: 1, city, trip, rash: 1 });
  const decide = w.planner.plan.bind(w.planner); let first = true;
  w.planner.plan = (ego, guide, predictions, cruise, dt) => {
    const e = w.ego, tracks = [...new Set(predictions.map((p) => p.track))].filter((t) => t.kind !== 'hidden');
    const line = [first ? 1 : 0, EGO.L, EGO.W, EGO.wheelbase, e.x, e.y, e.heading, e.v, e.a, e.steer, cruise, dt, guide.left.length]; first = false;
    for (const s of [guide.left, guide.right]) for (const p of s) line.push(p.x, p.y);
    line.push(tracks.length); for (const t of tracks) { const k = KINDS.indexOf(t.kind); if (k < 0) throw new Error(t.kind); line.push(id(t.id), k, t.x, t.y, t.vx, t.vy, t.heading, t.L, t.W, t.fresh === false ? 0 : 1); }
    const plan = decide(ego, guide, predictions, cruise, dt); line.push(plan.accel, plan.target, plan.wanted, plan.back ? 1 : 0, w.planner.aside ? 1 : 0); out.push(line.join(' ')); return plan;
  };
  while (!w.arrived && w.time < 90) w.step();
}
console.log(out.join('\n'));

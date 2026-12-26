// Drive many trips on automatic and count what goes wrong, one worker per processor core:
// node game/benchmark.js [trips] [traffic] [first seed] [wet 0/1] [list each crash 0/1] [rash 0..1] [area]
import fs from 'node:fs';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { City } from './city.js';
import { World } from './world.js';

if (isMainThread) {
  const [trips = 40, traffic = 1, first = 20000, wet = 0, detail = 0, rash = 1] = process.argv.slice(2, 8).map(Number), area = process.argv[8] || 'centre';
  const seeds = [...Array(trips)].map((_, i) => first + i), sum = {}, kinds = {}, notes = [];
  let arrived = 0, clean = 0;
  await Promise.all([...Array(Math.min(trips, os.cpus().length))].map(() => new Promise((done, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { traffic, wet: !!wet, rash, area } });
    const next = () => { if (seeds.length) w.postMessage(seeds.shift()); else { w.terminate(); done(); } };
    w.on('error', fail);
    w.on('message', (r) => {
      arrived += r.arrived; clean += !(r.stats.crashes + r.stats.walls);
      for (const k in r.stats) sum[k] = (sum[k] || 0) + r.stats[k];
      for (const c of r.contacts) { const k = (c.struck ? 'struck by ' : 'hit ') + c.kind + (c.parked ? ' (parked)' : ''); kinds[k] = (kinds[k] || 0) + 1; notes.push(`${r.seed} ${k} t ${c.time.toFixed(1)} me ${c.egoSpeed.toFixed(1)} it ${c.otherSpeed.toFixed(1)}`); }
      if (!r.arrived) notes.push(`${r.seed} did not arrive: ${r.why}`);
      next();
    });
    next();
  })));
  if (detail) console.log(notes.join('\n'));
  for (const k in sum) sum[k] = +sum[k].toFixed(1);
  console.log(JSON.stringify({ area, trips, traffic, rash, wet: !!wet, first, arrived, tripsWithoutCrash: clean, km: +(sum.distance / 1000).toFixed(1), kmh: +(sum.distance / sum.time * 3.6).toFixed(1), ...sum, kinds }));
} else {
  const city = new City(JSON.parse(fs.readFileSync(new URL(`../../../../game/maps/bengaluru-${workerData.area}.json`, import.meta.url)))), { traffic, wet, rash } = workerData;
  parentPort.on('message', (seed) => {
    const trip = new World({ seed, traffic: 0, city }).randomTrip();
    const w = new World({ seed, traffic, city, trip, wet, rash });
    while (!w.arrived && w.time < 420) w.step();
    parentPort.postMessage({ seed, arrived: !!w.arrived, stats: w.stats, contacts: w.contacts, why: `${w.left.toFixed(0)} m left, held ${w.held}, ${JSON.stringify(w.plan.reason)}` });
  });
}

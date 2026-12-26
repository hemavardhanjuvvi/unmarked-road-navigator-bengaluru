// Runs both drivers over the same seeds and prints what happened.
// node scripts/benchmark.js [runs] [seconds] [traffic] [first seed]
// VERBOSE=1 lists every contact.
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Simulation, DT } from '../src/sim.js';

function run({ seed, mode, seconds, traffic }) {
  const sim = new Simulation({ seed, mode, traffic });
  let last = null, planMs = 0, plans = 0;
  for (let k = 0; k < seconds / DT; k++) {
    sim.step();
    if (sim.plan !== last) { last = sim.plan; planMs += sim.planMs; plans++; }
  }
  return { seed, mode, ...sim.stats, contacts: sim.contacts, planMs, plans };
}

if (!isMainThread) {
  parentPort.on('message', (job) => parentPort.postMessage(run({ ...workerData, ...job })));
} else {
  const [runs = 40, seconds = 90, traffic = 1, first = 1000] = process.argv.slice(2).map(Number);
  const jobs = [];
  for (let i = 0; i < runs; i++) for (const mode of ['foresight', 'reactive']) jobs.push({ seed: first + i, mode });
  const results = [];
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length) }, () => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { seconds, traffic } });
    const next = () => { const job = jobs.shift(); if (job) worker.postMessage(job); else { worker.terminate(); done(); } };
    worker.on('message', (r) => { results.push(r); next(); });
    worker.on('error', fail);
    next();
  })));
  results.sort((a, b) => a.seed - b.seed);

  const out = { runs, seconds, traffic, firstSeed: first, drivers: {} };
  for (const mode of ['foresight', 'reactive']) {
    const rs = results.filter((r) => r.mode === mode);
    const sum = (f) => rs.reduce((t, r) => t + f(r), 0);
    const own = rs.flatMap((r) => r.contacts.filter((c) => !c.struck).map((c) => ({ ...c, seed: r.seed })));
    const struck = rs.flatMap((r) => r.contacts.filter((c) => c.struck).map((c) => ({ ...c, seed: r.seed })));
    const km = sum((r) => r.distance) / 1000, by = {};
    for (const c of own) by[c.kind] = (by[c.kind] || 0) + 1;
    if (process.env.VERBOSE) for (const c of [...own, ...struck]) console.error(mode, c.seed, c.time.toFixed(1), c.kind, 'ego', c.egoSpeed.toFixed(1), 'other', c.otherSpeed.toFixed(1), c.struck ? 'struck' : '');
    out.drivers[mode] = {
      km: +km.toFixed(1), meanSpeedKmh: +(km / ((runs * seconds) / 3600)).toFixed(1),
      ownContacts: own.length, runsWithOwnContact: new Set(own.map((c) => c.seed)).size, contactsWith: by,
      struckByOthers: struck.length, hardBrakesPerKm: +(sum((r) => r.hardBrakes) / km).toFixed(2),
      closeCalls: sum((r) => r.closeCalls), closeCallsPerKm: +(sum((r) => r.closeCalls) / km).toFixed(2),
      potholesHitPerKm: +(sum((r) => r.potholes) / km).toFixed(2), shareOfTimeStopped: +(sum((r) => r.stopped) / (runs * seconds)).toFixed(3),
      secondsOverEdge: +sum((r) => r.offRoad).toFixed(1), meanPlanMs: +(sum((r) => r.planMs) / sum((r) => r.plans)).toFixed(1),
    };
  }
  console.log(JSON.stringify(out, null, 2));
}

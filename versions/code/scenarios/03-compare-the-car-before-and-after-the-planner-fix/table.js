// Prints the README's before and after tables from scenarios/results/. node scenarios/table.js
import { readFileSync } from 'node:fs';
import { SCENARIOS } from './catalogue.js';
const load = (name) => readFileSync(new URL(`./results/${name}/runs.jsonl`, import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const versions = { before: load('before'), after: load('after') };
const hits = (rs, set, driver, id) => rs.filter((r) => r.set === set && r.driver === driver && r.outcome === 'hit'
  && (id ? r.scenario === id : r.scenario !== 'flooded-potholes')).length;
const cell = (version, set, driver, id) => hits(versions[version], set, driver, id);

const potholes = (version, set, driver) => versions[version].filter((r) => r.scenario === 'flooded-potholes' && r.set === set && r.driver === driver && r.outcome === 'pothole').length;

for (const set of ['normal', 'fast']) {
  console.log(`\n**Target speed ${set === 'normal' ? 36 : 50} km/h**\n`);
  console.log('| Scenario | Foresight before | Foresight after | Reactive before | Reactive after | Brake-only after |\n|---|---|---|---|---|---|');
  const columns = [['before', 'foresight'], ['after', 'foresight'], ['before', 'reactive'], ['after', 'reactive'], ['after', 'stopper']];
  for (const s of SCENARIOS) if (s.id !== 'flooded-potholes') console.log(`| \`${s.id}\` | ${columns.map(([v, d]) => cell(v, set, d, s.id)).join(' | ')} |`);
  console.log(`| **All, out of 480** | ${columns.map(([v, d]) => `**${cell(v, set, d)}**`).join(' | ')} |`);
  console.log(`| \`flooded-potholes\`, potholes hit | ${columns.map(([v, d]) => potholes(v, set, d)).join(' | ')} |`);
}

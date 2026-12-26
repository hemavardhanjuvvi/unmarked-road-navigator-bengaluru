// Packs baked Microsoft Rocketbox figures (MIT) into game/people/people.json.
// node game/tools/pack_people.mjs <folder with *.bake.json and *.webp>
// A bake holds, per figure: uv, index and vertex positions (cm, facing +z) for one standing frame and ten walking frames.
import fs from 'node:fs';
import path from 'node:path';

const from = process.argv[2], to = new URL('../people/', import.meta.url), FRAMES = 10;
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const smooth = (t) => t * t * (3 - 2 * t);

/** The animals come without a walk: swing the legs from the shoulder, diagonal pairs together, and give them the hump of Indian cattle. */
function animal(still, { top, front, back, middle, swing, hump }) {
  const F = still.slice();
  if (hump) for (let i = 0; i < F.length; i += 3) if (F[i + 1] > 100) F[i + 1] += 17 * Math.exp(-(((F[i + 2] - 62) / 17) ** 2)) * Math.max(0, 1 - Math.abs(F[i]) / 22);
  const walk = [...Array(FRAMES)].map((_, f) => F.map((v, i) => {
    const k = i % 3, x = F[i - k], y = F[i - k + 1], z = F[i - k + 2];
    if (y > top || z > front || z < back || k === 0) return v;
    const turn = f / FRAMES * 2 * Math.PI + ((x > 0) === (z > middle) ? 0 : Math.PI), down = smooth(Math.min(1, (top - y) / top));
    return k === 2 ? v + swing * Math.sin(turn) * down : v + swing * 0.37 * Math.max(0, Math.cos(turn)) * down * Math.min(1, (top - y) / (top * 0.63));
  }));
  return [F, ...walk];
}

const CATTLE = { top: 95, front: 90, back: -72, middle: 10, swing: 24 }, DOG = { top: 32, front: 26, back: -27, middle: 2, swing: 11 };
const out = [];
for (const file of fs.readdirSync(from).filter((f) => f.endsWith('.bake.json')).sort()) {
  const id = file.replace('.bake.json', ''), d = JSON.parse(fs.readFileSync(path.join(from, file)));
  if (/Male_Adult_05|Male_Adult_16/.test(id)) continue;
  const frames = /Cow|Dog/.test(id) ? animal(d.frames[0], /Dog/.test(id) ? DOG : { ...CATTLE, hump: /Brown/.test(id) }) : d.frames.map((F, f) => {
    const [mx, , mz] = d.info.mid[f];
    return F.map((v, i) => (i % 3 === 0 ? v - mx : i % 3 === 2 ? v - mz : v));
  });
  const n = d.uv.length / 2, P = new Int16Array(n * 3 * frames.length);
  // Turn from facing +z to facing +x; millimetres.
  frames.forEach((F, f) => { for (let i = 0; i < n; i++) { const o = (f * n + i) * 3; P[o] = Math.round(F[i * 3 + 2] * 10); P[o + 1] = Math.round(F[i * 3 + 1] * 10); P[o + 2] = Math.round(-F[i * 3] * 10); } });
  out.push({ id, looks: /Dog/.test(id) ? 3 : /Cow|Security/.test(id) ? 1 : 2, n, frames: frames.length, uv: b64(Uint16Array.from(d.uv, (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535))), index: b64(Uint16Array.from(d.index)), p: b64(P) });
  if (/Cow_Brown/.test(id)) fs.copyFileSync(path.join(from, id + '.webp'), new URL(id + 'a.webp', to)); // the others are recoloured by recolour_people.py
}
fs.writeFileSync(new URL('people.json', to), JSON.stringify(out));
console.log(out.map((o) => `${o.id} ${o.n}`).join(', '));

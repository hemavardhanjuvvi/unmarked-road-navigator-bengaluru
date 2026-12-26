// Cuts a very detailed car down part by part: node slim_car.mjs in.glb out.glb   Each material keeps its share of BUDGET; badges are left out later by export_car.py.
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { flatten, dequantize, weldPrimitive, prune, unpartition } from '@gltf-transform/functions'; import { MeshoptSimplifier } from 'meshoptimizer';
const [a, b] = process.argv.slice(2), io = new NodeIO().registerExtensions(ALL_EXTENSIONS), d = await io.read(a); await MeshoptSimplifier.ready;
const BUDGET = { body: 40000, fenders: 4000, wheels: 12000, tires: 2400, black: 4000, black2: 2500, interior: 0, glass_body: 5000, glass_lights: 1500, glass_front_lights: 500, chrome: 6000, chrome_dark: 700, chrome_rear_lights: 2500, chrome_rear_2: 800, brakedsk: 900, calipers: 500, calipers2: 0, alum: 0, metal: 0 };
/** Fewer triangles, with the direction of the surface counted too, so that reflections stay smooth. */
const cut = (p, ratio) => {
  const I = new Uint32Array(p.getIndices().getArray()), P = new Float32Array(p.getAttribute('POSITION').getArray()), N = new Float32Array(p.getAttribute('NORMAL').getArray()), want = Math.max(36, Math.floor(I.length * ratio / 3) * 3); if (want >= I.length) return;
  const [out] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, N, 3, [0.6, 0.6, 0.6], null, want, 0.05, []); p.setIndices(d.createAccessor().setType('SCALAR').setArray(out).setBuffer(d.getRoot().listBuffers()[0]));
};
await d.transform(dequantize(), flatten()); const sum = {}; const prims = d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()), n = (p) => (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3;
for (const p of prims) { const k = p.getMaterial().getName(); sum[k] = (sum[k] || 0) + n(p); }
for (const p of prims) { const k = p.getMaterial().getName(); if (!BUDGET[k]) { p.dispose(); continue; } for (const s of p.listSemantics()) if (!['POSITION', 'NORMAL'].includes(s)) p.setAttribute(s, null); weldPrimitive(p); cut(p, BUDGET[k] / sum[k]); }
await d.transform(prune(), unpartition()); await io.write(b, d);
const out = {}; for (const p of d.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) { const k = p.getMaterial().getName(); out[k] = (out[k] || 0) + n(p); } console.log(out);

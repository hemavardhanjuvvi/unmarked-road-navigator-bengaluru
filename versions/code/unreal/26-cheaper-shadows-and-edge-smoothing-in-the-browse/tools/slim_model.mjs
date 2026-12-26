// node slim.mjs in.glb out.glb TRIANGLES
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { flatten, dequantize, weld, simplify, join, dedup, prune, textureCompress, unpartition } from '@gltf-transform/functions'; import { MeshoptSimplifier } from 'meshoptimizer'; import sharp from 'sharp';
const [a, b, want] = process.argv.slice(2), io = new NodeIO().registerExtensions(ALL_EXTENSIONS), d = await io.read(a), count = () => { let n = 0; const seen = (m, k) => { for (const p of m.listPrimitives()) n += k * (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3; }; for (const node of d.getRoot().listNodes()) if (node.getMesh()) seen(node.getMesh(), 1); return Math.round(n); };
for (const s of d.getRoot().listAnimations()) s.dispose(); for (const n of d.getRoot().listNodes()) n.setSkin(null);
await d.transform(dequantize(), dedup(), flatten(), join({ keepNamed: false }), weld()); const was = count();
if (was > want) await d.transform(simplify({ simplifier: MeshoptSimplifier, ratio: want / was, error: +(process.argv[5] || 0.004), lockBorder: false }));
await d.transform(prune(), textureCompress({ encoder: sharp, targetFormat: 'png', resize: [1024, 1024] }), unpartition()); await io.write(b, d); console.log(a.slice(5, 11), was, '->', count());

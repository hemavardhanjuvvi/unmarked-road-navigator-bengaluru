// Takes one road of the browser game's city, with 75 m on each side, and saves it for Unreal: street.glb, car.glb and materials.json.
// node export_street.mjs OUT_DIR ROAD   (a name from roads.mjs; needs Playwright, and three.js in $THREE). Then run shrink.py on OUT_DIR.
import http from 'http'; import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { fileURLToPath } from 'url'; import { route } from './roads.mjs'; import { fronts, key } from './fronts.mjs'; import { furnish } from '../../game/street.js';
const { chromium } = createRequire('/opt/')('playwright');
const [OUT, id = 'MGRoad'] = process.argv.slice(2), way = route(id), area = way.area, WIDE = 75, standIns = fronts(way.middle, way.city.street ||= furnish(way.city)).map((q) => key(q.b));
const beyond = (p, q) => ({ x: p.x + Math.cos(p.heading) * q, y: p.y + Math.sin(p.heading) * q });      // the city goes on for 150 m after both ends
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), THREE_DIR = process.env.THREE || '/tmp/t/node_modules/three';
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.webp': 'image/webp' };
const server = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURI(q.url.split('?')[0]));
  if (!fs.existsSync(p)) { r.writeHead(404); return r.end(); }
  let body = fs.readFileSync(p); if (p.endsWith('game/main.js')) body = String(body).replace('window.game = {', 'window.game = { THREE, get place() { return place; }, get car() { return car; },');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'text/plain' }); r.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
page.on('pageerror', (e) => console.log('page error', e.message));
await page.route(/cdn.jsdelivr.net\/npm\/three@[^/]+\//, (r) => r.fulfill({ body: fs.readFileSync(path.join(THREE_DIR, r.request().url().replace(/.*three@[^/]+\//, ''))), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
await page.route(/fonts\.g/, (r) => r.abort());
await page.addInitScript((k) => { window.standIns = new Set(k); }, standIns);
await page.goto(`http://localhost:${server.address().port}/game/index.html?test=1&seed=5&sky=day&area=${area}`);
await page.waitForFunction('window.game || /could not/.test(document.getElementById("load").textContent)', null, { timeout: 60000 });
const result = await page.evaluate(async ({ middle, centre: [cx, cy], wide }) => {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js'), { THREE } = window.game;
  const points = middle.filter((_, i) => i < 3 || i % 6 === 0 || i > middle.length - 4), near = (x, y) => points.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < wide * wide), done = new Set();
  const byMaterial = new Map(), names = new Map(), v = new THREE.Vector3(), n = new THREE.Vector3(), tint = new THREE.Color();
  const bin = (m) => { if (!byMaterial.has(m)) byMaterial.set(m, { p: [], n: [], u: [], c: [] }); return byMaterial.get(m); };
  /** Add one mesh, in world place, keeping only triangles whose middle is inside the box. */
  const take = (g, materials, matrix, colour, crop, dx, dy) => {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, I = g.index, count = I ? I.count : P.count, nm = new THREE.Matrix3().getNormalMatrix(matrix), flip = matrix.determinant() < 0;
    for (const group of g.groups.length && Array.isArray(materials) ? g.groups : [{ start: 0, count, materialIndex: 0 }]) {
      const m = Array.isArray(materials) ? materials[group.materialIndex] : materials; if (!m || m.visible === false || !m.isMeshStandardMaterial) continue;
      const base = m.vertexColors ? C : null;
      for (let t = group.start; t < Math.min(count, group.start + group.count); t += 3) {
        const ids = [0, 1, 2].map((k) => (I ? I.getX(t + k) : t + k)); if (flip) ids.reverse();
        const pts = ids.map((i) => v.fromBufferAttribute(P, i).applyMatrix4(matrix).toArray());
        if (crop) { const mx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3, my = -(pts[0][2] + pts[1][2] + pts[2][2]) / 3; if (!near(mx, my)) continue; }
        const b = bin(m);
        ids.forEach((i, k) => {
          b.p.push(pts[k][0] - dx, pts[k][1], pts[k][2] + dy); if (N) n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); else n.set(0, 1, 0); b.n.push(n.x, n.y, n.z);
          b.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); tint.setRGB(1, 1, 1); if (base) tint.setRGB(base.getX(i), base.getY(i), base.getZ(i)); if (colour) tint.multiply(colour); b.c.push(tint.r, tint.g, tint.b);
        });
      }
    }
  };
  /** A fuller tree crown than the browser's: many small cards of leaves at all angles, in lumps round the branch ends, lit as one round shape. */
  const crowns = [], crownFor = (g, k, x, y) => {          // trees standing more than 24 m from the road get fewer and larger cards
    if (!crowns.length) {
      g.computeBoundingBox(); const b = g.boundingBox, mid = b.getCenter(new THREE.Vector3()), half = b.getSize(new THREE.Vector3()).multiplyScalar(0.5).multiply(new THREE.Vector3(1.4, 1.05, 1.4));      // wide, as the rain trees of Bengaluru
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, dir = () => { const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u); return new THREE.Vector3(r * Math.cos(t), u, r * Math.sin(t)); };
      for (let kind = 0; kind < 6; kind++) {
        const p = [], nn = [], uv = [], cc = [], lumps = [...Array(9)].map((_, i) => { const t = i * 2.39996 + kind, r = i ? 0.62 : 0, y = i ? [-0.35, 0.05, 0.4][i % 3] : 0.45; return { at: new THREE.Vector3(Math.cos(t) * r * half.x, y * half.y, Math.sin(t) * r * half.z), r: 0.36 + 0.14 * rnd() }; });
        for (let i = 0; i < (kind < 3 ? 360 : 108); i++) {
          const lump = lumps[i % 9], out = dir(), q = lump.at.clone().add(out.clone().multiply(half).multiplyScalar(lump.r * (0.72 + 0.33 * rnd()))), face = out.clone().multiplyScalar(0.6).add(dir()).normalize(), side = new THREE.Vector3().crossVectors(face, dir()).normalize(), up = new THREE.Vector3().crossVectors(side, face), w = (0.45 + 0.35 * rnd()) * (kind < 3 ? 1 : 1.7);
          const light = q.clone().divide(half).normalize().multiplyScalar(0.7).add(out.clone().multiplyScalar(0.5)); light.y += 0.35; light.normalize(); const tone = 0.42 + 0.3 * (q.y / half.y * 0.5 + 0.5) + 0.22 * rnd();
          for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const c = q.clone().addScaledVector(side, x * w).addScaledVector(up, y * w).add(mid); p.push(c.x, c.y, c.z); nn.push(light.x, light.y, light.z); uv.push(x / 2 + 0.5, y / 2 + 0.5); cc.push(0.78 * tone, 0.86 * tone, 0.6 * tone); }
        }
        const made = new THREE.BufferGeometry(); for (const [n_, d, w_] of [['position', p, 3], ['normal', nn, 3], ['uv', uv, 2], ['color', cc, 3]]) made.setAttribute(n_, new THREE.Float32BufferAttribute(d, w_)); crowns.push(made);
      }
    }
    return crowns[k % 3 + (points.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < 576) ? 0 : 3)];
  };
  const walk = (root, crop, dx, dy, again = false) => { root.updateMatrixWorld(true); root.traverseVisible((o) => {
    if (!o.isMesh || o.geometry.type === 'PlaneGeometry') return;
    if (o.isInstancedMesh) { const m = new THREE.Matrix4(), c = new THREE.Color(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); const x = m.elements[12], y = -m.elements[14]; if (crop) { const key = o.geometry.uuid + m.elements.map((q) => q.toFixed(2)); if (!near(x, y) || done.has(key)) continue; done.add(key); } if (o.instanceColor) o.getColorAt(i, c); const leafy = /leaves/.test(o.material.map?.image?.src || ''); take(leafy ? crownFor(o.geometry, Math.abs(Math.round(x * 7 + y * 13)), x, y) : o.geometry, o.material, m, o.instanceColor ? c : null, false, dx, dy); } }
    else if (!again) take(o.geometry, o.material, o.matrixWorld, null, crop, dx, dy);
  }); };
  const list = [];
  const pack = async (kind) => {
    const scene = new THREE.Scene(); let k = 0;
    for (const [m, b] of byMaterial) {
      if (!b.p.length) continue;
      const name = `${kind}_${String(k++).padStart(2, '0')}`, g = new THREE.BufferGeometry(); for (const [a, d, s] of [['position', b.p, 3], ['normal', b.n, 3], ['uv', b.u, 2], ['color', b.c, 3]]) g.setAttribute(a, new THREE.Float32BufferAttribute(d, s));
      const plain = new THREE.MeshStandardMaterial({ name, color: m.color, map: m.map, normalMap: m.normalMap, roughness: m.roughness, metalness: m.metalness, vertexColors: true, side: m.side, alphaTest: m.alphaTest });
      const mesh = new THREE.Mesh(g, plain); mesh.name = name; scene.add(mesh);
      const picture = (t) => { if (!t?.image) return null; const c = document.createElement('canvas'), i = t.image; c.width = i.width; c.height = i.height; const x = c.getContext('2d'); if (t.flipY) { x.translate(0, c.height); x.scale(1, -1); } x.drawImage(i, 0, 0); return c.toDataURL('image/png'); };
      list.push({ name, source: (m.map?.image?.currentSrc || m.map?.image?.src || '').split('/').pop().split('?')[0] || null, triangles: b.p.length / 9, colour: m.color.toArray(), roughness: m.roughness, metalness: m.metalness, twoSided: m.side === THREE.DoubleSide, cutout: m.alphaTest || 0, glow: m.emissiveMap ? 1 : 0, clear: m.transparent ? m.opacity : 1, repeat: m.map?.repeat.toArray(), flipped: !!m.map?.flipY, map: picture(m.map), normalMap: picture(m.normalMap), glowMap: m.emissiveMap && m.emissiveMap !== m.map ? picture(m.emissiveMap) : null });
      Object.assign(plain, { map: null, normalMap: null });
    }
    const buf = await new GLTFExporter().parseAsync(scene, { binary: true }); byMaterial.clear();
    let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
  };
  // The game only plants the trees near the camera, so go along the road and collect them.
  for (let i = 0; i < middle.length; i += 60) { const p = middle[i]; game.look([p.x, p.y, 60], [p.x + 10, p.y, 0]); walk(game.place, true, cx, cy, i > 0); } const street = await pack('street');
  const c = game.car.car; c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.visible = true; walk(c, false, 0, 0); const car = await pack('car');
  return { street, car, list, centre: [cx, cy] };
}, { middle: [150, 75].map((q) => beyond(way.middle[0], -q)).concat(way.middle.map(({ x, y }) => ({ x, y })), [75, 150].map((q) => beyond(way.middle.at(-1), q))), centre: way.centre, wide: WIDE });
fs.mkdirSync(path.join(OUT, 'textures'), { recursive: true });
for (const k of ['street', 'car']) fs.writeFileSync(path.join(OUT, `${k}.glb`), Buffer.from(result[k], 'base64'));
for (const m of result.list) for (const k of ['map', 'normalMap', 'glowMap']) if (m[k]) { const f = `${m.name}_${k}.png`; fs.writeFileSync(path.join(OUT, 'textures', f), Buffer.from(m[k].split(',')[1], 'base64')); m[k] = f; }
fs.writeFileSync(path.join(OUT, 'materials.json'), JSON.stringify({ road: id, name: way.name, centre: result.centre, start: [way.middle[4].x - way.centre[0], way.middle[4].y - way.centre[1], way.middle[4].heading], materials: result.list }, null, 1));
for (const m of result.list) console.log(m.name, m.triangles, m.map || '-', m.normalMap ? 'bumps' : '', m.cutout ? 'cutout' : '', m.clear < 1 ? 'clear' : '');
await browser.close(); server.close();

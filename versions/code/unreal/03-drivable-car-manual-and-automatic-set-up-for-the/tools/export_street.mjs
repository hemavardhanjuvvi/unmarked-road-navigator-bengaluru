// Takes one piece of the browser game's city and saves it for Unreal: street.glb, car.glb and materials.json.
// node export_street.mjs OUT_DIR [area] [x0 y0 x1 y1]   (metres on the map; needs Playwright, and three.js in $THREE)
import http from 'http'; import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { fileURLToPath } from 'url';
const { chromium } = createRequire('/opt/')('playwright');
const [OUT, area = 'centre', ...nums] = process.argv.slice(2), box = nums.length === 4 ? nums.map(Number) : [600, -60, 1010, 240];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), THREE_DIR = process.env.THREE || '/tmp/t/node_modules/three';
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.webp': 'image/webp' };
const server = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURI(q.url.split('?')[0]));
  if (!fs.existsSync(p)) { r.writeHead(404); return r.end(); }
  let body = fs.readFileSync(p); if (p.endsWith('game/main.js')) body = String(body).replace('window.game = {', 'window.game = { THREE, get place() { return place; }, get car() { return car; },');
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'text/plain' }); r.end(body);
}).listen(8124);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
page.on('pageerror', (e) => console.log('page error', e.message));
await page.route(/cdn.jsdelivr.net\/npm\/three@[^/]+\//, (r) => r.fulfill({ body: fs.readFileSync(path.join(THREE_DIR, r.request().url().replace(/.*three@[^/]+\//, ''))), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
await page.route(/fonts\.g/, (r) => r.abort());
await page.goto(`http://localhost:8124/game/index.html?test=1&seed=5&sky=day&area=${area}`);
await page.waitForFunction('window.game || /could not/.test(document.getElementById("load").textContent)', null, { timeout: 60000 });
const result = await page.evaluate(async ([x0, y0, x1, y1]) => {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js'), { THREE } = window.game, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  game.look([cx, cy, 60], [cx + 10, cy, 0]);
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
        if (crop) { const mx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3, my = -(pts[0][2] + pts[1][2] + pts[2][2]) / 3; if (mx < x0 || mx > x1 || my < y0 || my > y1) continue; }
        const b = bin(m);
        ids.forEach((i, k) => {
          b.p.push(pts[k][0] - dx, pts[k][1], pts[k][2] + dy); if (N) n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); else n.set(0, 1, 0); b.n.push(n.x, n.y, n.z);
          b.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); tint.setRGB(1, 1, 1); if (base) tint.setRGB(base.getX(i), base.getY(i), base.getZ(i)); if (colour) tint.multiply(colour); b.c.push(tint.r, tint.g, tint.b);
        });
      }
    }
  };
  const walk = (root, crop, dx, dy) => { root.updateMatrixWorld(true); root.traverseVisible((o) => {
    if (!o.isMesh || o.geometry.type === 'PlaneGeometry') return;
    if (o.isInstancedMesh) { const m = new THREE.Matrix4(), c = new THREE.Color(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); const x = m.elements[12], y = -m.elements[14]; if (crop && (x < x0 || x > x1 || y < y0 || y > y1)) continue; if (o.instanceColor) o.getColorAt(i, c); take(o.geometry, o.material, m, o.instanceColor ? c : null, false, dx, dy); } }
    else take(o.geometry, o.material, o.matrixWorld, null, crop, dx, dy);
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
      list.push({ name, triangles: b.p.length / 9, colour: m.color.toArray(), roughness: m.roughness, metalness: m.metalness, twoSided: m.side === THREE.DoubleSide, cutout: m.alphaTest || 0, glow: m.emissiveMap ? 1 : 0, clear: m.transparent ? m.opacity : 1, repeat: m.map?.repeat.toArray(), flipped: !!m.map?.flipY, map: picture(m.map), normalMap: picture(m.normalMap), glowMap: m.emissiveMap && m.emissiveMap !== m.map ? picture(m.emissiveMap) : null });
      Object.assign(plain, { map: null, normalMap: null });
    }
    const buf = await new GLTFExporter().parseAsync(scene, { binary: true }); byMaterial.clear();
    let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
  };
  walk(game.place, true, cx, cy); const street = await pack('street');
  const c = game.car.car; c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.visible = true; walk(c, false, 0, 0); const car = await pack('car');
  return { street, car, list, centre: [cx, cy] };
}, box);
fs.mkdirSync(path.join(OUT, 'textures'), { recursive: true });
for (const k of ['street', 'car']) fs.writeFileSync(path.join(OUT, `${k}.glb`), Buffer.from(result[k], 'base64'));
for (const m of result.list) for (const k of ['map', 'normalMap', 'glowMap']) if (m[k]) { const f = `${m.name}_${k}.png`; fs.writeFileSync(path.join(OUT, 'textures', f), Buffer.from(m[k].split(',')[1], 'base64')); m[k] = f; }
fs.writeFileSync(path.join(OUT, 'materials.json'), JSON.stringify({ centre: result.centre, box, materials: result.list }, null, 1));
for (const m of result.list) console.log(m.name, m.triangles, m.map || '-', m.normalMap ? 'bumps' : '', m.cutout ? 'cutout' : '', m.clear < 1 ? 'clear' : '');
await browser.close(); server.close();

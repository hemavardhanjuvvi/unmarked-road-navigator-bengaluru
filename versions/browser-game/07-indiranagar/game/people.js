import * as THREE from 'three';

/**
 * People, cattle and dogs from Microsoft Rocketbox (MIT). Each figure is one instanced mesh whose vertex positions
 * for standing and for ten steps of a walk sit in a texture, so hundreds can walk without skeletons.
 */
const COUNT = { cow: 60, buffalo: 30, dog: 24, officer: 4, person: 32 };
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

function normals(P, index, n, frames) {
  const N = new Float32Array(n * frames * 4), same = new Map(), of = new Uint16Array(n);
  for (let i = 0; i < n; i++) { const k = `${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`; if (!same.has(k)) same.set(k, i); of[i] = same.get(k); }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < frames; f++) {
    const o = f * n, at = (v, i) => v.fromArray(P, (o + i) * 3);
    for (let t = 0; t < index.length; t += 3) {
      at(a, index[t]); at(b, index[t + 1]).sub(a); at(c, index[t + 2]).sub(a); b.cross(c);
      for (let k = 0; k < 3; k++) { const q = (o + of[index[t + k]]) * 4; N[q] += b.x; N[q + 1] += b.y; N[q + 2] += b.z; }
    }
    for (let i = 0; i < n; i++) { const q = (o + of[i]) * 4; a.fromArray(N, q).normalize().toArray(N, (o + i) * 4); }
  }
  return N;
}

const HEAD = `attribute vec3 aStep; uniform sampler2D uPos; uniform sampler2D uNor;
vec3 pose(sampler2D t){ return mix(texelFetch(t, ivec2(gl_VertexID, int(aStep.x)), 0).xyz, texelFetch(t, ivec2(gl_VertexID, int(aStep.y)), 0).xyz, aStep.z); }
`;
function animate(material, uPos, uNor) {
  material.onBeforeCompile = (s) => {
    s.uniforms.uPos = { value: uPos }; s.uniforms.uNor = { value: uNor };
    s.vertexShader = HEAD + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(pose(uNor) + 1e-5);').replace('#include <begin_vertex>', 'vec3 transformed = pose(uPos);');
  };
  material.customProgramCacheKey = () => 'people';
  return material;
}

export async function loadPeople(scene, base) {
  const list = await (await fetch(new URL('people.json', base))).json(), loader = new THREE.TextureLoader();
  const figures = (await Promise.all(list.map(async (d) => {
    const P = Float32Array.from(new Int16Array(bytes(d.p)), (v) => v / 1000), index = new Uint16Array(bytes(d.index)), all = d.n * d.frames, four = new Float32Array(all * 4);
    for (let i = 0; i < all; i++) for (let k = 0; k < 3; k++) four[i * 4 + k] = P[i * 3 + k];
    const tex = (a) => { const t = new THREE.DataTexture(a, d.n, d.frames, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    const uPos = tex(four), uNor = tex(normals(P, index, d.n, d.frames)), shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(P.slice(0, d.n * 3), 3));
    shape.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes(d.uv)), 2, true));
    shape.setIndex(new THREE.BufferAttribute(index, 1));
    return Promise.all([...'abc'].slice(0, d.looks).map(async (look) => {
    const g = new THREE.BufferGeometry().copy(shape), kind = /Cow_Black/.test(d.id) ? 'buffalo' : /Cow/.test(d.id) ? 'cow' : /Dog/.test(d.id) ? 'dog' : /Security/.test(d.id) ? 'officer' : 'person', count = COUNT[kind], step = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    step.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aStep', step);
    const map = await loader.loadAsync(new URL(d.id + look + '.webp', base).href); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const mesh = new THREE.InstancedMesh(g, animate(new THREE.MeshStandardMaterial({ map, roughness: 0.85, alphaTest: 0.4, side: THREE.DoubleSide }), uPos, uNor), count);
    mesh.customDepthMaterial = animate(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), uPos, uNor);
    mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
    return { kind, mesh, step, used: 0 };
    }));
  }))).flat();
  const of = (kind) => figures.filter((f) => f.kind === kind), sets = { cow: of('cow'), buffalo: of('buffalo'), dog: of('dog'), officer: of('officer'), person: of('person') };
  return {
    begin() { for (const f of figures) f.used = 0; },
    /** `pick` 0..1 chooses the figure, `walked` is metres walked so far, `stride` metres per full cycle. */
    add(kind, pick, matrix, walked, moving, stride = { cow: 1.3, buffalo: 1.3, dog: 0.62 }[kind] || 1.15) {
      const set = sets[kind], f = set[Math.floor(pick * 997) % set.length]; if (f.used >= COUNT[kind]) return;
      const t = ((walked / stride) % 1) * 10, a = Math.floor(t) % 10;
      if (moving) f.step.setXYZ(f.used, 1 + a, 1 + (a + 1) % 10, t - Math.floor(t)); else f.step.setXYZ(f.used, 0, 0, 0);
      f.mesh.setMatrixAt(f.used++, matrix);
    },
    end() { for (const f of figures) { f.mesh.count = f.used; f.mesh.instanceMatrix.needsUpdate = f.step.needsUpdate = true; } },
  };
}

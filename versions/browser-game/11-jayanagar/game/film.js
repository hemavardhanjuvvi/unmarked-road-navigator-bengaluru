import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/** What a real lens and film do to a picture: bent edges, blur at speed, colour fringes, darker corners, grain. */
export const filmPass = () => new ShaderPass({
  uniforms: { tDiffuse: { value: null }, bend: { value: 0.16 }, rush: { value: 0 }, time: { value: 0 }, warm: { value: 0 }, wide: { value: 1.78 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float bend, rush, time, warm, wide; varying vec2 vUv;
    float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 p = vUv - 0.5, q = p * vec2(wide, 1.0); float edge = dot(q, q) / (0.25 * (wide * wide + 1.0));   // 0 in the middle, 1 in the corners
      vec2 at = 0.5 + p * (1.0 + bend * edge) / (1.0 + bend), out_ = at - vec2(0.5, 0.54);
      float smear = rush * smoothstep(0.12, 0.9, edge), start = noise(vUv + time);
      vec3 sum = vec3(0.0);
      for (int i = 0; i < 8; i++) { float k = (float(i) + start) / 8.0 * smear; vec2 u = at - out_ * k, f = p * edge * 0.0035; sum += vec3(texture2D(tDiffuse, u + f).r, texture2D(tDiffuse, u).g, texture2D(tDiffuse, u - f).b); }
      vec3 c = sum / 8.0; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c, c * mix(vec3(0.93, 1.0, 1.07), vec3(1.1, 1.0, 0.86), smoothstep(0.1, 0.7, l)), 0.35 + 0.65 * warm);   // cool shadows, warm light
      c = mix(vec3(l), c, 1.06); c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
      c *= 1.0 - 0.34 * edge * edge; c += (noise(vUv * 911.0 + fract(time)) - 0.5) * 0.028;
      gl_FragColor = vec4(c, 1.0);
    }` });

/** The inside of the car, seen from the driver's seat on the right. x is forward, z is to the right. */
export function buildCockpit(screenCanvas) {
  const g = new THREE.Group(), mat = (color, roughness = 0.8, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: 0.35, ...more });
  const black = mat('#17181b'), cloth = mat('#25272b', 0.95), wood = mat('#6f543a', 0.55), metal = mat('#9ba0a6', 0.35, { metalness: 0.8 }), skin = mat('#8a5a3c', 0.7), mirror = mat('#5d6a75', 0.08, { metalness: 1, envMapIntensity: 0.9 }), sleeve = mat('#2f4668', 0.95);
  const add = (geo, m, x, y, z, parent = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.receiveShadow = true; parent.add(o); return o; };
  const bar = (m, r, a, b, parent = g) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), o = add(new THREE.CapsuleGeometry(r, A.distanceTo(B), 6, 12), m, 0, 0, 0, parent); o.position.copy(A).add(B).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return o; };
  const loft = (m, rows) => { const p = [], ix = [], n = rows[0].length; rows.forEach((r) => r.forEach((v) => p.push(...v))); for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; ix.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setIndex(ix); geo.computeVertexNormals(); m.side = THREE.DoubleSide; return add(geo, m, 0, 0, 0); };
  const across = (x, y, half, sag = 0, pull = 0) => [...Array(13)].map((_, i) => { const t = i / 6 - 1; return [x - pull * t * t, y - sag * t * t, t * half]; });
  loft(cloth, [across(0.66, 0.62, 0.76), across(0.66, 0.86, 0.76, 0.01), across(0.7, 0.93, 0.76, 0.015), across(0.95, 0.95, 0.76, 0.02), across(1.3, 0.9, 0.74, 0.02, 0.2)]);          // dashboard
  loft(wood, [across(0.645, 0.8, 0.75), across(0.645, 0.855, 0.75, 0.005)]);
  const bonnet = mat('#a80f1c', 0.3, { metalness: 0.35, envMapIntensity: 1 }); loft(bonnet, [across(1.3, 0.93, 0.8, 0.05, 0.12), across(1.6, 0.93, 0.82, 0.07, 0.12), across(1.95, 0.86, 0.8, 0.09, 0.2), across(2.25, 0.74, 0.72, 0.12, 0.3)]);
  loft(cloth, [across(0.42, 1.47, 0.6, 0.02), across(0.2, 1.53, 0.62, 0.03), across(-0.6, 1.56, 0.62, 0.04)]);                                                                      // roof
  for (const s of [1, -1]) {
    bar(black, 0.035, [1.2, 0.93, s * 0.74], [0.42, 1.47, s * 0.6]); bar(black, 0.03, [0.42, 1.47, s * 0.6], [-0.7, 1.5, s * 0.62]); bar(black, 0.04, [-0.15, 0.95, s * 0.8], [-0.2, 1.48, s * 0.64]);
    const door = add(new THREE.BoxGeometry(1.5, 0.42, 0.06), cloth, 0.35, 0.7, s * 0.8); door.rotation.x = s * -0.06; add(new THREE.BoxGeometry(1.5, 0.035, 0.09), black, 0.35, 0.92, s * 0.79);
    bar(black, 0.05, [0.92, 0.99, s * 0.98], [0.92, 1.02, s * 1.08]); add(new THREE.BoxGeometry(0.02, 0.1, 0.16), mirror, 0.86, 1.02, s * 1.03);
  }
  add(new THREE.BoxGeometry(0.03, 0.065, 0.24), black, 0.56, 1.43, 0); add(new THREE.BoxGeometry(0.005, 0.05, 0.22), mirror, 0.543, 1.43, 0);
  // the centre screen shows the live map
  const live = new THREE.CanvasTexture(screenCanvas); live.colorSpace = THREE.SRGBColorSpace; live.repeat.set(1, 0.62); live.offset.set(0, 0.2);
  const tablet = new THREE.Group(); tablet.position.set(0.6, 0.98, 0); tablet.rotation.y = 0.12; g.add(tablet); add(new THREE.BoxGeometry(0.02, 0.24, 0.37), black, 0, 0, 0, tablet);
  const glass = add(new THREE.PlaneGeometry(0.35, 0.218), new THREE.MeshBasicMaterial({ map: live, toneMapped: false }), -0.0115, 0, 0, tablet); glass.rotation.y = -Math.PI / 2;
  // steering wheel, with the driver's hands on it when you drive
  const wheel = new THREE.Group(), tilt = new THREE.Group(); tilt.position.set(0.5, 0.9, 0.38); tilt.rotation.set(0, -Math.PI / 2, 0); wheel.rotation.order = 'XYZ'; g.add(tilt); const lean = new THREE.Group(); lean.rotation.x = -0.42; tilt.add(lean); lean.add(wheel);
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.178, 0.016, 12, 48), black)); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.035, 24), black); hub.rotation.x = Math.PI / 2; wheel.add(hub);
  for (const a of [0, Math.PI, -Math.PI / 2]) bar(metal, 0.011, [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0], [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0], wheel);
  const hands = new THREE.Group(); wheel.add(hands);
  for (const s of [1, -1]) { for (let k = 0; k < 4; k++) bar(skin, 0.0105, [s * (0.185 + k * 0.001), 0.052 - k * 0.022, -0.02], [s * (0.16 - k * 0.001), 0.052 - k * 0.022, 0.024], hands); bar(skin, 0.026, [s * 0.2, 0.03, 0.016], [s * 0.2, -0.03, 0.03], hands); bar(skin, 0.012, [s * 0.19, 0.045, 0.02], [s * 0.165, 0.075, 0.02], hands); bar(skin, 0.026, [s * 0.205, -0.03, 0.035], [s * 0.225, -0.13, 0.12], hands); bar(sleeve, 0.045, [s * 0.225, -0.14, 0.13], [s * 0.25, -0.33, 0.33], hands); }
  let count = 0;
  return { group: g, eye: new THREE.Vector3(0.02, 1.24, 0.38), look: new THREE.Vector3(12, 0.55, 0.3), update(steer, manual) { wheel.rotation.z = steer * 2.6; hands.visible = manual; if (count++ % 6 === 0) live.needsUpdate = true; } };
}

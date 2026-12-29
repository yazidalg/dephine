// The chest on the sea floor and what is in it: coins of XLM and BTC, the two assets this page
// asks about. It stays shut until somebody opens it, and then it stays open.
import * as THREE from "three";
import { mould, seeded } from "./creatures.js";
import { coinAt, knockAt, lidAt } from "./spill.js";

const TAU = Math.PI * 2;
export const [WIDE, DEEP, HIGH] = [3, 1.9, 1.25]; // the box without its lid
const VAULT = 0.74; // how high the lid is
const WOOD = [0x8b5a36, 0x744627, 0x9a6840, 0x80502e];
const [BRASS, DARK] = [0xd9a441, 0x24150e];
const [RADIUS, THICK] = [0.3, 0.075];
const [HEAP, SPILT] = [24, 50]; // coins that stay in the chest, and those that leave it

// The marks as Simple Icons draws them (CC0), on 24 by 24.
const STELLAR = "M12.283 1.851A10.154 10.154 0 001.846 12.002c0 .259.01.516.03.773A1.847 1.847 0 01.872 14.56L0 15.005v2.074l2.568-1.309.832-.424.82-.417 14.71-7.496 1.653-.842L24 4.85V2.776l-3.387 1.728-2.89 1.473-13.955 7.108a8.376 8.376 0 01-.07-1.086 8.313 8.313 0 0112.366-7.247l1.654-.843.247-.126a10.154 10.154 0 00-5.682-1.932zM24 6.925L5.055 16.571l-1.653.844L0 19.15v2.072L3.378 19.5l2.89-1.473 13.97-7.117a8.474 8.474 0 01.07 1.092A8.313 8.313 0 017.93 19.248l-.101.054-1.793.914a10.154 10.154 0 0016.119-8.214c0-.26-.01-.522-.03-.78a1.848 1.848 0 011.003-1.785L24 8.992Z";
const BITCOIN = "M23.638 14.904c-1.602 6.43-8.113 10.34-14.542 8.736C2.67 22.05-1.244 15.525.362 9.105 1.962 2.67 8.475-1.243 14.9.358c6.43 1.605 10.342 8.115 8.738 14.548v-.002zm-6.35-4.613c.24-1.59-.974-2.45-2.64-3.03l.54-2.153-1.315-.33-.525 2.107c-.345-.087-.705-.167-1.064-.25l.526-2.127-1.32-.33-.54 2.165c-.285-.067-.565-.132-.84-.2l-1.815-.45-.35 1.407s.975.225.955.236c.535.136.63.486.615.766l-1.477 5.92c-.075.166-.24.406-.614.314.015.02-.96-.24-.96-.24l-.66 1.51 1.71.426.93.242-.54 2.19 1.32.327.54-2.17c.36.1.705.19 1.05.273l-.51 2.154 1.32.33.545-2.19c2.24.427 3.93.257 4.64-1.774.57-1.637-.03-2.58-1.217-3.196.854-.193 1.5-.76 1.68-1.93h.01zm-3.01 4.22c-.404 1.64-3.157.75-4.05.53l.72-2.9c.896.23 3.757.67 3.33 2.37zm.41-4.24c-.37 1.49-2.662.735-3.405.55l.654-2.64c.744.18 3.137.524 2.75 2.084v.006z";

/** The two faces side by side: XLM on the left, BTC on the right. */
function faces() {
  const sheet = document.createElement("canvas");
  [sheet.width, sheet.height] = [512, 256];
  const g = sheet.getContext("2d");
  const face = (x, edge, field, ink, mark, size) => {
    g.save();
    g.translate(x + 128, 128);
    g.fillStyle = edge;
    g.fillRect(-128, -128, 256, 256);
    g.fillStyle = field;
    g.beginPath();
    g.arc(0, 0, 106, 0, TAU);
    g.fill();
    g.scale(size, size);
    g.translate(-12, -12);
    g.fillStyle = ink;
    g.fill(new Path2D(mark));
    g.restore();
  };
  face(0, "#8ea9c0", "#eaf2f8", "#10203a", STELLAR, 6.6);
  face(256, "#c46a0a", "#fff3da", "#f7931a", BITCOIN, 8.7);
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function box() {
  const g = mould();
  const tall = HIGH / 3;
  for (let k = 0; k < 3; k++) {
    const y = tall * (k + 0.5);
    for (const side of [1, -1]) {
      g.box([0, y, side * (DEEP / 2 - 0.06)], [WIDE - 0.04, tall - 0.03, 0.12], WOOD[(k + (side > 0 ? 0 : 2)) % 4]);
      g.box([side * (WIDE / 2 - 0.06), y, 0], [0.12, tall - 0.03, DEEP - 0.14], WOOD[(k + 1) % 4]);
    }
  }
  g.box([0, 0.05, 0], [WIDE - 0.2, 0.1, DEEP - 0.2], DARK);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      g.box([x * 0.86, HIGH / 2, z * (DEEP / 2 + 0.015)], [0.2, HIGH, 0.05], BRASS);
      g.box([(x * WIDE) / 2, HIGH / 2, (z * DEEP) / 2], [0.17, HIGH + 0.02, 0.17], BRASS);
      for (const y of [0.22, 0.62, 1.0]) g.ball([x * 0.86, y, z * (DEEP / 2 + 0.05)], 0.05, 0xf2cd7c);
    }
    g.box([(x * WIDE) / 2, HIGH, 0], [0.13, 0.1, DEEP], BRASS);
    g.box([0, HIGH, (x * DEEP) / 2], [WIDE, 0.1, 0.13], BRASS);
  }
  g.box([0, HIGH - 0.34, DEEP / 2 + 0.05], [0.5, 0.52, 0.08], BRASS);
  g.ball([0, HIGH - 0.3, DEEP / 2 + 0.075], 0.075, DARK, [1, 1, 0.4]).box([0, HIGH - 0.42, DEEP / 2 + 0.09], [0.06, 0.18, 0.03], DARK);
  return g.done();
}

/** Half a barrel of staves. Its hinge lies along x at the origin, and it reaches forward over z. */
function lid() {
  const g = mould();
  const at = (a, r) => [VAULT * Math.sin(a) * r, DEEP / 2 - (DEEP / 2) * Math.cos(a) * r];
  const strip = (x0, x1, a0, a1, r, color) => {
    const [[y0, z0], [y1, z1]] = [at(a0, r), at(a1, r)];
    const [a, b, c, d] = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]].map((p) => g.put(p, color));
    g.face(a, b, c, a, c, d);
  };
  const STAVES = 7;
  const [end, step] = [WIDE / 2 - 0.03, Math.PI / STAVES];
  for (let k = 0; k < STAVES; k++) {
    strip(-end, end, step * k + 0.014, step * (k + 1) - 0.014, 1, WOOD[(k * 3) % 4]);
    strip(-end, end, step * k, step * (k + 1), 0.87, 0x5a3420);
    for (const x of [-end, end]) {
      const [[y0, z0], [y1, z1]] = [at(step * k, 1), at(step * (k + 1), 1)];
      g.face(...[[x, 0, DEEP / 2], [x, y0, z0], [x, y1, z1]].map((p) => g.put(p, WOOD[(k + 1) % 4])));
    }
  }
  for (let k = 0; k < 14; k++) {
    for (const [x, w] of [[-0.86, 0.1], [0.86, 0.1], [-WIDE / 2, 0.085], [WIDE / 2, 0.085]]) strip(x - w, x + w, (Math.PI * k) / 14, (Math.PI * (k + 1)) / 14, 1.045, BRASS);
  }
  g.box([0, 0.05, DEEP], [WIDE + 0.06, 0.11, 0.13], BRASS).box([0, -0.05, DEEP + 0.09], [0.28, 0.44, 0.07], BRASS);
  return g.done();
}

/** The gold under the coins that can be seen. */
function hoard() {
  const g = mould();
  const [nu, nv] = [22, 12];
  const random = seeded(31);
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j <= nv; j++) {
      const [x, z] = [(i / nu - 0.5) * (WIDE - 0.24), (j / nv - 0.5) * (DEEP - 0.24)];
      const heap = Math.cos((Math.PI * x) / WIDE) * Math.cos((Math.PI * z) / DEEP);
      g.put([x, HIGH - 0.5 + 0.42 * heap + 0.09 * random(), z], [0xc98a22, 0xe0a53a, 0xb87514, 0xf0c05a][Math.floor(random() * 4)]);
      if (i && j) {
        const d = i * (nv + 1) + j;
        g.face(d, d - 1, d - nv - 2, d, d - nv - 2, d - nv - 1);
      }
    }
  }
  return g.done();
}

export function createChest({ uniforms, solid, common }) {
  const group = new THREE.Group(); // stands on the sand; the coins lie around it in its measure
  const body = new THREE.Group();
  const top = new THREE.Group();
  top.position.set(0, HIGH, -DEEP / 2);
  top.add(new THREE.Mesh(lid(), solid(uniforms, { facets: true })));
  body.add(new THREE.Mesh(box(), solid(uniforms)), new THREE.Mesh(hoard(), solid(uniforms, { facets: true, glow: 0.4 })), top);

  const count = HEAP + SPILT;
  const shape = new THREE.CylinderGeometry(RADIUS, RADIUS, THICK, 30);
  shape.setAttribute("aKind", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count }, (_, k) => k % 2), 1));
  const coins = new THREE.InstancedMesh(shape, new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uFaces: { value: faces() } },
    vertexShader: `attribute float aKind; varying vec2 vAt; varying float vCap; varying float vKind; varying vec3 vN; varying vec3 vWorld;
      void main() {
        vAt = vec2(position.x * sign(normal.y + 0.001), -position.z) / ${RADIUS.toFixed(3)}; vCap = step(0.5, abs(normal.y)); vKind = aKind;
        mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.0); vWorld = w.xyz; vN = mat3(m) * normal;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `${common} uniform sampler2D uFaces; varying vec2 vAt; varying float vCap; varying float vKind; varying vec3 vN; varying vec3 vWorld;
      void main() {
        vec3 n = normalize(vN); vec3 dir = normalize(vWorld - cameraPosition);
        vec2 at = clamp(vAt, -0.97, 0.97) * 0.5 + 0.5;
        vec3 paint = vCap > 0.5 ? texture2D(uFaces, vec2((at.x + vKind) * 0.5, at.y)).rgb
          : mix(vec3(0.27, 0.39, 0.52), vec3(0.62, 0.26, 0.02), vKind) * (0.7 + 0.3 * sin(atan(vAt.y, vAt.x) * 40.0));
        // Metal answers a light with a glint.
        float glint = pow(max(dot(reflect(dir, n), normalize(uGold.xyz - vWorld)), 0.0), 12.0) * min(uGold.w, 1.0) + pow(max(dot(n, -dir), 0.0), 8.0) * cone(dir) * uLamp;
        gl_FragColor = vec4(seen(paint, n, vWorld) + paint * 0.09 + vec3(1.0, 0.86, 0.6) * glint * 0.3, 1.0);
        #include <colorspace_fragment>
      }`,
  }), count);
  coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  coins.frustumCulled = false;

  const halo = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShaderMaterial({
    uniforms: { uOn: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float uOn; varying vec2 vAt; void main() { float r = length(vAt); gl_FragColor = vec4(vec3(0.62, 0.34, 0.07) * uOn * (0.55 * pow(max(0.0, 1.0 - r), 2.4) + 0.5 * pow(max(0.0, 1.0 - r * 2.4), 2.0)), 1.0); }",
  }));
  group.add(body, coins, halo);

  const [X, Y] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)];
  const [turn, other, matrix, place, one] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(1, 1, 1)];
  let stock = [];
  let since = -1; // seconds since it was opened, or -1
  let moved = true;

  /** Deals the coins out. `sand(x, z)` is how high the floor is there, `front` how near they may come. */
  function deal(sand, front) {
    const random = seeded(90210);
    const [c, s] = [Math.cos(body.rotation.y), Math.sin(body.rotation.y)];
    const inside = (x, y, z) => ({ x: x * c + z * s, y, z: z * c - x * s });
    stock = Array.from({ length: count }, (_, k) => {
      const [p, q] = [random() * 2 - 1, random() * 2 - 1];
      const stays = k < HEAP;
      const from = inside(p * (WIDE / 2 - 0.45), stays ? HIGH - 0.1 + 0.34 * Math.cos(p * 1.3) * Math.cos(q * 1.3) : 0.55, q * (DEEP / 2 - 0.45));
      const flat = !stays && random() < 0.35;
      const lean = flat ? random() * 0.25 : 0.6 + random() * 0.65; // most of them show their face
      let to = { ...from, y: from.y - 0.1 };
      if (!stays) {
        const [a, far] = [-0.35 + 3.84 * random(), 1.2 + 0.95 * random() ** 1.2];
        const [x, z] = [Math.cos(a) * (WIDE / 2 + 0.5) * far, Math.min(front - random() * 0.5, Math.sin(a) * (DEEP / 2 + 0.45) * far)];
        to = { x, y: sand(x, z) + (flat ? 0.05 : RADIUS * Math.sin(lean) * 0.72), z };
      }
      const rest = new THREE.Quaternion().setFromAxisAngle(Y, (random() - 0.5) * 1.1)
        .multiply(other.setFromAxisAngle(X, lean)).multiply(other.setFromAxisAngle(Y, (random() - 0.5) * 1.3));
      return {
        from, to, rest, hop: 1, rise: 1.1 + random() * 1.9, wait: 0.16 + 0.8 * random() ** 1.4, long: 1.7 + random() * 1.1, sway: (random() - 0.5) * 0.7,
        axis: new THREE.Vector3(random() - 0.5, (random() - 0.5) * 0.4, random() - 0.5).normalize(), spin: (2 + random() * 3) * (random() < 0.5 ? -1 : 1), stays,
      };
    });
    moved = true;
  }

  function show(t, dt) {
    const shut = since < 0;
    if (!shut) since += dt;
    const pulse = 0.78 + 0.22 * Math.sin(t * 1.4);
    const knock = shut ? knockAt(t) : 0;
    top.rotation.x = -(shut ? knock : lidAt(since));
    // Shut, a little of the light comes out under the lid. Open, it stands over the gold.
    const out = shut ? 0 : 1 - Math.exp(-since * 3.4);
    const { value: gold } = uniforms.uGold;
    place.set(0, HIGH + 0.1 + 0.95 * out, DEEP / 2 + 1.1 - 1.5 * out);
    group.localToWorld(place);
    gold.set(place.x, place.y, place.z, (0.75 * pulse + knock * 7) * (1 - out) + (1.35 + 0.1 * Math.sin(t * 2.1)) * out);
    halo.material.uniforms.uOn.value = (0.42 * pulse + knock * 4) * (1 - out) + 0.85 * out;
    halo.position.set(0, HIGH + 0.1 + 0.3 * out, DEEP / 2 + 0.2 - 0.6 * out);

    const busy = !shut && since < 4;
    if (!busy && !moved && !stock.some((c) => c.hop < 1)) return;
    moved = busy;
    stock.forEach((c, k) => {
      let left = c.stays ? 0 : coinAt(c, since, place);
      if (c.stays) place.copy(c.to).lerp(c.from, shut ? 1 : Math.exp(-since * 2));
      if (c.hop < 1) {
        c.hop = Math.min(1, c.hop + dt / 0.85);
        place.y += c.high * 4 * c.hop * (1 - c.hop);
        left += (1 - c.hop) ** 1.5 / Math.abs(c.spin); // one turn over in the air
      }
      turn.copy(c.rest);
      if (left) turn.multiply(other.setFromAxisAngle(c.axis, left * c.spin * TAU));
      coins.setMatrixAt(k, matrix.compose(place, turn, one));
    });
    coins.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    body,
    deal,
    show,
    get open() {
      return since >= 0;
    },
    /** Opens it, or lets some coins jump when it is open. `calm` shows the end at once. */
    touch(calm) {
      moved = true;
      if (since < 0) {
        since = calm ? 60 : 0;
        return true;
      }
      if (!calm && since > 3.6) for (const c of stock) if (c.hop >= 1 && Math.random() < (c.stays ? 0.5 : 0.22)) [c.hop, c.high] = [0, 0.35 + Math.random() * 0.7];
      return false;
    },
  };
}

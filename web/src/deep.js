// The dive: one column of water behind every section below the sand. The camera sinks as the page
// scrolls, at the same speed as the text, so whatever is far away moves slower than the words.
// The light fades on the way down, and from the dark half on the visitor's pointer is a lamp.
import * as THREE from "three";
import { LURE, angler, fish, manta, mould, seeded, shark, whale, wreck } from "./creatures.js";

const VIEW = 12; // world units from the top of the screen to the bottom, where the text is
const ANGLE = 32;
const NEAR = VIEW / 2 / Math.tan((ANGLE * Math.PI) / 360); // from the camera to the text
const TAU = Math.PI * 2;
/** The water from just under the sand down to the floor. White text stays readable on all of it. */
export const WATERS = ["#1b74a3", "#12608f", "#0c4775", "#08305a", "#061f41", "#050f28", "#04071a"];

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const COMMON = /* glsl */ `
uniform float uTime;
uniform float uDown; // 0 under the sand, 1 on the floor
uniform float uSpan; // how much of the way one screen covers
uniform vec3 uWaters[${WATERS.length}];
uniform vec3 uLampDir;
uniform float uLamp;
uniform vec3 uLure;
uniform vec3 uLureInk;
uniform float uLureOn;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cone(vec3 dir) { return exp((dot(dir, uLampDir) - 1.0) * 62.0); }

/** The open water in a direction: brighter above, darker below. */
vec3 waterAt(vec3 dir) {
  float t = clamp(uDown - dir.y / max(0.2, -dir.z) * uSpan * 1.6, 0.0, 1.0) * ${(WATERS.length - 1).toFixed(1)};
  vec3 c = uWaters[${WATERS.length - 1}];
  for (int i = 0; i < ${WATERS.length - 1}; i++) {
    if (t >= float(i) && t < float(i + 1)) c = mix(uWaters[i], uWaters[i + 1], t - float(i));
  }
  return c + vec3(0.006, 0.022, 0.04) * cone(dir) * uLamp;
}

/** Light and water on a painted surface. */
vec3 seen(vec3 paint, vec3 n, vec3 world) {
  vec3 v = world - cameraPosition;
  float far = length(v);
  vec3 dir = v / far;
  vec3 water = waterAt(dir);
  float up = n.y * 0.5 + 0.5;
  float sun = exp(-uDown * 3.4);
  float dapple = 0.62 + 0.76 * noise(world.xz * 0.9 + vec2(uTime * 0.23, -uTime * 0.17));
  vec3 light = water * (0.9 + 1.7 * up) + vec3(0.75, 0.92, 0.95) * sun * dapple * up * up * 0.75 + vec3(0.016, 0.026, 0.045);
  light += vec3(1.0, 0.93, 0.78) * cone(dir) * uLamp * (0.25 + 0.75 * max(dot(n, -dir), 0.0)) * 0.85;
  vec3 lure = uLure - world;
  light += uLureInk * uLureOn * (0.2 + max(dot(n, normalize(lure)), 0.0)) * 2.4 / (1.0 + dot(lure, lure) * 0.85);
  return mix(water, paint * light, exp(-max(far - 15.0, 0.0) * 0.052));
}
`;

/** How the animals move: `uStroke` runs on with their swimming. */
const BENDS = {
  none: "",
  whale: "p.y += smoothstep(-2.5, 6.0, p.x) * 0.72 * sin(uStroke - p.x * 0.5) - 0.12 * sin(uStroke + 0.6) * smoothstep(1.0, -5.0, p.x); if (abs(p.z) > 1.25 && p.x < 0.0) p.y += (abs(p.z) - 1.25) * 0.28 * sin(uStroke * 0.7);",
  shark: "p.z += smoothstep(-1.4, 3.2, p.x) * 0.46 * sin(uStroke - p.x * 1.05) - 0.05 * sin(uStroke + 0.9);",
  manta: "float wing = abs(p.z) / 2.7; p.y += 1.15 * pow(wing, 1.7) * sin(uStroke - wing * 1.5) + 0.12 * sin(uStroke); p.z *= 1.0 - 0.1 * wing * abs(sin(uStroke - wing));",
  fish: "p.z += (p.x + 0.5) * (p.x + 0.5) * 0.2 * sin(uTime * 9.0 + aPhase * 40.0 - p.x * 4.0);",
  worm: "p.x += 0.07 * p.y * p.y * sin(uTime * 1.1 + p.z * 2.0 + p.x); p.z += 0.05 * p.y * p.y * cos(uTime * 0.8 + p.x * 2.0);",
  angler: "p.z += smoothstep(0.2, 2.4, p.x) * 0.3 * sin(uStroke - p.x); if (p.y > 0.95 && p.x < 0.1) p.x += (p.y - 0.95) * 0.1 * sin(uStroke * 0.6);",
};

function solid(shared, { bend = "none", facets = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uStroke: { value: 0 } },
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime; uniform float uStroke; varying vec3 vInk; varying vec3 vN; varying vec3 vWorld;
      ${bend === "fish" ? "attribute float aPhase;" : ""}
      void main() {
        vec3 p = position; vec3 n = normal;
        ${BENDS[bend]}
        vec4 w = vec4(p, 1.0);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w; n = mat3(instanceMatrix) * n;
        #endif
        w = modelMatrix * w; vWorld = w.xyz; vN = mat3(modelMatrix) * n; vInk = color;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `${COMMON}
      varying vec3 vInk; varying vec3 vN; varying vec3 vWorld;
      void main() {
        vec3 n = ${facets ? "normalize(cross(dFdx(vWorld), dFdy(vWorld)))" : "normalize(gl_FrontFacing ? vN : -vN)"};
        gl_FragColor = vec4(seen(vInk, n, vWorld), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Lumpy ground: a sum of waves that never repeats in sight. */
const lumps = (x, y, s) =>
  0.5 * Math.sin(x * 0.9 + s) * Math.cos(y * 0.7 - s) + 0.3 * Math.sin(x * 2.1 - y * 1.3 + s * 2) + 0.2 * Math.cos(x * 3.7 + y * 2.9 + s) + 0.12 * Math.sin(x * 7.3 - y * 5.1);

/** A sheet of rock, `at(u, v)` says where each of its points is. */
function sheet(nu, nv, at, color) {
  const g = mould();
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) g.put(at(i / nu, j / nv), color(i / nu, j / nv));
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j;
      g.face(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1);
    }
  }
  return g.done();
}

/** Bells that open and close, with ribbons behind them. They carry the two colours of the logo. */
function jellies(shared, count) {
  const parts = [];
  const bell = new THREE.LatheGeometry(Array.from({ length: 19 }, (_, i) => {
    const v = i / 18;
    return new THREE.Vector2(Math.max(0.001, Math.sin(v * 1.62) * (1 - 0.06 * v * v)), 0.86 * Math.cos(v * 1.66) + 0.02);
  }), 44);
  const strips = { pos: [], uv: [], index: [] };
  const ribbon = (angle, radius, length, wide, frill) => {
    const first = strips.pos.length / 3;
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      for (const e of [-1, 1]) {
        const a = angle + e * (wide / Math.max(radius, 0.2)) * (1 - 0.75 * t);
        strips.pos.push(Math.cos(a) * radius, -t * length, Math.sin(a) * radius);
        strips.uv.push(t, angle / TAU + frill);
      }
      if (i) strips.index.push(first + i * 2 - 2, first + i * 2 - 1, first + i * 2, first + i * 2 - 1, first + i * 2 + 1, first + i * 2);
    }
  };
  for (let k = 0; k < 14; k++) ribbon((k / 14) * TAU, 0.9, 2.2 + (k % 3) * 0.55, 0.016, 0);
  for (let k = 0; k < 5; k++) ribbon((k / 5) * TAU + 0.3, 0.2, 2.0 + (k % 2) * 0.5, 0.085, 2);
  const trail = new THREE.BufferGeometry();
  trail.setAttribute("position", new THREE.Float32BufferAttribute(strips.pos, 3));
  trail.setAttribute("uv", new THREE.Float32BufferAttribute(strips.uv, 2));
  trail.setIndex(strips.index);
  const glow = (isBell) =>
    new THREE.ShaderMaterial({
      uniforms: shared, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uTime; attribute vec4 aLife; varying vec3 vN; varying vec3 vWorld; varying vec2 vAt; varying vec4 vLife;
        void main() {
          vec3 p = position; float beat = pow(0.5 + 0.5 * sin(uTime * 1.5 + aLife.x * 40.0), 2.0) + aLife.y;
          ${isBell
            ? "float low = 1.0 - clamp(p.y / 0.88, 0.0, 1.0); p.xz *= 1.0 - 0.3 * beat * low * low; p.y *= 1.0 + 0.14 * beat; vAt = vec2(low, atan(position.z, position.x));"
            : "vAt = uv; float t = uv.x; p.xz *= 1.0 - 0.3 * beat * (1.0 - t); p.x += t * 0.34 * sin(uTime * 1.3 - t * 5.0 + aLife.x * 30.0 + uv.y * 4.0); p.z += t * 0.26 * cos(uTime * 1.1 - t * 4.4 + aLife.x * 17.0 + uv.y * 9.0);"}
          vLife = aLife; vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0); vWorld = w.xyz; vN = mat3(modelMatrix * instanceMatrix) * normal;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `${COMMON} varying vec3 vN; varying vec3 vWorld; varying vec2 vAt; varying vec4 vLife;
        void main() {
          vec3 v = vWorld - cameraPosition; float far = length(v);
          vec3 c = mix(vec3(0.112, 0.107, 0.79), vec3(0.127, 0.645, 1.0), ${isBell ? "vAt.x" : "0.35 + 0.65 * vAt.x"});
          ${isBell
            ? "float rim = pow(1.0 - abs(dot(normalize(vN), v / far)), 1.8); float ribs = 0.5 + 0.5 * cos(vAt.y * 16.0); float a = 0.12 + 0.85 * rim + 0.2 * ribs * smoothstep(0.35, 1.0, vAt.x) + 0.4 * smoothstep(0.93, 1.0, vAt.x); c += vec3(0.5, 0.4, 0.45) * smoothstep(0.42, 0.1, vAt.x) * (0.5 + 0.5 * cos(vAt.y * 4.0));"
            : "float a = (vAt.y > 1.5 ? 0.42 : 0.5) * pow(1.0 - vAt.x, 1.3);"}
          gl_FragColor = vec4(c * a * vLife.z * (1.0 + 1.4 * vLife.y) * exp(-max(far - 15.0, 0.0) * 0.04), 1.0);
          #include <colorspace_fragment>
        }`,
    });
  const life = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
  for (const [geometry, isBell] of [[bell, true], [trail, false]]) {
    geometry.setAttribute("aLife", life);
    const m = new THREE.InstancedMesh(geometry, glow(isBell), count);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    parts.push(m);
  }
  return { parts, life };
}

const DOTS = (ring) => `varying float vA; varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
  gl_FragColor = vec4(vC, vA * ${ring ? "(smoothstep(0.55, 0.82, r) * smoothstep(1.0, 0.9, r) + 0.16 + 0.8 * smoothstep(0.22, 0.05, length(gl_PointCoord - vec2(0.34, 0.32))))" : "smoothstep(1.0, 0.2, r)"});
  #include <colorspace_fragment>
}`;

export function createDeep(canvas, { calm = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(ANGLE, 1, 0.5, 90);
  const uniforms = {
    uTime: { value: 0 }, uDown: { value: 0 }, uSpan: { value: 0.1 },
    uWaters: { value: WATERS.map((c) => new THREE.Color(c)) },
    uLampDir: { value: new THREE.Vector3(0, 0, -1) }, uLamp: { value: 0 },
    uLure: { value: new THREE.Vector3(0, -999, 0) }, uLureInk: { value: new THREE.Color() }, uLureOn: { value: 0 },
  };

  // The open water, with shafts of light as long as the sun reaches.
  const open = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uWide: { value: 1 }, uAt: { value: 0 } }, depthWrite: false, depthTest: false,
      vertexShader: "varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }",
      fragmentShader: `${COMMON} uniform float uWide; uniform float uAt; varying vec2 vAt;
        void main() {
          float k = ${(VIEW / 2 / NEAR).toFixed(5)};
          vec3 dir = normalize(vec3(vAt.x * uWide * k, vAt.y * k, -1.0));
          vec3 c = waterAt(dir);
          vec2 p = vec2(vAt.x * uWide * 6.0, vAt.y * 6.0 + uAt * 0.4);
          float along = p.x + p.y * 0.42;
          float shaft = noise(vec2(along * 0.34 + uTime * 0.035, uTime * 0.05)) * 0.65 + noise(vec2(along * 0.95 - uTime * 0.05, 7.0 + uTime * 0.07)) * 0.35;
          c += vec3(0.13, 0.27, 0.31) * pow(shaft, 2.6) * exp(-uDown * 6.5) * smoothstep(-1.6, 1.0, vAt.y);
          gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  open.frustumCulled = false;
  open.renderOrder = -10;
  scene.add(open);

  const random = seeded(20261230);
  let scroll = 0;
  let words = []; // boxes of text: left, top, right, bottom, in pixels from the top of the dive
  let long = 5000;
  let [width, height] = [1, 1];
  let half = 10; // half the width of the screen in world units, where the text is
  let unit = 70; // pixels to a world unit
  let bottom = -80;
  let now = 0;
  const lives = []; // everything that moves: { y, reach, show(t, dt), on }
  /** Things only exist while they are near the screen. `reach` is how far they stray from `y`. */
  const add = (node, reach, show = () => {}) => {
    const life = { node, y: 0, reach, show, since: null };
    scene.add(node);
    lives.push(life);
    return life;
  };

  /** An animal on a wide loop: it comes towards you, passes, and goes round behind. */
  function swimmer(geometry, bend, { wide, deep, z, period, size, stroke, roll = 0, bob = 0.5, phase = 0.14, x = 0, turn = 1 }) {
    const material = solid(uniforms, { bend });
    const [course, body] = [new THREE.Group(), new THREE.Mesh(geometry, material)];
    body.scale.setScalar(size);
    body.rotation.x = roll;
    body.frustumCulled = false;
    course.add(body);
    const life = add(course, size * 4 + bob, (t) => {
      const a = phase * TAU + (turn * t * TAU) / period + life.haste;
      const [w, c, s] = [Math.min(wide, half * 0.95), Math.cos(a), Math.sin(a)];
      course.position.set(x * half + w * c, life.y + bob * Math.sin(a * 2), z + deep * s);
      const [dx, dz] = [-w * s * turn, deep * c * turn];
      course.rotation.y = Math.atan2(dz, -dx);
      material.uniforms.uStroke.value = t * stroke + life.haste * 14;
    });
    life.haste = 0;
    life.fear = 0;
    return life;
  }

  const spots = {
    manta: swimmer(manta(), "manta", { wide: 7.5, deep: 5, z: -6.5, period: 34, size: 0.92, stroke: 1.5, roll: 0.72, x: 0.12 }),
    whale: swimmer(whale(), "whale", { wide: 9, deep: 7, z: -13, period: 96, size: 1.25, stroke: 0.9, phase: 0.1, x: 0.1 }),
    sharks: [
      swimmer(shark(), "shark", { wide: 6.4, deep: 5, z: -6, period: 31, size: 0.98, stroke: 2.5, phase: 0.05, x: 0.22 }),
      swimmer(shark(), "shark", { wide: 7.4, deep: 4, z: -13, period: 43, size: 0.9, stroke: 2.2, phase: 0.55, x: 0.05, turn: -1 }),
    ],
  };

  // ---- the shoals
  const SHOAL = 64;
  const shoalShape = fish();
  shoalShape.setAttribute("aPhase", new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHOAL }, random), 1));
  const dummy = new THREE.Object3D();
  const shoals = [0, 1].map((which) => {
    const mesh = new THREE.InstancedMesh(shoalShape, solid(uniforms, { bend: "fish" }), SHOAL);
    mesh.frustumCulled = false;
    const own = Array.from({ length: SHOAL }, () => ({ a: random() * TAU, r: 0.75 + random() * 0.85, h: (random() - 0.5) * 2, v: 0.8 + random() * 0.4, s: 0.42 + random() * 0.24 }));
    const life = add(mesh, 4, (t) => {
      const [cx, cz] = [life.x * half + Math.sin(t * 0.13 + which * 2) * half * 0.24, (which ? -8 : -3.5) + Math.cos(t * 0.11) * 1.5];
      const spread = 1 + life.fear * 1.5;
      own.forEach((f, i) => {
        const a = f.a + t * 0.42 * f.v + life.haste;
        const r = f.r * (1.55 + 0.35 * Math.sin(t * 0.3 + f.h * 2)) * spread;
        dummy.position.set(cx + Math.cos(a) * r * 1.35, life.y + f.h * 0.95 * spread + 0.4 * Math.sin(a * 2 + t * 0.2), cz + Math.sin(a) * r);
        dummy.rotation.set(0, Math.atan2(Math.cos(a), Math.sin(a) * 1.35), 0.2 * Math.cos(a * 2 + t * 0.2));
        dummy.scale.setScalar(f.s * life.size);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
    return Object.assign(life, { x: 0.45, size: 1, haste: 0, fear: 0 });
  });

  // ---- the ship that went down, on a shelf of rock that comes out of the right side
  const rock = (u, v) => [0x3a5a6e, 0x466a7e, 0x2f4c60][Math.floor(Math.abs(Math.sin(u * 91.7 + v * 47.3)) * 2.99)];
  const shelf = new THREE.Group();
  const ledge = new THREE.Mesh(sheet(44, 30, (u, v) => {
    const [x, z] = [u * 26 - 9, v * 13 - 7.5];
    const edge = Math.max(0, 1 - Math.hypot(Math.min(0, x + 3.5) / 5.5, Math.max(0, z - 1) / 4.5));
    return [x, -5.5 * (1 - edge ** 0.5) + 0.32 * lumps(x, z, 2) - 0.2, z + 0.4 * lumps(z, x, 5)];
  }, rock), solid(uniforms, { facets: true }));
  const lost = new THREE.Mesh(wreck(), solid(uniforms));
  lost.rotation.y = 0.32;
  lost.position.set(1.2, -0.15, -1.2);
  shelf.add(ledge, lost);
  spots.wreck = add(shelf, 8, () => shelf.position.set(half * 0.42, spots.wreck.y, -9));

  // ---- the cave: two walls that close in and open again
  const walls = [-1, 1].map((side) => {
    const wall = new THREE.Mesh(sheet(86, 22, (u, v) => {
      const close = Math.sin(Math.PI * u) ** 0.55;
      const out = 0.75 * lumps(u * 34 + side, v * 7, 3 + side) + 0.55 * Math.max(0, Math.sin(u * 46 + side * 1.7)) ** 3;
      return [side * (3.4 - 3.4 * close - out * close), 0.5 - u, v * 17 - 14];
    }, rock), solid(uniforms, { facets: true }));
    return wall;
  });
  const cave = new THREE.Group();
  cave.add(...walls);
  // Small lights that grow on the rock.
  const sparks = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uSize: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "uniform float uTime; uniform float uSize; attribute vec3 aInk; varying float vA; varying vec3 vC; void main() { vec4 q = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * q; vC = aInk; vA = 0.55 + 0.45 * sin(uTime * 1.1 + position.y * 9.0 + position.z * 5.0); gl_PointSize = uSize * (3.2 + 3.0 * fract(position.z * 7.3)) / -q.z; }",
    fragmentShader: DOTS(false),
  }));
  scene.add(sparks);
  sparks.visible = false;
  spots.cave = add(cave, 0, () => {});
  spots.cave.long = 20;

  // ---- jellyfish
  const BELLS = 11;
  const { parts: bells, life: bellLife } = jellies(uniforms, BELLS);
  const near = new THREE.Vector3();
  const drift = Array.from({ length: BELLS }, (_, i) => ({ lit: 1, x: (i % 2 ? 1 : -1) * (0.52 + random() * 0.42), z: -1.5 - random() * 9, y: (i + 0.5) / BELLS, s: 0.5 + random() * 0.55, v: 0.12 + random() * 0.1, p: random(), fear: 0 }));
  const bloom = new THREE.Group();
  bloom.add(...bells);
  spots.jellies = add(bloom, 0, (t, dt) => {
    const span = spots.jellies.long;
    drift.forEach((j, i) => {
      j.fear = Math.max(0, j.fear - dt * 0.7);
      const up = (((j.y + (t * j.v) / span) % 1) + 1) % 1;
      const seen01 = smooth(0, 0.07, up) * smooth(1, 0.93, up);
      dummy.position.set(j.x * half + 0.5 * Math.sin(t * 0.21 + i), spots.jellies.y + (up - 0.5) * span + j.fear * 0.8, j.z);
      dummy.rotation.set(0.16 * Math.sin(t * 0.3 + i), i, 0.2 * Math.sin(t * 0.24 + i * 2));
      dummy.scale.setScalar(j.s * (half < 5 ? 0.62 : 1));
      dummy.updateMatrix();
      for (const m of bells) m.setMatrixAt(i, dummy.matrix);
      // They turn their light down while they pass behind words.
      j.lit += ((behindWords(near.copy(dummy.position), dummy.scale.x) ? 0.13 : 1) - j.lit) * (1 - Math.exp(-dt * 3));
      bellLife.setXYZW(i, j.p, j.fear * 0.6, seen01 * j.lit, 0);
    });
    for (const m of bells) m.instanceMatrix.needsUpdate = true;
    bellLife.needsUpdate = true;
  });
  spots.jellies.long = 20;

  /** Whether something of this size is on the screen where there are words. */
  function behindWords(p, size) {
    const far = NEAR / (camera.position.z - p.z);
    const [x, y] = [width / 2 + p.x * far * unit, scroll + height / 2 - (p.y - camera.position.y) * far * unit];
    const [w2, h2] = [size * far * unit * 1.1, size * far * unit * 3];
    return words.some(([l, t, r, b]) => x + w2 > l && x - w2 < r && y + h2 > t && y - w2 < b);
  }

  // ---- the anglerfish, which brings its own lamp
  const hunter = new THREE.Mesh(angler(), solid(uniforms, { bend: "angler" }));
  hunter.frustumCulled = false;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), new THREE.MeshBasicMaterial({ color: 0xd8fbff }));
  bulb.position.set(...LURE);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), new THREE.ShaderMaterial({
    uniforms: { uOn: uniforms.uLureOn }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float uOn; varying vec2 vAt; void main() { float r = length(vAt); gl_FragColor = vec4(vec3(0.16, 0.62, 0.8) * uOn * (0.5 * pow(max(0.0, 1.0 - r), 2.6) + 0.9 * pow(max(0.0, 1.0 - r * 3.2), 2.0)), 1.0); }",
  }));
  halo.position.set(LURE[0], LURE[1], 0.3);
  const lair = new THREE.Group();
  lair.add(hunter, bulb, halo);
  const lurking = add(lair, 3, (t) => {
    lair.position.set(lurking.x * half + 0.35 * Math.sin(t * 0.37), lurking.y + 0.28 * Math.sin(t * 0.6), -2.2 + lurking.fear * -3);
    lair.rotation.set(0, 0.42 + 0.14 * Math.sin(t * 0.29) - lurking.fear * 0.7, 0.05 * Math.sin(t * 0.5));
    lair.scale.setScalar(lurking.size);
    hunter.material.uniforms.uStroke.value = t * 2 + lurking.haste * 10;
    // The lamp flickers the way a failing one does, and goes out when it is startled.
    uniforms.uLureOn.value = (0.86 + 0.14 * Math.sin(t * 2.3) * Math.sin(t * 5.1)) * (1 - Math.min(1, lurking.fear * 2));
    bulb.getWorldPosition(uniforms.uLure.value);
    uniforms.uLureInk.value.setRGB(0.42, 0.95, 1.0);
  });
  spots.angler = Object.assign(lurking, { x: 0.55, size: 1, haste: 0, fear: 0 });

  // ---- the floor
  const floor = new THREE.Mesh(sheet(96, 40, (u, v) => {
    const [x, z] = [u * 64 - 32, v * 34 - 28];
    return [x, 0.55 * lumps(x * 0.42, z * 0.42, 1) + 0.12 * lumps(x * 2.2, z * 2.2, 4) + 1.7 * smooth(-14, -27, z) + 0.9 * Math.exp(-((x - 9) ** 2 + (z + 8) ** 2) / 7), z];
  }, (u, v) => [0x46606c, 0x3c5563, 0x52707a][Math.floor(Math.abs(Math.sin(u * 73 + v * 131)) * 2.99)]), solid(uniforms, { facets: true }));
  spots.floor = add(floor, 6, () => (floor.position.y = spots.floor.y));

  // A warm spring on the floor, with the tube worms that live around such springs.
  const spring = new THREE.Group();
  const chimney = new THREE.Mesh(sheet(30, 26, (u, v) => {
    const a = u * TAU;
    const r = 1.05 * (1 - v) ** 1.7 + 0.24 + 0.13 * (1 - v * 0.6) * lumps(Math.cos(a) * 3 + 7, Math.sin(a) * 3 + v * 9, 6);
    return [Math.cos(a) * r + 0.35 * v * v, v * 3 - 0.4, -Math.sin(a) * r];
  }, (u, v) => (v > 0.86 ? 0xd98a4a : [0x5a5a62, 0x6b5a56, 0x4a525c][Math.floor(Math.abs(Math.sin(u * 63 + v * 41)) * 2.99)])), solid(uniforms, { facets: true }));
  const worms = mould();
  for (let k = 0; k < 44; k++) {
    // Two bushes, one in front of the chimney and one beside it, each leaning outwards.
    const [cx, cz, wide2] = k % 5 < 3 ? [-1.45, 0.5, 0.62] : [1.25, 0.75, 0.42];
    const [a, r] = [k * 2.399963, wide2 * Math.sqrt((k + 1) / 44)];
    const [ox, oz] = [Math.cos(a) * r, Math.sin(a) * r];
    const h = (0.62 + random() * 0.85) * (1.15 - r * 0.7);
    const [lx, lz, twist] = [ox * 0.75 + (random() - 0.5) * 0.3, oz * 0.5, (random() - 0.5) * 0.34];
    const at = (t) => [cx + ox + lx * t * t + twist * Math.sin(t * Math.PI), h * t - 0.3 * (1 - t), cz + oz + lz * t * t];
    worms.rod([at(0), at(0.35), at(0.7), at(1)], (t) => 0.036 + 0.022 * t, (t) => (t > 0.86 ? 0xf6d9c4 : 0xdfe5df), { count: 9, sides: 7 });
    const [x, y, z] = at(1);
    const long = 0.15 + random() * 0.1;
    worms.rod([[x, y - 0.02, z], [x + lx * 0.12, y + long * 0.55, z + lz * 0.1], [x + lx * 0.3, y + long * 1.25, z + lz * 0.24]], (t) => 0.105 * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.8)) ** 0.8 + 0.004, (t) => (t < 0.7 ? 0xc93220 : 0xf07a55), { count: 8, sides: 8 });
  }
  spring.add(chimney, new THREE.Mesh(worms.done(), solid(uniforms, { bend: "worm" })));
  let breath = 0;
  const warm = add(spring, 6, (t, dt) => {
    spring.position.set(warm.x * half, warm.y, warm.z);
    uniforms.uLure.value.set(warm.x * half + 0.4, warm.y + 3.1, warm.z + 0.9);
    uniforms.uLureInk.value.setRGB(1.0, 0.5, 0.2);
    uniforms.uLureOn.value = 0.8 + 0.2 * Math.sin(t * 1.7) * Math.sin(t * 0.9);
    breath -= dt;
    if (breath < 0) {
      breath = 0.35 + random() * 0.4;
      blow(warm.x * half + 0.35, warm.y + 2.7, warm.z, 2, 0.24);
    }
  });
  spots.spring = Object.assign(warm, { x: -0.5, z: -4.2 });

  // ---- the sounding line, from the ship above down to its lead on the floor
  const cord = mould().rod([[0, 0, 0], [0, 120, 0], [0, 240, 0]], () => 0.013, 0xf0e6cc, { count: 2, sides: 5 });
  cord.rod([[0, -0.78, 0], [0, -0.4, 0], [0, 0, 0]], (t) => 0.13 - 0.085 * t, 0x9fb0bc, { count: 6, sides: 12 });
  // The marks of a real one: leather, white, red, leather, blue, white, red.
  for (let k = 1; k < 80; k++) cord.box([-0.085, k * 3, 0], [0.17, 0.075, 0.012], [0x8a5a34, 0xf4f1e6, 0xd8432a, 0x8a5a34, 0x3f97c4, 0xf4f1e6, 0xd8432a][k % 7]);
  const lead = new THREE.Mesh(cord.done(), solid(uniforms));
  lead.frustumCulled = false;
  scene.add(lead);

  // ---- what drifts in the water
  const SNOW = 460;
  const snowShape = new THREE.BufferGeometry();
  snowShape.setAttribute("position", new THREE.Float32BufferAttribute(Array.from({ length: SNOW * 3 }, (_, i) => (i % 3 === 0 ? (random() - 0.5) * 34 : i % 3 === 1 ? random() * 24 : random() * 24 - 19)), 3));
  const snow = new THREE.Points(snowShape, new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uSize: { value: 1 }, uAt: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: `uniform float uTime; uniform float uSize; uniform float uAt; uniform float uDown; varying float vA; varying vec3 vC;
      void main() {
        vec3 p = position; float own = fract(p.x * 7.31 + p.z * 3.17);
        p.y = uAt + mod(p.y - uTime * (0.06 + 0.12 * own) - uAt, 24.0) - 12.0; p.x += 0.4 * sin(uTime * 0.2 + own * 40.0);
        vec4 q = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q;
        // In the dark some of it glows by itself.
        float lit = step(0.8, own) * smoothstep(0.45, 0.75, uDown) * pow(0.5 + 0.5 * sin(uTime * (0.5 + own) + own * 90.0), 3.0);
        vC = mix(vec3(0.6, 0.78, 0.84), mix(vec3(0.35, 0.33, 1.0), vec3(0.13, 0.65, 1.0), fract(own * 13.0)), lit);
        vA = (0.10 + 0.22 * own) + 0.75 * lit; gl_PointSize = uSize * (1.1 + 1.6 * own + 2.4 * lit) / -q.z;
      }`,
    fragmentShader: DOTS(false),
  }));
  snow.frustumCulled = false;
  scene.add(snow);

  // ---- bubbles: some rise from the rock, and a burst follows every tap
  const AIR = 90;
  const air = Array.from({ length: AIR }, () => ({ x: 0, y: 0, z: 0, v: 0, left: 0, size: 0, lit: 0, p: random() * TAU }));
  const airShape = new THREE.BufferGeometry();
  const airAt = new THREE.BufferAttribute(new Float32Array(AIR * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const airLit = new THREE.BufferAttribute(new Float32Array(AIR), 1).setUsage(THREE.DynamicDrawUsage);
  airShape.setAttribute("position", new THREE.BufferAttribute(new Float32Array(AIR * 3), 3));
  airShape.setAttribute("aAt", airAt);
  airShape.setAttribute("aLit", airLit);
  const bubbles = new THREE.Points(airShape, new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uSize: { value: 1 } }, transparent: true, depthWrite: false,
    vertexShader: "uniform float uSize; attribute vec4 aAt; attribute float aLit; varying float vA; varying vec3 vC; void main() { vec4 q = viewMatrix * vec4(aAt.xyz, 1.0); gl_Position = projectionMatrix * q; vC = vec3(0.72, 0.9, 0.96); vA = step(0.001, aAt.w) * aLit * 0.7; gl_PointSize = uSize * aAt.w * 90.0 / -q.z; }",
    fragmentShader: DOTS(true),
  }));
  bubbles.frustumCulled = false;
  scene.add(bubbles);
  let nextAir = 0;
  let vent = 0;
  function blow(x, y, z, count, spread) {
    for (let k = 0; k < count; k++) {
      const b = air[nextAir++ % AIR];
      Object.assign(b, { x: x + (random() - 0.5) * spread, y: y + (random() - 0.5) * spread, z, v: 1.1 + random() * 1.3, left: 5 + random() * 2, size: 0.05 + random() ** 2 * 0.16, lit: 0 });
    }
  }
  function drawAir(dt) {
    vent -= dt;
    if (vent < 0) {
      vent = 1.6 + random() * 2.6;
      blow((random() < 0.5 ? -1 : 1) * half * (0.6 + 0.35 * random()), camera.position.y - VIEW * 0.6, -1 - random() * 4, 4 + Math.floor(random() * 5), 0.5);
    }
    air.forEach((b, i) => {
      b.left -= dt;
      b.y += b.v * dt;
      airAt.setXYZW(i, b.x + 0.09 * Math.sin(b.y * 3 + b.p), b.y, b.z, b.left > 0 ? b.size * Math.min(1, b.left) : 0);
      if (b.left <= 0) return;
      b.lit += ((behindWords(b, b.size) ? 0.16 : 1) - b.lit) * (1 - Math.exp(-dt * 7));
      airLit.setX(i, b.lit);
    });
    airAt.needsUpdate = airLit.needsUpdate = true;
  }

  // ---- the lamp follows the pointer, and wanders by itself where there is none
  const aim = new THREE.Vector3(0, 0, -1);
  let pointed = null;
  const wayTo = (x, y, into) => into.set((x * 2 - 1) * half, (0.5 - y) * VIEW, -NEAR).normalize();

  let ready = false;
  let running = false;
  let frame = 0;
  let last = 0;

  function draw(dt) {
    if (!ready) return;
    const down = clamp(scroll / Math.max(1, long - height));
    camera.position.set(0, -(scroll + height / 2) / unit, NEAR);
    uniforms.uTime.value = now;
    uniforms.uDown.value = down;
    snow.material.uniforms.uAt.value = open.material.uniforms.uAt.value = camera.position.y;
    uniforms.uLamp.value = smooth(0.42, 0.72, down) * (pointed ? 1 : 0.7);
    if (pointed) wayTo(...pointed, aim);
    else wayTo(0.5 + 0.34 * Math.sin(now * 0.31), 0.5 + 0.26 * Math.sin(now * 0.43 + 1), aim);
    uniforms.uLampDir.value.lerp(aim, calm ? 1 : 1 - Math.exp(-dt * 5)).normalize();
    for (const l of lives) {
      const near = Math.abs(l.y - camera.position.y) < VIEW * 0.95 + l.reach + (l.long ?? 0) / 2;
      l.node.visible = near;
      if (!near) continue;
      l.since ??= now; // an animal starts its round when you first see it
      if (l.fear) {
        l.fear = l.fear < 0.004 ? 0 : l.fear * Math.exp(-dt * 0.9);
        l.haste += dt * l.fear * 0.55;
      }
      l.show(now - l.since, dt);
    }
    sparks.visible = cave.visible;
    drawAir(dt);
    renderer.render(scene, camera);
  }

  function tick(time) {
    frame = running ? requestAnimationFrame(tick) : 0;
    const dt = Math.min(0.05, (time - last) / 1000);
    last = time;
    now += dt;
    draw(dt);
  }

  return {
    /** All in pixels from the top of the dive. `spots` says where each animal belongs. */
    setLayout({ w, h, length, at, cave: [from, to], bells: [first, final], text, ground, wide }) {
      [width, height, long, words] = [w, h, length, text];
      unit = height / VIEW;
      half = width / unit / 2;
      bottom = -length / unit;
      const sharp = Math.min(window.devicePixelRatio || 1, wide ? 1.5 : 1.75);
      renderer.setPixelRatio(sharp);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      open.material.uniforms.uWide.value = camera.aspect;
      uniforms.uSpan.value = height / Math.max(1, length - height);
      for (const p of [snow, bubbles, sparks]) p.material.uniforms.uSize.value = (height * sharp) / VIEW / 1.6;
      const y = (px) => -px / unit;
      spots.manta.y = y(at.manta);
      spots.whale.y = y(at.whale);
      spots.sharks.forEach((s, i) => (s.y = y(at.wreck) + 3.1 + i * 1.6));
      spots.wreck.y = y(at.wreck) - 1.2;
      shoals.forEach((s, i) => Object.assign(s, { y: y(at.shoals[i]), x: wide ? 0.5 : 0.1, size: wide ? 1 : 0.72 }));
      Object.assign(spots.angler, { y: y(at.angler), x: wide ? 0.6 : 0.3, size: wide ? 1.15 : 0.78 });
      Object.assign(spots.jellies, { y: y((first + final) / 2), long: (final - first) / unit });
      Object.assign(spots.cave, { y: y((from + to) / 2), long: (to - from) / unit });
      cave.position.y = spots.cave.y;
      walls.forEach((w2, i) => {
        w2.scale.set(wide ? 1 : 0.42, spots.cave.long, 1);
        w2.position.x = (i ? 1 : -1) * (half + (wide ? 0.35 : 0.2));
      });
      cave.updateMatrixWorld(true);
      const [grow, inks] = [[], []];
      const v = new THREE.Vector3();
      const light = [[0.13, 0.62, 1.0], [0.36, 0.33, 1.0], [0.9, 0.55, 0.32]];
      const pick = seeded(77);
      const margin = Math.max(18, Math.min(...text.map(([left]) => left)));
      for (let k = 0; k < 150; k++) {
        const w2 = walls[k % 2];
        const { position } = w2.geometry.attributes;
        v.fromBufferAttribute(position, Math.floor(pick() * position.count)).applyMatrix4(w2.matrixWorld);
        const edge = width / 2 - Math.abs(v.x) * (NEAR / (NEAR - v.z)) * unit;
        if (edge > margin) continue; // that is where the words are
        for (let n = 0; n < 1 + pick() * 4; n++) {
          grow.push(v.x + (k % 2 ? -0.06 : 0.06), v.y + (pick() - 0.5) * 0.5, v.z + (pick() - 0.5) * 0.5);
          inks.push(...light[Math.floor(pick() ** 1.5 * 3)]);
        }
      }
      sparks.geometry.setAttribute("position", new THREE.Float32BufferAttribute(grow, 3));
      sparks.geometry.setAttribute("aInk", new THREE.Float32BufferAttribute(inks, 3));
      sparks.geometry.computeBoundingSphere();
      // On the last screen the spring stands right above the footer's words.
      const depth = (NEAR - spots.spring.z) / NEAR;
      spots.floor.y = bottom + VIEW / 2 + (ground / unit - VIEW / 2) * depth;
      Object.assign(spots.spring, { y: spots.floor.y - 0.05, x: wide ? -0.52 : 0.4 });
      spring.scale.setScalar(wide ? 1 : 0.7);
      lead.position.set(half - (wide ? 0.42 : 0.13), spots.floor.y + 0.85, 0);
      if (!running) draw(0);
    },
    setScroll(px) {
      scroll = px;
      if (!running) draw(0);
    },
    /** Where the pointer is, as shares of the screen. Without arguments it has left. */
    point(x, y) {
      pointed = x === undefined ? null : [x, y];
    },
    /** A tap: bubbles, and everything near it gets out of the way. */
    touch(x, y) {
      const [wx, wy] = [(x * 2 - 1) * half, camera.position.y + (0.5 - y) * VIEW];
      blow(wx, wy, 0, 16, 0.7);
      for (const l of [spots.manta, spots.whale, ...spots.sharks, ...shoals, spots.angler]) if (l.node.visible) l.fear = l === spots.whale ? 0.35 : 1;
      if (bloom.visible) for (const j of drift) j.fear = 1;
    },
    /** Draws everything once while nobody sees it, so that nothing has to be built on the way down. */
    async prepare() {
      await renderer.compileAsync(scene, camera);
      renderer.setViewport(0, 0, 96, 64);
      for (const life of lives) {
        for (const l of lives) l.node.visible = l === life;
        sparks.visible = life === spots.cave;
        camera.position.set(0, life.y, NEAR);
        life.show(0, 0);
        renderer.render(scene, camera);
        await new Promise((next) => setTimeout(next));
      }
      renderer.setViewport(0, 0, width, height);
      ready = true;
      draw(0);
    },
    play() {
      if (running || calm) return;
      running = true;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    },
    pause() {
      running = false;
      cancelAnimationFrame(frame);
    },
  };
}

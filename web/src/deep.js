// The dive: one column of water behind every section below the sand. The camera sinks as the page
// scrolls, at the same speed as the text, so whatever is far away moves slower than the words.
// The light fades on the way down, and from the dark half on the visitor's pointer is a lamp.
import * as THREE from "three";
import { AWAY, createAbyss } from "./abyss.js";
import { ANGLER_HINGE, LURE, SHARK_HINGE, angler, fish, manta, mould, seeded, shark, whale, wreck } from "./creatures.js";
import { apart, flight, set, startle, steer, turned } from "./flight.js";
import { createPace, sharpness } from "./pace.js";

const VIEW = 12; // world units from the top of the screen to the bottom, where the text is
const ANGLE = 32;
const NEAR = VIEW / 2 / Math.tan((ANGLE * Math.PI) / 360); // from the camera to the text
const TAU = Math.PI * 2;
const SHY = 4.4; // a click in open water is still felt this far away, in the plane of the text
/** The water from just under the sand down to the floor. White text stays readable on all of it. */
export const WATERS = ["#1b74a3", "#12608f", "#0c4775", "#08305a", "#061f41", "#050f28", "#04071a"];

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** The share of the way that something covers in `dt` when it closes in at `rate`. */
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);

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
uniform vec4 uTap; // the last click: x and y over the depth, how much is left of its light, its ring
uniform vec4 uGold; // the light of the chest: where it is, and how bright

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
  if (uTap.z > 0.0) {
    // A ring of light runs out from where the water was touched.
    float r = length(dir.xy / max(0.2, -dir.z) - uTap.xy);
    float ring = (r - uTap.w) * 44.0;
    c += vec3(0.012, 0.05, 0.075) * uTap.z * (exp(-ring * ring) + 0.6 * uTap.z * exp(-r * r * 900.0)) * (0.4 + 0.9 * uDown);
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
  vec3 gold = uGold.xyz - world;
  light += vec3(1.0, 0.64, 0.24) * uGold.w * (0.2 + max(dot(n, normalize(gold)), 0.0)) * 3.0 / (1.0 + dot(gold, gold) * 0.42);
  return mix(water, paint * light, exp(-max(far - 15.0, 0.0) * 0.052));
}
`;

/** How the animals move: `uStroke` runs on with their swimming, `uForce` makes a beat harder. */
const BENDS = {
  none: "",
  whale: "p.y += smoothstep(-2.5, 6.0, p.x) * 0.72 * sin(uStroke - p.x * 0.5) - 0.12 * sin(uStroke + 0.6) * smoothstep(1.0, -5.0, p.x); if (abs(p.z) > 1.25 && p.x < 0.0) p.y += (abs(p.z) - 1.25) * 0.28 * sin(uStroke * 0.7);",
  shark: "p.z += smoothstep(-1.4, 3.2, p.x) * 0.46 * sin(uStroke - p.x * 1.05) - 0.05 * sin(uStroke + 0.9);",
  manta: "float wing = abs(p.z) / 2.7; p.y += 1.15 * (1.0 + 0.55 * uForce) * pow(wing, 1.7) * sin(uStroke - wing * 1.5) + 0.12 * sin(uStroke); p.z *= 1.0 - 0.1 * wing * abs(sin(uStroke - wing));",
  fish: "p.z += (p.x + 0.5) * (p.x + 0.5) * 0.2 * sin(uTime * 9.0 + aPhase * 40.0 - p.x * 4.0);",
  worm: "p.x += 0.07 * p.y * p.y * sin(uTime * 1.1 + p.z * 2.0 + p.x); p.z += 0.05 * p.y * p.y * cos(uTime * 0.8 + p.x * 2.0);",
  // Ears that flap, and a web that opens and shuts.
  dumbo: "float ear = max(0.0, abs(p.x) - 0.5) * smoothstep(0.1, 0.35, p.y); p.y += ear * 1.2 * sin(uStroke); p.z -= ear * 0.7 * cos(uStroke); float low = smoothstep(0.05, -0.95, p.y); p.xz *= 1.0 + low * (0.08 * sin(uStroke * 0.5 + 1.0) - 0.45 * uForce); p.y -= low * (0.34 * uForce - 0.05 * sin(uStroke * 0.5));",
  // Standing, the body sways over feet that stay put. Swimming, its long fins trail behind.
  tripod: "float leg = smoothstep(-0.2, -1.9, p.y); p.x += 0.07 * sin(uStroke * 0.6) * (1.0 - uForce) * (1.0 - leg) + leg * 1.7 * uForce; p.y += leg * 1.45 * uForce; if (p.y > 0.3) p.z += (p.y - 0.3) * 0.09 * sin(uStroke * 1.3 + p.x * 4.0); p.z += smoothstep(-0.2, 1.7, p.x) * 0.3 * uForce * sin(uStroke - p.x * 1.6);",
  // Six pairs of feet, one after the other, and feelers that it pulls in.
  pig: "float own = floor((p.x + 0.6) / 0.2) * 1.9 + sign(p.z) * 1.57; float leg = max(0.0, -0.17 - p.y); p.x += leg * 0.75 * sin(uStroke + own); p.y += leg * 0.6 * max(0.0, cos(uStroke + own)); float horn = max(0.0, p.y - 0.36); p.x += horn * (0.16 * sin(uTime * 1.1 + p.z * 4.0) + 0.9 * uForce); p.y -= horn * 0.62 * uForce;",
  angler: "p.z += smoothstep(0.2, 2.4, p.x) * 0.3 * sin(uStroke - p.x); if (p.y > 0.95 && p.x < 0.1) p.x += (p.y - 0.95) * 0.1 * sin(uStroke * 0.6);",
};

/** `hinge` is where the jaw turns, for those that have one. `glow` keeps some colour in the dark. */
function solid(shared, { bend = "none", facets = false, hinge = null, glow = 0 } = {}) {
  const h = hinge && `vec2(${hinge.map((n) => n.toFixed(3)).join(", ")})`;
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uStroke: { value: 0 }, uForce: { value: 0 }, uJaw: { value: 0 } },
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime; uniform float uStroke; uniform float uForce; uniform float uJaw; varying vec3 vInk; varying vec3 vN; varying vec3 vWorld;
      ${bend === "fish" ? "attribute float aPhase;" : ""} ${hinge ? "attribute float aJaw;" : ""}
      void main() {
        vec3 p = position; vec3 n = normal;
        ${hinge ? `if (aJaw > 0.5) { mat2 open = mat2(cos(uJaw), sin(uJaw), -sin(uJaw), cos(uJaw)); p.xy = ${h} + open * (p.xy - ${h}); n.xy = open * n.xy; }` : ""}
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
        gl_FragColor = vec4(seen(vInk, n, vWorld) + vInk * ${glow.toFixed(3)}, 1.0);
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
      // aLife is: a number of its own, how far the bell is shut, its light, and the shock in it.
      vertexShader: `uniform float uTime; attribute vec4 aLife; varying vec3 vN; varying vec3 vWorld; varying vec2 vAt; varying vec4 vLife;
        void main() {
          vec3 p = position; float beat = aLife.y;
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
            : "float a = (vAt.y > 1.5 ? 0.42 : 0.5) * pow(1.0 - vAt.x, 1.3); a += vLife.w * 1.3 * smoothstep(0.36, 0.5, abs(fract(vAt.x * 1.3 - uTime * 1.9 + vAt.y * 5.3) - 0.5)) * (1.0 - vAt.x);"}
          c = mix(c, vec3(0.3, 0.72, 1.0), 0.5 * vLife.w);
          gl_FragColor = vec4(c * a * vLife.z * (1.0 + 0.55 * vLife.w) * exp(-max(far - 15.0, 0.0) * 0.04), 1.0);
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

/** Sparks that jump from a jellyfish: ribbons between two points that bend anew many times a second. */
const KINKS = 12;
function lightning(count) {
  const [at, index] = [[], []];
  for (let k = 0; k < count; k++) {
    for (let i = 0; i <= KINKS; i++) {
      at.push(k, i / KINKS, -1, k, i / KINKS, 1);
      const a = (k * (KINKS + 1) + i) * 2;
      if (i) index.push(a - 2, a - 1, a, a - 1, a + 1, a);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); // which one, how far along, which side
  shape.setIndex(index);
  const points = () => Array.from({ length: count }, () => new THREE.Vector3());
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFrom: { value: points() }, uTo: { value: points() }, uOn: { value: new Array(count).fill(0) } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uTime; uniform vec3 uFrom[${count}]; uniform vec3 uTo[${count}]; uniform float uOn[${count}]; varying float vSide; varying float vOn;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      vec3 bolt(vec3 a, vec3 b, float t, float own) {
        vec3 way = b - a; vec3 u = normalize(cross(way, vec3(0.31, 0.22, 1.0))); vec3 v = normalize(cross(way, u));
        float kink = floor(t * ${KINKS}.0 + 0.5) + own * 17.0; float beat = floor(uTime * 26.0);
        vec2 r = vec2(hash(vec2(kink * 1.7 + 3.1, beat * 0.37)), hash(vec2(beat * 0.53 + 1.3, kink * 2.3))) - 0.5;
        return a + way * t + (u * r.x + v * r.y) * (0.16 + 0.24 * length(way)) * sin(3.1416 * t);
      }
      void main() {
        int k = int(position.x + 0.5); float t = position.y; float next = t < 0.99 ? 1.0 / ${KINKS}.0 : -1.0 / ${KINKS}.0;
        vec4 q = viewMatrix * vec4(bolt(uFrom[k], uTo[k], t, position.x), 1.0); vec4 r = viewMatrix * vec4(bolt(uFrom[k], uTo[k], t + next, position.x), 1.0);
        vec2 way = (r.xy - q.xy) * sign(next); way /= max(length(way), 0.0001);
        q.xy += vec2(-way.y, way.x) * position.z * 0.062 * (1.0 - 0.45 * t) * step(0.01, uOn[k]);
        vSide = position.z; vOn = uOn[k]; gl_Position = projectionMatrix * q;
      }`,
    fragmentShader: `varying float vSide; varying float vOn; void main() { float s = 1.0 - abs(vSide);
        gl_FragColor = vec4((vec3(0.10, 0.42, 1.0) * s * s * 0.7 + vec3(0.8, 0.96, 1.0) * smoothstep(0.62, 0.92, s)) * vOn, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(shape, material);
  mesh.frustumCulled = false;
  return mesh;
}

const DOTS = (ring) => `varying float vA; varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
  gl_FragColor = vec4(vC, vA * ${ring ? "(smoothstep(0.55, 0.82, r) * smoothstep(1.0, 0.9, r) + 0.16 + 0.8 * smoothstep(0.22, 0.05, length(gl_PointCoord - vec2(0.34, 0.32))))" : "smoothstep(1.0, 0.2, r)"});
  #include <colorspace_fragment>
}`;

/**
 * With `over`, the canvas is a part of the page and that many pixels longer than the screen at both ends.
 * A finger moves the page before we hear of it, and the water then moves along with the words. Every
 * picture puts it back in the middle: `move` gets the place of its upper edge, from the top of the dive.
 */
export function createDeep(canvas, { calm = false, over = 0, move = () => {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.debug.checkShaderErrors = false; // as in harbour.js
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(ANGLE, 1, 0.5, 90);
  const uniforms = {
    uTime: { value: 0 }, uDown: { value: 0 }, uSpan: { value: 0.1 },
    uWaters: { value: WATERS.map((c) => new THREE.Color(c)) },
    uLampDir: { value: new THREE.Vector3(0, 0, -1) }, uLamp: { value: 0 },
    uLure: { value: new THREE.Vector3(0, -999, 0) }, uLureInk: { value: new THREE.Color() }, uLureOn: { value: 0 },
    uTap: { value: new THREE.Vector4() }, uGold: { value: new THREE.Vector4(0, -999, 0, 0) },
  };

  // The open water, with shafts of light as long as the sun reaches.
  const open = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uWide: { value: 1 }, uAt: { value: 0 }, uPart: { value: new THREE.Vector2(1, 0) } }, depthWrite: false, depthTest: false,
      vertexShader: "uniform vec2 uPart; varying vec2 vAt; void main() { vAt = vec2(position.x, position.y * uPart.x + uPart.y); gl_Position = vec4(position.xy, 1.0, 1.0); }",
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

  const dice = seeded(4711);
  /**
   * An animal on a wide loop: it comes towards you, passes, and goes round behind. `frame` are its
   * bones for a click, as [from, to, half as thick], and `answer(l, s)` says what it wants to do
   * `s` seconds after one. Speeds are added up into phases here: time is never multiplied by one.
   */
  function swimmer(geometry, bend, { wide, deep, z, period, size, stroke, roll = 0, bob = 0.5, phase = 0.14, x = 0, turn = 1, hinge, frame: bones, spring: [pull, drag, top], nimble, answer }) {
    const material = solid(uniforms, { bend, hinge });
    const { uStroke, uForce, uJaw } = material.uniforms;
    const [course, body] = [new THREE.Group(), new THREE.Mesh(geometry, material)];
    body.scale.setScalar(size);
    body.frustumCulled = false;
    course.add(body);
    const life = add(course, size * 4 + bob + 2.5, (t, dt) => {
      life.at += dt;
      if (life.at >= 0) {
        life.haste = life.row = 1;
        life.strain = life.gape = life.lean = 0;
        life.keen = false;
        if (life.at < 4) answer(life, life.at, dt);
        if (!life.keen) set(life.want, 0, 0, 0);
      }
      life.pace += (life.haste - life.pace) * ease(dt, 3.2);
      life.oar += (life.row - life.oar) * ease(dt, 5);
      const rate = ((turn * TAU) / period) * life.pace;
      life.way += rate * dt;
      const w = Math.min(wide, half * 0.95);
      const c = Math.cos(life.way);
      const s = Math.sin(life.way);
      const { path, off, vel, keen } = life;
      set(path, x * half + w * c, life.y + bob * Math.sin(life.way * 2), z + deep * s);
      steer(life, dt, keen ? pull : 0.9, keen ? drag : 1.7, top); // it takes its time to come back
      course.position.set(path.x + off.x, path.y + off.y, path.z + off.z);
      // It looks where it is going, turns no faster than it can, and leans into the turn.
      const led = keen ? 1 : 0.3;
      const vx = vel.x * led - w * s * rate;
      const vy = vel.y * led + bob * 2 * Math.cos(life.way * 2) * rate;
      const vz = vel.z * led + deep * c * rate;
      const to = Math.atan2(vz, -vx);
      // Too slow to steer, it keeps its head where it is.
      const firm = Math.min(1, Math.hypot(vx, vz));
      const yaw = life.yaw === null || calm ? to : turned(life.yaw, to, ease(dt, nimble) * firm, nimble * 0.55 * dt);
      const share = ease(dt, nimble * 0.7);
      const bank = dt ? clamp(((yaw - (life.yaw ?? yaw)) / dt) * 0.16, -0.5, 0.5) : 0;
      life.yaw = course.rotation.y = yaw;
      life.tilt += (life.lean + bank - life.tilt) * share;
      life.nod += (-Math.atan2(vy, Math.hypot(vx, vz) + 0.4) * 0.8 - life.nod) * share;
      body.rotation.set(roll + life.tilt, 0, life.nod);
      uStroke.value += stroke * life.oar * dt;
      uForce.value += (life.strain - uForce.value) * ease(dt, life.strain ? 9 : 1.6);
      // A mouth opens fast and shuts faster.
      uJaw.value += (life.gape - uJaw.value) * ease(dt, life.gape ? 13 : 34);
    });
    Object.assign(life, flight(), { bones, body, path: { x: 0, y: 0, z: 0 }, way: phase * TAU, haste: 1, pace: 1, row: 1, oar: 1, strain: 0, gape: 0, lean: 0, keen: false, tilt: 0, nod: 0, yaw: null, side: 1 });
    return life;
  }

  const go = (l, { x, y, z }) => {
    l.keen = true;
    set(l.want, x, y, z);
  };
  // One hard beat of the wings, then it banks and glides off, deeper into the picture.
  const glide = (l, s) => {
    l.row = s < 0.6 ? 1 + 3 * l.k : s < 2.8 ? 0.3 : 1;
    l.strain = s < 0.65 ? l.k : 0;
    l.haste = s < 2.4 ? 1 + 1.3 * l.k : 1;
    l.lean = s > 0.2 && s < 2.2 ? 0.55 * l.k * l.side : 0;
    if (s > 0.18 && s < 2.8) go(l, l.flee);
  };
  // Slow and heavy: a deep dip, and its breath goes up.
  const dip = (l, s, dt) => {
    l.haste = s < 2.6 ? 1 + 0.8 * l.k : 1;
    if (s < 2.6) go(l, l.flee);
    l.air -= dt;
    if (s < 0.25 || s > 1.5 || l.air > 0 || l.k < 0.25) return;
    l.air = 0.05;
    hole.set(-3.6, 0.75, 0).applyMatrix4(l.body.matrixWorld);
    blow(hole.x, hole.y, hole.z, 1, 0.5, 1.7);
  };
  // It turns to the click, darts past it and bites, or it is off if the click came from behind.
  const strike = (l, s) => {
    l.haste = s < 1.1 ? 1 + (l.bites ? 1.4 : 2.4) * l.k : 1;
    l.row = s < 1.3 ? 1 + 2.2 * l.k : 1;
    if (!l.bites) {
      if (s < 1.5) go(l, l.flee);
      return;
    }
    l.gape = s > 0.06 && s < 0.6 ? 0.62 * (0.5 + 0.5 * l.k) : 0;
    if (s > 0.8) return;
    const { path, prey, want } = l;
    l.keen = true;
    set(want, prey.x - path.x, prey.y - path.y, prey.z - path.z);
    const far = Math.hypot(want.x, want.y, want.z);
    const most = 3.4 * (0.4 + 0.6 * l.k);
    if (far > most) set(want, (want.x * most) / far, (want.y * most) / far, (want.z * most) / far);
  };
  const hole = new THREE.Vector3();
  const jaws = { hinge: SHARK_HINGE, frame: [[[-2.6, 0, 0], [2.8, 0.1, 0], 0.45]], spring: [20, 8, 6.5], nimble: 7, answer: strike };
  const spots = {
    manta: swimmer(manta(), "manta", { wide: 7.5, deep: 5, z: -6.5, period: 34, size: 0.92, stroke: 1.5, roll: 0.72, x: 0.12, frame: [[[-1.3, 0, 0], [2.4, 0, 0], 0.6], [[0.4, 0, -2.4], [0.4, 0, 2.4], 0.5]], spring: [4.5, 3.4, 3.6], nimble: 2.6, answer: glide }),
    whale: swimmer(whale(), "whale", { wide: 9, deep: 7, z: -13, period: 96, size: 1.25, stroke: 0.9, phase: 0.1, x: 0.1, frame: [[[-4.9, -0.2, 0], [5.4, 0.1, 0], 1.1]], spring: [1.5, 1.9, 1.5], nimble: 1.3, answer: dip }),
    sharks: [
      swimmer(shark(), "shark", { wide: 6.4, deep: 5, z: -6, period: 31, size: 0.98, stroke: 2.5, phase: 0.05, x: 0.22, ...jaws }),
      swimmer(shark(), "shark", { wide: 7.4, deep: 4, z: -13, period: 43, size: 0.9, stroke: 2.2, phase: 0.55, x: 0.05, turn: -1, ...jaws }),
    ],
  };
  spots.whale.air = 0;
  for (const s of spots.sharks) Object.assign(s, { prey: new THREE.Vector3(), bites: false });

  // ---- the shoals
  const SHOAL = 64;
  const shoalShape = fish();
  shoalShape.setAttribute("aPhase", new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHOAL }, random), 1));
  const dummy = new THREE.Object3D();
  const shoals = [0, 1].map((which) => {
    const mesh = new THREE.InstancedMesh(shoalShape, solid(uniforms, { bend: "fish" }), SHOAL);
    mesh.frustumCulled = false;
    const own = Array.from({ length: SHOAL }, () => ({ a: random() * TAU, r: 0.75 + random() * 0.85, h: (random() - 0.5) * 2, v: 0.8 + random() * 0.4, s: 0.42 + random() * 0.24 }));
    for (const f of own) Object.assign(f, flight(), { yaw: null, d: 0, place: new THREE.Vector3() });
    const life = add(mesh, 6, (t, dt) => {
      const cx = life.x * half + Math.sin(t * 0.13 + which * 2) * half * 0.24;
      const cz = (which ? -8 : -3.5) + Math.cos(t * 0.11) * 1.5;
      for (let i = 0; i < SHOAL; i++) {
        const f = own[i];
        const a = f.a + t * 0.42 * f.v;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const r = f.r * (1.55 + 0.35 * Math.sin(t * 0.3 + f.h * 2));
        // Every fish has its own way out, and its own moment to take it. The shoal closes behind.
        f.at += dt;
        const away = f.at >= 0 && f.at < 0.75;
        if (away) set(f.want, f.flee.x, f.flee.y, f.flee.z);
        else if (f.at >= 0) set(f.want, 0, 0, 0);
        steer(f, dt, away ? 30 : 1.7, away ? 8.5 : 2.3, 6);
        dummy.position.set(cx + c * r * 1.35 + f.off.x, life.y + f.h * 0.95 + 0.4 * Math.sin(a * 2 + t * 0.2) + f.off.y, cz + s * r + f.off.z);
        const swim = 0.42 * f.v * r;
        const to = Math.atan2(c * swim + f.vel.z, s * 1.35 * swim - f.vel.x);
        f.yaw = f.yaw === null || calm ? to : turned(f.yaw, to, ease(dt, 11), 12 * dt);
        dummy.rotation.set(0, f.yaw, 0.2 * Math.cos(a * 2 + t * 0.2) - clamp(f.vel.y * 0.16, -0.7, 0.7));
        dummy.scale.setScalar(f.s * life.size);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
    return Object.assign(life, { x: 0.45, size: 1, own, mesh });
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
  const drift = Array.from({ length: BELLS }, (_, i) => ({ lit: 1, x: (i % 2 ? 1 : -1) * (0.52 + random() * 0.42), z: -1.5 - random() * 9, y: (i + 0.5) / BELLS, s: 0.5 + random() * 0.55, v: 0.12 + random() * 0.1, p: random() }));
  for (const j of drift) Object.assign(j, flight(), { at3: new THREE.Vector3(), size: j.s, beat: j.p * 40, rush: 1, shut: 0, shock: 0, glowAt: Infinity, glow: 0 });
  const bloom = new THREE.Group();
  bloom.add(...bells);
  spots.jellies = add(bloom, 2, (t, dt) => {
    const span = spots.jellies.long;
    for (let i = 0; i < BELLS; i++) {
      const j = drift[i];
      j.at += dt;
      j.glowAt += dt;
      const pumping = j.at >= 0 && j.at < 1.7;
      if (pumping) set(j.want, j.flee.x, j.flee.y, j.flee.z);
      else if (j.at >= 0) set(j.want, 0, 0, 0);
      j.rush += ((pumping ? 1 + 3.2 * j.k : 1) - j.rush) * ease(dt, 4);
      j.beat += dt * 1.5 * j.rush;
      const snap = j.at >= 0 && j.at < 0.24 ? j.k : 0;
      j.shut += (snap - j.shut) * ease(dt, snap ? 24 : 4);
      const pulse = (0.5 + 0.5 * Math.sin(j.beat)) ** 2;
      // Every beat of the bell is a push. On the way back it only drifts.
      steer(j, dt, pumping ? 3 + 13 * Math.max(pulse, j.shut) : 0.5, pumping ? 3.4 : 1.5, 3.4);
      const shining = j.glowAt >= 0 && j.glowAt < 0.42 ? j.glow : 0;
      j.shock += (shining - j.shock) * ease(dt, shining > j.shock ? 30 : 5);
      const up = (((j.y + (t * j.v) / span) % 1) + 1) % 1;
      const seen01 = smooth(0, 0.07, up) * smooth(1, 0.93, up);
      j.size = j.s * (half < 5 ? 0.62 : 1);
      dummy.position.set(j.x * half + 0.5 * Math.sin(t * 0.21 + i) + j.off.x, spots.jellies.y + (up - 0.5) * span + j.off.y, j.z + j.off.z);
      dummy.rotation.set(0.16 * Math.sin(t * 0.3 + i) + clamp(j.vel.z * 0.14, -0.5, 0.5), i, 0.2 * Math.sin(t * 0.24 + i * 2) - clamp(j.vel.x * 0.16, -0.5, 0.5));
      dummy.scale.setScalar(j.size);
      dummy.updateMatrix();
      j.at3.copy(dummy.position);
      for (const m of bells) m.setMatrixAt(i, dummy.matrix);
      // They turn their light down while they pass behind words.
      j.lit += ((behindWords(dummy.position, j.size) ? 0.13 : 1) - j.lit) * ease(dt, pumping ? 9 : 3);
      j.shown = seen01 * j.lit;
      bellLife.setXYZW(i, j.p, pulse + j.shut * 0.9, j.shown, j.shock);
    }
    for (const m of bells) m.instanceMatrix.needsUpdate = true;
    bellLife.needsUpdate = true;
    spark(dt);
  });
  spots.jellies.long = 20;

  // The one that was hit gives a shock: sparks over its tentacles, and out into the water.
  const ARCS = 14;
  const arcs = lightning(ARCS);
  const bolts = Array.from({ length: ARCS }, () => ({ j: null, left: 0, turn: 0, out: false, dim: 1, from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 } }));
  let nextArc = 0;
  bloom.add(arcs);
  arcs.visible = false;
  function shock(j) {
    for (let k = 0; k < 7; k++) {
      const b = bolts[nextArc++ % ARCS];
      b.j = j;
      b.left = 0.42 + dice() * 0.18;
      b.turn = 0;
      b.out = k > 3;
    }
  }
  function spark(dt) {
    const { uFrom, uTo, uOn, uTime } = arcs.material.uniforms;
    uTime.value = now;
    arcs.visible = false;
    for (let k = 0; k < ARCS; k++) {
      const b = bolts[k];
      b.left -= dt;
      const { j } = b;
      uOn.value[k] = j && b.left > 0 && j.at >= 0 ? Math.min(1, b.left * 7) * j.shown * b.dim : 0;
      if (!uOn.value[k]) continue;
      arcs.visible = true;
      b.turn -= dt;
      if (b.turn < 0) {
        // It jumps to another place several times before it dies.
        b.turn = 0.07 + dice() * 0.07;
        const a = dice() * TAU;
        const a2 = dice() * TAU;
        const low = 0.3 + dice() * 1.1;
        set(b.from, 0.8 * Math.cos(a), -0.05 - (b.out ? low : 0), 0.8 * Math.sin(a));
        if (b.out) set(b.to, 1.9 * Math.cos(a) + 0.5 * Math.cos(a2), -low - 0.9 * dice(), 1.6 * Math.sin(a) + 0.4);
        else set(b.to, 0.5 * Math.cos(a2), -1.5 - 1.2 * dice(), 0.5 * Math.sin(a2));
        near.set(j.at3.x + b.to.x * j.size, j.at3.y + b.to.y * j.size, j.at3.z + b.to.z * j.size);
        b.dim = behindWords(near, 0.15) ? 0.15 : 1;
      }
      uFrom.value[k].set(j.at3.x + b.from.x * j.size, j.at3.y + b.from.y * j.size, j.at3.z + b.from.z * j.size);
      uTo.value[k].set(j.at3.x + b.to.x * j.size, j.at3.y + b.to.y * j.size, j.at3.z + b.to.z * j.size);
    }
  }

  /** Whether something of this size is on the screen where there are words. */
  function behindWords(p, size) {
    const far = (NEAR / (NEAR - p.z)) * unit;
    const x = width / 2 + p.x * far;
    const y = scroll + height / 2 - (p.y - camera.position.y) * far;
    const w2 = size * far * 1.1;
    const h2 = size * far * 3;
    for (let k = 0; k < words.length; k++) {
      const box = words[k];
      if (x + w2 > box[0] && x - w2 < box[2] && y + h2 > box[1] && y - w2 < box[3]) return true;
    }
    return false;
  }

  // ---- the anglerfish, which brings its own lamp
  const hunter = new THREE.Mesh(angler(), solid(uniforms, { bend: "angler", hinge: ANGLER_HINGE }));
  hunter.frustumCulled = false;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), new THREE.MeshBasicMaterial({ color: 0xd8fbff }));
  bulb.position.set(...LURE);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), new THREE.ShaderMaterial({
    uniforms: { uOn: uniforms.uLureOn }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float uOn; varying vec2 vAt; void main() { float r = length(vAt); gl_FragColor = vec4(vec3(0.16, 0.62, 0.8) * uOn * (0.5 * pow(max(0.0, 1.0 - r), 2.6) + 0.9 * pow(max(0.0, 1.0 - r * 3.2), 2.0)), 1.0); }",
  }));
  const lair = new THREE.Group();
  lair.add(hunter, bulb, halo);
  // A click near it is prey: the lamp flares, it lunges and bites, and backs off into the dark.
  const lurking = add(lair, 6, (t, dt) => {
    const l = lurking;
    l.at += dt;
    const s = l.at;
    const hunting = s >= 0 && s < 0.62;
    const hiding = s >= 0.62 && s < 2.7;
    if (hunting) {
      const way = s < 0.15 ? -0.12 : 1; // it gathers itself first
      set(l.want, l.flee.x * way, l.flee.y * way, l.flee.z * way);
    } else if (hiding) set(l.want, 0.5, -0.3, -4.4 * l.k);
    else if (s >= 0) set(l.want, 0, 0, 0);
    steer(l, dt, hunting ? 62 : hiding ? 5 : 1.1, hunting ? 7 : hiding ? 3 : 2, 8.5);
    l.rush += ((hunting ? 4.5 : hiding ? 2 : 1) - l.rush) * ease(dt, 6);
    hunter.material.uniforms.uStroke.value += dt * 2 * l.rush;
    const { uJaw } = hunter.material.uniforms;
    const gape = s > 0.04 && s < 0.46 ? 0.68 * (0.5 + 0.5 * l.k) : 0;
    uJaw.value += (gape - uJaw.value) * ease(dt, gape ? 15 : 36);
    const rest = 0.42 + 0.14 * Math.sin(t * 0.29);
    const to = hunting ? Math.atan2(l.flee.z, -l.flee.x) : hiding ? rest - 0.8 * l.k : rest;
    l.yaw = l.yaw === null || calm ? to : turned(l.yaw, to, ease(dt, hunting ? 9 : 2), (hunting ? 5.5 : 1.6) * dt);
    lair.position.set(l.x * half + 0.35 * Math.sin(t * 0.37) + l.off.x, l.y + 0.28 * Math.sin(t * 0.6) + l.off.y, -2.2 + l.off.z);
    lair.rotation.set(0, l.yaw, 0.05 * Math.sin(t * 0.5));
    lair.scale.setScalar(l.size);
    // Its glow is a flat sheet, so it has to keep facing us.
    halo.rotation.y = -l.yaw;
    halo.position.set(LURE[0] - 0.3 * Math.sin(l.yaw), LURE[1], 0.3 * Math.cos(l.yaw));
    // The lamp flickers the way a failing one does. It flares for the prey, and is out in hiding.
    const glow = s >= 0 && s < 0.5 ? 1 + 1.1 * l.k : hiding ? 1 - 0.92 * l.k : 1;
    l.lamp += (glow - l.lamp) * ease(dt, glow > 1 ? 18 : hiding ? 5 : 1.2);
    uniforms.uLureOn.value = (0.86 + 0.14 * Math.sin(t * 2.3) * Math.sin(t * 5.1)) * l.lamp;
    bulb.material.color.setRGB(0.68, 0.96, 1).multiplyScalar(Math.min(1, 0.2 + 0.8 * l.lamp));
    bulb.getWorldPosition(uniforms.uLure.value);
    uniforms.uLureInk.value.setRGB(0.42, 0.95, 1.0);
  });
  spots.angler = Object.assign(lurking, flight(), { x: 0.55, size: 1, rush: 1, lamp: 1, yaw: null });

  // ---- the floor
  // On a phone the footer is tall, so the sand has to reach almost to the eye.
  const [ACROSS, BACK, LONG] = [96, 55, 46.4];
  const hill = (i, j) => {
    const [x, z] = [(i / ACROSS) * 64 - 32, (j / BACK) * LONG - 28];
    // It is flatter where things stand, so that no dune hides their feet.
    return [x, 0.55 * (1 - 0.62 * Math.exp(-(((z + 5.4) / 3.2) ** 2))) * lumps(x * 0.42, z * 0.42, 1) + 0.12 * lumps(x * 2.2, z * 2.2, 4) + 1.7 * smooth(-14, -27, z) + 0.9 * Math.exp(-((x - 9) ** 2 + (z + 8) ** 2) / 7), z];
  };
  /** How high the sand is at a place, on the same triangles that are drawn. */
  const ground = (x, z) => {
    const [a, b] = [((x + 32) / 64) * ACROSS, ((z + 28) / LONG) * BACK];
    const [i, j] = [Math.floor(a), Math.floor(b)];
    const [u, v] = [a - i, b - j];
    const [p, q] = [hill(i + 1, j)[1], hill(i, j + 1)[1]];
    return u + v < 1 ? hill(i, j)[1] * (1 - u - v) + p * u + q * v : hill(i + 1, j + 1)[1] * (u + v - 1) + q * (1 - u) + p * (1 - v);
  };
  const floor = new THREE.Mesh(sheet(ACROSS, BACK, (u, v) => hill(u * ACROSS, v * BACK), (u, v) => [0x46606c, 0x3c5563, 0x52707a][Math.floor(Math.abs(Math.sin(u * 73 + v * 131)) * 2.99)]), solid(uniforms, { facets: true }));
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
  const abyss = createAbyss({ add, uniforms, solid, common: COMMON, ground, blow });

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
  const AIR = 140;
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
  function blow(x, y, z, count, spread, fast = 1) {
    for (let k = 0; k < count; k++) {
      const b = air[nextAir++ % AIR];
      b.x = x + (random() - 0.5) * spread;
      b.y = y + (random() - 0.5) * spread;
      b.z = z;
      b.v = (1.1 + random() * 1.3) * fast;
      b.left = 5 + random() * 2;
      b.size = 0.05 + random() ** 2 * 0.16;
      b.lit = 0;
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
  let sized = ""; // what the canvas was last made for
  const wayTo = (x, y, into) => into.set((x * 2 - 1) * half, (0.5 - y) * VIEW, -NEAR).normalize();

  // ---- a click. Each animal has its own answer to it, and only those near it answer at all.
  let tapped = 0; // how deep the last click was
  const [spot, head, tail] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  /** From the plane of the text to the depth `z`, straight away from the eye. */
  const under = (wx, wy, z, into) => into.set((wx * (NEAR - z)) / NEAR, camera.position.y + (wy * (NEAR - z)) / NEAR, z);
  /** The other way: where something is on that plane, and in `z` how large it looks there. */
  function flat(p) {
    const k = NEAR / (NEAR - p.z);
    p.set(p.x * k, (p.y - camera.position.y) * k, k);
  }
  /** How far a click is from a body, on the plane of the text. */
  function gap(wx, wy, node, bones) {
    let least = Infinity;
    for (const [from, to, thick] of bones) {
      flat(head.set(...from).applyMatrix4(node.matrixWorld));
      flat(tail.set(...to).applyMatrix4(node.matrixWorld));
      least = Math.min(least, apart(wx, wy, head.x, head.y, tail.x, tail.y) - thick * node.scale.x * head.z);
    }
    return Math.max(0, least);
  }
  /** Sets where an animal at `p` flees to: further away from the click, but never very far. */
  function flee(f, p, wx, wy, far, dx, dy, dz, most) {
    under(wx, wy, p.z, spot);
    const [ax, ay] = [p.x - spot.x, p.y - spot.y];
    const long = Math.hypot(ax, ay);
    // A click right on the middle has no side, so the animal takes its own.
    const [ux, uy] = long > 0.3 ? [ax / long, ay / long] : [dx < 0 ? -0.8 : 0.8, 0.5];
    const narrow = Math.min(1, 0.3 + half / 12);
    let [x, y, z] = [(ux * far + dx) * narrow, uy * far + dy, dz];
    // Not behind the words, if there is a way past them.
    if (behindWords(head.set(p.x + x, p.y + y, p.z + z), 0.5)) x = -x * 0.6;
    [x, y, z] = [x + f.off.x * 0.6, y + f.off.y * 0.6, z + f.off.z * 0.6];
    const cap = Math.min(1, most / Math.hypot(x, y, z));
    set(f.flee, x * cap, y * cap, z * cap);
  }
  const stray = (spread) => (dice() - 0.5) * spread;

  /** Everything that can answer: how far it is from the click, and what it does then. */
  function hearers(wx, wy, reach) {
    const all = [];
    const hears = (life, node, bones, act) => life.node.visible && all.push({ d: gap(wx, wy, node, bones), act });
    const { manta: ray, whale: big, sharks, angler: lurker } = spots;
    hears(ray, ray.body, ray.bones, (k, d) => {
      under(wx, wy, ray.node.position.z, spot);
      if (!(ray.at < 0.4)) ray.side = ray.node.position.x < spot.x ? 1 : -1;
      flee(ray, ray.node.position, wx, wy, 1.7 * k, 0, 0.3 * k, -4.6 * k, 5.4);
      startle(ray, k, d * 0.09, 0.4);
    });
    hears(big, big.body, big.bones, (k, d) => {
      set(big.flee, 0, -2.7 * k, -1.3 * k);
      startle(big, k, 0.08 + d * 0.12, 1.6);
    });
    // Only the nearer of the two sharks: the other one keeps its way.
    const [first, second] = sharks.map((s) => (s.node.visible ? gap(wx, wy, s.body, s.bones) : Infinity));
    const s = sharks[second < first ? 1 : 0];
    hears(s, s.body, s.bones, (k, d, little) => {
      const { position } = s.node;
      const [fx, fz] = [-Math.cos(s.yaw), Math.sin(s.yaw)]; // where its nose points
      under(wx, wy, position.z + 1.2, spot).sub(position);
      if (!(s.at < 0.5)) s.bites = !little && spot.x * fx + spot.z * fz > -0.6;
      // Its aim is past the click, so that it rushes by with its mouth and does not stop there.
      spot.x += fx * 1.4;
      spot.z += fz * 1.4;
      s.prey.copy(spot.setLength(Math.max(2.6, spot.length() + 0.8))).add(position);
      flee(s, position, wx, wy, 1.1 * k, 0, 0, -1.7 * k, 2.6);
      startle(s, k, d * 0.06, 0.5);
    });
    hears(lurker, hunter, [[[-1.3, 0, 0], [2.1, 0, 0], 0.85], [LURE, LURE, 0.5]], (k, d, little) => {
      if (little) return void (lurker.at > 2.7 && Object.assign(lurker, { k, at: 0.62 })); // only shy
      // It comes for the click, and at the one who clicked.
      const { position } = lair;
      under(wx, wy, position.z + 2.6, spot);
      const rest = head.set(position.x - lurker.off.x, position.y - lurker.off.y, position.z - lurker.off.z);
      const lunge = tail.copy(spot).sub(rest).setZ(0).clampLength(0, 2.4);
      for (let n = 0; n < 4 && behindWords(spot.copy(rest).add(lunge), 1); n++) lunge.multiplyScalar(0.6);
      set(lurker.flee, lunge.x * k, lunge.y * k, 2.7 * k);
      startle(lurker, k, d * 0.05, 0.5);
    });
    for (const { life, bones, act } of abyss.folk) {
      hears(life, life.node, bones, (k, d) => act(k, d, (...way) => flee(life, life.node.position, wx, wy, ...way)));
    }
    if (bloom.visible) {
      for (const j of drift) {
        if (j.shown < 0.05) continue;
        flat(head.copy(j.at3));
        const size = j.size * head.z;
        const d = Math.max(0, apart(wx, wy, head.x, head.y + 0.3 * size, head.x, head.y - 1.9 * size) - 0.85 * size);
        all.push({ d, j, act: (k, late) => {
          flee(j, j.at3, wx, wy, 1.3 * k, stray(0.9) * k, 1.5 * k, (dice() < 0.72 ? -2.2 : 1.2) * k, 3.6);
          // Up and away, but not into the rock above it: there it slips off to the side.
          const roof = camera.position.y + ((spots.wreck.y - 6 - camera.position.y) * (NEAR - j.at3.z)) / (NEAR + 3.5) - j.size;
          if (j.at3.x > shelf.position.x - 9.5 && j.at3.y < roof && j.at3.y + j.flee.y > roof) {
            j.flee.y = roof - j.at3.y - 0.4;
            j.flee.x *= 1.5;
          }
          startle(j, k, late * 0.1, 0.5);
        } });
      }
    }
    for (const { node, mesh, own } of shoals) {
      if (!node.visible) continue;
      let d = Infinity;
      own.forEach((f, i) => {
        mesh.getMatrixAt(i, dummy.matrix);
        flat(head.copy(f.place.setFromMatrixPosition(dummy.matrix)));
        f.d = Math.max(0, Math.hypot(wx - head.x, wy - head.y) - 0.25);
        d = Math.min(d, f.d);
      });
      all.push({ d, act: (k, late, little) => {
        for (const f of own) {
          const felt = k * (1 - f.d / (little ? SHY + 1 : reach * 2.3));
          if (felt <= 0.03) continue;
          flee(f, f.place, wx, wy, (1.1 + dice() * 1.7) * felt, stray(2.2) * felt, stray(1.9) * felt, stray(5) * felt, 3.8);
          startle(f, felt, f.d * 0.07 + dice() * 0.1, 0.3);
        }
      } });
    }
    return all;
  }

  let ready = false;
  let running = false;
  let frame = 0;
  let last = 0;

  let shift = null; // from the top of the screen to that of the canvas
  let before = 0; // the scroll of the last picture
  /** Points the camera at the part of the view the canvas covers. At the end of the page that is not its middle. */
  function center() {
    const tall = height + 2 * over;
    // By the time this picture is seen a fast finger is a few frames further, so more of it lies ahead.
    const ahead = clamp((scroll - before) * 2.5, -0.9 * over, 0.9 * over);
    before = scroll;
    const to = Math.min(ahead - over, long - tall - scroll);
    move(scroll + to);
    if (to === shift) return;
    shift = to;
    camera.setViewOffset(width, height, 0, shift, width, tall);
    open.material.uniforms.uPart.value.set(tall / height, 1 - (2 * shift + tall) / height);
  }

  function draw(dt) {
    if (!ready || scroll < -height - over) return; // the dive has yet to come up from below the screen
    if (over) center();
    const down = clamp(scroll / Math.max(1, long - height));
    camera.position.set(0, -(scroll + height / 2) / unit, NEAR);
    uniforms.uTime.value = now;
    uniforms.uDown.value = down;
    snow.material.uniforms.uAt.value = open.material.uniforms.uAt.value = camera.position.y;
    uniforms.uLamp.value = smooth(0.42, 0.72, down) * (pointed ? 1 : 0.7);
    if (pointed) wayTo(...pointed, aim);
    else wayTo(0.5 + 0.34 * Math.sin(now * 0.31), 0.5 + 0.26 * Math.sin(now * 0.43 + 1), aim);
    uniforms.uLampDir.value.lerp(aim, calm ? 1 : ease(dt, 5)).normalize();
    // The light of a click stays where it was in the water, and its ring runs out.
    const tap = uniforms.uTap.value;
    if (tap.z > 0) {
      tap.y = (tapped - camera.position.y) / NEAR;
      tap.z = Math.max(0, tap.z - dt / 1.1);
      tap.w += dt * 0.12;
    }
    for (const l of lives) {
      const near = Math.abs(l.y - camera.position.y) < VIEW * 0.95 + over / unit + l.reach + (l.long ?? 0) / 2;
      l.node.visible = near;
      if (!near) continue;
      l.since ??= now; // an animal starts its round when you first see it
      l.show(now - l.since, dt);
    }
    sparks.visible = cave.visible;
    drawAir(dt);
    renderer.render(scene, camera);
  }

  /** With less motion a click only lights the water up for a moment. */
  function fade(time) {
    const { value: tap } = uniforms.uTap;
    tap.z = Math.max(0, tap.z - Math.max(0, time - last) / 900);
    last = time;
    draw(0);
    frame = tap.z ? requestAnimationFrame(fade) : 0;
  }

  function tick(time) {
    frame = running ? requestAnimationFrame(tick) : 0;
    // The canvas reaches only so far past the screen, so a fast finger gets more pictures.
    if (!isDue(time - last, { hurry: Math.abs(scroll - before) > 60 })) return;
    const dt = clamp((time - last) / 1000, 0, 0.05); // the first frame can be older than `last`
    last = time;
    now += dt;
    draw(dt);
  }

  let most = 1.5; // pixels to one of the layout, if the chip can take it
  function resize() {
    const sharp = sharpness(most);
    const size = `${width} ${height} ${sharp}`;
    if (size === sized) return;
    // This empties the canvas, so only when it must.
    renderer.setPixelRatio(sharp);
    renderer.setSize(width, height + 2 * over, false);
    for (const p of [snow, bubbles, sparks]) p.material.uniforms.uSize.value = (height * sharp) / VIEW / 1.6;
    sized = size;
  }
  const isDue = createPace(resize, { even: over > 0 }); // before the picture is drawn, so nobody sees an empty one

  return {
    /** All in pixels from the top of the dive. `spots` says where each animal belongs. */
    setLayout({ w, h, length, at, cave: [from, to], bells: [first, final], text, ground, beside, wide }) {
      [width, height, long, words] = [w, h, length, text];
      unit = height / VIEW;
      half = width / unit / 2;
      bottom = -length / unit;
      most = wide || over ? 1.5 : 1.75; // a longer canvas has enough to draw as it is
      resize();
      shift = null;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      open.material.uniforms.uWide.value = camera.aspect;
      uniforms.uSpan.value = height / Math.max(1, length - height);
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
      // On the last screen everything stands right above the footer's words. On a low one these are
      // too tall for that: the sand has to stay below the eye, so all moves to beside the button.
      const depth = (NEAR - spots.spring.z) / NEAR;
      const line = Math.min(ground / unit, VIEW * 0.36);
      const free = line < ground / unit ? (beside / width) * 2 - 1 : null;
      const narrow = free !== null && (1 - free) * half < 5;
      spots.floor.y = bottom + VIEW / 2 + (line - VIEW / 2) * depth;
      Object.assign(spots.spring, { y: spots.floor.y - 0.05, x: narrow ? AWAY : wide ? -0.52 : 1 });
      spring.scale.setScalar(wide ? 1 : 0.62);
      abyss.place({ half, level: spots.floor.y, wide, free, narrow });
      lead.position.set(half - (wide ? 0.42 : 0.13), spots.floor.y + 0.85, 0);
      draw(0); // now, or one empty picture would be seen
    },
    setScroll(px) {
      if (px === scroll) return;
      scroll = px;
      if (!running) draw(0);
    },
    /** Where the pointer is, as shares of the screen. Without arguments it has left. */
    point(x, y) {
      pointed = x === undefined ? null : [x, y];
      if (!running) draw(0);
    },
    /** A click: a ring of light and bubbles, and whoever is near answers in its own way. */
    touch(x, y) {
      if (!ready) return;
      const [wx, wy] = [(x * 2 - 1) * half, (0.5 - y) * VIEW];
      tapped = camera.position.y + wy;
      uniforms.uTap.value.set(wx / NEAR, wy / NEAR, behindWords(spot.set(wx, tapped, 0), 0.4) ? 0.5 : 1, calm ? 0 : 0.012);
      if (calm) {
        if (!frame) last = performance.now();
        frame ||= requestAnimationFrame(fade);
        return;
      }
      blow(wx, tapped, 0, 16, 0.7);
      const reach = Math.min(1.7, 0.9 + half * 0.1); // a finger's width more than the animal itself
      const all = hearers(wx, wy, reach).sort((a, b) => a.d - b.d);
      const hit = all.filter(({ d }) => d < reach);
      // In open water only the nearest ones shy away a little.
      if (!hit.length) for (const { d, act } of all.slice(0, 2)) if (d < SHY) act(0.26 * (1 - d / (SHY + 1)), d, true);
      for (const { d, act } of hit) act(1 - 0.75 * (d / reach), d);
      const { j } = hit.find((h) => h.j) ?? {};
      if (!j) return;
      shock(j);
      [j.glow, j.glowAt] = [1, 0];
      // The shock runs through the water, so its neighbours light up a little later.
      for (const other of drift) {
        const way = other.at3.distanceTo(j.at3);
        if (other !== j && way < 7) [other.glow, other.glowAt] = [0.62 * (1 - way / 9), -0.14 - way * 0.075];
      }
    },
    /** Opens the chest, or stirs what is in it. */
    openChest() {
      if (!ready) return;
      abyss.touch(calm);
      if (!running) draw(0);
    },
    /** Where the chest is on the screen, in pixels, for the button that lies over it. */
    get chest() {
      const { x, y, z, w: wide2, h } = abyss.box;
      const far = (NEAR / (NEAR - z)) * unit;
      return { x: width / 2 + (x - wide2 / 2) * far, y: height / 2 - y * far - (scroll + height / 2) * (far / unit) - h * far, w: wide2 * far, h: h * far };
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
        arcs.visible = true;
        renderer.render(scene, camera);
        await new Promise((next) => setTimeout(next));
      }
      renderer.setViewport(0, 0, width, height + 2 * over);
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
      frame = uniforms.uTap.value.z = 0;
    },
  };
}

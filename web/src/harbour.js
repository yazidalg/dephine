// The sea: a cut through the water with a ship in it. Depth is money. The sea bed sits at
// the limit the guard has on chain, the ship's draft is the value of the deposit, and both
// use one linear scale, so the keel touches ground exactly when the deposit reaches the
// limit. Nothing here talks to the network: app.js and film.js pass values in.
import * as THREE from "three";
import { WATER, submerge } from "./glsl.js";
import { buildLighthouses } from "./lights.js";
import { createPace, sharpness } from "./pace.js";
import { buildReef } from "./reef.js";
import { buildShip } from "./ship.js";
import { buildWash } from "./wash.js";

const FRONT = 1.95; // z of the cut; the ship is centred on z = 0
const LIMIT_DEPTH = 1.7; // world units between the surface and the reference limit
const YAW = 0.36; // the bow turns this far toward the viewer
const SAMPLES = 334; // points along the bed
const ROWS = 60; // rows of the bed, front to back, closer together near the cut
const BACK = 16; // how far back they go
const CLOSER = 1.5;
const X0 = -16;
const X1 = 22;
const HOME = 28; // how far the ship sails from the opening to the three lighthouses
const FAR = -24; // the end of the water, behind everything that is in it

const COLORS = { sand: 0xead9a4, shallow: 0x3b9ac6, deep: 0x003a61, ink: 0x003153, haze: 0xeef6fa, night: 0x3a6ea0 };

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (dt, speed) => 1 - Math.exp(-dt * speed);

/** Smooth random ground between 0 and 1. It never repeats, so no two hills look alike. */
function rough(x, z) {
  const spot = (i, j) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [f, g] = [x - i, z - j].map((t) => t * t * t * (t * (t * 6 - 15) + 10));
  const row = (dj) => spot(i, j + dj) + (spot(i + 1, j + dj) - spot(i, j + dj)) * f;
  return row(0) + (row(1) - row(0)) * g;
}
/** Hills behind the cut: broad ones, smaller ones across them, and some unevenness. */
const hills = (x, z) =>
  1.3 * (rough(0.27 * x + 0.1 * z + 4.3, 0.36 * z - 0.09 * x + 7.7) - 0.5) +
  0.62 * (rough(0.62 * x - 0.4 * z + 1.9, 0.7 * z + 0.36 * x + 2.2) - 0.5) +
  0.2 * (rough(1.7 * x + 0.8 * z, 1.9 * z - 0.7 * x + 5.1) - 0.5);

/** `every` says how many frames of the screen one picture is for, at the moment. */
export function createHarbour(canvas, { reducedMotion = false, every = () => 1, onTick = () => {}, onFrame = () => {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0xffffff, 0);
  renderer.debug.checkShaderErrors = false; // the page would stand still while the graphics chip looks for them
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The shadow is that of a ship which hardly moves. A phone draws it anew on every fourth frame only,
  // and leaves out the small ones of the corals.
  const phone = matchMedia("(pointer: coarse)").matches;
  const shadowEvery = phone && !reducedMotion ? 4 : 1;
  const rows = phone ? 40 : ROWS; // its screen is too small to show more of the bed
  renderer.shadowMap.autoUpdate = false;
  let frames = 0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.5, 120);
  const uniforms = {
    uTime: { value: 0 },
    uFront: { value: FRONT },
    uShallow: { value: new THREE.Color(COLORS.shallow) },
    uDeep: { value: new THREE.Color(COLORS.deep) },
    uDusk: { value: 0 },
    uSonar: { value: 0 },
    uDrift: { value: 0 },
    uMurk: { value: 0 },
    uWay: { value: new THREE.Vector3(-Math.cos(YAW), -Math.sin(YAW), 0) },
  };

  // Light: a high sun, so the ship's shadow lies on the bed under its keel.
  const sun = new THREE.DirectionalLight(0xfff3dc, 3.0);
  sun.position.set(-3.4, 8.4, 7.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 11, top: 5, bottom: -5, near: 1, far: 24 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 5;
  const ambient = new THREE.HemisphereLight(0xeaf6fb, 0xc4ae7c, 1.9);
  // Light from the three towers on the cargo.
  const lamplight = new THREE.SpotLight(0xffe2b0, 0, 0, 0.5, 0.9, 0);
  lamplight.position.set(-3.5, 7.5, 7);
  lamplight.target.position.set(0, 1.6, 0);
  scene.add(sun, sun.target, ambient, lamplight, lamplight.target);

  // ---- sea bed -------------------------------------------------------------
  const bedUniforms = {
    ...uniforms,
    uKnownFrom: { value: X0 }, // the bed has been measured from here
    uKnownTo: { value: X0 }, // to here; the sounding moves this to the right
    uUnitsPer10k: { value: LIMIT_DEPTH / 8 },
    uInk: { value: new THREE.Color(COLORS.ink) },
    uSand: { value: new THREE.Color(COLORS.sand) },
  };
  const bedY = new Float32Array(SAMPLES).fill(-LIMIT_DEPTH);
  const bedTarget = new Float32Array(SAMPLES).fill(-LIMIT_DEPTH);
  const xs = Float32Array.from({ length: SAMPLES }, (_, i) => X0 + ((X1 - X0) * i) / (SAMPLES - 1));
  const zs = Float32Array.from({ length: rows }, (_, j) => FRONT - BACK * (j / (rows - 1)) ** CLOSER);
  // Dunes behind the cut. They fade to nothing at the cut itself, where the bed is data,
  // and under the ship, where the keel has to be able to touch it.
  const dunes = new Float32Array(SAMPLES * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < SAMPLES; i++) {
      const [x, z] = [xs[i], zs[j]];
      const back = clamp((FRONT - z) / 3.2) ** 1.5;
      const berth = clamp(Math.hypot(x / 4.4, z / 1.7) - 0.8);
      dunes[j * SAMPLES + i] =
        back * berth * (hills(x, z) - 0.04 * Math.max(0, FRONT - z - 4));
    }
  }
  // Only the cut is data. Behind it the same profile is smoothed into open ground.
  const open = Float32Array.from(zs, (z) => clamp((FRONT - z) / 1.4));
  const smoothed = new Float32Array(SAMPLES);
  /** The height at a point of the grid. A bed near the surface has no room for dunes: they shrink with the depth. */
  function heightAt(i, j) {
    const y = bedY[i] + (smoothed[i] - bedY[i]) * open[j];
    return Math.min(y + dunes[j * SAMPLES + i] * clamp(-y / LIMIT_DEPTH, 0.06, 1), -0.002);
  }
  // The graphics chip does the same sum for all 20,000 points, from what does not change and the two
  // profiles: they fit into a tiny texture, and that is all it has to be sent while the bed moves.
  const profiles = new Float32Array(SAMPLES * 2);
  const profileMap = new THREE.DataTexture(profiles, SAMPLES, 1, THREE.RGFormat, THREE.FloatType);
  const bedGeometry = new THREE.BufferGeometry();
  const bedIndex = [];
  {
    const [pos, up, own, around, opens, gaps] = [3, 3, 1, 4, 3, 2].map((size) => new Float32Array(SAMPLES * rows * size));
    for (let j = 0; j < rows; j++) {
      const [near, far] = [Math.max(0, j - 1), Math.min(rows - 1, j + 1)];
      for (let i = 0; i < SAMPLES; i++) {
        const [left, right] = [Math.max(0, i - 1), Math.min(SAMPLES - 1, i + 1)];
        const k = j * SAMPLES + i;
        pos.set([xs[i], 0, zs[j]], 3 * k);
        up.set([0, 1, 0], 3 * k);
        own[k] = dunes[k];
        around.set([dunes[j * SAMPLES + left], dunes[j * SAMPLES + right], dunes[near * SAMPLES + i], dunes[far * SAMPLES + i]], 4 * k);
        opens.set([open[j], open[near], open[far]], 3 * k);
        gaps.set([xs[right] - xs[left], zs[far] - zs[near]], 2 * k);
      }
    }
    const parts = { position: [pos, 3], normal: [up, 3], aDune: [own, 1], aAround: [around, 4], aOpen: [opens, 3], aGap: [gaps, 2] };
    for (const [name, [data, size]] of Object.entries(parts)) bedGeometry.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < SAMPLES - 1; i++) {
      const a = j * SAMPLES + i;
      bedIndex.push(a, a + 1, a + SAMPLES, a + 1, a + SAMPLES + 1, a + SAMPLES);
    }
  }
  bedGeometry.setIndex(bedIndex);
  const known = /* glsl */ `
    uniform float uKnownFrom; uniform float uKnownTo; uniform float uUnitsPer10k; uniform vec3 uInk;
    // Past the edges of what has been measured the bed is lost in dark water: 0 in sight, 1 gone.
    float unseen(vec3 p, vec2 plane, float below) {
      float past = max(p.x - uKnownTo - smoothstep(0.2, 1.3, below) * 6.0, uKnownFrom - p.x);
      if (past < -0.8) return 0.0;
      float torn = 0.6 * noise(plane * 1.3) + 0.4 * noise(plane * 3.7);
      return smoothstep(0.0, 1.5, past + 1.1 * (torn - 0.35));
    }
    // The water that would be there without the bed: what the far plane shows at the same pixel.
    vec3 openWater(vec3 p) {
      vec3 d = p - cameraPosition;
      return throughWater(vec3(0.0), cameraPosition + d * ((${FAR.toFixed(1)} - cameraPosition.z) / d.z), vec3(0.0));
    }`;
  const bed = new THREE.Mesh(
    bedGeometry,
    submerge(new THREE.MeshStandardMaterial({ color: COLORS.sand, roughness: 0.95 }), { ...bedUniforms, uProfiles: { value: profileMap } }, {
      vertexHead: `
        uniform sampler2D uProfiles; attribute float aDune; attribute vec4 aAround; attribute vec3 aOpen; attribute vec2 aGap;
        float heightAt(int i, float open, float dune) {
          vec2 both = texelFetch(uProfiles, ivec2(clamp(i, 0, ${SAMPLES - 1}), 0), 0).rg;
          float y = mix(both.r, both.g, open);
          return min(y + dune * clamp(-y / ${LIMIT_DEPTH.toFixed(3)}, 0.06, 1.0), -0.002);
        }`,
      // The slope both ways gives the normal.
      vertexBody: `
        int column = gl_VertexID % ${SAMPLES};
        transformed.y = heightAt(column, aOpen.x, aDune);
        float slopeX = (heightAt(column - 1, aOpen.x, aAround.x) - heightAt(column + 1, aOpen.x, aAround.y)) / aGap.x;
        float slopeZ = (heightAt(column, aOpen.y, aAround.z) - heightAt(column, aOpen.z, aAround.w)) / aGap.y;
        transformedNormal = normalMatrix * normalize(vec3(slopeX, 1.0, slopeZ));
        vNormal = normalize(transformedNormal);`,
      fragmentHead: `${known} uniform vec3 uSand;`,
      fragmentBody: `
        float lost = unseen(vWorld, vWorld.xz, 0.0);
        if (lost > 0.995) discard;
        // Depth contours every 10,000 dollars, as on a chart.
        float c = -vWorld.y / uUnitsPer10k;
        float line = 1.0 - smoothstep(0.6, 1.5, abs(fract(c - 0.5) - 0.5) / fwidth(c));
        diffuseColor.rgb = mix(diffuseColor.rgb, uInk, 0.42 * line);
        // Where the sound meets the bed, the bed answers.
        float echo = pow(1.0 - abs(fract(length(vWorld.xz) * 0.45 - uTime * 0.55) - 0.5) * 2.0, 6.0);
        diffuseColor.rgb += vec3(0.7, 1.4, 1.8) * uSonar * (echo * exp(-length(vWorld.xz) * 0.16) * 1.6 + line * 0.6);`,
      // By day the bed runs into the flat sand of the cut without an edge, and that into the page.
      fragmentTail: `gl_FragColor.rgb = mix(gl_FragColor.rgb, uSand, (1.0 - uDusk) * smoothstep(1.1, 0.0, uFront - vWorld.z));
        if (lost > 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, openWater(vWorld), lost);`,
    }),
  );
  bed.receiveShadow = true;
  bed.frustumCulled = false;
  scene.add(bed);

  // The sand in the cut itself. Flat colour, so the page can continue it below the hero.
  const cutGeometry = new THREE.BufferGeometry();
  const cutPos = new Float32Array(SAMPLES * 2 * 3);
  const cutTop = new Float32Array(SAMPLES * 2);
  const cutIndex = [];
  for (let i = 0; i < SAMPLES - 1; i++) cutIndex.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  for (let i = 0; i < SAMPLES; i++) cutPos.set([xs[i], 0, FRONT, xs[i], -7, FRONT], 6 * i);
  cutGeometry.setAttribute("position", new THREE.BufferAttribute(cutPos, 3));
  cutGeometry.setAttribute("top", new THREE.BufferAttribute(cutTop, 1));
  cutGeometry.setIndex(cutIndex);
  const cut = new THREE.Mesh(
    cutGeometry,
    new THREE.ShaderMaterial({
      uniforms: bedUniforms,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute float top; varying float vTop; varying vec3 vWorld;
        void main() { vTop = top; vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }`,
      fragmentShader: `
        ${WATER} ${known}
        uniform vec3 uSand; varying float vTop; varying vec3 vWorld;
        void main() {
          float below = vTop - vWorld.y;
          float lost = unseen(vWorld, vWorld.xy, below);
          if (lost > 0.995) discard;
          vec3 col = uSand;
          // Stippled sand, the way a chart engraver draws it: dense at the surface.
          vec2 cell = vWorld.xy * 15.0, id = floor(cell);
          vec2 at = fract(cell) - 0.5 - (vec2(hash(id), hash(id + 7.3)) - 0.5) * 0.7;
          float keep = step(hash(id + 3.1), 0.62 * exp(-below * 2.4)) * mix(smoothstep(0.02, 0.3, below), 1.0, uDusk);
          float dot_ = 1.0 - smoothstep(0.075, 0.075 + fwidth(cell.x) * 1.2, length(at));
          col = mix(col, uInk, 0.55 * keep * dot_);
          col *= mix(vec3(1.0), vec3(0.025, 0.044, 0.185), uDusk);
          // At night the measured depth is a line of light. By day the sand needs no outline.
          col = mix(col, vec3(0.42, 0.60, 0.92), uDusk * (1.0 - smoothstep(0.012, 0.012 + fwidth(below) * 1.2, below)));
          if (lost > 0.0) col = mix(col, openWater(vWorld), lost);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  cut.frustumCulled = false;
  scene.add(cut);

  function layBed() {
    for (let i = 0; i < SAMPLES; i++) {
      let sum = 0;
      for (let d = -9; d <= 9; d++) sum += bedY[clamp(i + d, 0, SAMPLES - 1)];
      smoothed[i] = sum / 19;
      profiles[2 * i] = bedY[i];
      profiles[2 * i + 1] = smoothed[i];
      cutPos[6 * i + 1] = cutTop[2 * i] = cutTop[2 * i + 1] = bedY[i];
    }
    profileMap.needsUpdate = true;
    cutGeometry.attributes.position.needsUpdate = true;
    cutGeometry.attributes.top.needsUpdate = true;
  }

  // ---- water ---------------------------------------------------------------
  const far = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 30),
    new THREE.ShaderMaterial({
      uniforms,
      depthWrite: false,
      vertexShader: `varying vec3 vWorld; void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }`,
      fragmentShader: `${WATER} varying vec3 vWorld;
        void main() { gl_FragColor = vec4(throughWater(vec3(0.0), vWorld, vec3(0.0)), 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  far.position.set(0, -15.12, FAR);
  far.renderOrder = -2;
  scene.add(far);

  const surfaceGeometry = new THREE.PlaneGeometry(1, 1, ...(phone ? [150, 70] : [260, 120]));
  {
    const p = surfaceGeometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = 0.5 - p.getY(i); // 0 at the cut, 1 at the horizon
      const z = FRONT - 70 * t ** 2.6;
      p.setXYZ(i, p.getX(i) * (32 + (FRONT - z) * 3.8), 0, z); // wide enough for a camera that turns
    }
  }
  const surface = new THREE.Mesh(
    surfaceGeometry,
    new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uSun: { value: sun.position.clone().normalize() },
        uShip: { value: new THREE.Vector2(-Math.cos(YAW), -Math.sin(YAW)) }, // the way it is heading
        uWake: { value: 0 },
        uTrail: { value: 0 }, // the white water behind the ship, which stays for a while
        uShipLight: { value: 0 },
        uSpot: { value: new THREE.Vector3() }, // the searchlight on the water: x, z, brightness
        uRise: { value: new THREE.Vector3() }, // the low sun: the way it lies, and how bright its path is
        uLamps: { value: [0, 1, 2].map(() => new THREE.Vector4()) },
        uHaze: { value: new THREE.Color(COLORS.haze) },
        uNight: { value: new THREE.Color(COLORS.night) },
      },
      side: THREE.DoubleSide,
      vertexShader: `${WATER} varying vec3 vWorld;
        void main() {
          vWorld = position;
          vWorld.y += wave(position.xz) * (1.0 - smoothstep(6.0, 24.0, -position.z));
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: `${WATER} varying vec3 vWorld; uniform vec3 uSun; uniform vec2 uShip; uniform float uWake; uniform float uTrail; uniform float uShipLight; uniform vec3 uSpot; uniform vec3 uRise; uniform vec4 uLamps[3]; uniform vec3 uHaze; uniform vec3 uNight;
        float ripples(vec2 p) {
          vec2 q = p - vec2(uDrift, 0.0);
          return wave(p) + 0.010 * noise(q * vec2(3.2, 7.0) + uTime * vec2(0.5, 0.9)) + 0.006 * noise(q * vec2(9.0, 15.0) - uTime * vec2(0.9, 0.4));
        }
        void main() {
          vec2 p = vWorld.xz; float away = length(vWorld.xz - cameraPosition.xz);
          float e = 0.012 + away * 0.0009;
          float h = ripples(p);
          vec3 n = normalize(vec3(h - ripples(p + vec2(e, 0.0)), e * 1.15, h - ripples(p + vec2(0.0, e))));
          vec3 v = normalize(cameraPosition - vWorld);
          float f = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
          vec3 sky = mix(vec3(0.70, 0.86, 0.93), vec3(0.95, 0.985, 1.0), smoothstep(0.0, 0.5, reflect(-v, n).y));
          sky = mix(sky, uNight * (0.55 + 0.9 * smoothstep(0.5, 0.0, reflect(-v, n).y)), uDusk);
          vec3 col = mix(mix(uShallow, uDeep, 0.22) * mix(1.0, 0.25, uDusk), sky, clamp(f, 0.0, 1.0) * 0.86);
          // The hull keeps the sky off the water next to it.
          vec2 s = mat2(uShip.x, uShip.y, -uShip.y, uShip.x) * p;
          float hull = length(max(abs(s) - vec2(2.5, 0.55), 0.0));
          col = mix(col, uDeep * mix(1.25, 0.5, uDusk), 0.62 * exp(-hull * 3.0));
          // At night the ship's own lights lie on the water beside it, broken up by the waves.
          float broken = noise(vec2(s.x * 2.6, s.y * 9.0 + uTime * 0.9)) * noise(vec2(s.x * 7.0 - uTime * 0.6, s.y * 21.0));
          col += vec3(1.0, 0.74, 0.42) * uShipLight * exp(-hull * 1.25) * smoothstep(0.10, 0.62, broken) * 0.95;
          vec2 pool = (p - uSpot.xy) * vec2(0.9, 0.62);
          col += vec3(1.0, 0.88, 0.64) * uSpot.z * exp(-dot(pool, pool) * 3.4) * (0.42 + 0.9 * broken);
          // The bow wave, while the ship is under way.
          vec2 still = p - vec2(uDrift, 0.0); // foam lies on the water, and the water stays behind
          float aft = 3.0 - s.x;
          float foam = exp(-abs(abs(s.y) - 0.30 - 0.27 * aft) * 6.5) * smoothstep(0.0, 0.5, aft) * exp(-aft * 0.20);
          foam *= uWake * (0.25 + 1.1 * noise(still * vec2(5.0, 9.0)));
          // Behind the stern the propeller brings up white water, and waves run out from it on both sides.
          float gone = -s.x - 2.75;
          if (uTrail > 0.004 && gone > -0.4) {
            float lane = s.y / (0.44 + 0.10 * max(gone, 0.0));
            float boil = noise(still * vec2(3.1, 5.5) + vec2(0.0, uTime * 0.25)) * 0.6 + noise(still * vec2(8.5, 15.0) - vec2(uTime * 0.5, 0.0)) * 0.5;
            foam += uTrail * exp(-lane * lane * 1.5) * smoothstep(-0.4, 0.25, gone) * exp(-max(gone, 0.0) * 0.115) * (0.35 + 1.1 * smoothstep(0.30, 0.74, boil));
            float out_ = abs(s.y) - 0.40 * max(gone, 0.0) - 0.35;
            foam += uTrail * 0.75 * smoothstep(0.25, 1.0, sin(out_ * 7.5 + 0.7)) * exp(-out_ * out_ * 1.7) * smoothstep(0.1, 1.2, gone) * exp(-gone * 0.17) * (0.45 + 0.8 * boil);
          }
          col = mix(col, mix(vec3(0.94, 0.985, 1.0), vec3(0.50, 0.80, 0.92), uDusk), clamp(foam, 0.0, 0.92));
          for (int i = 0; i < 3; i++) {
            vec3 l = normalize(uLamps[i].xyz - vWorld);
            col += vec3(1.0, 0.84, 0.56) * pow(max(dot(reflect(-l, n), v), 0.0), 46.0) * uLamps[i].w;
          }
          // The rising sun lays a broken path of light on the water, narrow far out and wider up close.
          vec2 toward = (vWorld.xz - cameraPosition.xz) / away;
          float aside = toward.x * uRise.y - toward.y * uRise.x;
          float lane = exp(-aside * aside * mix(90.0, 420.0, smoothstep(14.0, 60.0, away)));
          float specks = noise(vec2(p.x * 3.4, p.y * 1.5) + vec2(uTime * 0.7, uTime * 0.35)) * noise(vec2(p.x * 8.0 - uTime * 0.9, p.y * 3.6));
          col += vec3(1.0, 0.80, 0.50) * uRise.z * lane * (0.16 + 1.5 * smoothstep(0.16, 0.5, specks)) * smoothstep(9.0, 26.0, away);
          float glint = max(dot(reflect(-uSun, n), v), 0.0);
          col += vec3(1.0, 0.95, 0.82) * pow(glint, 220.0) * 1.4 * (1.0 - uDusk) + vec3(0.55, 0.72, 1.0) * pow(glint, 60.0) * 0.5 * uDusk;
          gl_FragColor = vec4(mix(col, mix(uHaze, uNight, uDusk), smoothstep(22.0, 74.0, away)), 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  surface.frustumCulled = false;
  scene.add(surface);

  // The bright line where the cut meets the surface.
  const lipGeometry = new THREE.PlaneGeometry(1, 1, 400, 1);
  {
    const p = lipGeometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 34, p.getY(i), FRONT + 0.004);
  }
  const lip = new THREE.Mesh(
    lipGeometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      vertexShader: `${WATER} varying float vAcross;
        void main() {
          vec3 p = position; vAcross = p.y;
          p.y = wave(p.xz) + (p.y > 0.0 ? 0.008 : -0.085);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `varying float vAcross;
        void main() { float t = vAcross + 0.5; gl_FragColor = vec4(vec3(0.93, 0.985, 1.0), t > 0.80 ? 0.95 : 0.34 * t * t);
          #include <colorspace_fragment>
        }`,
    }),
  );
  lip.frustumCulled = false;
  lip.renderOrder = 2;
  scene.add(lip);

  // ---- ship ----------------------------------------------------------------
  const ship = buildShip(uniforms, LIMIT_DEPTH / 80000);
  const berth = new THREE.Group();
  berth.rotation.y = Math.PI + YAW;
  berth.add(ship.group);
  const wash = buildWash(uniforms, ship.screw.position);
  ship.group.add(wash.group);
  scene.add(berth);
  const lights = buildLighthouses();
  scene.add(lights.group);

  // ---- reef ----------------------------------------------------------------
  /** Height of the bed at a point, dunes included. */
  function groundAt(x, z) {
    const f = clamp((x - X0) / (X1 - X0)) * (SAMPLES - 1.001);
    const g = clamp((FRONT - z) / BACK) ** (1 / CLOSER) * (rows - 1.001);
    const [i, j] = [Math.floor(f), Math.floor(g)];
    const at = (di, dj) => heightAt(i + di, j + dj);
    const row = (dj) => at(0, dj) + (at(1, dj) - at(0, dj)) * (f - i);
    return row(0) + (row(1) - row(0)) * (g - j);
  }
  const [cosYaw, sinYaw] = [Math.cos(YAW), Math.sin(YAW)];
  const reef = buildReef(uniforms, {
    shadows: !phone,
    groundAt,
    // The keel is flat over most of its length and as wide as the bottom between the bilges.
    keelOf: (x, z) => Math.hypot(Math.max(0, Math.abs(-x * cosYaw + z * sinYaw) - 2.9), Math.max(0, Math.abs(x * sinYaw + z * cosYaw) - 0.72)),
  });
  scene.add(reef.group);

  // Sand thrown up when the keel hits the bottom.
  const GRAINS = 260;
  const grains = { pos: new Float32Array(GRAINS * 3), vel: new Float32Array(GRAINS * 3), life: 0 };
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(grains.pos, 3));
  const dust = new THREE.Points(
    dustGeometry,
    new THREE.PointsMaterial({ color: 0xf0dfae, size: 0.05, transparent: true, opacity: 0, depthWrite: false }),
  );
  dust.frustumCulled = false;
  scene.add(dust);
  function kickUpSand(y) {
    for (let i = 0; i < GRAINS; i++) {
      const along = (Math.random() - 0.5) * 5.2;
      const side = Math.random() < 0.8 ? 1 : -1;
      const [c, s] = [Math.cos(YAW), Math.sin(YAW)];
      const across = side * (0.55 + Math.random() * 0.35);
      grains.pos.set([-along * c + across * s, y + Math.random() * 0.05, along * s + across * c], 3 * i);
      grains.vel.set([(Math.random() - 0.5) * 0.7, 0.15 + Math.random() * 0.55, side * Math.random() * 0.4], 3 * i);
    }
    grains.life = 1;
  }

  // ---- state ---------------------------------------------------------------
  let unitsPerUsd = LIMIT_DEPTH / 80000;
  let view = { w: 1, h: 1, ppu: 100, left: -9, right: 4 };
  let layout = { waterline: 0.62, shipX: 0.7, unit: 110 };
  // One shot. The camera looks level from `dist` away, `yaw` around the berth and `height`
  // over the water. The lens is shifted so that the berth lands on (sx, sy) of the canvas,
  // drawn at `unit` pixels per world unit. `sweep` is how far to the right the bed is known and
  // `sail` how far the ship has come since the opening, which is where it lies moored.
  const STILL = { yaw: 0, height: 1.2, dist: 19, dusk: 1, sonar: 0, glow: 0, search: 1, sail: 0 };
  const UNLIT = [0, 1, 2].map(() => ({ on: 0, turn: 0 }));
  let shot = null;
  let blend = 0; // 0 is the opening's view, 1 is the film's shot
  function shotNow() {
    const open = { unit: layout.unit, sx: layout.shipX, sy: layout.waterline, sweep: now.sweep, ...STILL };
    if (!shot || blend === 0) return { ...open, beams: UNLIT, sun: { x: 0, light: 0 }, left: 0 };
    // The scrolling is eased already, so this only rounds off both ends.
    const k = blend + 0.4 * (blend * blend * (3 - 2 * blend) - blend);
    const s = { beams: shot.beams, sun: { ...shot.sun, light: shot.sun.light * k } };
    for (const name of Object.keys(open)) s[name] = open[name] + (shot[name] - open[name]) * k;
    s.unit = open.unit * (shot.unit / open.unit) ** k;
    // The ship sails away from the bed it was lying over, into water nobody has measured. Once
    // the film has sounded the new bed there is nothing to leave behind.
    s.left = shot.sounded ? 0 : s.sail;
    if (!shot.sounded) s.sweep = blend === 1 ? X0 - 24 : open.sweep + s.left;
    return s;
  }
  let reading = null; // { limitUsd, history: [{ at: 0..1, usd }] }
  const now = { draft: 0.05, cargo: 0, aground: 0, sweep: X0, camX: 0, camY: 0 };
  const want = { draft: 0.05, cargo: 0, sweep: X0, camX: 0, camY: 0, pace: 3.2 };
  let valueUsd = 0;
  let jolt = 0; // shakes the camera for a moment when the keel hits the ground
  let cruise = 0; // 0 moored, 1 under way
  let trail = 0; // the wake on the water, which outlasts it
  let turned = 0; // how far the propeller has turned
  let sailed = 0;
  let wasAground = false;

  const bedAt = (x) => {
    const f = clamp(((x - X0) / (X1 - X0)) * (SAMPLES - 1), 0, SAMPLES - 1.001);
    const i = Math.floor(f);
    return bedY[i] + (bedY[i + 1] - bedY[i]) * (f - i);
  };

  // Left of the ship the bed is the last day of readings; from the ship on it is the
  // reading in force now, up to the moment that reading expires.
  const berthLeft = -ship.length / 2 - 0.25;
  const berthRight = ship.length / 2 + 0.05;
  function aimBed() {
    if (!reading) return;
    const { history, limitUsd } = reading;
    for (let i = 0; i < SAMPLES; i++) {
      let usd = limitUsd;
      if (xs[i] < berthLeft && history.length > 1) {
        const at = clamp((xs[i] - view.left) / (berthLeft - view.left));
        let k = 1;
        while (k < history.length - 1 && history[k].at < at) k++;
        const [a, b] = [history[k - 1], history[k]];
        usd = a.usd + (b.usd - a.usd) * clamp((at - a.at) / (b.at - a.at || 1));
      }
      bedTarget[i] = -Math.max(usd * unitsPerUsd, 0.004);
    }
    want.sweep = reading.expired ? X0 - 2 : berthRight;
  }

  let sized = ""; // what the canvas was last made for
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const sharp = sharpness();
    const [before, size] = [sized, `${w} ${h} ${sharp}`];
    if (size !== before) {
      // This empties the canvas, so only when it must.
      renderer.setPixelRatio(sharp);
      renderer.setSize(w, h, false);
      sized = size;
    }
    view = { ...view, w, h, ppu: layout.unit };
    view.left = -(layout.shipX * w) / layout.unit;
    view.right = ((1 - layout.shipX) * w) / layout.unit;
    aimBed();
    dirty = true;
    if (before && size !== before) draw(); // now, or one empty picture would be seen
  }

  const berthPoint = new THREE.Vector3();
  function placeCamera({ unit, sx, sy, yaw, height, dist }) {
    camera.position.set(now.camX + Math.sin(yaw) * dist, height + now.camY, FRONT + Math.cos(yaw) * dist);
    camera.rotation.set(0, yaw, 0);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(view.h / (2 * unit * dist)));
    camera.aspect = view.w / view.h;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // A shifted lens instead of a tilted camera: verticals stay vertical, and heights in
    // the cut stay proportional to dollars wherever the waterline sits on screen.
    berthPoint.set(0, 0, FRONT).project(camera);
    const m = camera.projectionMatrix.elements;
    m[8] = berthPoint.x - (2 * sx - 1);
    m[9] = berthPoint.y - (1 - 2 * (sy + 0.007 * jolt * Math.sin(uniforms.uTime.value * 46)));
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  // By day the sun lights the scene, at night the stars and the ship itself do.
  const DAY = { sun: new THREE.Color(0xfff3dc), sky: new THREE.Color(0xeaf6fb), ground: new THREE.Color(0xc4ae7c) };
  const NIGHT = { sun: new THREE.Color(0xa9c8ff), sky: new THREE.Color(0x86aee6), ground: new THREE.Color(0x2b4566) };
  const DAWN = new THREE.Color(0xffa464);
  const pool = new THREE.Vector3();
  function setLight({ dusk, sonar, glow, search, beams, sail }) {
    uniforms.uDusk.value = dusk;
    uniforms.uSonar.value = sonar;
    lamplight.intensity = 2.6 * glow;
    lights.aim(beams, aimAt, HOME - sail);
    const { uLamps, uShipLight, uSpot, uWake, uTrail } = surface.material.uniforms;
    uLamps.value.forEach((l, i) => l.set(...lights.lamps[i], beams[i].on * 0.8));
    const half = 4 * dusk * (1 - dusk); // sunrise is halfway between the two
    sun.intensity = 3.0 - 1.9 * dusk;
    sun.color.lerpColors(DAY.sun, NIGHT.sun, dusk).lerp(DAWN, 0.6 * half);
    ambient.intensity = 1.9 - 0.75 * dusk;
    ambient.color.lerpColors(DAY.sky, NIGHT.sky, dusk).lerp(DAWN, 0.22 * half);
    ambient.groundColor.lerpColors(DAY.ground, NIGHT.ground, dusk);
    ship.setNight(dusk, search, now.aground, uniforms.uTime.value);
    uShipLight.value = clamp(dusk * 2 - 1) * 0.9;
    uSpot.value.set(...berth.localToWorld(pool.set(ship.spot.x, 0, ship.spot.z)).toArray().filter((_, i) => i !== 1), ship.spot.on);
    uWake.value = cruise;
    uTrail.value = uniforms.uWay.value.z = trail;
  }

  const aimAt = new THREE.Vector3(0, 2.7, 0); // the middle of the cargo
  const probe = new THREE.Vector3();
  function project() {
    probe.project(camera);
    return { x: ((probe.x + 1) / 2) * view.w, y: ((1 - probe.y) / 2) * view.h };
  }
  function toScreen(x, y, z = FRONT) {
    probe.set(x, y, z);
    return project();
  }
  /** A point on the side of the hull that faces the camera, from the ship's own middle and keel. */
  function onHull(x, y) {
    probe.set(x, y, -ship.beam / 2);
    ship.group.localToWorld(probe);
    return project();
  }

  const caster = new THREE.Raycaster();
  const spotOn = new THREE.Vector2();
  /** The line of sight through a point of the canvas, as seen from the reef. */
  function sight(x, y) {
    caster.setFromCamera(spotOn.set((x / view.w) * 2 - 1, 1 - (y / view.h) * 2), camera);
    caster.ray.origin.x -= reef.group.position.x;
    return caster.ray;
  }

  let dirty = true;
  let running = false;
  let last = 0;
  let raf = 0;
  let settle = 0;

  let turn = 0;
  function step(time) {
    raf = running ? requestAnimationFrame(step) : 0;
    if (turn++ % every()) return;
    if (!reducedMotion && !isDue(time - last, { half: every() > 1 })) return;
    const dt = Math.min(0.05, (time - last) / 1000 || 0.016);
    last = time;
    onTick(dt);
    if (reducedMotion && !dirty) return;
    advance(dt, reducedMotion ? 1 : null);
    draw();
  }

  const isDue = createPace(resize, { even: phone });

  function advance(dt, snap) {
    if (!snap) uniforms.uTime.value += dt;

    let moved = false;
    for (let i = 0; i < SAMPLES; i++) {
      const d = bedTarget[i] - bedY[i];
      if (Math.abs(d) > 0.0005) {
        // Readings arrive from the past to the present, so the change runs left to right.
        bedY[i] += d * (snap ?? ease(dt, 3.4));
        moved = true;
      }
    }
    if (moved || settle === 0) layBed();
    settle = 1;

    now.sweep += (want.sweep - now.sweep) * (snap ?? ease(dt, 1.5));
    const floor = -bedAt(0);
    now.draft += (want.draft - now.draft) * (snap ?? ease(dt, want.pace));
    const cargoLeft = want.cargo - now.cargo;
    now.cargo += snap ? cargoLeft : Math.sign(cargoLeft) * Math.min(Math.abs(cargoLeft), dt * Math.max(14, Math.abs(cargoLeft) * 3));
    ship.setCargo(now.cargo);
    const aground = Boolean(reading) && !reading.expired && want.draft > floor + 0.002 && now.draft >= floor - 0.01;
    now.aground += ((aground ? 1 : 0) - now.aground) * (snap ?? ease(dt, aground ? 9 : 4));
    const sits = reading && !reading.expired ? Math.min(now.draft, floor) : now.draft;
    if (aground && !wasAground && !snap && floor > 0.2) {
      kickUpSand(-floor);
      jolt = Math.max(blend, 0.6);
    }
    wasAground = aground;
    jolt *= 1 - ease(dt, 6);

    const t = uniforms.uTime.value;
    const swell = snap ? 0 : (1 - now.aground) * clamp((floor - sits) / 0.12, 0, 1);
    ship.group.position.y = -sits + 0.016 * Math.sin(t * 0.9) * swell + 0.05 * now.aground;
    ship.group.rotation.x = 0.009 * Math.sin(t * 0.8 + 1) * swell - 0.085 * now.aground;
    ship.group.rotation.z = 0.005 * Math.sin(t * 0.62) * swell + 0.022 * now.aground + 0.012 * cruise;

    dust.visible = grains.life > 0;
    if (dust.visible) {
      grains.life = Math.max(0, grains.life - dt / 2.4);
      for (let i = 0; i < GRAINS * 3; i++) {
        grains.vel[i] *= 1 - dt * 1.4;
        grains.pos[i] += grains.vel[i] * dt;
      }
      dustGeometry.attributes.position.needsUpdate = true;
      dust.material.opacity = 0.75 * grains.life ** 1.5;
    }

    now.camX += (want.camX - now.camX) * ease(dt, 2.2);
    now.camY += (want.camY - now.camY) * ease(dt, 2.2);
    floats = { floor, draft: sits, aground };

    const s = shotNow();
    const speed = dt > 0 ? (s.sail - sailed) / dt : 0;
    sailed = s.sail;
    cruise += (clamp(speed / 4) - cruise) * (snap ? 1 : ease(dt, speed > 0 ? 5 : 1.6));
    uniforms.uDrift.value = s.sail;
    // The engine idles while the ship waits, and stops when it is aground.
    const engine = Math.max(cruise, 0.13 * (1 - now.aground));
    trail += (cruise - trail) * (snap ? 1 : ease(dt, cruise > trail ? 4 : 0.5));
    if (!snap) turned += dt * 13 * engine;
    ship.screw.rotation.x = turned;
    wash.set(snap ? 0 : engine * (1 - now.aground), turned, renderer.domElement.height);
    reef.group.position.x = s.left;
    reef.update(dt, {
      time: t,
      snap: Boolean(snap),
      known: s.sweep - s.left,
      floor,
      keel: s.left < 0.4 ? sits : 0, // the reef has stayed behind
      aground: aground && s.left < 0.4,
    });
  }

  let floats = { floor: LIMIT_DEPTH, draft: 0.05, aground: false };
  function draw() {
    const s = shotNow();
    bedUniforms.uKnownTo.value = s.sweep;
    bedUniforms.uKnownFrom.value = X0 + s.left + (s.left ? 1.2 : -9);
    bed.position.x = cut.position.x = s.left;
    setLight(s);
    placeCamera(s);
    // The far edge of the water plane is where the page's own sky has to begin.
    const horizon = toScreen(camera.position.x - Math.sin(s.yaw) * 70, 0, FRONT - 66).y;
    const { uRise } = surface.material.uniforms;
    probe.set(2 * s.sun.x - 1, 1 - (2 * horizon) / view.h, 0.5).unproject(camera).sub(camera.position);
    uRise.value.set(probe.x, probe.z, 0).normalize().setZ(s.sun.light);
    renderer.shadowMap.needsUpdate = frames++ % shadowEvery === 0;
    renderer.render(scene, camera);
    onFrame({ ...floats, toScreen, onHull, view, berthLeft, berthRight, horizon, dusk: s.dusk, lamps: lights.lamps });
    dirty = false;
  }

  function play() {
    if (running) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(step);
  }
  function pause() {
    running = false;
    cancelAnimationFrame(raf);
  }

  if (!reducedMotion && matchMedia("(hover: hover)").matches) {
    window.addEventListener(
      "pointermove",
      (e) => {
        want.camX = (e.clientX / window.innerWidth - 0.5) * 1.5;
        want.camY = (0.5 - e.clientY / window.innerHeight) * 0.35;
      },
      { passive: true },
    );
  }

  return {
    play,
    pause,
    resize,
    /** Where the waterline and the ship sit in the canvas (0..1) and pixels per unit. */
    setLayout(next) {
      layout = { ...layout, ...next };
      resize();
    },
    /** The film's camera, light and ship. `k` is how far the view has gone from the opening to it. */
    setShot(next, k = 1) {
      shot = next;
      blend = k;
      dirty = true;
    },
    /** Lets the graphics chip build its programs without holding up the page. */
    prepare: () => renderer.compileAsync(scene, camera),
    /** Draws a shot without keeping it, so that nothing has to be prepared while it plays. */
    prime(next) {
      const now = [shot, blend];
      [shot, blend] = [{ ...shotNow(), ...next }, 1];
      draw();
      [shot, blend] = now;
      dirty = true;
    },
    spreadLights: lights.spread,
    /** A tap on the picture. Returns true when something in the water answered. */
    touch: (x, y) => !reducedMotion && reef.touch(sight(x, y), floats.floor),
    /** Follows the mouse, or forgets it. Returns true over something that can be touched. */
    look: (x, y) => reef.look(x === undefined || reducedMotion ? null : sight(x, y)),
    /** `usd` becomes LIMIT_DEPTH deep. Set once, so every asset is drawn to one scale. */
    setScale(usd) {
      unitsPerUsd = LIMIT_DEPTH / usd;
      bedUniforms.uUnitsPer10k.value = 10000 * unitsPerUsd;
      ship.setScale(unitsPerUsd);
      dirty = true;
    },
    setReading(next) {
      reading = next;
      aimBed();
      dirty = true;
    },
    /** `load` is how full the deck is, 0..1; it only decides how many containers show. */
    setDeposit({ usd, load, pace = 3.2 }) {
      valueUsd = usd;
      want.pace = pace;
      want.draft = Math.min(4, Math.max(0.05, valueUsd * unitsPerUsd));
      want.cargo = Math.round(clamp(load) * ship.capacity);
      dirty = true;
    },
    setName(name) {
      ship.setName(name);
      dirty = true;
    },
  };
}

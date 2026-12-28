// What a big propeller does to the water: a stream that winds up behind it, widens, climbs towards the
// surface and breaks up, full of bubbles. At night it glows, the way plankton does when it is stirred.
import * as THREE from "three";
import { WATER } from "./glsl.js";

const LONG = 6.4; // world units behind the propeller
const HIGH = 2.6;
const BUBBLES = 170;

/** `at` is the middle of the propeller in the ship's own space; the ship heads along +x. */
export function buildWash(uniforms, at) {
  const own = {
    uWash: { value: 0 }, // 0 still water, 1 full ahead
    uTurn: { value: 0 }, // how far the propeller has turned
    uTall: { value: 800 }, // pixels of the picture, for the size of the bubbles
  };
  const all = { ...uniforms, ...own };
  const group = new THREE.Group();
  group.position.set(at.x, at.y, at.z);

  const stream = new THREE.Mesh(
    new THREE.PlaneGeometry(LONG, HIGH),
    new THREE.ShaderMaterial({
      uniforms: all,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vAt; varying vec3 vWorld;
        void main() {
          vAt = vec2(${(LONG / 2).toFixed(2)} - position.x, position.y); // units behind the propeller, and above it
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${WATER}
        varying vec2 vAt; varying vec3 vWorld; uniform float uWash; uniform float uTurn;
        void main() {
          if (uWash < 0.004 || vWorld.y > wave(vWorld.xz) - 0.01) discard;
          float back = vAt.x;
          float wide = 0.30 + 0.115 * back;
          float y = (vAt.y - 0.075 * back) / wide; // -1 to 1 across the stream
          float turn = back * 4.4 - uTurn;
          float flow = uTurn * 0.42;
          // Two scales of tumbling water, carried backwards and twisted by the blades.
          float slow = noise(vec2(back * 2.1 - flow, y * 1.7 + 0.5 * sin(turn)));
          float fast = noise(vec2(back * 6.0 - flow * 2.2, y * 4.6 - 0.8 * sin(turn * 0.7) + 7.0));
          float edge = 1.0 - smoothstep(0.42, 1.0, abs(y) + 0.38 * (slow - 0.5));
          float cloud = edge * (0.20 + 0.95 * smoothstep(0.34, 0.78, 0.62 * slow + 0.38 * fast));
          // The tips of the blades draw threads that wind around it before they fray.
          float threads = 0.0;
          for (int i = 0; i < 4; i++) {
            float a = turn + float(i) * 1.5708;
            threads += smoothstep(0.17, 0.0, abs(y - 0.86 * sin(a))) * (0.35 + 0.65 * step(0.0, cos(a)));
          }
          float fresh = exp(-back * 0.95);
          float fade = smoothstep(0.0, 0.10, back) * (1.0 - smoothstep(0.42, 1.0, back / ${LONG.toFixed(1)}));
          float alpha = uWash * fade * (cloud * (0.62 + 0.3 * fresh) + 0.55 * threads * fresh);
          vec3 lit = mix(vec3(0.90, 0.985, 1.0), vec3(0.20, 0.86, 1.05) * (0.55 + 0.9 * fast), uDusk);
          // Only a part of the water in front counts: the stream is bright, and it has to be seen.
          gl_FragColor = vec4(mix(throughWater(lit, vWorld, vec3(0.0, 0.0, 1.0)), lit, 0.42), clamp(alpha, 0.0, 0.86));
          #include <colorspace_fragment>
        }`,
    }),
  );
  stream.position.x = -LONG / 2;
  stream.frustumCulled = false;
  stream.renderOrder = 1;

  const seeds = new Float32Array(BUBBLES * 4).map(() => Math.random());
  const cloud = new THREE.BufferGeometry();
  cloud.setAttribute("position", new THREE.BufferAttribute(new Float32Array(BUBBLES * 3), 3));
  cloud.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  const bubbles = new THREE.Points(
    cloud,
    new THREE.ShaderMaterial({
      uniforms: all,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        ${WATER}
        attribute vec4 aSeed; uniform float uWash; uniform float uTurn; uniform float uTall; varying float vAlpha;
        void main() {
          float life = fract(aSeed.x + uTurn * (0.022 + 0.02 * aSeed.w));
          float back = life * ${(LONG * 0.96).toFixed(2)};
          float a = aSeed.y * 6.28318 + back * 2.6 - uTurn * 0.35;
          float r = (0.26 + 0.12 * back) * sqrt(aSeed.z);
          vec3 p = vec3(-back, 0.075 * back + r * sin(a) + 0.42 * life * life * (0.5 + aSeed.w), r * cos(a));
          vec4 world = modelMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * viewMatrix * world;
          vAlpha = uWash * smoothstep(0.0, 0.05, life) * (1.0 - smoothstep(0.6, 1.0, life)) * step(world.y, wave(world.xz) - 0.03);
          gl_PointSize = vAlpha < 0.01 ? 0.0 : max(1.5, (0.022 + 0.05 * aSeed.w * aSeed.w) * projectionMatrix[1][1] * uTall * 0.5 / gl_Position.w);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uDusk; varying float vAlpha;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float shape = (1.0 - smoothstep(0.82, 1.0, r)) * (0.42 + 0.58 * smoothstep(0.35, 0.9, r)) + 0.6 * (1.0 - smoothstep(0.0, 0.3, length(gl_PointCoord - vec2(0.36, 0.34))));
          gl_FragColor = vec4(mix(vec3(0.86, 0.97, 1.0), vec3(0.42, 0.93, 1.0), uDusk), vAlpha * shape * 0.85);
          #include <colorspace_fragment>
        }`,
    }),
  );
  bubbles.frustumCulled = false;
  bubbles.renderOrder = 2;
  group.add(stream, bubbles);

  return {
    group,
    set(power, turn, tall) {
      own.uWash.value = power;
      own.uTurn.value = turn;
      own.uTall.value = tall;
    },
  };
}

// Lamps: the ones on the ship, and three lighthouses, one for each oracle.
import * as THREE from "three";
import { join } from "./weld.js";

const PLACES = [
  { x: -9.6, z: -11, size: 1.0 },
  { x: 1.6, z: -19, size: 1.3 },
  { x: 9.4, z: -10, size: 0.95 },
];
const LAMP = 3.76; // height of the lamp in a tower of size 1
const UP = new THREE.Vector3(0, 1, 0);

let glow = null;
function glowTexture() {
  if (glow) return glow;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "rgba(255,255,255,1)");
  fade.addColorStop(0.16, "rgba(255,255,255,.6)");
  fade.addColorStop(0.45, "rgba(255,255,255,.14)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  return (glow = new THREE.CanvasTexture(c));
}

/** The shine around a lamp. */
export function buildHalo(color) {
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, depthWrite: false, transparent: true }));
  halo.visible = false;
  return halo;
}

/** A beam is a cone one unit long that starts at the lamp and points up. */
export function buildBeam(strength = 0.52) {
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 0.05, 1, 40, 1, true).translate(0, 0.5, 0),
    new THREE.ShaderMaterial({
      uniforms: { uOn: { value: 0 }, uStrength: { value: strength } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `varying float vAlong; varying vec3 vN; varying vec3 vV;
        void main() {
          vAlong = uv.y;
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          vN = normalMatrix * normal; vV = -p.xyz;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `uniform float uOn; uniform float uStrength; varying float vAlong; varying vec3 vN; varying vec3 vV;
        void main() {
          float soft = pow(abs(dot(normalize(vN), normalize(vV))), 1.7);
          float fall = mix(1.0, 0.34, sqrt(vAlong)) * smoothstep(1.0, 0.80, vAlong);
          gl_FragColor = vec4(1.0, 0.90, 0.70, uOn * soft * fall * uStrength);
        }`,
    }),
  );
  beam.visible = false;
  return beam;
}

/** Turns a beam from where it stands along `dir`, as long and as wide as asked. */
export function pointBeam(beam, dir, length, width, on) {
  beam.visible = on > 0.002;
  beam.material.uniforms.uOn.value = on;
  beam.quaternion.setFromUnitVectors(UP, dir);
  beam.scale.set(width, length, width);
}

export function buildLighthouses() {
  const group = new THREE.Group();
  const paint = (color, opts) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts });
  const [white, blue, rock] = [paint(0xfaf8f0), paint(0x0d4a78), paint(0x3c6680, { flatShading: true })];

  // The three are alike, so each part of them is drawn once for all.
  const all = (geometry, material) => {
    const parts = new THREE.InstancedMesh(geometry, material, PLACES.length);
    parts.frustumCulled = false;
    group.add(parts);
    return parts;
  };
  const tube = (top, foot, high, sides, y) => new THREE.CylinderGeometry(top, foot, high, sides).translate(0, y, 0);
  const lamps = all(tube(0.17, 0.17, 0.42, 16, LAMP), new THREE.MeshBasicMaterial());
  const towers = [
    all(new THREE.IcosahedronGeometry(1, 1).scale(1.6, 0.44, 1.1).translate(0, 0.02, 0), rock),
    all(tube(0.2, 0.36, 3.1, 24, 1.9), white),
    all(join([tube(0.262, 0.312, 0.78, 24, 2.0), tube(0.34, 0.3, 0.1, 24, 3.5), new THREE.ConeGeometry(0.27, 0.28, 24).translate(0, 4.1, 0)]), blue),
    lamps,
  ];

  const off = new THREE.Color(0x35566c);
  const lit = new THREE.Color(0xfff3d2);
  const tint = new THREE.Color();
  const lights = PLACES.map(({ x, z, size }, i) => {
    const [halo, beam] = [buildHalo(0xffe6b0), buildBeam()];
    group.add(halo, beam);
    lamps.setColorAt(i, off);
    return { x, z, size, halo, beam, at: new THREE.Vector3() };
  });

  const dir = new THREE.Vector3();
  let apart = 1;
  let ahead = 0;
  const matrix = new THREE.Matrix4();
  function stand() {
    lights.forEach((l, i) => {
      l.at.set(l.x * apart - ahead, LAMP * l.size, l.z);
      l.halo.position.copy(l.at);
      l.beam.position.copy(l.at);
      matrix.makeScale(l.size, l.size, l.size).setPosition(l.at.x, 0, l.z);
      for (const part of towers) part.setMatrixAt(i, matrix);
    });
    for (const part of towers) part.instanceMatrix.needsUpdate = true;
  }
  stand();
  return {
    group,
    lamps: lights.map((l) => l.at),
    /** Narrow pictures bring the towers closer together so all three stay in view. */
    spread(k) {
      apart = k;
      stand();
    },
    /** `beams` is [{ on: 0..1, turn: radians away from the target }], one per tower, and `far`
     *  is how far ahead of the ship they still are. */
    aim(beams, target, far) {
      if (far !== ahead) {
        ahead = far;
        stand();
      }
      lights.forEach((l, i) => {
        const { on, turn } = beams[i];
        dir.copy(target).sub(l.at);
        const length = dir.length() + 1.2;
        dir.normalize().applyAxisAngle(UP, turn);
        pointBeam(l.beam, dir, length, 1.25, on);
        l.halo.visible = on > 0.002;
        l.halo.scale.setScalar(2.6 * l.size * on);
        lamps.setColorAt(i, tint.lerpColors(off, lit, on));
      });
      lamps.instanceColor.needsUpdate = true;
    },
  };
}

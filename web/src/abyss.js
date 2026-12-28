// The sea floor at the end of the page: a chest that waits to be opened, and three animals that
// really live that deep. Each of them answers a click in its own way.
import * as THREE from "three";
import { DEEP, HIGH, WIDE, createChest } from "./chest.js";
import { dumbo, seapig, tripod } from "./creatures.js";
import { flight, set, startle, steer, turned } from "./flight.js";

export const AWAY = 4; // so many half widths to the side is out of the picture
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** `ground(x, z)` is how high the sand is above the level of the floor. */
export function createAbyss({ add, uniforms, solid, common, ground, blow }) {
  let half = 10;
  let level = 0;
  const animal = (geometry, bend, glow, reach, show) => {
    const mesh = new THREE.Mesh(geometry, solid(uniforms, { bend, glow }));
    mesh.frustumCulled = false;
    const life = add(mesh, reach, (t, dt) => {
      life.at += dt;
      show(life, t, dt, mesh, mesh.material.uniforms);
    });
    return Object.assign(life, flight(), { x: 0, z: 0, up: 0, size: 1, pace: 1, yaw: null, way: 0 });
  };

  // It hovers over the floor on its ears. Disturbed, it draws its web in, pushes off, and flaps away.
  const octopus = animal(dumbo(), "dumbo", 0.1, 4, (o, t, dt, mesh, { uStroke, uForce }) => {
    const pushing = o.at >= 0 && o.at < 0.32;
    const leaving = o.at >= 0.2 && o.at < 2.3;
    if (leaving) set(o.want, o.flee.x, o.flee.y, o.flee.z);
    else if (o.at >= 0) set(o.want, 0, 0, 0);
    steer(o, dt, leaving ? 8 : 0.6, leaving ? 2.6 : 1.5, 4.4);
    o.pace += ((leaving ? 1 + 3.2 * o.k : 1) - o.pace) * ease(dt, 5);
    uStroke.value += dt * 2.3 * o.pace;
    uForce.value += ((pushing ? o.k : 0) - uForce.value) * ease(dt, pushing ? 18 : 2.6);
    mesh.position.set(o.x * half + 0.8 * Math.sin(t * 0.19) + o.off.x, level + o.up + 0.3 * Math.sin(t * 0.43) - 0.07 * Math.cos(uStroke.value) + o.off.y, o.z + 0.6 * Math.cos(t * 0.17) + o.off.z);
    mesh.rotation.set(0.1 - clamp(o.vel.z * 0.12, -0.5, 0.5), -0.2 + 0.4 * Math.sin(t * 0.21), -0.8 * clamp(0.12 * Math.cos(t * 0.19) + o.vel.x * 0.16, -0.6, 0.6));
    mesh.scale.setScalar(o.size);
  });

  // It stands on its three long fins, head into the current. Disturbed, it lifts off with its fins
  // trailing, glides a little way, and comes down on them again.
  const stander = animal(tripod(), "tripod", 0.12, 5, (f, t, dt, mesh, { uStroke, uForce }) => {
    const leaving = f.at >= 0 && f.at < 2.4;
    if (leaving) set(f.want, f.flee.x, Math.abs(f.flee.y), f.flee.z);
    else if (f.at >= 0) set(f.want, 0, 0, 0);
    steer(f, dt, leaving ? 4.6 : 0.8, leaving ? 2.4 : 1.6, 3);
    const off = Math.hypot(f.off.x, f.off.y, f.off.z);
    uForce.value += (Math.min(1, off * 1.1) - uForce.value) * ease(dt, 4);
    uStroke.value += dt * (1 + 6 * uForce.value);
    const [x, z] = [f.x * half + f.off.x, f.z + f.off.z];
    const to = 0.32 + (off > 0.3 ? clamp(f.vel.z * 0.3, -0.7, 0.7) : 0);
    f.yaw = f.yaw === null ? to : turned(f.yaw, to, ease(dt, 2), 1.4 * dt);
    mesh.position.set(x, level + ground(x, z) + 1.86 * f.size + Math.max(0, f.off.y), z);
    mesh.rotation.set(0, f.yaw, -clamp(f.vel.y * 0.12, -0.4, 0.4));
    mesh.scale.setScalar(f.size);
  });

  // It walks to and fro on feet filled with water. Disturbed, it ducks, then it hurries on.
  const walker = animal(seapig(), "pig", 0.13, 3, (p, t, dt, mesh, { uStroke, uForce }) => {
    const ducking = p.at >= 0 && p.at < 0.7;
    const hurried = p.at >= 0.7 && p.at < 3.4;
    p.pace += ((ducking ? 0 : hurried ? 1 + 4.5 * p.k : 1) - p.pace) * ease(dt, 5);
    p.way += dt * 0.12 * p.pace;
    const swing = Math.cos(p.way);
    uStroke.value += dt * 0.12 * p.pace * p.span * Math.abs(swing) * (9 / p.size);
    uForce.value += ((ducking ? p.k : 0) - uForce.value) * ease(dt, ducking ? 16 : 3);
    const [x, z] = [p.x * half + p.span * Math.sin(p.way), p.z + 0.25 * Math.sin(p.way * 2.3)];
    const to = swing > 0 ? Math.PI + 0.35 : -0.35;
    p.yaw = p.yaw === null ? to : turned(p.yaw, to, ease(dt, 1.2), 0.9 * dt);
    const slope = (ground(x + 0.4, z) - ground(x - 0.4, z)) / 0.8;
    mesh.position.set(x, level + ground(x, z) + (0.42 - 0.12 * uForce.value) * p.size, z);
    mesh.rotation.set(0, p.yaw, Math.atan(slope) * Math.cos(p.yaw));
    mesh.scale.set(p.size * (1 + 0.1 * uForce.value), p.size * (1 - 0.24 * uForce.value), p.size * (1 + 0.1 * uForce.value));
  });

  const chest = createChest({ uniforms, solid, common });
  let breath = 1;
  const treasure = add(chest.group, 5, (t, dt) => {
    chest.show(t, dt);
    breath -= dt;
    if (breath > 0) return;
    breath = 4.6;
    const { x, y, z } = chest.group.position;
    if (dt) blow(x, y + HIGH * treasure.size, z + 0.6, 2, 0.5 * treasure.size, 0.8);
  });
  treasure.size = 1;

  return {
    /** Where the footer's button is in the way, `free` is the end of it, from -1 on the left to 1. */
    place({ half: h, level: l, wide, free, narrow }) {
      [half, level] = [h, l];
      const near = -5.35; // the coins stop here, so that the sea pig can walk past in front of them
      const at = (share, x) => (free === null ? x : free + (1 - free) * share);
      Object.assign(octopus, wide ? { x: 0.47, z: -7.5, up: 5.1, size: 1.3 } : { x: -0.05, z: -8, up: 5.3, size: 0.9 });
      Object.assign(stander, wide ? { x: at(0.72, 0.8), z: -5.6, size: 0.95 } : { x: at(0.62, 0.34), z: -8.6, size: 0.72 });
      Object.assign(walker, wide ? { x: at(0.5, -0.26), z: -4.65, size: 0.8, span: 0.9 } : { x: at(0.45, 0.3), z: -4.65, size: 0.6, span: 0.4 });
      if (narrow) stander.x = walker.x = AWAY;
      const [x, z, size] = wide ? [at(0.2, 0.2) * half, -7.3, 1.1] : narrow ? [at(0.9) * half, -7, 0.6] : [at(0.2, -0.45) * half, -7, 0.72];
      treasure.size = size;
      const base = ground(x, z);
      chest.group.position.set(x, level + base - 0.1, z);
      chest.group.scale.setScalar(size);
      chest.body.rotation.y = wide ? -0.3 : 0.24;
      chest.group.updateMatrixWorld(true);
      chest.deal((dx, dz) => (ground(x + dx * size, z + dz * size) - base + 0.1) / size, (near - z) / size);
      for (const life of [octopus, stander, walker, treasure]) life.y = level + 2;
    },
    /** Who can hear a click: the shape it is hit by, and what it does then. `run` picks a way out. */
    folk: [
      { life: octopus, bones: [[[0, 0.6, 0], [0, -0.7, 0], 0.7]], act(k, d, run) {
        run(1.6 * k, 0, 1.5 * k, -2 * k, 4);
        startle(octopus, k, d * 0.08, 0.5);
      } },
      { life: stander, bones: [[[-1.2, 0, 0], [1.4, 0, 0], 0.35], [[-0.7, -0.2, 0], [-0.8, -1.8, 0], 0.3]], act(k, d, run) {
        run(2.4 * k, 0, 1.2 * k, -1.4 * k, 3.6);
        startle(stander, k, d * 0.07, 0.6);
      } },
      { life: walker, bones: [[[-0.5, 0, 0], [0.5, 0, 0], 0.4]], act(k, d) {
        startle(walker, k, d * 0.1, 0.8);
      } },
    ],
    /** A click on the chest. Says whether it was this one that opened it. */
    touch(calm) {
      const first = chest.touch(calm);
      const { x, y, z } = chest.group.position;
      if (first && !calm) blow(x, y + (HIGH + 0.5) * treasure.size, z + 0.4, 15, 2.4 * treasure.size, 1.7);
      return first;
    },
    /** The chest in the world: its middle, its foot, its front, and its size with the lid shut. */
    get box() {
      const { x, y, z } = chest.group.position;
      const s = treasure.size;
      return { x, y, z: z + (DEEP / 2) * s, w: (WIDE + 0.5) * s, h: (HIGH + 0.9) * s };
    },
  };
}

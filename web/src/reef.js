// What lives on the sea bed. The reef stands for everyone else in the pool: load the ship past
// the limit and its keel comes down on it. Coral under the keel is pressed flat, the damage
// spreads and bleaches what is near, and all of it heals once the ship floats again.
import * as THREE from "three";
import { manta } from "./creatures.js";
import { submerge } from "./glsl.js";

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (dt, speed) => 1 - Math.exp(-dt * speed);
const vec = (x, y, z) => new THREE.Vector3(x, y, z);

/** The same numbers on every visit, so the reef always looks the same. */
const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------------------------------------------------------------- shapes, all one unit tall

/**
 * Collects parts into one geometry. `tip` runs from 0 at the root to 1 at the ends (2 is the
 * inside of an opening) and `soft` says how far the current moves that part.
 */
function growth() {
  const [pos, tip, soft, index] = [[], [], [], []];
  const put = (p, t, s) => {
    pos.push(p.x, p.y, p.z);
    tip.push(t);
    soft.push(s);
    return tip.length - 1;
  };
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const at = new THREE.Vector3();
  return {
    put,
    face: (a, b, c) => index.push(a, b, c),
    tube(path, radii, tips, { sides = 6, bend = 0, open = false } = {}) {
      u.set(0.31, 0.12, 0.94);
      const ring = (center, r, t, s) => {
        const first = tip.length;
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * TAU;
          put(at.copy(center).addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r), t, s);
        }
        return first;
      };
      const join = (a, b) => {
        for (let k = 0; k < sides; k++) {
          const n = (k + 1) % sides;
          index.push(a + k, a + n, b + k, a + n, b + n, b + k);
        }
      };
      let last = -1;
      path.forEach((p, i) => {
        dir.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]).normalize();
        u.addScaledVector(dir, -u.dot(dir)).normalize();
        v.crossVectors(dir, u);
        const now = ring(p, radii[i], tips[i], bend * tips[i] ** 2);
        if (last >= 0) join(last, now);
        last = now;
      });
      const end = path[path.length - 1];
      const r = radii[radii.length - 1];
      const s = bend * tips[tips.length - 1] ** 2;
      if (open) {
        const inner = ring(at.copy(end).clone(), r * 0.66, 1, s);
        join(last, inner);
        const hole = ring(end.clone().addScaledVector(dir, -r * 0.8), r * 0.6, 2, s);
        join(inner, hole);
        const floor = put(at.copy(end).addScaledVector(dir, -r), 2, s);
        for (let k = 0; k < sides; k++) index.push(hole + k, hole + ((k + 1) % sides), floor);
      } else {
        const cap = put(at.copy(end).addScaledVector(dir, r), tips[tips.length - 1], s);
        for (let k = 0; k < sides; k++) index.push(last + k, last + ((k + 1) % sides), cap);
      }
    },
    done() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("aTip", new THREE.Float32BufferAttribute(tip, 1));
      g.setAttribute("aSoft", new THREE.Float32BufferAttribute(soft, 1));
      g.setIndex(index);
      g.computeVertexNormals();
      return g;
    },
  };
}

function staghorn(random) {
  const g = growth();
  const grow = (from, heading, length, radius, level) => {
    const path = [from];
    const d = heading.clone();
    for (let i = 0; i < 3; i++) {
      d.y += 0.24;
      d.normalize();
      path.push(path[i].clone().addScaledVector(d, length / 3));
    }
    g.tube(path, [1, 0.9, 0.8, 0.62].map((k) => k * radius), [0, 1, 2, 3].map((i) => (level + i / 3) / 3));
    if (level === 2) return;
    const n = level === 0 ? 3 : 2;
    const turn = random() * TAU;
    for (let k = 0; k < n; k++) {
      const a = turn + (k / n) * TAU;
      grow(path[k === 0 ? 3 : 2], vec(Math.cos(a) * 0.8, 0.45, Math.sin(a) * 0.8).add(d).normalize(), length * 0.7, radius * 0.76, level + 1);
    }
  };
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU + random() * 0.7;
    grow(vec(0, -0.08, 0), vec(Math.cos(a), 0.75 + random() * 0.6, Math.sin(a)).normalize(), 0.44, 0.078, 0);
  }
  return g.done();
}

function table(random) {
  const g = growth();
  for (const [x, y, z, r] of [[-0.24, 0.5, 0.12, 0.62], [0.26, 0.76, -0.1, 0.74], [-0.08, 0.96, -0.06, 0.52]]) {
    g.tube([vec(0, -0.1, 0), vec(x * 0.5, y * 0.5, z * 0.5), vec(x, y - 0.02, z)], [0.13, 0.1, 0.2], [0, 0.15, 0.3]);
    const turn = random() * TAU;
    const rings = 4;
    const around = 26;
    for (const face of [1, -1]) {
      const center = g.put(vec(x, y + face * 0.025, z), 0.4, 0);
      for (let k = 1; k <= rings; k++) {
        for (let j = 0; j < around; j++) {
          const a = (j / around) * TAU;
          const out = r * (k / rings) * (1 + (0.09 * Math.sin(5 * a + turn) + 0.05 * Math.sin(9 * a - turn)) * (k / rings));
          g.put(vec(x + Math.cos(a) * out, y + 0.09 * (k / rings) ** 2 + face * 0.025 * (1 - (k / rings) ** 4), z + Math.sin(a) * out), 0.4 + 0.6 * (k / rings) ** 3, 0);
        }
      }
      for (let j = 0; j < around; j++) {
        const n = (j + 1) % around;
        const turned = (a, b, c) => (face > 0 ? g.face(a, c, b) : g.face(a, b, c));
        turned(center, center + 1 + j, center + 1 + n);
        for (let k = 0; k < rings - 1; k++) {
          const [a, b] = [center + 1 + k * around, center + 1 + (k + 1) * around];
          turned(a + j, b + j, a + n);
          turned(a + n, b + j, b + n);
        }
      }
    }
  }
  return g.done();
}

function brain() {
  const g = growth();
  const [rows, around] = [20, 52];
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j < around; j++) {
      const [up, a] = [(i / rows) * (Math.PI / 2), (j / around) * TAU];
      const n = vec(Math.cos(up) * Math.cos(a), Math.sin(up), Math.cos(up) * Math.sin(a));
      const ridge = Math.sin(12 * n.x + 2.6 * Math.sin(6 * n.z + 2) + 2.2 * Math.sin(7 * n.y));
      const r = 1 + 0.045 * ridge;
      g.put(vec(n.x * r * 1.22, n.y * r - 0.06, n.z * r * 1.22), 0.42 + 0.3 * ridge, 0);
      if (i === rows) continue;
      const [b, c] = [i * around + j, i * around + ((j + 1) % around)];
      g.face(b, b + around, c);
      g.face(c, b + around, c + around);
    }
  }
  return g.done();
}

function sponge(random) {
  const g = growth();
  for (const [x, z, h, r] of [[0, 0, 1, 0.17], [0.32, 0.1, 0.76, 0.15], [-0.3, 0.14, 0.62, 0.16], [0.1, 0.32, 0.5, 0.13], [-0.12, -0.28, 0.82, 0.14]]) {
    const [lx, lz] = [x * 0.5 + (random() - 0.5) * 0.1, z * 0.5];
    g.tube([vec(x * 0.6, -0.08, z * 0.6), vec(x + lx * 0.3, h * 0.5, z + lz * 0.3), vec(x + lx, h, z + lz)], [r * 0.8, r, r * 1.12], [0.1, 0.4, 0.86], { sides: 11, open: true });
  }
  return g.done();
}

function fan(random) {
  const g = growth();
  const grow = (from, angle, length, radius, level) => {
    const mid = angle + (random() - 0.5) * 0.24;
    const a = from.clone().add(vec(Math.sin(angle) * length * 0.5, Math.cos(angle) * length * 0.5, (random() - 0.5) * 0.03));
    const b = a.clone().add(vec(Math.sin(mid) * length * 0.5, Math.cos(mid) * length * 0.5, 0));
    g.tube([from, a, b], [radius, radius * 0.86, radius * 0.7], [level, level + 0.5, level + 1].map((k) => k / 6), { sides: 4, bend: 0.16 });
    if (level === 5) return;
    for (const side of [-1, 1]) grow(b, mid + side * (0.3 + random() * 0.16), length * 0.84, radius * 0.72, level + 1);
  };
  grow(vec(0, -0.06, 0), 0, 0.26, 0.05, 0);
  return g.done();
}

function weed(random) {
  const g = growth();
  for (let k = 0; k < 9; k++) {
    const [a, r, h] = [random() * TAU, random() * 0.16, 0.55 + random() * 0.45];
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    let last = null;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const wide = 0.034 * (1 - t ** 3) + 0.003;
      const [x, z] = [dx * (r + 0.2 * t * t), dz * (r + 0.2 * t * t)];
      const now = [-1, 1].map((s) => g.put(vec(x - dz * wide * s, t * h - 0.04, z + dx * wide * s), t * 0.7, 0.2 * t * t));
      if (last) {
        g.face(last[0], last[1], now[0]);
        g.face(last[1], now[1], now[0]);
      }
      last = now;
    }
  }
  return g.done();
}

function anemone(random) {
  const g = growth();
  g.tube([vec(0, -0.08, 0), vec(0, 0.2, 0), vec(0, 0.36, 0)], [0.4, 0.34, 0.42], [0, 0.1, 0.25], { sides: 14 });
  for (let k = 0; k < 40; k++) {
    const r = 0.4 * Math.sqrt((k + 0.5) / 40);
    const a = k * 2.399963; // the golden angle spreads them evenly
    const d = vec(Math.cos(a) * r * 2.1, 1, Math.sin(a) * r * 2.1).normalize();
    const from = vec(Math.cos(a) * r, 0.36, Math.sin(a) * r);
    const path = [0, 0.33, 0.66, 1].map((t) => from.clone().addScaledVector(d, t * (0.5 + random() * 0.18)).add(vec(d.x * 0.12 * t * t, 0, d.z * 0.12 * t * t)));
    g.tube(path, [0.045, 0.04, 0.036, 0.042], [0.25, 0.5, 0.75, 1], { sides: 5, bend: 0.12 });
  }
  return g.done();
}

/** A boulder: a ball with pieces cut off it. */
function rock(random) {
  const g = growth();
  const [rows, around] = [16, 34];
  const cuts = Array.from({ length: 13 }, () => ({ n: vec(random() * 2 - 1, random() * 1.2 - 0.15, random() * 2 - 1).normalize(), at: 0.66 + random() * 0.24 }));
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j < around; j++) {
      const [up, a] = [-0.4 + (i / rows) * (Math.PI / 2 + 0.4), (j / around) * TAU];
      const n = vec(Math.cos(up) * Math.cos(a), Math.sin(up), Math.cos(up) * Math.sin(a));
      const r = cuts.reduce((least, c) => Math.min(least, c.at / Math.max(0.001, n.dot(c.n))), 1);
      g.put(vec(n.x * r * 1.2, n.y * r * 1.16, n.z * r), 0.22 + 0.36 * Math.max(0, n.y * r), 0);
      if (i === rows) continue;
      const [b, c] = [i * around + j, i * around + ((j + 1) % around)];
      g.face(b, b + around, c);
      g.face(c, b + around, c + around);
    }
  }
  return g.done();
}

/** A starfish, flat on the ground. */
function star() {
  const g = growth();
  const [rows, around] = [7, 50];
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j < around; j++) {
      const [out, a] = [i / rows, (j / around) * TAU];
      const arm = 0.34 + 0.66 * Math.abs(Math.cos(2.5 * a)) ** 2.2;
      g.put(vec(Math.cos(a) * arm * out, 0.02 + 0.2 * (1 - out ** 1.7) * (0.45 + 0.55 * arm), Math.sin(a) * arm * out), 0.72 - 0.3 * out, 0);
      if (i === rows) continue;
      const [b, c] = [i * around + j, i * around + ((j + 1) % around)];
      g.face(b, c, b + around);
      g.face(c, c + around, b + around);
    }
  }
  return g.done();
}

const SHAPES = { staghorn, table, brain, sponge, fan, weed, anemone, rock, star };
const INKS = { red: 0xe2553a, rose: 0xf0a08a, sand: 0xe8bb5c, shell: 0xf3e6cf, iris: 0x7f7cf0, sky: 0x7fd3f7, moss: 0x4f9a86, stone: 0x8aa0aa };

// Where things grow: kind, x, z, height, ink, and how high above the sand for what sits on a rock.
// The front of the cut is z = 1.95 and the ship lies from (-3.1, 1.2) to (3.1, -1.2). Left of x = -4.8 the page's own words are over the water, so
// only low things grow in front there.
const PLACES = [
  // in the open water ahead of the bow
  ["staghorn", -4.05, 1.2, 0.5, "red"], ["table", -3.5, 1.58, 0.27, "sand"], ["fan", -4.55, 0.55, 0.66, "iris"],
  ["brain", -3.86, 1.74, 0.15, "rose"], ["anemone", -4.5, 1.62, 0.24, "rose"], ["weed", -4.86, 0.9, 0.62, "moss"], ["sponge", -3.3, 0.1, 0.36, "iris"],
  // under the keel
  ["table", -1.9, 0.62, 0.26, "rose"], ["staghorn", -0.85, 0.42, 0.34, "sky"], ["brain", 0.15, 0.55, 0.19, "sand"],
  ["staghorn", 1.15, 0.05, 0.36, "sand"], ["sponge", 1.95, -0.35, 0.3, "red"], ["table", 2.6, -0.75, 0.26, "iris"],
  // between the hull and the cut
  ["brain", -0.35, 1.66, 0.14, "shell"], ["staghorn", 0.62, 1.52, 0.27, "rose"], ["anemone", 1.5, 1.5, 0.23, "sky"],
  ["table", 2.2, 1.3, 0.28, "red"], ["fan", 3.0, 0.72, 0.6, "red"], ["brain", 2.72, 1.66, 0.17, "sand"], ["weed", 3.25, 1.2, 0.5, "moss"],
  // low, on the left
  ["brain", -5.6, 1.62, 0.15, "sand"], ["staghorn", -6.5, 1.3, 0.28, "rose"], ["table", -7.5, 1.5, 0.2, "sky"], ["weed", -8.3, 0.7, 0.36, "moss"], ["brain", -8.8, 1.4, 0.16, "red"],
  // far off, already blue
  ["rock", -7.9, -3.0, 0.7, "stone"], ["fan", -7.6, -2.7, 0.62, "iris", 0.5], ["weed", -9.6, -2.5, 0.8, "moss"], ["sponge", -11.4, -3.1, 0.7, "shell"],
  ["fan", -2.4, -2.9, 0.95, "rose"], ["staghorn", -5.6, -2.4, 0.7, "shell"], ["table", -0.3, -3.4, 0.6, "sand"], ["weed", -3.9, -2.0, 0.95, "moss"], ["sponge", 1.5, -2.8, 0.7, "shell"], ["weed", 3.6, -2.6, 0.9, "moss"],
  // past the stern, ankle deep at first
  ["brain", 4.1, 1.64, 0.14, "iris"], ["staghorn", 4.55, 0.8, 0.4, "rose"], ["anemone", 5.2, 1.4, 0.25, "red"], ["table", 5.75, 0.35, 0.38, "sand"], ["weed", 5.1, -0.5, 0.74, "moss"],
  ["star", 4.75, 1.7, 0.13, "red"],
  // a rock with a garden on it
  ["rock", 7.3, -0.25, 0.6, "stone"], ["rock", 8.35, -0.75, 0.98, "stone"], ["rock", 6.6, 0.45, 0.28, "stone"], ["rock", 9.2, 0.1, 0.36, "stone"],
  ["fan", 7.1, -0.05, 0.6, "iris", 0.44], ["staghorn", 7.62, -0.1, 0.3, "red", 0.5], ["sponge", 8.55, -0.55, 0.42, "rose", 0.86], ["table", 8.05, -0.7, 0.3, "sky", 0.86], ["brain", 9.2, 0.18, 0.13, "sand", 0.34], ["star", 6.62, 0.62, 0.12, "sand", 0.22],
  ["staghorn", 6.25, 1.3, 0.33, "sky"], ["brain", 7.05, 1.55, 0.17, "red"], ["anemone", 7.95, 1.15, 0.27, "rose"], ["sponge", 8.7, 1.3, 0.3, "sand"], ["weed", 9.75, 0.7, 0.62, "moss"], ["star", 9.35, 1.66, 0.13, "iris"],
  // and more of it where only a wide screen gets to
  ["table", 10.4, 1.1, 0.32, "red"], ["staghorn", 11.3, 0.7, 0.46, "sand"], ["brain", 11.9, 1.55, 0.19, "shell"], ["rock", 12.9, -0.1, 0.72, "stone"], ["fan", 12.7, 0.15, 0.56, "red", 0.56], ["anemone", 13.6, 1.1, 0.26, "sky"], ["weed", 14.6, 0.4, 0.7, "moss"],
  ["staghorn", -9.8, 1.0, 0.3, "sand"], ["brain", -10.9, 1.55, 0.16, "iris"], ["table", -12.0, 1.1, 0.24, "rose"], ["weed", -13.2, 0.5, 0.42, "moss"],
  // far off on that side
  ["sponge", 5.3, -3.0, 0.7, "shell"], ["weed", 6.5, -3.3, 1.0, "moss"], ["staghorn", 9.9, -2.9, 0.78, "shell"], ["rock", 11.0, -3.6, 1.05, "stone"], ["table", 10.8, -3.4, 0.6, "sand", 0.9], ["fan", 12.4, -2.7, 0.9, "rose"], ["weed", 13.8, -3.0, 1.0, "moss"],
];

// Loops the swimmers follow: x, depth as a share of the water, z. They stay clear of the hull.
const loop = (...points) => new THREE.CatmullRomCurve3(points.map(([x, y, z]) => vec(x, y, z)), true, "catmullrom", 0.6);
const SCHOOL_WAY = loop([-4.05, 0.42, 1.15], [-4.35, 0.5, -0.5], [-1.6, 0.6, -2.5], [2.0, 0.56, -2.9], [4.5, 0.45, -1.5], [2.2, 0.62, -3.9], [-2.6, 0.55, -3.7], [-5.0, 0.4, -1.3]);
const TURTLE_WAY = loop([-8.6, 0.8, 0.9], [-6.4, 0.77, 1.35], [-4.7, 0.62, 1.3], [-3.9, 0.4, 0.3], [-4.5, 0.34, -1.7], [-6.4, 0.42, -2.9], [-8.8, 0.56, -2.1], [-9.8, 0.7, -0.6]);
// The rocks past the stern have their own: a second school in and out of them, and a ray above.
const ROCK_WAY = loop([5.0, 0.6, 0.95], [6.7, 0.42, 1.35], [8.9, 0.36, 0.55], [10.9, 0.5, 0.1], [10.2, 0.42, -1.9], [7.4, 0.36, -1.7], [5.7, 0.5, -0.8]);
const RAY_WAY = loop([4.9, 0.34, 0.7], [7.4, 0.27, 1.1], [10.6, 0.33, 0.9], [12.6, 0.45, -0.7], [10.0, 0.36, -2.6], [6.4, 0.3, -2.2]);

function fishGeometry() {
  const g = growth();
  const [rings, sides] = [11, 8];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings; // 0 at the nose
    const h = 0.17 * Math.sin(Math.PI * t ** 0.62) ** 0.8 + 0.022;
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU;
      g.put(vec(0.5 - t * 0.86, Math.cos(a) * h, Math.sin(a) * h * 0.48), Math.cos(a) * 0.5 + 0.5, t);
      if (i === rings) continue;
      const [b, c] = [i * sides + k, i * sides + ((k + 1) % sides)];
      g.face(b, c, b + sides);
      g.face(c, c + sides, b + sides);
    }
  }
  const fin = (points, tip) => {
    const ids = points.map(([x, y]) => g.put(vec(x, y, 0), tip, 0.5 - x));
    for (let k = 1; k < ids.length - 1; k++) g.face(ids[0], ids[k], ids[k + 1]);
  };
  fin([[-0.33, 0], [-0.62, 0.19], [-0.52, 0]], 0.9);
  fin([[-0.33, 0], [-0.52, 0], [-0.62, -0.19]], 0.9);
  fin([[0.16, 0.15], [-0.04, 0.26], [-0.2, 0.12]], 0.9);
  return g.done();
}

function buildTurtle(uniforms) {
  const skin = (color, opts = {}) => submerge(new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...opts }), uniforms);
  const [shell, soft] = [skin(0x9a7440), skin(0x86a884)];
  const plates = submerge(new THREE.MeshStandardMaterial({ color: 0xc09352, roughness: 0.7 }), uniforms, {
    fragmentBody: `
      // The plates of the shell: a honeycomb of dark seams.
      vec2 h = vLocal.xz * vec2(1.0, 1.1547) * 7.5; vec2 a = mod(h, vec2(1.0, 1.7320508)) - vec2(0.5, 0.8660254), b = mod(h + vec2(0.5, 0.8660254), vec2(1.0, 1.7320508)) - vec2(0.5, 0.8660254);
      vec2 c = dot(a, a) < dot(b, b) ? a : b; c = abs(c);
      diffuseColor.rgb *= 1.0 - 0.55 * smoothstep(0.40, 0.47, max(c.x, dot(c, vec2(0.5, 0.8660254))));`,
  });
  const group = new THREE.Group();
  const add = (material, [sx, sy, sz], [x, y, z]) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12).scale(sx, sy, sz), material);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  add(plates, [0.3, 0.13, 0.24], [0, 0.02, 0]);
  add(shell, [0.31, 0.06, 0.25], [0, -0.01, 0]);
  const head = add(soft, [0.085, 0.06, 0.06], [0.37, 0.01, 0]);
  const flippers = [[0.17, 0.2, 1], [0.17, 0.2, -1], [-0.22, 0.13, 1], [-0.22, 0.13, -1]].map(([x, long, side], i) => {
    const joint = new THREE.Group();
    joint.position.set(x, -0.01, side * 0.19);
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8).scale(0.065, 0.016, long).translate(0, 0, side * long * 0.9), soft);
    joint.add(m);
    group.add(joint);
    return { joint, side, front: i < 2 };
  });
  return {
    group,
    /** `tuck` 0..1 pulls head and flippers in. */
    paddle(stroke, tuck) {
      head.position.x = 0.37 - 0.15 * tuck;
      for (const { joint, side, front } of flippers) {
        joint.rotation.set(side * (front ? 0.5 : 0.22) * Math.sin(stroke + (front ? 0 : 1.2)) * (1 - tuck), side * (front ? 0.75 : 0.9), 0);
        joint.scale.setScalar(1 - 0.72 * tuck);
      }
    },
  };
}

// ---------------------------------------------------------------- the living part

/** `keelOf(x, z)` says how far a point is from the ship's footprint, 0 underneath it. */
export function buildReef(uniforms, { groundAt, keelOf, shadows = true }) {
  const group = new THREE.Group();
  const random = seeded(20261229);

  const material = submerge(new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), uniforms, {
    vertexHead: "attribute float aTip; attribute float aSoft; attribute vec4 aLife; varying float vTip; varying vec4 vLife;",
    // aLife is: phase, pulled in after a touch, hurt, glow.
    vertexBody: `
      vTip = aTip; vLife = aLife;
      float still = 1.0 - 0.8 * aLife.z;
      transformed.x += aSoft * still * (sin(uTime * 1.25 + aLife.x * 40.0 + transformed.y * 2.2) + 0.5);
      transformed.z += aSoft * still * 0.6 * cos(uTime * 0.95 + aLife.x * 57.0 + transformed.y * 1.7);
      float ends = min(aTip, 1.0);
      transformed.xz *= 1.0 - 0.5 * aLife.y * ends;
      transformed.y *= 1.0 - 0.34 * aLife.y;`,
    fragmentHead: "varying float vTip; varying vec4 vLife;",
    fragmentBody: `
      float ends = min(vTip, 1.0);
      vec3 alive = diffuseColor.rgb * mix(0.5, 1.05, smoothstep(0.0, 0.65, ends));
      alive = mix(alive, vec3(1.0, 0.95, 0.86), 0.6 * smoothstep(0.72, 1.0, ends));
      // Hurt coral bleaches: first the colour goes, then there is only bone.
      diffuseColor.rgb = mix(alive, vec3(0.80, 0.79, 0.74) * mix(0.62, 1.0, ends), vLife.z);
      if (vTip > 1.4) diffuseColor.rgb *= 0.22;`,
    fragmentTail: `
      float shine = vLife.w * (0.35 + 0.65 * ends) + uDusk * 0.16 * ends * ends * (1.0 - vLife.z) * (0.75 + 0.25 * sin(uTime * 1.4 + vLife.x * 50.0));
      gl_FragColor.rgb += mix(vec3(0.20, 0.42, 1.0), vec3(0.42, 0.92, 1.0), ends) * shine * (0.34 + 0.5 * uDusk);`,
  });

  const corals = PLACES.map(([kind, x, z, size, ink, lift = 0]) => {
    const away = keelOf(x, z);
    return {
      kind, x, z, size, away, lift,
      ink: INKS[ink],
      turn: kind === "fan" ? (random() - 0.5) * 0.7 : random() * TAU,
      phase: random(),
      reach: 1 - THREE.MathUtils.smoothstep(away, 0.1, 2.7), // how much of a blow gets here
      grown: 0, crush: 1, shake: 0, shut: 0, hurt: 0, glow: 0, seen: false, look: Number.NaN,
    };
  });
  const beds = Object.entries(SHAPES).map(([kind, shape]) => {
    const own = corals.filter((c) => c.kind === kind);
    const geometry = shape(random);
    const life = new THREE.InstancedBufferAttribute(new Float32Array(own.length * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aLife", life);
    const mesh = new THREE.InstancedMesh(geometry, material, own.length);
    own.forEach((c, i) => mesh.setColorAt(i, new THREE.Color(c.ink)));
    mesh.castShadow = shadows && kind !== "weed";
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { own, mesh, life };
  });

  // ---- fish: two small schools, and a few that live in the anemones
  const schools = [
    { way: SCHOOL_WAY, at: random(), ink: 0x2e7fb0, hide: vec(-7.0, 0.52, -1.9) },
    { way: ROCK_WAY, at: random(), ink: 0xf4b62e, hide: vec(13.4, 0.45, -1.4) },
  ];
  const homes = corals.filter((c) => c.kind === "anemone");
  const fish = Array.from({ length: 36 }, (_, i) => {
    const school = schools[i < 15 ? 0 : i < 28 ? 1 : 2];
    const [a, r] = [random() * TAU, Math.sqrt(random())];
    return {
      school,
      home: school ? null : homes[i % homes.length],
      lag: random() * 0.018,
      off: vec((random() - 0.5) * 1.0, Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.34),
      size: (school ? 0.17 : 0.14) + random() * 0.04,
      phase: random() * TAU,
      pos: null,
      vel: vec(0, 0, 0),
      scare: 0,
      turn: new THREE.Quaternion(),
    };
  });
  const fishBody = fishGeometry();
  const fishLife = new THREE.InstancedBufferAttribute(new Float32Array(fish.length * 2), 2).setUsage(THREE.DynamicDrawUsage);
  fishBody.setAttribute("aSwim", fishLife);
  const shoal = new THREE.InstancedMesh(
    fishBody,
    submerge(new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide }), uniforms, {
      vertexHead: "attribute float aTip; attribute float aSoft; attribute vec2 aSwim; varying float vTip;",
      vertexBody: "vTip = aTip; transformed.z += sin(aSwim.x - transformed.x * 5.0) * 0.12 * aSoft * aSoft * aSwim.y;",
      fragmentHead: "varying float vTip;",
      fragmentBody: `
        // Those of the anemones wear two white bands. The schools are silver or pale below.
        if (diffuseColor.r > 3.0 * diffuseColor.g) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 0.96, 0.9), max(smoothstep(0.05, 0.035, abs(vLocal.x - 0.2)), smoothstep(0.045, 0.03, abs(vLocal.x + 0.12))));
        else diffuseColor.rgb = mix(vec3(0.93, 0.97, 1.0), diffuseColor.rgb, smoothstep(0.5, 0.78, vTip));
        diffuseColor.rgb *= 1.0 - 0.85 * smoothstep(0.034, 0.024, length(vLocal.xy - vec2(0.37, 0.035)));`,
    }),
    fish.length,
  );
  shoal.frustumCulled = false;
  fish.forEach((f, i) => shoal.setColorAt(i, new THREE.Color(f.school?.ink ?? 0xe8623c)));
  group.add(shoal);

  const turtle = buildTurtle(uniforms);
  const swimmer = { way: random(), tuck: 0, hide: 0, stroke: 0, pos: vec(0, 0, 0), at: vec(0, 0, 0) };
  turtle.group.scale.setScalar(0.92);
  group.add(turtle.group);

  // A ray, the same one that lives further down.
  const stroke = { value: 0 };
  const ray = new THREE.Mesh(
    manta(),
    submerge(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), { ...uniforms, uStroke: stroke }, {
      vertexHead: "uniform float uStroke;",
      vertexBody: "float wing = abs(transformed.z) / 2.7; transformed.y += 1.05 * pow(wing, 1.7) * sin(uStroke - wing * 1.5) + 0.1 * sin(uStroke);",
    }),
  );
  ray.scale.setScalar(0.19);
  ray.frustumCulled = false;
  group.add(ray);
  let glide = random();

  // ---- bubbles, and the pieces that break off
  const BUBBLES = 26;
  const bubbles = Array.from({ length: BUBBLES }, () => ({ pos: vec(0, -99, 0), rise: 0, phase: random() * TAU, size: 0 }));
  const bubbleMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.6, depthWrite: false }),
    BUBBLES,
  );
  bubbleMesh.frustumCulled = false;
  bubbleMesh.renderOrder = 1;
  group.add(bubbleMesh);
  let nextBubble = 0;
  function blow(at, count) {
    for (let k = 0; k < count; k++) {
      const b = bubbles[nextBubble++ % BUBBLES];
      b.pos.set(at.x + (Math.random() - 0.5) * 0.3, at.y + Math.random() * 0.12, Math.min(at.z + (Math.random() - 0.5) * 0.3, 1.86));
      b.rise = 0.35 + Math.random() * 0.4;
      b.size = 0.012 + Math.random() * 0.02;
    }
  }

  const PIECES = 48;
  const pieces = Array.from({ length: PIECES }, () => ({ pos: vec(0, -99, 0), vel: vec(0, 0, 0), spin: vec(Math.random(), Math.random(), Math.random()).normalize(), angle: 0, size: 0, rest: true }));
  const rubble = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.6, 2.4, 6), submerge(new THREE.MeshStandardMaterial({ roughness: 0.9 }), uniforms), PIECES);
  rubble.frustumCulled = false;
  pieces.forEach((_, i) => rubble.setColorAt(i, new THREE.Color(0xffffff)));
  group.add(rubble);
  function shatter() {
    const near = corals.filter((c) => c.reach > 0.5 && c.kind !== "weed" && c.grown > 0.5);
    if (!near.length) return;
    pieces.forEach((p, i) => {
      const c = near[i % near.length];
      p.pos.set(c.x + (Math.random() - 0.5) * 0.4, c.ground + 0.08, Math.min(c.z + (Math.random() - 0.5) * 0.4, 1.8));
      p.vel.set((Math.random() - 0.5) * 1.5, 0.5 + Math.random() * 1.0, (Math.random() - 0.3) * 0.9);
      p.size = 0.016 + Math.random() * 0.02;
      p.rest = false;
      rubble.setColorAt(i, new THREE.Color(c.ink));
    });
    rubble.instanceColor.needsUpdate = true;
  }

  // ---- state ---------------------------------------------------------------
  let shock = -1; // how far it has travelled since the ship ran aground, -1 when there is none
  let wasAground = false;
  let fled = 0; // the fish near the ship stay away while it is aground
  let fright = 0; // those further off come back sooner
  let murk = 0;
  const pulses = []; // rings of light that run over the reef from where it was touched
  const pointer = { on: false, ray: new THREE.Ray() };

  const matrix = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const want = new THREE.Vector3();
  const UP = vec(0, 1, 0);

  function strike() {
    shock = 0;
    fled = fright = 1;
    shatter();
    for (const c of corals) if (c.reach > 0.55 && c.grown > 0.5) blow({ x: c.x, y: c.ground + 0.1, z: c.z }, 1);
  }

  /** `known` is how far to the right the bed has been measured, `keel` how deep the ship sits. */
  function update(dt, { time, snap = false, known, floor, keel, aground }) {
    const room = clamp((floor - 0.35) / 0.8); // no reef on dry ground
    if (aground && !wasAground && room > 0) {
      if (snap) shock = 99;
      else strike();
    }
    if (!aground) shock = -1;
    wasAground = aground;
    if (shock >= 0) shock += dt * 2.6;
    murk += ((aground && room > 0 ? 1 : 0) - murk) * (snap ? 1 : ease(dt, aground ? 2.6 : 0.7));
    uniforms.uMurk.value = murk;
    fled = aground ? 1 : Math.max(0, fled - dt / 2.5);
    fright = Math.max(0, fright - dt / 2.8);

    for (let k = pulses.length - 1; k >= 0; k--) {
      pulses[k].r += dt * 2.4;
      if (pulses[k].r > 7) pulses.splice(k, 1);
    }

    for (const { own, mesh, life } of beds) {
      let stirs = false;
      own.forEach((c, i) => {
        c.ground = groundAt(c.x, c.z) + c.lift * c.grown;
        const wanted = c.x < known - 0.05 ? room : 0;
        if (wanted > 0 && !c.seen && !snap) c.glow = Math.max(c.glow, uniforms.uSonar.value); // the sounding lights it up
        c.seen = wanted > 0;
        c.grown += (wanted - c.grown) * (snap ? 1 : ease(dt, wanted > c.grown ? 4.5 : 9));
        // Under the hull there is only so much height.
        const height = c.size * c.grown;
        const space = c.away < 0.12 ? -keel - c.ground : Number.POSITIVE_INFINITY;
        const crush = clamp(space / Math.max(height, 0.01), 0.14, 1);
        c.crush += (crush - c.crush) * (snap ? 1 : ease(dt, crush < c.crush ? 18 : 1.1));
        const hit = shock > c.away ? c.reach : 0;
        if (hit > 0 && c.hurt < hit * 0.4 && c.shake < 0.05 && !snap) c.shake = hit;
        c.hurt += (Math.max(hit, clamp(1.15 - c.crush * 1.3)) - c.hurt) * (snap ? 1 : ease(dt, hit > c.hurt ? 2.2 : 0.55));
        c.shake *= 1 - ease(dt, 1.9);
        c.shut = Math.max(0, c.shut - dt / 1.7);
        c.glow *= 1 - ease(dt, 1.5);
        for (const p of pulses) {
          const far = Math.hypot(c.x - p.x, c.z - p.z) - p.r;
          c.glow = Math.max(c.glow, p.power * Math.exp(-far * far * 9) * Math.exp(-p.r * 0.32));
        }
        const shut = Math.sin(Math.min(1, c.shut * 1.15) * Math.PI * 0.5) ** 2;
        // The current moves them on the graphics chip. It only has to hear of those that have changed.
        const look = 2000 * c.ground + 2300 * height + 510 * c.crush + 310 * shut + 190 * c.hurt + 170 * c.glow;
        if (c.shake < 1e-3 && Math.abs(look - c.look) < 1) return;
        c.look = look;
        stirs = true;
        life.setXYZW(i, c.phase, shut, c.hurt, c.glow);

        quat.setFromAxisAngle(UP, c.turn);
        const tilt = (1 - c.crush) * 0.55 * (c.phase > 0.5 ? 1 : -1) + c.shake * 0.42 * Math.sin(time * 24 + c.phase * 9);
        quat.premultiply(lean.setFromAxisAngle(axis.set(Math.cos(c.phase * TAU), 0, Math.sin(c.phase * TAU)), tilt));
        const wide = height * (1 + 0.45 * (1 - c.crush));
        mesh.setMatrixAt(i, matrix.compose(place.set(c.x, c.ground, c.z), quat, scale.set(wide, height * c.crush, wide)));
      });
      if (!stirs) continue;
      mesh.instanceMatrix.needsUpdate = true;
      life.needsUpdate = true;
    }

    for (const s of schools) s.at = (s.at + (dt * 0.42) / s.way.getLength()) % 1;
    const sizeOf = clamp((floor - 0.7) / 0.5);
    fish.forEach((f, i) => {
      if (f.home) {
        const a = time * 0.7 + f.phase;
        const hide = Math.max(f.home.shut, f.scare > 0.4 ? 1 : 0, fled);
        want.set(f.home.x + Math.cos(a) * 0.36, f.home.ground + 0.34 + 0.07 * Math.sin(a * 1.7), Math.min(f.home.z + Math.sin(a) * 0.24, 1.8));
        if (hide > 0.3) want.set(f.home.x, f.home.ground + 0.1, f.home.z);
      } else {
        // After a blow they keep close together, some way off.
        const { way, at, hide } = f.school;
        if ((way === SCHOOL_WAY ? fled : fright) > 0) want.copy(hide).x += 0.5 * Math.sin(time * 0.35);
        else way.getPointAt((at + f.lag + 1) % 1, want);
        want.y *= -floor;
        want.add(f.off);
        want.y += 0.03 * Math.sin(time * 1.6 + f.phase);
      }
      if (!f.pos || snap) f.pos = want.clone();
      aim.subVectors(want, f.pos);
      const far = aim.length();
      const top = f.home ? 0.9 : fright > 0 ? 5 : 1.1 + f.scare * 2.4;
      aim.multiplyScalar(Math.min(1, (far * 1.8) / Math.max(top, 0.01)) * (top / Math.max(far, 0.001)));
      f.vel.lerp(aim, ease(dt, f.scare > 0.1 ? 1.4 : 3.2));
      // A mouse in the water is something to swim around.
      if (pointer.on) {
        pointer.ray.closestPointToPoint(f.pos, place);
        aim.subVectors(f.pos, place);
        const d = aim.length();
        if (d < 0.55) f.vel.addScaledVector(aim.divideScalar(Math.max(d, 0.05)), (0.55 - d) * dt * 26);
      }
      f.scare = Math.max(0, f.scare - dt / 1.6);
      f.pos.addScaledVector(f.vel, dt);
      f.pos.z = Math.min(f.pos.z, 1.82);
      f.pos.y = clamp(f.pos.y, groundAt(f.pos.x, f.pos.z) + 0.06, -0.14);
      const speed = f.vel.length();
      if (speed > 0.02) {
        aim.copy(f.vel).divideScalar(speed);
        aim.y *= 0.6;
        // Turned about the vertical first, so nobody swims on their side.
        quat.setFromAxisAngle(UP, Math.atan2(-aim.z, aim.x));
        quat.multiply(lean.setFromAxisAngle(axis.set(0, 0, 1), Math.asin(clamp(aim.y, -0.7, 0.7))));
        f.turn.slerp(quat, snap ? 1 : ease(dt, 7));
      }
      f.phase += dt * (5 + speed * 9);
      fishLife.setXY(i, f.phase, 0.5 + Math.min(1, speed * 0.5));
      const s = f.size * sizeOf * (f.home ? f.home.grown : 1);
      shoal.setMatrixAt(i, matrix.compose(f.pos, f.turn, scale.set(s, s, s)));
    });
    shoal.instanceMatrix.needsUpdate = true;
    fishLife.needsUpdate = true;

    swimmer.tuck = Math.max(0, swimmer.tuck - dt / 2.6);
    const tuck = Math.min(1, swimmer.tuck * 2.5);
    swimmer.way = (swimmer.way + (dt * 0.26 * (1 - tuck) * (1 + fled * 3)) / 15.5) % 1;
    swimmer.stroke += dt * (1.7 + fled * 4) * (1 - tuck);
    TURTLE_WAY.getPointAt(swimmer.way, swimmer.pos);
    TURTLE_WAY.getTangentAt(swimmer.way, aim);
    turtle.group.position.set(swimmer.pos.x, -floor * swimmer.pos.y + 0.03 * Math.sin(swimmer.stroke) - 0.07 * tuck, swimmer.pos.z);
    turtle.group.rotation.set(0.1 * Math.sin(swimmer.stroke * 0.5), Math.atan2(-aim.z, aim.x), 0, "YXZ");
    turtle.group.visible = floor > 1;
    turtle.paddle(swimmer.stroke, tuck);

    glide = (glide + (dt * (0.3 + fright * 0.9)) / RAY_WAY.getLength()) % 1;
    stroke.value += dt * (1.5 + fright * 3);
    RAY_WAY.getPointAt(glide, ray.position);
    RAY_WAY.getTangentAt(glide, aim);
    RAY_WAY.getTangentAt((glide + 0.02) % 1, want);
    const bank = clamp((want.x * aim.z - want.z * aim.x) * 5, -0.6, 0.6); // it leans into its turns
    ray.position.y *= -floor;
    ray.rotation.set(-bank, Math.atan2(-aim.z, aim.x) + Math.PI, 0.05 * Math.sin(stroke.value), "YXZ");
    ray.visible = floor > 1 && known > 4;

    bubbles.forEach((b, i) => {
      if (b.size > 0) {
        b.pos.y += b.rise * dt;
        b.pos.x += Math.sin(time * 4 + b.phase) * dt * 0.1;
        if (b.pos.y > -0.03) b.size = 0;
      }
      bubbleMesh.setMatrixAt(i, matrix.compose(b.pos, quat.identity(), scale.setScalar(b.size)));
    });
    bubbleMesh.instanceMatrix.needsUpdate = true;

    pieces.forEach((p, i) => {
      if (!p.rest) {
        p.vel.y -= dt * 1.5;
        p.vel.multiplyScalar(1 - dt * 0.9);
        p.pos.addScaledVector(p.vel, dt);
        p.angle += dt * p.vel.length() * 7;
        const ground = groundAt(p.pos.x, p.pos.z) + p.size * 0.6;
        if (p.pos.y < ground) {
          p.pos.y = ground;
          p.rest = p.vel.y > -0.25;
          p.vel.set(p.vel.x * 0.4, -p.vel.y * 0.25, p.vel.z * 0.4);
        }
      } else if (!aground) p.size *= 1 - ease(dt, 1.2); // the sand covers them again
      rubble.setMatrixAt(i, matrix.compose(p.pos, quat.setFromAxisAngle(p.spin, p.angle), scale.setScalar(p.size)));
    });
    rubble.instanceMatrix.needsUpdate = true;
    rubble.visible = pieces.some((p) => p.size > 1e-4);
    bubbleMesh.visible = bubbles.some((b) => b.size > 0);
  }

  const middle = new THREE.Vector3();
  const middleOf = (c) => middle.set(c.x, c.ground + c.size * c.grown * 0.55, c.z);
  /** What a ray from the camera meets: how close it comes, compared with the size of the thing. */
  function under(ray) {
    let best = null;
    for (const c of corals) {
      if (c.grown < 0.5 || c.kind === "rock") continue;
      const near = Math.sqrt(ray.distanceSqToPoint(middleOf(c))) / (c.size * 0.62 + 0.09);
      if (near < 1 && (!best || near < best.near)) best = { near, coral: c };
    }
    return best;
  }

  return {
    group,
    update,
    /** A click or a tap. Returns true when something down there noticed. */
    touch(ray, floor) {
      const hit = under(ray);
      const at = new THREE.Vector3();
      if (hit) at.copy(middleOf(hit.coral));
      else {
        // Open water: take the point in the plane the school swims through.
        const t = (1.2 - ray.origin.z) / ray.direction.z;
        at.copy(ray.origin).addScaledVector(ray.direction, t);
      }
      if (at.y > -0.05 || at.y < -floor - 0.25) return false;
      for (const c of corals) {
        if (c.grown > 0.5 && c.kind !== "rock" && Math.sqrt(ray.distanceSqToPoint(middleOf(c))) < c.size * 0.62 + 0.2) c.shut = 1;
      }
      pulses.push({ x: at.x, z: at.z, r: 0, power: 1 });
      blow(at, hit ? 9 : 6);
      for (const f of fish) {
        ray.closestPointToPoint(f.pos, place);
        aim.subVectors(f.pos, place);
        const d = aim.length();
        if (d > 1.5) continue;
        f.vel.addScaledVector(aim.divideScalar(Math.max(d, 0.05)), 2.6 * (1 - d / 1.5));
        f.scare = 1;
      }
      if (Math.sqrt(ray.distanceSqToPoint(turtle.group.position)) < 0.5) swimmer.tuck = 1;
      return true;
    },
    /** Where the mouse is, or null when it is not over the water. Returns true over a coral. */
    look(ray) {
      pointer.on = Boolean(ray);
      if (!ray) return false;
      pointer.ray.copy(ray);
      return Boolean(under(ray)) || (turtle.group.visible && Math.sqrt(ray.distanceSqToPoint(turtle.group.position)) < 0.34);
    },
  };
}

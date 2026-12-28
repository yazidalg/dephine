// The animals and the wreck of the dive, built from cross sections. Every body lies along x with
// its head at the left, about as long as its name says, and is painted corner by corner.
import * as THREE from "three";

const TAU = Math.PI * 2;
const ink = new THREE.Color();
const mix = (a, b, t) => a + (b - a) * t;
export const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A smooth way through points of any size, `t` from 0 to 1. */
export function through(points, t, closed = false) {
  const n = points.length;
  const at = t * (closed ? n : n - 1);
  const i = Math.min(Math.floor(at), closed ? n - 1 : n - 2);
  const u = at - i;
  const pick = (k) => (closed ? points[(k + n) % n] : points[Math.min(n - 1, Math.max(0, k))]);
  const [a, b, c, d] = [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)];
  return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u ** 3));
}

/** Collects bodies, fins and rods into one painted geometry. */
export function mould() {
  const [pos, paint, index, jaw] = [[], [], [], []];
  let hinged = 0;
  const put = ([x, y, z], color) => {
    pos.push(x, y, z);
    ink.set(color);
    paint.push(ink.r, ink.g, ink.b);
    jaw.push(hinged);
    return pos.length / 3 - 1;
  };
  const rings = (count, sides, point, color, flip = false) => {
    const first = pos.length / 3;
    for (let i = 0; i <= count; i++) {
      for (let k = 0; k < sides; k++) put(point(i / count, (k / sides) * TAU), color(i / count, (k / sides) * TAU));
    }
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < sides; k++) {
        const [a, b] = [first + i * sides + k, first + i * sides + ((k + 1) % sides)];
        const [c, d] = [a + sides, b + sides];
        if (flip) index.push(a, c, b, b, c, d);
        else index.push(a, b, c, b, d, c);
      }
    }
  };
  const make = {
    put,
    face: (...ids) => index.push(...ids),
    /** What is made between `jaw(1)` and `jaw(0)` turns about the hinge of the mouth. */
    jaw(on) {
      hinged = on;
      return make;
    },
    /** `stations` are [x, top, bottom, half width] from nose to tail, `color(t, up)` paints them. */
    body(stations, color, { count = 40, sides = 22, groove = 0 } = {}) {
      rings(count, sides, (t, a) => {
        const [x, top, bottom, wide] = through(stations, t);
        const c = Math.cos(a);
        // Folds along the throat, as rorquals have them.
        const fold = groove && c < 0.05 && t < 0.5 ? 1 - groove * (0.5 + 0.5 * Math.cos(a * 26)) * Math.sin(Math.min(1, t * 2) * Math.PI) : 1;
        return [x, (c > 0 ? top : -bottom) * c * fold, Math.max(0, wide) * Math.sin(a) * fold];
      }, (t, a) => color(t, Math.cos(a)));
      return make;
    },
    /** A flat fin with a smooth outline. */
    fin(outline, color, steps = 26) {
      const edge = Array.from({ length: steps }, (_, i) => through(outline, i / steps, true));
      const [u, v, w] = [0, 1, 2].map((k) => Math.max(...edge.map((p) => p[k])) - Math.min(...edge.map((p) => p[k])));
      const flat = u <= v && u <= w ? [1, 2] : v <= u && v <= w ? [0, 2] : [0, 1];
      const ids = edge.map((p) => put(p, color));
      const faces = THREE.ShapeUtils.triangulateShape(edge.map((p) => new THREE.Vector2(p[flat[0]], p[flat[1]])), []);
      for (const f of faces) index.push(...f.map((k) => ids[k]));
      return make;
    },
    /** A rod along points, `radius(t)` thick. */
    rod(points, radius, color, { count = 14, sides = 7 } = {}) {
      const side = new THREE.Vector3();
      const up = new THREE.Vector3();
      const along = new THREE.Vector3();
      const at = (t) => new THREE.Vector3(...through(points, Math.min(1, Math.max(0, t))));
      rings(count, sides, (t, a) => {
        along.subVectors(at(t + 0.02), at(t - 0.02)).normalize();
        side.set(0.12, 0.31, 0.94).cross(along).normalize();
        up.crossVectors(along, side);
        const p = at(t).addScaledVector(side, Math.cos(a) * radius(t)).addScaledVector(up, Math.sin(a) * radius(t));
        return [p.x, p.y, p.z];
      }, (t) => (typeof color === "function" ? color(t) : color));
      return make;
    },
    ball([x, y, z], r, color, [sx, sy, sz] = [1, 1, 1]) {
      rings(10, 14, (t, a) => [x + Math.cos(t * Math.PI) * r * sx, y + Math.sin(t * Math.PI) * Math.cos(a) * r * sy, z + Math.sin(t * Math.PI) * Math.sin(a) * r * sz], () => color, true);
      return make;
    },
    box([x, y, z], [w, h, d], color, turn = 0) {
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      for (const [n, u, v] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) {
        for (const e of [1, -1]) {
          const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => {
            const [a, b, g] = [0, 1, 2].map((k) => (n[k] * e + u[k] * p + v[k] * q) * [w, h, d][k] * 0.5);
            return put([x + a * c - b * s, y + a * s + b * c, z + g], color);
          });
          if (e > 0) index.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
          else index.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
        }
      }
      return make;
    },
    done() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(paint, 3));
      if (jaw.includes(1)) g.setAttribute("aJaw", new THREE.Float32BufferAttribute(jaw, 1));
      g.setIndex(index);
      g.computeVertexNormals();
      return g;
    },
  };
  return make;
}

/** Dark back, pale belly, and a soft line between them. */
const shaded = (back, belly, at = -0.1, soft = 0.35) => (t, up) => {
  const k = Math.min(1, Math.max(0, (up - at + soft / 2) / soft));
  return new THREE.Color(belly).lerp(new THREE.Color(back), k * k * (3 - 2 * k));
};
const mirrored = (points) => points.map(([x, y, z]) => [x, y, -z]);

export function whale() {
  const [back, belly] = [0x4d7f9f, 0xe4eff2];
  const g = mould().body(
    [[-5.1, 0.04, -0.06, 0.06], [-4.7, 0.36, -0.42, 0.5], [-3.7, 0.66, -1.02, 0.92], [-2.2, 0.92, -1.42, 1.2], [-0.6, 1.02, -1.3, 1.2], [1.0, 0.9, -0.92, 0.94], [2.6, 0.6, -0.5, 0.56], [4.0, 0.33, -0.26, 0.27], [5.0, 0.16, -0.12, 0.11]],
    shaded(back, belly, -0.28, 0.4), { count: 64, sides: 78, groove: 0.075 },
  );
  const fluke = [[4.55, 0, 0.02], [4.85, 0.02, 0.5], [5.45, 0.04, 1.35], [6.0, 0.05, 2.0], [5.95, 0.04, 1.35], [5.65, 0.02, 0.62], [5.72, 0, 0.04]];
  const flipper = [[-2.75, -0.72, 0.95], [-2.35, -1.02, 1.6], [-1.5, -1.5, 2.45], [-0.8, -1.72, 2.72], [-1.15, -1.4, 2.2], [-1.75, -0.98, 1.45], [-2.0, -0.72, 0.98]];
  g.fin(fluke, back).fin(mirrored(fluke), back).fin(flipper, 0x6d9ab4).fin(mirrored(flipper), 0x6d9ab4);
  g.fin([[1.9, 0.66, 0], [2.45, 0.98, 0], [2.85, 1.04, 0], [2.7, 0.78, 0], [2.95, 0.5, 0], [2.3, 0.55, 0]], back);
  for (const z of [0.88, -0.88]) g.ball([-3.55, -0.18, z], 0.07, 0x0a1826);
  return g.done();
}

export const SHARK_HINGE = [-1.66, -0.2];
export function shark() {
  const [back, belly] = [0x5f8297, 0xe9f1f2];
  const g = mould().body(
    [[-2.7, 0.02, -0.02, 0.03], [-2.35, 0.17, -0.12, 0.2], [-1.7, 0.36, -0.3, 0.37], [-0.7, 0.5, -0.43, 0.44], [0.4, 0.42, -0.36, 0.34], [1.4, 0.22, -0.2, 0.17], [2.1, 0.11, -0.1, 0.08], [2.4, 0.07, -0.07, 0.05]],
    shaded(back, belly, -0.16, 0.16),
  );
  g.fin([[-0.75, 0.42, 0], [-0.35, 0.86, 0], [0.08, 1.16, 0], [0.12, 0.8, 0], [0.32, 0.4, 0], [-0.2, 0.36, 0]], back);
  g.fin([[1.35, 0.17, 0], [1.62, 0.36, 0], [1.68, 0.24, 0], [1.78, 0.12, 0]], back);
  g.fin([[2.2, 0.02, 0], [2.62, 0.52, 0], [3.2, 1.1, 0], [3.0, 0.55, 0], [2.72, 0.06, 0], [2.86, -0.3, 0], [3.02, -0.62, 0], [2.6, -0.34, 0]], back);
  const pectoral = [[-1.2, -0.2, 0.36], [-0.86, -0.38, 0.85], [-0.2, -0.62, 1.42], [-0.28, -0.44, 0.95], [-0.52, -0.24, 0.4]];
  g.fin(pectoral, back).fin(mirrored(pectoral), back);
  for (const z of [1, -1]) {
    g.ball([-2.02, 0.06, 0.285 * z], 0.042, 0x0a1826);
    for (let k = 0; k < 4; k++) g.rod([[-1.42 + k * 0.1, 0.13, 0.405 * z], [-1.38 + k * 0.1, -0.02, 0.425 * z], [-1.4 + k * 0.1, -0.15, 0.385 * z]], () => 0.011, 0x2f4a5c, { count: 4, sides: 4 });
  }
  // The mouth under the snout: a dark roof that stays, and a jaw with teeth that drops.
  const lip = (y, k) => [[-1.7, y - 0.05, 0.3 * k], [-2.08, y + 0.022, 0.23 * k], [-2.34, y + 0.09, 0], [-2.08, y + 0.022, -0.23 * k], [-1.7, y - 0.05, -0.3 * k]];
  g.fin(lip(-0.235, 0.94), 0x3a1a20, 18);
  g.jaw(1).rod(lip(-0.25, 1), () => 0.036, belly, { count: 18, sides: 6 }).fin(lip(-0.262, 0.96), 0x5c2a30, 18);
  for (let k = 0; k <= 8; k++) {
    const [x, y, z] = through(lip(-0.24, 0.94), k / 8);
    g.rod([[x, y, z], [x + 0.02, y + 0.075, z * 0.94]], (t) => 0.022 * (1 - t) + 0.002, 0xf7f3e6, { count: 2, sides: 4 });
  }
  return g.jaw(0).done();
}

/** The wings are one sheet with a top and a bottom, thick in the middle. */
export function manta() {
  const g = mould();
  const [across, along] = [40, 16];
  for (const side of [1, -1]) {
    const row = [];
    for (let i = 0; i <= across; i++) {
      const v = (i / across) * 2 - 1;
      const s = Math.abs(v);
      const front = mix(-1.15, 0.42, s ** 1.55);
      const chord = 2.05 * (1 - s) ** 0.72 + 0.05;
      row.push(Array.from({ length: along + 1 }, (_, k) => {
        const u = k / along;
        const thick = 0.27 * (1 - s) ** 1.3 * Math.sin(Math.PI * u ** 0.7) ** 0.8;
        const pale = side < 0 || (s > 0.1 && s < 0.36 && u < 0.3 && u > 0.12);
        return g.put([front + chord * u, side * thick, v * 2.7], pale ? 0xe6eff2 : 0x2b506d);
      }));
    }
    for (let i = 0; i < across; i++) {
      for (let k = 0; k < along; k++) {
        const [a, b, c, d] = [row[i][k], row[i][k + 1], row[i + 1][k], row[i + 1][k + 1]];
        if (side > 0) g.face(a, c, b, b, c, d);
        else g.face(a, b, c, b, d, c);
      }
    }
  }
  g.rod([[0.85, 0, 0], [1.9, 0.02, 0], [3.3, 0.06, 0]], (t) => 0.045 * (1 - t) + 0.006, 0x2b506d);
  for (const z of [1, -1]) g.fin([[-1.02, 0, 0.3 * z], [-1.45, -0.05, 0.34 * z], [-1.55, -0.1, 0.24 * z], [-1.3, -0.06, 0.18 * z]], 0x2b506d, 14);
  return g.done();
}

export function fish() {
  const g = mould().body([[-0.5, 0.01, -0.01, 0.01], [-0.36, 0.1, -0.09, 0.06], [-0.1, 0.165, -0.15, 0.085], [0.18, 0.11, -0.1, 0.05], [0.36, 0.035, -0.035, 0.018]], shaded(0x3f7fa6, 0xdfeef4, 0, 0.6), { count: 10, sides: 8 });
  g.fin([[0.33, 0, 0], [0.52, 0.17, 0], [0.62, 0.2, 0], [0.5, 0, 0], [0.62, -0.2, 0], [0.52, -0.17, 0]], 0x5f9dc0, 12);
  g.fin([[-0.12, 0.14, 0], [0.08, 0.25, 0], [0.18, 0.1, 0]], 0x3f7fa6, 8);
  return g.done();
}

/** An anglerfish. Its lamp hangs at `LURE`, in the same units. */
export const LURE = [-2.42, 0.86, 0];
export const ANGLER_HINGE = [-0.42, -0.5];
export function angler() {
  const [skin, dark, fin] = [0x7a4f48, 0x4a2c30, 0x8d5a4e];
  const g = mould().body(
    [[-1.02, 0.3, -0.02, 0.4], [-0.95, 0.62, -0.5, 0.68], [-0.45, 0.92, -0.92, 0.86], [0.25, 0.84, -0.8, 0.74], [0.9, 0.46, -0.42, 0.38], [1.35, 0.23, -0.21, 0.16], [1.6, 0.17, -0.16, 0.06]],
    (t, up) => (t < 0.04 ? 0x1c0f16 : shaded(skin, 0xa87a68, -0.5, 0.7)(t, up)), { count: 30, sides: 26 },
  );
  // The lower jaw hangs open, with the teeth that make the face.
  g.jaw(1);
  g.rod([[-0.42, -0.5, 0.64], [-1.05, -0.62, 0.52], [-1.5, -0.42, 0], [-1.05, -0.62, -0.52], [-0.42, -0.5, -0.64]], (t) => 0.1 + 0.08 * Math.sin(t * Math.PI), skin, { count: 26, sides: 10 });
  g.fin([[-0.4, -0.56, 0.6], [-1.05, -0.66, 0.5], [-1.46, -0.5, 0], [-1.05, -0.66, -0.5], [-0.4, -0.56, -0.6]], dark, 20);
  const tooth = (from, to, r) => g.rod([from, [mix(from[0], to[0], 0.6), mix(from[1], to[1], 0.55), mix(from[2], to[2], 0.6)], to], (t) => r * (1 - t) + 0.002, 0xf3ecd8, { count: 5, sides: 5 });
  for (let k = 0; k <= 8; k++) {
    const a = (k / 8 - 0.5) * 2.5;
    const [x, z] = [-0.92 - 0.55 * Math.cos(a), 0.52 * Math.sin(a)];
    const long = k % 2 ? 0.3 : 0.44;
    g.jaw(1);
    tooth([x, -0.4, z], [x + 0.05, -0.4 + long, z * 0.9], 0.034);
    g.jaw(0);
    if (k > 0 && k < 8) tooth([-0.86 - 0.22 * Math.cos(a), 0.34, z * 1.05], [-0.98 - 0.3 * Math.cos(a), 0.34 - long * 0.8, z * 0.95], 0.03);
  }
  for (const z of [1, -1]) {
    g.ball([-0.72, 0.52, 0.6 * z], 0.15, 0xe9f4ee);
    g.ball([-0.82, 0.54, 0.665 * z], 0.085, 0x0b1020);
    g.fin([[0.1, -0.1, 0.74 * z], [0.62, 0.2, 1.05 * z], [0.8, -0.12, 1.12 * z], [0.6, -0.42, 1.0 * z]], fin, 16);
  }
  g.fin([[1.45, 0, 0], [2.0, 0.52, 0], [2.45, 0.56, 0], [2.3, 0.18, 0], [2.42, -0.1, 0], [2.28, -0.42, 0], [1.95, -0.48, 0]], fin);
  g.fin([[0.35, 0.72, 0], [0.75, 1.12, 0], [1.2, 0.86, 0], [1.2, 0.3, 0]], fin, 16);
  g.fin([[0.45, -0.66, 0], [0.8, -1.0, 0], [1.2, -0.74, 0], [1.2, -0.28, 0]], fin, 16);
  g.rod([[-0.45, 0.86, 0], [-0.72, 1.5, 0], [-1.4, 1.86, 0], [-2.1, 1.6, 0], [LURE[0], LURE[1] + 0.12, 0]], (t) => 0.05 - 0.028 * t, skin, { count: 26 });
  return g.done();
}

/** A container ship that went down: broken in two, its boxes around it. Eleven long. */
export function wreck() {
  const g = mould();
  const random = seeded(610);
  const [blue, red, rust, pale] = [0x3a6484, 0x9c4a3a, 0x7a5a48, 0xc9d6d8];
  const hull = (stations, lean, [dx, dy, dz]) => {
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    const sides = 14;
    const rows = stations.map(([x, keel, deck, half]) =>
      Array.from({ length: sides + 1 }, (_, k) => {
        const u = (k / sides) * 2 - 1;
        const y = keel + (deck - keel) * Math.abs(u) ** 2.6;
        const z = half * Math.sign(u) * Math.min(1, Math.abs(u) * 1.9) ** 0.7;
        const color = random() > 0.86 ? rust : y > mix(keel, deck, 0.45) ? blue : red;
        return g.put([x * c - y * s + dx, x * s + y * c + dy, z + dz], color);
      }));
    rows.slice(1).forEach((row, i) => {
      for (let k = 0; k < sides; k++) g.face(rows[i][k], rows[i][k + 1], row[k], rows[i][k + 1], row[k + 1], row[k]);
      const [a, b, p, q] = [rows[i][0], rows[i][sides], row[0], row[sides]];
      if (i > 0 || stations.length < 5) g.face(a, p, b, b, p, q);
    });
  };
  hull([[-5.6, 0.7, 2.0, 0.05], [-5.0, 0.2, 1.85, 0.5], [-4.0, 0, 1.7, 0.95], [-2.6, 0, 1.62, 1.05], [-1.2, 0, 1.6, 1.05], [-0.7, 0.35, 1.45, 1.0]], 0.13, [0, 0.55, 0]);
  hull([[0.3, 0.3, 1.5, 1.0], [0.8, 0, 1.6, 1.05], [2.4, 0, 1.6, 1.05], [3.8, 0.15, 1.62, 0.95], [4.7, 0.6, 1.7, 0.7]], -0.16, [0.5, 0.15, 0.25]);
  g.box([4.05, 1.95, 0.25], [1.1, 1.9, 1.5], pale, -0.16).box([3.98, 2.95, 0.25], [1.35, 0.3, 1.9], pale, -0.16);
  g.rod([[4.2, 3.0, 0.25], [4.35, 3.9, 0.25]], () => 0.05, pale, { count: 2 });
  g.rod([[-4.7, 2.0, 0], [-4.95, 3.1, 0]], () => 0.045, pale, { count: 2 });
  const inks = [0xb98f45, 0x9d4436, 0xc9cfc8, 0x3f7391, 0x7fa9b8];
  for (let k = 0; k < 15; k++) {
    const aboard = k < 6;
    const x = aboard ? -3.6 + (k % 3) * 0.98 : (random() - 0.5) * 12;
    const at = aboard ? [x, 1.98 + (x + 1.5) * 0.13 + 0.42 * Math.floor(k / 3) * (k % 3 ? 1 : 0), (random() - 0.5) * 0.9] : [x, 0.12 + random() * 0.15, 1.3 + random() * 1.9];
    g.box(at, [0.94, 0.4, 0.44], inks[k % 5], aboard ? 0.13 : (random() - 0.5) * 0.9);
  }
  return g.done();
}

// The three that live on the floor of the page, all of them found around 3,000 to 4,000 m down.

/** A dumbo octopus: a round mantle with two fins like ears, and eight arms with a web between. */
export function dumbo() {
  const g = mould();
  const [skin, blush, web] = [new THREE.Color(0xf4bfa3), new THREE.Color(0xe08a76), new THREE.Color(0xa94f55)];
  const outline = [[0.98, 0.01], [0.94, 0.24], [0.77, 0.46], [0.46, 0.55], [0.16, 0.48], [-0.04, 0.45], [-0.28, 0.55], [-0.56, 0.78], [-0.8, 1.0]]; // height and radius
  const [rows, sides] = [34, 56];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const [y, r] = through(outline, t);
    const low = Math.max(0, (t - 0.6) / 0.4);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU;
      const arm = (0.5 + 0.5 * Math.cos(a * 8)) ** 2;
      const out = Math.max(0, r) * (1 + low * low * (0.2 * arm - 0.07));
      const c = skin.clone().lerp(blush, Math.min(1, low * 1.5)).lerp(web, low * low * (1 - arm) * 0.85);
      g.put([Math.sin(a) * out, y - low * low * 0.14 * arm, Math.cos(a) * out * 0.94], c);
      if (i) {
        const [p, q] = [i * sides + k, i * sides + ((k + 1) % sides)];
        g.face(p - sides, p, q - sides, q - sides, p, q);
      }
    }
  }
  for (let k = 0; k < 8; k++) {
    const [s, c] = [Math.sin((k / 8) * TAU), Math.cos((k / 8) * TAU)];
    g.rod([[s * 1.02, -0.88, c * 0.96], [s * 1.2, -1.04, c * 1.13], [s * 1.36, -1.0, c * 1.28]], (t) => 0.062 * (1 - t) + 0.012, blush, { count: 8, sides: 7 });
  }
  const ear = [[0.4, 0.46, 0.05], [0.62, 0.78, 0.05], [0.95, 0.98, 0], [1.2, 0.86, 0], [1.16, 0.6, 0], [0.84, 0.42, 0.02], [0.52, 0.3, 0.05]];
  g.fin(ear, 0xeea890, 34).fin(ear.map(([x, y, z]) => [-x, y, z]), 0xeea890, 34);
  for (const x of [1, -1]) {
    g.ball([0.3 * x, 0.2, 0.36], 0.125, 0x1b0f1c, [1, 1.05, 0.7]);
    g.ball([0.33 * x + 0.02, 0.25, 0.445], 0.034, 0xfff6ee);
  }
  return g.done();
}

/** A tripod fish. It stands on two long fins and the lower end of its tail, 1.9 below its middle. */
export function tripod() {
  const [bronze, pale, ray] = [0x9a846b, 0xe2d7c2, 0xf0e8d8];
  const g = mould().body(
    [[-1.38, 0.02, -0.02, 0.04], [-1.2, 0.14, -0.1, 0.13], [-0.78, 0.22, -0.2, 0.18], [-0.2, 0.23, -0.21, 0.17], [0.5, 0.16, -0.14, 0.1], [1.1, 0.09, -0.08, 0.05], [1.34, 0.08, -0.07, 0.03]],
    (t, up) => new THREE.Color(shaded(bronze, pale, -0.15, 0.5)(t, up)).multiplyScalar(Math.sin(t * 30) > 0.72 ? 0.62 : 1),
  );
  g.fin([[1.28, 0.07, 0], [1.5, 0.38, 0], [1.82, 0.56, 0], [1.68, 0.2, 0], [1.62, -0.12, 0], [1.5, -0.24, 0], [1.3, -0.07, 0]], bronze);
  g.fin([[-0.12, 0.2, 0], [0.04, 0.6, 0], [0.34, 0.66, 0], [0.38, 0.16, 0]], bronze, 16).fin([[0.34, -0.14, 0], [0.46, -0.42, 0], [0.7, -0.4, 0], [0.72, -0.1, 0]], bronze, 16);
  g.rod([[1.36, -0.08, 0], [1.6, -0.9, 0], [1.72, -1.9, 0]], (t) => 0.036 - 0.018 * t, ray, { count: 16 });
  for (const z of [1, -1]) {
    g.rod([[-0.5, -0.18, 0.1 * z], [-0.76, -1.0, 0.48 * z], [-0.84, -1.9, 0.74 * z]], (t) => 0.04 - 0.02 * t, ray, { count: 16 });
    // The rays of the breast fins stand up in front of it like feelers.
    for (let k = 0; k <= 5; k++) {
      const a = k / 5;
      g.rod([[-0.7, 0.1, 0.16 * z], [-0.95 + 0.42 * a, 0.62 + 0.1 * a, 0.5 * z], [-1.42 + 1.0 * a, 1.08 + 0.22 * Math.sin(a * Math.PI), 0.84 * z]], (t) => 0.02 - 0.012 * t, ray, { count: 10, sides: 5 });
    }
    g.ball([-1.13, 0.06, 0.125 * z], 0.036, 0x0d1420);
  }
  return g.done();
}

/** A sea pig, which is a sea cucumber: six pairs of water-filled feet, and four long feelers on top. */
export function seapig() {
  const [skin, belly, foot] = [0xeeb0ac, 0xf9e0d8, 0xf6cdc4];
  const g = mould().body(
    [[-0.66, 0.03, -0.06, 0.06], [-0.55, 0.24, -0.19, 0.24], [-0.24, 0.37, -0.25, 0.35], [0.18, 0.37, -0.25, 0.35], [0.5, 0.25, -0.2, 0.24], [0.66, 0.05, -0.06, 0.05]],
    shaded(skin, belly, -0.25, 0.7), { count: 26, sides: 26 },
  );
  for (let k = 0; k < 6; k++) {
    const x = -0.5 + k * 0.2;
    const size = 0.62 + 0.38 * Math.sin(((k + 0.7) / 6.4) * Math.PI); // the middle pairs are the largest
    for (const z of [1, -1]) g.rod([[x, -0.14, 0.2 * z], [x, -0.3, 0.29 * z], [x, -0.47, 0.3 * z]], (t) => size * (0.07 + 0.012 * Math.sin(t * 9) - 0.022 * t), foot, { count: 8, sides: 9 });
  }
  for (const z of [1, -1]) {
    g.rod([[-0.32, 0.3, 0.13 * z], [-0.56, 0.62, 0.22 * z], [-0.5, 1.02, 0.28 * z]], (t) => 0.05 - 0.034 * t, belly, { count: 12 });
    g.rod([[0.2, 0.32, 0.12 * z], [0.4, 0.62, 0.2 * z], [0.32, 0.94, 0.25 * z]], (t) => 0.046 - 0.032 * t, belly, { count: 12 });
  }
  for (let k = 0; k < 7; k++) g.ball([-0.62, -0.14 + 0.08 * Math.cos((k / 7) * TAU), 0.12 * Math.sin((k / 7) * TAU)], 0.048, belly);
  return g.done();
}

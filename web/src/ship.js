// The ship, built from code. Its keel is at local y = 0 and its bow points to +x, so
// moving the group down by a draft puts exactly that much hull under water.
import * as THREE from "three";
import { submerge } from "./glsl.js";
import { buildBeam, buildHalo, pointBeam } from "./lights.js";
import { weld } from "./weld.js";

const LENGTH = 6.6;
const BEAM = 1.9;
const HULL = 2.12; // keel to deck
const BAYS = 6;
const ROWS = 6;
const TIERS = 4;
const BOX = { l: 0.585, h: 0.235, w: 0.262 };
const MARK_X = 0.3; // where the logo is painted, and how big
const MARK_SIZE = 0.62;

// The four inks of the page: Prussian blue and its lighter tints, shell white, sand and
// seal vermilion. The ship is painted with nothing else.
const COLORS = {
  topside: 0x0d4a78,
  antifouling: 0xc93f26,
  house: 0xfaf8f0,
  deck: 0x9a4a36,
  dark: 0x06243c,
  brass: 0xc79a45,
  containers: [0xe2b252, 0xf6f3ea, 0x3288b8, 0x9ccbe0, 0xd64a2e, 0x114a73, 0xf6f3ea, 0xe2b252],
};

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

/** Half section of the parallel midbody, keel to deck, as [half breadth, height]. */
function midship(s) {
  const bilge = 0.3;
  const flat = BEAM / 2 - bilge;
  if (s < 0.22) return [(s / 0.22) * flat, 0];
  if (s < 0.42) {
    const a = ((s - 0.22) / 0.2) * (Math.PI / 2);
    return [flat + Math.sin(a) * bilge, bilge - Math.cos(a) * bilge];
  }
  return [BEAM / 2, mix(bilge, HULL, (s - 0.42) / 0.58)];
}

/** Point on the hull: u runs from stern to bow, s from keel to deck, side is -1 or 1. */
function hullPoint(u, s, side) {
  const [b, y] = midship(s);
  const v = y / HULL;
  const stern = -LENGTH / 2 + 0.55 * (1 - smooth(0.3, 0.68, v));
  const stem = LENGTH / 2 - 0.62 * (1 - smooth(0.2, 1, v));
  const entry = mix(0.6, 0.77, v);
  const bow = u < entry ? 1 : 1 - ((u - entry) / (1 - entry)) ** mix(1.6, 2.7, v);
  const transom = 0.03 + smooth(0.28, 0.7, v) * 0.9;
  const run = mix(transom, 1, smooth(0, 0.26, u));
  const sheer = (0.34 * smooth(0.8, 0.96, u) + 0.05 * smooth(0.18, 0, u)) * v ** 4;
  return [mix(stern, stem, u), y + sheer, side * b * bow * run];
}

function hullGeometry() {
  const nu = 84;
  const ns = 30;
  const pos = [];
  const index = [];
  for (let i = 0; i <= nu; i++) {
    for (let j = -ns; j <= ns; j++) pos.push(...hullPoint(i / nu, Math.abs(j) / ns, Math.sign(j)));
  }
  const row = 2 * ns + 1;
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < row - 1; j++) {
      const a = i * row + j;
      index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Flat strips that close the hull: the deck, a little below the rail, and the transom. */
function closingGeometry() {
  const deck = [];
  const n = 60;
  const at = (u, side) => {
    const [x, y, z] = hullPoint(u, 1, side);
    return [x, y - 0.06, z * 0.985];
  };
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [at(i / n, -1), at(i / n, 1), at((i + 1) / n, -1), at((i + 1) / n, 1)];
    deck.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
  const transom = [];
  for (let j = 0; j < 30; j++) {
    const [a, b, c, d] = [hullPoint(0, j / 30, -1), hullPoint(0, j / 30, 1), hullPoint(0, (j + 1) / 30, -1), hullPoint(0, (j + 1) / 30, 1)];
    transom.push(...a, ...c, ...b, ...b, ...c, ...d);
  }
  return [deck, transom].map((p) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    return g;
  });
}

function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Corrugation and door frame, drawn once and shared by every container. */
const containerTexture = () =>
  canvasTexture(256, 96, (g, w, h) => {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h);
    for (let x = 6; x < w - 6; x += 10) {
      g.fillStyle = "rgba(0,0,0,.17)";
      g.fillRect(x, 8, 4, h - 16);
    }
    g.strokeStyle = "rgba(0,0,0,.28)";
    g.lineWidth = 6;
    g.strokeRect(3, 3, w - 6, h - 6);
  });

/**
 * Draft marks: how much value the hull is carrying at the height where the water cuts
 * it, in thousands of dollars. The scale is the scene's own, so the marks are true.
 */
const marksTexture = (unitsPerUsd, height) =>
  canvasTexture(220, 1024, (g, w, h) => {
    const px = h / height;
    g.fillStyle = "#fff";
    g.font = '700 66px "Murecho", sans-serif';
    g.textBaseline = "alphabetic";
    for (let k = 10; k * 1000 * unitsPerUsd < height - 0.1; k += 10) {
      if (k * 1000 * unitsPerUsd < 0.3) continue; // the bilge curves away here
      const y = h - k * 1000 * unitsPerUsd * px;
      const major = k % 20 === 0;
      g.fillRect(0, y - 4, major ? 52 : 30, 8);
      if (major) g.fillText(String(k), 68, y + 23);
    }
  });

const nameTexture = (name) =>
  canvasTexture(1024, 256, (g, w, h) => {
    g.fillStyle = "#faf8f0";
    g.font = '800 236px "Murecho", sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(name, w / 2, h / 2 + 10);
  });

/** The logo in a 60 by 60 box: a hull above, water below, and between them the draft. */
const MARK = [
  "M0 8A8 8 0 0 1 8 0H30A30 30 0 0 1 58.87 21.84C47.3 27.77 41.26 37.62 30 37.62C18.38 37.62 12.32 27.13 0 21.28Z",
  "M0 28.05C9.81 33.67 16.86 43.62 30 43.62C43.12 43.62 50.16 33.71 59.94 28.08A30 30 0 0 1 30 60H8A8 8 0 0 1 0 52Z",
];
const markTexture = () =>
  canvasTexture(256, 256, (g, w) => {
    g.scale(w / 72, w / 72);
    g.translate(6, 6);
    g.fillStyle = "#faf8f0";
    for (const d of MARK) g.fill(new Path2D(d));
  });

/** One row of cabin windows. Not everybody is awake. */
const windowTexture = (count, asleep) =>
  canvasTexture(256, 16, (g, w, h) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#fff";
    for (let i = 0; i < count; i++) if (!asleep.includes(i)) g.fillRect(((i + 0.2) * w) / count, 2, (0.6 * w) / count, h - 4);
  });

export function buildShip(uniforms, unitsPerUsd) {
  const group = new THREE.Group();
  const lit = (color, opts = {}) =>
    submerge(new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0, ...opts }), uniforms);
  const add = (geometry, material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const box = (l, h, w, material, x, y, z = 0) => add(new THREE.BoxGeometry(l, h, w), material, x, y + h / 2, z);

  // Hull: antifouling red up to the load line, then a white boot stripe, then topside.
  const loadLine = { value: 1.7 };
  const paint = (side) => submerge(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, side }),
    { ...uniforms, uLoadLine: loadLine, uTopside: { value: new THREE.Color(COLORS.topside) }, uRed: { value: new THREE.Color(COLORS.antifouling) } },
    {
      fragmentHead: "uniform float uLoadLine; uniform vec3 uTopside; uniform vec3 uRed;",
      fragmentBody: `
        float up = vLocal.y - uLoadLine;
        diffuseColor.rgb = up < 0.0 ? uRed : uTopside;
        // The load line, a white stripe that makes room for the logo painted across it.
        if (up > 0.0 && up < 0.035 && abs(vLocal.x - ${MARK_X.toFixed(2)}) > ${(MARK_SIZE / 2 + 0.05).toFixed(3)}) diffuseColor.rgb = vec3(0.955, 0.945, 0.90);
        // Plate seams, barely there, so the side has a scale.
        vec2 plate = abs(fract(vec2(vLocal.x * 1.6, vLocal.y * 2.6)) - 0.5);
        vec2 seam = smoothstep(vec2(0.5) - fwidth(vec2(vLocal.x * 1.6, vLocal.y * 2.6)) * 1.2, vec2(0.5), plate);
        diffuseColor.rgb *= 1.0 - 0.10 * max(seam.x, seam.y);`,
    },
  );
  const hullPaint = paint(THREE.FrontSide);
  add(hullGeometry(), hullPaint);
  const [deck, transom] = closingGeometry();
  add(deck, lit(COLORS.deck, { side: THREE.DoubleSide }));
  add(transom, paint(THREE.DoubleSide));
  const bulb = add(new THREE.SphereGeometry(1, 28, 20), hullPaint, LENGTH / 2 - 0.62, 0.44, 0);
  bulb.geometry.scale(0.52, 0.27, 0.2);
  // The hull shader reads local height, so bake the bulb's position into its geometry.
  bulb.geometry.translate(bulb.position.x, bulb.position.y, 0);
  bulb.position.set(0, 0, 0);

  // Rudder and propeller.
  const dark = lit(COLORS.dark);
  const red = lit(COLORS.antifouling);
  box(0.26, 0.78, 0.06, red, -LENGTH / 2 + 0.24, 0.08);
  const brass = lit(COLORS.brass, { roughness: 0.35, metalness: 0.4, emissive: 0x7a4f14 }); // seen through the water, too
  const screw = new THREE.Group();
  screw.position.set(-LENGTH / 2 + 0.5, 0.46, 0);
  for (let i = 0; i < 4; i++) {
    const blade = add(new THREE.SphereGeometry(1, 14, 10).scale(0.022, 0.18, 0.105).translate(0, 0.19, 0), brass);
    blade.rotation.y = 0.6; // the pitch
    const arm = new THREE.Group();
    arm.rotation.x = (i * Math.PI) / 2 + 0.3;
    arm.add(blade);
    screw.add(arm);
  }
  screw.add(add(new THREE.SphereGeometry(1, 14, 10).scale(0.12, 0.062, 0.062), brass));
  group.add(screw);

  // Accommodation block, bridge and funnel, aft.
  const house = lit(COLORS.house);
  const top = HULL - 0.06;
  const hx = -LENGTH / 2 + 1.12;
  box(0.74, 1.12, 1.44, house, hx, top);
  box(0.6, 0.22, 1.98, house, hx + 0.04, top + 1.12);
  box(0.5, 0.05, 1.5, dark, hx + 0.02, top + 1.34);
  const glass = (count, asleep) => lit(COLORS.dark, { emissive: 0xffcf87, emissiveIntensity: 0, emissiveMap: windowTexture(count, asleep) });
  const windows = [[2, 7], [4], [0, 5], [3, 8]].map((asleep, i) => {
    const y = top + 0.16 + i * 0.25;
    const pane = glass(10, asleep);
    box(0.752, 0.075, 1.2, pane, hx, y).castShadow = false; // the wall behind it does that
    box(0.5, 0.075, 1.452, pane, hx, y).castShadow = false;
    return pane;
  });
  const bridge = glass(12, []);
  windows.push(bridge);
  box(0.616, 0.1, 1.86, bridge, hx + 0.04, top + 1.185).castShadow = false;
  box(0.44, 0.1, 1.992, bridge, hx + 0.04, top + 1.185).castShadow = false;
  box(0.36, 1.0, 0.6, red, hx - 0.62, top);
  box(0.37, 0.2, 0.61, dark, hx - 0.62, top + 0.84);
  // Radar mast: a stepped post with the scanner on top and a satellite dome beside it.
  box(0.16, 0.16, 0.2, house, hx, top + 1.39);
  add(new THREE.CylinderGeometry(0.026, 0.04, 0.34, 10), house, hx, top + 1.7, 0);
  const radar = add(new THREE.BoxGeometry(0.05, 0.045, 0.5), dark, hx, top + 1.8925, 0);
  add(new THREE.SphereGeometry(0.075, 16, 12), house, hx - 0.05, top + 1.47, 0.42);

  // Forecastle: windlass, mast and the anchors in their pockets.
  box(0.2, 0.1, 0.42, dark, LENGTH / 2 - 0.86, HULL + 0.2);
  add(new THREE.CylinderGeometry(0.022, 0.03, 0.62, 8), house, LENGTH / 2 - 0.6, HULL + 0.55, 0);
  for (const side of [-1, 1]) {
    const anchor = new THREE.Group();
    const part = (g, x, y, r = 0) => {
      const m = new THREE.Mesh(g, dark);
      m.position.set(x, y, 0);
      m.rotation.z = r;
      anchor.add(m);
    };
    part(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 18).rotateX(Math.PI / 2), 0, 0.1);
    part(new THREE.BoxGeometry(0.03, 0.17, 0.045), 0, 0.01);
    part(new THREE.BoxGeometry(0.15, 0.036, 0.05), 0, -0.075);
    part(new THREE.BoxGeometry(0.034, 0.085, 0.045), 0.075, -0.045, -0.3);
    part(new THREE.BoxGeometry(0.034, 0.085, 0.045), -0.075, -0.045, 0.3);
    const [x, y, z] = hullPoint(0.9, 0.93, side);
    anchor.position.set(x, y - 0.1, z);
    anchor.rotation.y = side * 0.62;
    group.add(anchor);
  }

  // Cargo. Slots fill bay by bay from the middle, bottom tier first.
  const slots = [];
  for (let t = 0; t < TIERS; t++) {
    for (let b = 0; b < BAYS; b++) {
      for (let r = 0; r < ROWS; r++) {
        if (b === BAYS - 1 && (r === 0 || r === ROWS - 1)) continue; // the bow is narrower
        slots.push({
          x: -1.42 + b * (BOX.l + 0.045),
          y: top + 0.1 + (t + 0.5) * (BOX.h + 0.008),
          z: (r - (ROWS - 1) / 2) * (BOX.w + 0.012),
          order: t * 10 + Math.abs(b - 2.4) + Math.abs(r - 2.5) * 0.31,
          color: COLORS.containers[(b * 5 + r * 3 + t * 7 + ((b * r) % 3)) % COLORS.containers.length],
        });
      }
    }
  }
  slots.sort((a, b) => a.order - b.order);
  const cargo = new THREE.InstancedMesh(
    new THREE.BoxGeometry(BOX.l, BOX.h, BOX.w),
    lit(0xffffff, { map: containerTexture() }),
    slots.length,
  );
  cargo.castShadow = cargo.receiveShadow = true;
  cargo.frustumCulled = false;
  slots.forEach((s, i) => cargo.setColorAt(i, new THREE.Color(s.color)));
  group.add(cargo);
  for (let b = 0; b < BAYS; b++) box(BOX.l + 0.01, 0.09, b === BAYS - 1 ? 1.08 : 1.62, dark, -1.42 + b * (BOX.l + 0.045), top);

  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const place = new THREE.Vector3();
  let shown = -1;
  /** `count` may be fractional: the last container is still being lowered. */
  function setCargo(count) {
    if (Math.abs(count - shown) < 1e-4) return;
    shown = count;
    slots.forEach((s, i) => {
      const k = Math.min(1, Math.max(0, count - i));
      scale.setScalar(k > 0 ? 1 : 0);
      place.set(s.x, s.y + (1 - k) ** 2 * 1.1, s.z);
      cargo.setMatrixAt(i, matrix.compose(place, quat, scale));
    });
    cargo.instanceMatrix.needsUpdate = true;
  }

  // Paint on both sides, each reading left to right from outside. Paint has no depth of its
  // own: two marks that overlap would otherwise fight over the same pixels.
  const decal = (texture, w, h, x, y, out = BEAM / 2) => {
    const material = submerge(
      new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      uniforms,
    );
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
      m.position.set(x, y, side * (out + 0.006));
      if (side < 0) m.rotation.y = Math.PI;
      m.receiveShadow = true;
      group.add(m);
    }
    return material;
  };
  let called = "";
  const name = decal(nameTexture(""), 1.36, 0.34, -0.62, HULL - 0.225);
  const mark = markTexture();
  decal(mark, MARK_SIZE * 1.2, MARK_SIZE * 1.2, MARK_X, loadLine.value + 0.02);
  decal(mark, 0.3, 0.3, hx - 0.65, top + 0.5, 0.3); // the owner's mark on the funnel
  const marks = decal(marksTexture(unitsPerUsd, HULL - 0.02), 0.4, HULL - 0.02, 1.16, HULL / 2);

  // Lamps for the night, where a ship has to carry them: white on both masts and astern, red to
  // port and green to starboard. The last one only burns when the ship is aground.
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.026, 12, 8), new THREE.MeshBasicMaterial(), 6);
  group.add(bulbs);
  const unlit = new THREE.Color(0x24323c);
  const tint = new THREE.Color();
  let hung = 0;
  const lamp = (color, x, y, z, size) => {
    const [bulb, halo] = [hung++, buildHalo(color)];
    bulbs.setMatrixAt(bulb, matrix.makeTranslation(x, y, z));
    bulbs.setColorAt(bulb, unlit);
    halo.position.set(x, y, z);
    group.add(halo);
    return { halo, bulb, size, color: new THREE.Color(color) };
  };
  const foremast = new THREE.Vector3(LENGTH / 2 - 0.6, HULL + 0.88, 0);
  const steady = [
    lamp(0xfff4dc, hx, top + 1.98, 0, 0.62),
    lamp(0xff4a3a, hx + 0.1, top + 1.3, -1.02, 0.5),
    lamp(0x3dff9a, hx + 0.1, top + 1.3, 1.02, 0.5),
    lamp(0xfff4dc, -LENGTH / 2 + 0.06, HULL + 0.1, 0, 0.4),
  ];
  const flashing = lamp(0xfff4dc, foremast.x, foremast.y, 0, 0.8);
  const alarm = lamp(0xff3a24, hx, top + 1.5, -0.3, 1.5);
  const shine = ({ halo, bulb, size, color }, on) => {
    halo.visible = on > 0.01;
    halo.scale.setScalar(size * (0.35 + 0.65 * on));
    halo.material.opacity = on;
    bulbs.setColorAt(bulb, tint.lerpColors(unlit, color, Math.min(1, on * 1.4)));
    bulbs.instanceColor.needsUpdate = true;
  };
  // Working light from the bridge over the deck, and a searchlight that looks at the water ahead.
  const deckLight = new THREE.PointLight(0xffd59a, 0, 7, 1.5);
  deckLight.position.set(hx + 0.75, top + 1.75, -0.35);
  group.add(deckLight);
  const search = buildBeam(0.42);
  search.position.copy(foremast);
  group.add(search);
  const ray = new THREE.Vector3();
  const spot = { x: 0, z: 0, on: 0 };

  /** `night` 0..1 lights the ship up window by window; `aground` 0..1 starts the alarm. */
  function setNight(night, looking, aground, time) {
    windows.forEach((pane, i) => (pane.emissiveIntensity = 1.35 * smooth(0.3 + i * 0.1, 0.42 + i * 0.1, night)));
    const on = smooth(0.35, 0.6, night);
    for (const l of steady) shine(l, on * 0.9);
    shine(flashing, on * (0.16 + 0.84 * smooth(0.86, 0.9, (time / 2.6) % 1)));
    shine(alarm, aground > 0.5 ? smooth(0.35, 0.5, Math.abs(((time * 1.3) % 1) - 0.5)) : 0);
    deckLight.intensity = 9 * on;
    // The beam swings over the water on the far side of the bow.
    const swing = 0.62 + 0.34 * Math.sin(time * 0.5);
    ray.set(Math.cos(swing) * 2.5, -(foremast.y + group.position.y), Math.sin(swing) * 2.5);
    const reach = ray.length();
    pointBeam(search, ray.divideScalar(reach), reach, 0.42, looking * on);
    spot.on = looking * on;
    spot.x = foremast.x + Math.cos(swing) * 2.5;
    spot.z = Math.sin(swing) * 2.5;
    radar.rotation.y = time * 1.7;
  }

  weld(screw);
  weld(group, [screw, radar]);

  return {
    group,
    length: LENGTH,
    beam: BEAM,
    capacity: slots.length,
    setCargo,
    setNight,
    /** Where the searchlight meets the water, from the ship's own middle, and how bright it is. */
    spot,
    /** The propeller. It turns about its own x. */
    screw,
    setName(text) {
      if (text === called) return;
      called = text;
      name.map.dispose();
      name.map = nameTexture(text);
    },
    /** Called once the scene knows how many world units a dollar is worth. */
    setScale(unitsPerUsd) {
      marks.map.dispose();
      marks.map = marksTexture(unitsPerUsd, HULL - 0.02);
    },
  };
}

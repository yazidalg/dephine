// The night sky. Its bright stars are real ones: Argo Navis, the ship, the way it stands in the
// south. The stern (Puppis) is on the right, the sails (Vela) on the left and the keel (Carina)
// below, so it heads the same way as the ship on the water. The Milky Way crosses it there too.

/** Bayer letter and constellation, right ascension in hours, declination in degrees, visual
 *  magnitude, colour from blue (0) to orange (3). Hipparcos catalogue, down to magnitude 4.3. */
const STARS = [
  ["αC", 6.40, -52.7, -0.7, 1], ["βC", 9.22, -69.7, 1.7, 1], ["γV", 8.16, -47.3, 1.8, 0], ["εC", 8.38, -59.5, 1.9, 3], ["δV", 8.75, -54.7, 2.0, 1],
  ["ζP", 8.06, -40.0, 2.2, 0], ["λV", 9.13, -43.4, 2.2, 3], ["ιC", 9.28, -59.3, 2.2, 1], ["κV", 9.37, -55.0, 2.5, 0], ["μV", 10.78, -49.4, 2.7, 2],
  ["πP", 7.29, -37.1, 2.7, 3], ["θC", 10.72, -64.4, 2.7, 0], ["ρP", 8.13, -24.3, 2.8, 1], ["υC", 9.79, -65.1, 2.9, 1], ["τP", 6.83, -50.6, 2.9, 3],
  ["NV", 9.52, -57.0, 3.2, 3], ["νP", 6.63, -43.2, 3.2, 0], ["σP", 7.49, -43.3, 3.2, 3], ["ωC", 10.23, -70.0, 3.3, 0], ["pC", 10.53, -61.7, 3.3, 0],
  ["ξP", 7.82, -24.9, 3.3, 2], ["qC", 10.28, -61.3, 3.4, 3], ["aC", 9.18, -59.0, 3.4, 0], ["χC", 7.95, -53.0, 3.5, 0], ["φV", 9.95, -54.6, 3.5, 0],
  ["οV", 8.67, -52.9, 3.6, 0], ["cP", 7.75, -38.0, 3.6, 3], ["αX", 8.73, -33.2, 3.7, 0], ["lC", 9.75, -62.5, 3.7, 2], ["aP", 7.87, -40.6, 3.7, 2],
  ["cV", 9.07, -47.1, 3.8, 3], ["uC", 10.89, -58.9, 3.8, 3], ["sC", 10.46, -58.7, 3.8, 1], ["bV", 8.68, -46.6, 3.8, 1], ["cC", 8.92, -60.6, 3.8, 0],
  ["pV", 10.62, -48.2, 3.8, 1], ["qV", 10.25, -42.1, 3.9, 1], ["aV", 8.77, -46.0, 3.9, 1], ["ψV", 9.51, -40.5, 3.9, 1], ["xC", 11.14, -59.0, 3.9, 2],
  ["lP", 7.73, -29.0, 3.9, 1], ["iC", 9.19, -62.3, 4.0, 0], ["βX", 8.67, -35.3, 4.0, 2], ["IC", 10.41, -74.0, 4.0, 1], ["γX", 8.84, -27.7, 4.0, 3],
  ["dV", 8.74, -42.6, 4.0, 2], ["hC", 9.57, -59.2, 4.1, 0], ["PP", 7.82, -46.4, 4.1, 0], ["eV", 8.63, -43.0, 4.1, 1], ["jP", 7.95, -22.9, 4.2, 1],
  ["JP", 7.89, -48.1, 4.2, 0], ["xV", 10.66, -55.6, 4.3, 2],
];
// The outline: keel, sails, stern and the compass in between.
const LINES = ["αC χC εC ιC qC θC ωC βC αC", "γV λV ψV qV μV φV κV δV γV", "αC τP νP πP lP ξP ρP ζP γV", "γX αX βX"];
const TINT = ["#cfdcff", "#f4f7ff", "#fff1d8", "#ffd9ae"];

const RAD = Math.PI / 180;
const CENTER = [8.55, -48]; // the middle of the ship
const HALF = 2; // the picture reaches this far from it; one unit is one radian in the middle
const [SIN0, COS0] = [Math.sin(CENTER[1] * RAD), Math.cos(CENTER[1] * RAD)];
/** The celestial south pole, which the whole sky turns around, in the same units. */
const POLE = 2 * Math.tan(((90 + CENTER[1]) / 2) * RAD);

/** Stereographic, north up and east to the left, as you see the sky from below it. */
export function project(hours, degrees) {
  const [ra, dec] = [(hours - CENTER[0]) * 15 * RAD, degrees * RAD];
  const k = 2 / (1 + SIN0 * Math.sin(dec) + COS0 * Math.cos(dec) * Math.cos(ra));
  return [-k * Math.cos(dec) * Math.sin(ra), -k * (COS0 * Math.sin(dec) - SIN0 * Math.cos(dec) * Math.cos(ra))];
}

/** Galactic latitude in degrees of a point in the picture: 0 is the middle of the Milky Way. */
export function galactic(x, y) {
  const r = Math.hypot(x, y) || 1e-9;
  const c = 2 * Math.atan(r / 2);
  const dec = Math.asin(Math.cos(c) * SIN0 + (-y * Math.sin(c) * COS0) / r);
  const ra = CENTER[0] * 15 * RAD + Math.atan2(-x * Math.sin(c), r * COS0 * Math.cos(c) + y * SIN0 * Math.sin(c));
  const pole = 27.128 * RAD;
  return Math.asin(Math.sin(dec) * Math.sin(pole) + Math.cos(dec) * Math.cos(pole) * Math.cos(ra - 192.859 * RAD)) / RAD;
}

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function clouds(seed) {
  const cell = (x, y) => {
    const v = Math.sin(x * 127.1 + y * 311.7 + seed) * 43758.5453;
    return v - Math.floor(v);
  };
  const noise = (x, y) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [smooth(0, 1, x - ix), smooth(0, 1, y - iy)];
    return mix(mix(cell(ix, iy), cell(ix + 1, iy), fx), mix(cell(ix, iy + 1), cell(ix + 1, iy + 1), fx), fy);
  };
  return (x, y) => 0.5 * noise(x, y) + 0.26 * noise(x * 2.1, y * 2.1) + 0.15 * noise(x * 4.3, y * 4.3) + 0.09 * noise(x * 8.7, y * 8.7);
}

function paint(canvas, size) {
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  const unit = size / (2 * HALF);
  const at = (x) => (x + HALF) * unit;

  // The Milky Way, worked out small and drawn large, so it is soft by itself.
  const small = 260;
  const haze = document.createElement("canvas");
  haze.width = haze.height = small;
  const h = haze.getContext("2d");
  const image = h.createImageData(small, small);
  const [light, dust] = [clouds(3), clouds(41)];
  for (let j = 0; j < small; j++) {
    for (let i = 0; i < small; i++) {
      const [x, y] = [(i / small) * 2 * HALF - HALF, (j / small) * 2 * HALF - HALF];
      const b = galactic(x, y);
      const band = Math.exp(-((b / 11) ** 2)) * smooth(HALF, HALF * 0.6, Math.hypot(x, y)); // no edge
      if (band < 0.02) continue;
      const lanes = smooth(0.42, 0.72, dust(x * 5 + 9, y * 5)) * Math.exp(-(((b - 1) / 5) ** 2));
      const glow = band * (0.25 + 0.75 * smooth(0.25, 0.8, light(x * 3.4 + 4, y * 3.4 + 4))) * (1 - 0.8 * lanes);
      const warm = smooth(0.3, 0.8, glow);
      image.data.set([mix(120, 250, warm), mix(142, 222, warm), mix(250, 236, warm), 128 * glow], (j * small + i) * 4);
    }
  }
  h.putImageData(image, 0, 0);
  g.imageSmoothingQuality = "high";
  g.drawImage(haze, 0, 0, size, size);

  // The small stars are scattered, closer together along the Milky Way.
  let seed = 20261229;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const [x, y] = [(random() * 2 - 1) * HALF, (random() * 2 - 1) * HALF];
    const near = Math.exp(-((galactic(x, y) / 13) ** 2));
    if (random() > 0.3 + 0.7 * near) continue;
    const m = random() ** 5;
    g.globalAlpha = 0.28 + 0.5 * m + 0.14 * random();
    g.fillStyle = TINT[Math.floor(random() ** 1.6 * 4)];
    g.beginPath();
    g.arc(at(x), at(y), ((0.55 + 1.05 * m) * size) / 1640, 0, Math.PI * 2);
    g.fill();
  }
  for (const [, ra, dec, mag, tint] of STARS) {
    const [x, y] = project(ra, dec);
    const r = ((0.9 + 0.62 * (4.6 - mag)) * size) / 1640;
    const shine = g.createRadialGradient(at(x), at(y), 0, at(x), at(y), r * 4);
    shine.addColorStop(0, TINT[tint]);
    shine.addColorStop(1, "transparent");
    g.globalAlpha = 0.2 + 0.05 * (4.3 - mag);
    g.fillStyle = shine;
    g.fillRect(at(x) - r * 4, at(y) - r * 4, r * 8, r * 8);
    g.globalAlpha = 1;
    g.fillStyle = TINT[tint];
    g.beginPath();
    g.arc(at(x), at(y), r * 0.8, 0, Math.PI * 2);
    g.fill();
  }
}

export function createSky(root) {
  const heavens = root.querySelector(".heavens");
  const canvas = heavens.querySelector("canvas");
  const svg = heavens.querySelector("svg");
  svg.setAttribute("viewBox", [-HALF, -HALF, 2 * HALF, 2 * HALF].join(" "));
  const make = (tag, attributes) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
    svg.append(node);
  };
  const where = Object.fromEntries(STARS.map(([name, ra, dec]) => [name, project(ra, dec).map((v) => v.toFixed(4))]));
  for (const line of LINES) make("path", { d: `M${line.split(" ").map((name) => where[name].join(" ")).join("L")}`, pathLength: 1 });
  // The brightest ones twinkle a little, each in its own time. They are not part of the drawing, or
  // the browser would have to paint all of it again on every frame.
  const share = (units) => `${((units / (2 * HALF)) * 100).toFixed(3)}%`;
  STARS.slice(0, 14).forEach(([name, , , mag, tint], i) => {
    const [x, y] = where[name];
    const r = 0.0024 * (4.4 - mag) ** 0.8;
    const star = document.createElement("i");
    star.style.cssText = `left:${share(x - r + HALF)};top:${share(y - r + HALF)};width:${share(2 * r)};background:${TINT[tint]};--wait:${((i * 1.7) % 5).toFixed(1)}s`;
    heavens.append(star);
  });

  let drawn = 0;
  return {
    /** Puts the middle of the ship at (x, y) with `unit` pixels to the radian. */
    place(x, y, unit, turn) {
      const size = Math.round(2 * HALF * unit);
      if (size !== drawn) {
        drawn = size;
        paint(canvas, Math.min(2048, Math.round(size * Math.min(window.devicePixelRatio || 1, 2))));
        heavens.style.width = heavens.style.height = `${size}px`;
        heavens.style.transformOrigin = `50% ${50 + (POLE / (2 * HALF)) * 100}%`;
      }
      heavens.style.transform = `translate(${(x - size / 2).toFixed(1)}px, ${(y - size / 2).toFixed(1)}px) rotate(${turn.toFixed(3)}deg)`;
    },
  };
}

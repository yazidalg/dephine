// "How it works": one deposit, from arrival to refusal, in 19 seconds. It plays in the
// opening's sea with another camera. Every frame is worked out from the time alone, so
// scrolling through the film shows the same pictures as playing it.
import { amountText, priceText, usdText } from "./format.js";
import { sizesOf } from "./sizes.js";

export const END = 19.4;
/** When each chapter starts, and the moment that shows it best as a still. */
export const CHAPTERS = [
  { from: 0, still: 2.9 },
  { from: 3.6, still: 7.9 },
  { from: 8.6, still: 12.0 },
  { from: 12.4, still: 15.1 },
  { from: 15.4, still: END },
];
const LIGHTS_ON = [3.9, 4.5, 5.1];
const LIGHTS_MEET = [6.0, 6.4, 6.8];
const SOUNDED = 9; // the measuring of the bed starts
const OVERLOAD = 15.7; // the containers that are too many come down

const soft = (u) => u * u * (3 - 2 * u);
const even = (u) => u;
const brake = (u) => 1 - (1 - u) ** 3;

/** A value over time: [time, value, how it gets there], held before the first and after the last. */
export const track = (...keys) => (t) => {
  const next = keys.findIndex(([at]) => at > t);
  if (next === 0) return keys[0][1];
  if (next < 0) return keys[keys.length - 1][1];
  const [[t0, a], [t1, b, ease = soft]] = [keys[next - 1], keys[next]];
  return a + (b - a) * ease((t - t0) / (t1 - t0));
};

// `unit` is relative to the picture, so the same film fits a wide screen and a phone. The ship
// heads left, and from the opening to the end it never goes back to the right.
const WIDE = {
  unit: track([0, 1.1], [3.4, 1.08], [5.4, 0.98], [8.3, 0.98], [9.9, 1.02], [12.3, 1.05], [13.7, 1.12], [15.3, 1.13], [16.6, 1.06], [END, 1.04]),
  sx: track([0, 0.64], [3.4, 0.585], [5.4, 0.55], [8.3, 0.545], [9.9, 0.54], [12.3, 0.535], [13.7, 0.53], [15.3, 0.525], [16.6, 0.51], [END, 0.5]),
  sy: track([0, 0.62], [3.4, 0.64], [5.4, 0.74], [8.3, 0.74], [9.9, 0.585], [12.3, 0.59], [13.7, 0.61], [15.3, 0.61], [16.6, 0.6], [END, 0.6]),
};
const TALL = {
  unit: track([0, 0.98], [3.4, 0.95], [5.4, 0.82], [8.3, 0.82], [9.9, 0.94], [12.3, 0.96], [13.7, 1.0], [15.3, 1.01], [16.6, 0.96], [END, 0.94]),
  sx: track([0, 0.56], [3.4, 0.545], [5.4, 0.53], [8.3, 0.53], [9.9, 0.53], [12.3, 0.53], [13.7, 0.53], [15.3, 0.53], [16.6, 0.515], [END, 0.51]),
  sy: track([0, 0.62], [3.4, 0.64], [5.4, 0.75], [8.3, 0.75], [9.9, 0.6], [12.3, 0.6], [13.7, 0.62], [15.3, 0.62], [16.6, 0.62], [END, 0.62]),
};
const CAMERA = {
  yaw: track([0, 0], [3.4, -0.05], [8.3, -0.1], [9.9, -0.14], [12.3, -0.16], [15.3, -0.18], [END, -0.2]),
  height: track([0, 1.2], [3.4, 1.3], [5.4, 2.3], [8.3, 2.4], [9.9, 0.45], [12.3, 0.45], [13.7, 0.9], [15.3, 0.9], [16.6, 1.3], [END, 1.5]),
  dist: track([0, 19], [3.4, 19], [5.4, 22], [8.3, 22], [9.9, 16], [12.3, 16], [13.7, 18], [15.3, 18], [16.6, 19], [END, 20]),
  dusk: track([0, 1], [12.4, 1], [14.6, 0]),
  sonar: track([8.9, 0], [9.3, 1], [12.0, 1], [12.8, 0]),
  glow: track([5.9, 0], [7.0, 1], [8.3, 1], [8.9, 0]),
  search: track([3.2, 1], [3.9, 0], [8.8, 0], [9.4, 1], [12.2, 1], [12.9, 0]),
  // The scrolling brings the ship most of the way, and the film lets it run out.
  sail: track([0, 22], [3.4, 28, brake]),
};
const BEAMS = LIGHTS_ON.map((on, i) => ({
  on: track([on, 0], [on + 0.18, 1, even], [8.3, 1], [8.8, 0]),
  turn: track([on, [1.25, -1.1, -1.35][i]], [LIGHTS_MEET[i], 0]),
}));
// Nothing is known about the bed until the sounding runs along it.
const sweep = (t) => (t < SOUNDED ? -40 : track([SOUNDED, -8], [11, 3.4], [12.5, 26])(t));
// The page opens at night. The sun comes up once the limit is known, and stays up.
const sunrise = track([12.5, -0.2], [16.2, 0.21], [END, 0.25, even]);
const SUN_X = 0.86; // where on the horizon, from the left

export function shotAt(t, tall = false) {
  const frame = tall ? TALL : WIDE;
  const shot = { unit: frame.unit(t), sx: frame.sx(t), sy: frame.sy(t), sweep: sweep(t), sounded: t >= SOUNDED };
  for (const [name, at] of Object.entries(CAMERA)) shot[name] = at(t);
  shot.sun = { x: SUN_X, light: Math.min(1, Math.max(0, (sunrise(t) + 0.05) / 0.16)) };
  shot.beams = BEAMS.map((b) => ({ on: b.on(t), turn: b.turn(t) }));
  return shot;
}

/** Which notes are pinned to the picture at a moment. */
export function notesAt(t) {
  return {
    tag: (t > 0.9 && t < 8.3) || t > OVERLOAD + 0.5,
    lamps: LIGHTS_ON.map((on) => t > on + 0.15 && t < 8.3),
    middle: t > LIGHTS_MEET[2] + 0.2 && t < 8.3,
    deep: t > 10.7 && t < 12.7,
    limit: t > 13.4 && t < 15.5,
    verdict: t > 14.2 && t < 15.5 ? "fits" : t > 17.2 ? "refused" : "",
  };
}

/** What the ship carries when testnet has not answered; the picture then shows no figures. */
const WITHOUT_NUMBERS = { fits: { usd: 54_000, load: 0.5 }, over: { usd: 100_000, load: 0.95 } };
const PACE = { fits: 2.4, over: 1.1 }; // how fast the ship takes to its new draft

const chapterAt = (t) => CHAPTERS.reduce((found, c, i) => (t >= c.from ? i : found), 0);

export function createFilm({ root, stage, stars, calm = false, onShow = () => {}, onBoard = () => {} }) {
  const frame = root.querySelector(".frame"); // the part of the screen the film is composed for
  const items = [...root.querySelectorAll(".chapters li")];
  const bars = items.map((li) => li.querySelector("button"));
  const button = root.querySelector(".film-button");
  const verdict = root.querySelector(".film-verdict");
  const $ = (selector) => stage.querySelector(selector);
  const [day, night, dawn, sun, heavens] = [$(".day"), $(".night"), $(".dawn"), $(".sun"), $(".heavens")];
  const notes = { tag: $(".note-tag"), deep: $(".note-deep"), rule: $(".rule-deep"), limit: $(".note-limit"), line: $(".rule-limit") };
  const lamps = [...stage.querySelectorAll(".note-lamp")];
  const offer = root.querySelector("#film-amount");
  const sizeOf = sizesOf([...lamps, notes.tag, notes.deep, notes.limit, verdict]);

  let t = calm ? CHAPTERS[0].still : 0;
  let drawn = t; // the moment on screen; it runs after `t` and smooths out a scroll wheel
  let playing = false;
  let wanted = !calm; // false once the visitor has pressed Pause
  let sea = null;
  let facts = null;
  let rise = 0; // 0 is the opening, 1 is the film with all its text in place
  let risen = 0; // the view follows a little later, which takes the steps out of the scrolling
  let pace = 0; // the film gets up to speed instead of starting with a jerk
  let aboard = false; // the ship carries the film's deposit, not the visitor's
  let loaded = null; // which of the film's two loads that is
  let box = { top: 0, w: 1, h: 1, of: 1 }; // the frame, measured in the 3D view
  let seat = 0; // where the verdict starts, from the left
  let unit = 90;
  let tall = false;
  let shown = {};

  const set = (key, value, apply) => {
    if (shown[key] === value) return;
    shown[key] = value;
    apply(value);
  };
  const pin = (node, x, y) => (node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`);
  const lately = {}; // when each note was last on: it fades out where it stands
  const inSight = (key) => {
    const now = performance.now();
    if (shown[key]) lately[key] = now;
    return now - lately[key] < 400;
  };

  function showButton() {
    const text = playing ? "Pause" : t >= END ? "Play again" : "Play";
    set("button", text, () => (button.textContent = text));
  }

  function apply() {
    showButton();
    set("played", (drawn / END).toFixed(2), (share) => button.style.setProperty("--full", share));
    if (!sea) return;
    const shot = shotAt(drawn, tall);
    sea.setShot({ ...shot, unit: shot.unit * unit, sy: (box.top + shot.sy * box.h) / box.of }, risen);
    const over = drawn >= OVERLOAD;
    const load = over ? "over" : "fits";
    if (aboard && loaded !== load) {
      loaded = load;
      sea.setDeposit({ ...(facts ?? WITHOUT_NUMBERS)[load], pace: PACE[load] });
    }

    const at = chapterAt(drawn);
    set("chapter", at, () => {
      items.forEach((li, i) => {
        li.dataset.state = i < at ? "past" : i === at ? "on" : "next";
        const b = li.querySelector("button");
        if (i === at) b.setAttribute("aria-current", "step");
        else b.removeAttribute("aria-current");
      });
    });
    const to = CHAPTERS[at + 1]?.from ?? END;
    bars[at].style.setProperty("--p", calm ? 1 : ((drawn - CHAPTERS[at].from) / (to - CHAPTERS[at].from)).toFixed(3));

    const see = notesAt(rise > 0.98 ? drawn : 0);
    const known = Boolean(facts);
    const toggle = (key, node, on) => set(key, on, () => node.classList.toggle("on", on));
    toggle("tag", notes.tag, known && see.tag);
    toggle("deep", notes.deep, known && see.deep);
    toggle("rule", notes.rule, known && see.deep);
    toggle("limit", notes.limit, known && see.limit);
    toggle("line", notes.line, known && see.limit);
    lamps.forEach((node, i) => toggle(`lamp${i}`, node, Boolean(known && facts.prices[i] && see.lamps[i])));
    lamps.forEach((node, i) => set(`mid${i}`, Boolean(see.middle && facts?.middle === i), (on) => node.classList.toggle("mid", on)));
    if (known) set("tagText", over ? facts.over.text : see.middle ? facts.fits.worth : facts.fits.text, (text) => (notes.tag.textContent = text));
    set("verdict", see.verdict, (v) => {
      verdict.dataset.is = v;
      if (!v) return;
      verdict.querySelector(".seal").textContent = v === "fits" ? "可" : "否";
      verdict.querySelector("b").textContent = v === "fits" ? "It fits" : "Refused";
    });
    set("chosen", Boolean(see.middle && facts?.middle >= 0), (on) => stage.classList.toggle("chosen", on));
  }

  /** Cuts to a moment. */
  function cut(to) {
    t = drawn = to;
    loaded = null;
    apply();
  }

  items.forEach((li, i) =>
    li.querySelector("button").addEventListener("click", () => {
      wanted = playing = !calm;
      cut(calm ? CHAPTERS[i].still : CHAPTERS[i].from);
      onShow();
    }),
  );
  button.addEventListener("click", () => {
    wanted = playing = !playing;
    if (playing) {
      if (t >= END) cut(0);
      onShow();
    }
    showButton();
  });
  button.hidden = calm;

  return {
    get time() {
      return t;
    },
    get playing() {
      return playing;
    },
    /** Moves to a moment nobody is watching, or the first one. */
    seek(to) {
      if (calm || t === to) return;
      playing = false;
      cut(to);
    },
    /** Winds on or back while the visitor scrolls. */
    wind(seconds) {
      t = Math.min(END, Math.max(0, t + seconds));
    },
    run() {
      if (playing || !wanted || t >= END) return;
      playing = true;
      pace = 0;
      showButton();
    },
    rest() {
      if (!playing) return;
      playing = false;
      showButton();
    },
    attach(next) {
      sea = next;
    },
    /** Fits the film between the heading and the chapters. */
    layout() {
      const [view, block] = [stage.clientHeight, root.offsetHeight];
      box = { top: view - block + frame.offsetTop, w: frame.offsetWidth, h: frame.offsetHeight, of: view, above: view - block };
      tall = box.w / box.h < 1.25;
      seat = verdict.offsetLeft;
      unit = tall ? Math.min(box.w / 7.4, box.h / 6.4) : Math.min(box.w / 13.5, box.h / 5.9);
      sea?.spreadLights(tall ? 0.56 : Math.min(1, box.w / box.h / 2.1));
      apply();
    },
    setRise(k) {
      rise = k;
      if (k > 0.4 !== aboard) {
        aboard = !aboard;
        loaded = null;
        onBoard(aboard);
      }
      apply();
    },
    setFacts(next) {
      facts = next;
      if (!next) return;
      loaded = null;
      shown.tagText = null;
      offer.textContent = next.fits.text;
      next.prices.forEach((p, i) => p && lamps[i].replaceChildren(p.name, Object.assign(document.createElement("b"), { textContent: priceText(p.price) })));
      notes.deep.lastElementChild.textContent = usdText(next.limitUsd);
      notes.limit.lastElementChild.textContent = `${amountText(next.cap, 0)} XLM`;
      apply();
    },
    tick(dt) {
      if (playing) {
        pace += (1 - pace) * (1 - Math.exp(-dt * 3.5));
        t = Math.min(END, t + dt * pace);
        playing = t < END;
      }
      if (drawn === t && risen === rise) return;
      const near = (from, to, speed, close) => (calm || Math.abs(to - from) < close ? to : from + (to - from) * (1 - Math.exp(-dt * speed)));
      drawn = near(drawn, t, 16, 0.004);
      risen = near(risen, rise, 11, 0.0005);
      apply();
    },
    /** Every shot once, unseen, so that nothing has to be prepared while the view is moving. */
    prime() {
      for (const { still } of CHAPTERS) sea.prime({ ...shotAt(still - 1, tall), unit });
    },
    place({ toScreen, onHull, view, floor, horizon, dusk, lamps: at }) {
      set("horizon", (Math.max(horizon, 1) / view.h).toFixed(4), (v) => [day, night, dawn].forEach((band) => band.style.setProperty("--horizon", v)));
      night.style.opacity = heavens.style.opacity = dusk.toFixed(3);
      // The chapters stand on sand that gets light together with the sea bed. Their text changes
      // over at the moment both of its colours can be read on it.
      set("dusk", dusk.toFixed(3), (v) => root.style.setProperty("--dusk", v));
      set("sunlit", dusk < 0.74, (on) => root.classList.toggle("sunlit", on));
      set("day", dusk < 0.001, (on) => heavens.classList.toggle("by-day", on));
      dawn.style.opacity = (4 * dusk * (1 - dusk)).toFixed(3);
      // The stars are too far away to move with the ship. They only turn, as time passes.
      const look = stars.spot;
      stars.sky.place(look.x, look.y + (box.above + look.high - look.y) * risen, look.unit, (drawn + 9 * risen) * 0.55);
      const up = sunrise(drawn);
      const sunny = up > -0.19 && risen > 0.5;
      sun.style.visibility = sunny ? "visible" : "hidden";
      if (sunny) {
        const size = Math.min(box.h * 0.17, 116);
        set("low", Math.min(1, Math.max(0, 1 - up / 0.17)).toFixed(2), (v) => sun.style.setProperty("--low", v)); // redder near the horizon
        sun.style.transform = `translate(${(SUN_X * view.w - 50).toFixed(1)}px, ${(horizon - up * box.h - 50).toFixed(1)}px) scale(${size / 100})`;
      }
      if (!facts || rise < 0.98) return;
      const keep = (node, x, y, ax = 0.5, ay = 1) => {
        const [w, h] = sizeOf(node);
        const inside = (v, low, high) => Math.max(low, Math.min(high, v));
        const edge = tall ? 20 : 14;
        pin(node, inside(x - w * ax, edge, view.w - w - edge), inside(y - h * ay, box.top + 10, box.top + box.h - h - 10));
      };
      at.forEach((p, i) => {
        if (!inSight(`lamp${i}`)) return;
        const s = toScreen(p.x, p.y, p.z);
        keep(lamps[i], s.x, s.y - 24);
      });
      // The verdict stands clear of the lighthouse on the left.
      const tower = toScreen(at[0].x, at[0].y, at[0].z).x;
      const thick = 0.16 * box.h * 0.5;
      const crosses = !tall && tower + thick > seat && tower - thick < seat + sizeOf(verdict)[0];
      set("aside", crosses ? Math.round(tower + thick - seat) : 0, (x) => (verdict.style.transform = x ? `translateX(${x}px)` : ""));
      if (inSight("tag")) {
        const top = onHull(-0.1, 2.06 + (drawn >= OVERLOAD ? 1.18 : 0.72));
        keep(notes.tag, top.x, top.y - 12);
      }
      // The sounding line, from the surface to the bed.
      if (inSight("deep")) {
        const [a, b] = [toScreen(-4.5, 0), toScreen(-4.5, -floor)];
        pin(notes.rule, a.x, a.y);
        notes.rule.style.height = `${Math.max(0, b.y - a.y)}px`;
        keep(notes.deep, a.x - 20, b.y + 14, 0, 0);
      }
      // The painted load line, carried on past the bow.
      if (inSight("limit")) {
        const stem = onHull(3.2, 1.7);
        const reach = tall ? stem.x : Math.min(stem.x - 12, sizeOf(notes.limit)[0] + 26);
        pin(notes.line, stem.x - reach, stem.y - 1);
        notes.line.style.width = `${reach}px`;
        keep(notes.limit, stem.x - reach, stem.y - 8, 0, 1);
      }
    },
  };
}

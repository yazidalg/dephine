// The bar at the top of a wide page. It leaves with the opening and stays away while the film plays.
// When the film has ended it comes down by itself, slowly, the way it went. From then on it follows
// the visitor: away while the page goes down, back as soon as it goes up a little.
import { awayAfter } from "./menu.js";

const SLOW = 2.8; // how briskly it comes after the film,
const QUICK = 11; // and how briskly it answers the visitor
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** One step of a movement that starts and lands softly, wherever it is when its goal changes. */
export function ease({ at, speed }, goal, pace, dt) {
  const left = Math.exp(-pace * dt);
  const push = speed + pace * (at - goal);
  const next = goal + (at - goal + push * dt) * left;
  const then = (speed - pace * push * dt) * left;
  return Math.abs(next - goal) < 0.001 && Math.abs(then) < 0.02 ? { at: goal, speed: 0 } : { at: clamp(next), speed: then };
}

/**
 * `room` are the parts of the film that make room for the bar, `voyage` gives the film, or nothing
 * where there is none, and `beach` the stretch of the page where the ground is light.
 */
export function createTopbar({ bar, room, narrow, scroll, voyage, beach, calm = false }) {
  let last = scroll.y;
  let run = 0; // how far the page has gone one way since it last turned
  let busy = 0; // when the page or the film last moved
  let away = true;
  let pace = QUICK;
  let now = { at: 0, speed: 0 }; // 0 is out of sight, 1 is all the way down
  let afloat = false; // it has left its own place at the top of the page
  let focused = false; // a key has led into it
  const drawn = {};

  function set(name, value) {
    const text = value.toFixed(3);
    if (drawn[name] === text) return;
    drawn[name] = text;
    for (const node of [bar, ...room]) node.style.setProperty(name, text);
  }
  /** Back into its own place, where it moves with the page. */
  function land() {
    [afloat, away, run, now] = [false, true, 0, { at: 0, speed: 0 }];
    bar.classList.remove("afloat", "ashore");
    set("--in", 0);
  }

  bar.addEventListener("focusin", (e) => (focused = e.target.matches(":focus-visible")));
  bar.addEventListener("focusout", () => (focused = false));

  scroll.each((dt, time) => {
    const y = scroll.y;
    const by = y - last;
    last = y;
    if (narrow.matches) return afloat && land();
    if (!afloat) {
      if (y < 90) return;
      afloat = true;
      bar.classList.add("afloat");
    }

    const film = voyage();
    if (by) {
      run = Math.sign(by) === Math.sign(run) ? run + by : by;
      away = awayAfter(away, run);
      pace = QUICK;
    }
    if (film?.playing) away = true;
    if (by || film?.playing) busy = time;
    else if (film?.over && away && time - busy > 500) [away, run, pace] = [false, 0, SLOW];

    const goal = away && !focused ? 0 : 1;
    now = calm ? { at: goal, speed: 0 } : ease(now, goal, pace, dt);
    // Hidden, it gets back to its place unseen. In sight, it waits until the two are the same.
    if (now.at ? now.at === 1 && y < 1 : y < 60) return land();
    set("--in", now.at);
    set("--off", clamp(y / 36)); // the pane stays until the first title has come out from under it
    const [from, to] = beach();
    bar.classList.toggle("ashore", y + 38 > from && y + 38 < to);
  });
}

// The first two screens share one sea. The text scrolls over it: the opening moves off, "How it
// works" comes up, and once its text is in place the page holds until the film has ended.
//
// While it holds, the scroll position and the film are the same thing. The film moves the page
// along as it plays, and scrolling winds the film on or back, so nobody has to sit through it.
import { END } from "./film.js";
import { landing } from "./scroll.js";

const REACH = 0.22; // the share of the way to the next rest after which that rest pulls
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/**
 * Where the page should come to rest, or null to leave it where the visitor put it.
 * `top` is the opening, `start` to `end` is the hold.
 */
export function restFor(goal, way, { top, start, end, view }) {
  if (goal > top + 1 && goal < start - 1) {
    const share = (goal - top) / (start - top);
    if (way > 0) return share > REACH ? start : null;
    return share > 1 - REACH ? start : top;
  }
  return way < 0 && goal > end + 1 && goal < end + view * REACH ? end : null;
}

/** A path over `distance` that keeps the speed it starts with (px/s) and lands softly. */
export function glide(distance, speed, seconds) {
  const v = clamp((speed * seconds) / distance, 0, 2) * distance;
  return (s) => v * s + (10 * distance - 6 * v) * s ** 3 + (8 * v - 15 * distance) * s ** 4 + (6 * distance - 3 * v) * s ** 5;
}

export function createVoyage({ root, stage, opening, how, scroll, film, calm = false, onRise = () => {}, onSight = () => {} }) {
  let rest = { top: 0, start: 1, end: 1, view: 1 };
  let last = scroll.y;
  let speed = 0;
  let way = 1; // the direction the visitor scrolled in last
  let moving = Number.NEGATIVE_INFINITY; // when the visitor last moved the page
  let pull = null; // a glide to a rest
  let held = 0; // since when the page has been holding, 0 when it is not
  let caught = false; // the scroll that got here is still running out, and must not wind the film
  let chosen = false; // the visitor picked the moment, so landing must not start the film over
  let turned = Number.NEGATIVE_INFINITY; // when the phone was last turned, which moves the page too
  let rise = -1;
  let sight = null;

  function measure() {
    const aim = pull && Object.keys(rest).find((name) => rest[name] === pull.to);
    const tall = Math.max(opening.offsetHeight, how.offsetHeight);
    root.style.setProperty("--stage-h", `${tall}px`);
    const view = tall + (Number.parseFloat(getComputedStyle(stage).top) || 0);
    const from = root.getBoundingClientRect().top + scroll.y;
    const start = from + opening.offsetHeight + how.offsetHeight - view;
    rest = { top: from + opening.offsetHeight - view, start, end: Math.max(start, from + root.offsetHeight - view), view };
    if (aim && rest[aim] !== pull.to) {
      letGo(); // it was on its way to a place that has moved
      move(rest[aim]);
    } else if (held && !pull) follow();
  }

  const length = () => rest.end - rest.start;
  function move(y) {
    scroll.jump(y);
    last = scroll.y;
  }
  /**
   * Puts the page where the film is. The picture does not move, only the scroll bar does, so while the
   * film plays it is enough to do that now and then: every time costs a layout.
   */
  function follow() {
    const y = rest.start + (film.time / END) * length();
    if (Math.abs(y - scroll.y) >= (film.playing ? 24 : 0.75)) move(y);
  }

  /**
   * Takes the page to a rest. More of the same scrolling is swallowed, so it is one movement.
   * `after` is the way it counts as going once it is there, when that is not the way it came.
   */
  function pullTo(to, after = 0) {
    const from = scroll.y;
    const far = to - from;
    if (Math.abs(far) < 1) return;
    scroll.lock(true);
    const seconds = 0.95 + 0.8 * clamp(Math.abs(far) / rest.view);
    pull = { from, to, seconds, t: 0, way: Math.sign(far), after, path: glide(far, speed, seconds) };
  }
  function letGo() {
    pull = null;
    scroll.lock(false);
  }

  function arrive(now, before) {
    held = now;
    if (scroll.going) return;
    if (now - turned < 900) return follow(); // the film stays where it was, and the page goes there
    if (before < rest.start) {
      if (film.time > 1 && !chosen) film.seek(0); // it may have started while the text was still landing
      chosen = false;
      caught = true;
    } else if (before <= rest.end) film.seek(((scroll.y - rest.start) / length()) * END); // the page was loaded here
  }

  function hold(now, dt, moved) {
    const still = now - scroll.input > 130 && !scroll.touching;
    if (caught) {
      // The end of a wheel turn can be cut short. A finger's momentum has to run out by itself.
      if (still && (scroll.gliding || now - moving > 90)) {
        scroll.halt();
        caught = false;
      } else if (now - held > 900 && !still) caught = false; // still scrolling, so they want to get on
    } else if (moved) {
      const seconds = (moved / length()) * END;
      film.wind(moved > 0 ? Math.max(0, seconds - (film.playing ? dt : 0)) : seconds);
    }
    if (way > 0) film.run();
    else film.rest();
    if (!caught && still && !scroll.gliding && now - moving > 90) follow();
  }

  function frame(dt, now) {
    let y = scroll.y;
    const moved = Math.abs(y - last) > 0.4 ? y - last : 0;
    const pushed = now - scroll.input < 60;
    if (pull && (scroll.touching || Math.abs(moved) > 2 || (pushed && scroll.push * pull.way < 0))) letGo();
    if (moved) {
      moving = now;
      way = Math.sign(moved);
    }
    speed += ((dt ? moved / dt : 0) - speed) * 0.4;
    const before = last;
    if (pull) {
      pull.t = Math.min(1, pull.t + dt / pull.seconds);
      way = pull.after || pull.way;
      move(pull.t === 1 ? pull.to : pull.from + pull.path(pull.t));
      if (pull.to === rest.start && way > 0 && pull.t > 0.72) film.run(); // no pause between landing and playing
      if (pull.t === 1) letGo();
      y = scroll.y;
    }
    last = scroll.y;

    const inside = length() > 1 && y >= rest.start - 1 && y <= rest.end + 1;
    if (inside && !held) arrive(now, before);
    if (!inside && held) {
      held = 0;
      caught = false;
      if (y < rest.start) film.rest();
    }
    if (scroll.going) {
      // A link passes through the film in a moment, and winds it along: by its end it is day, so the
      // dark floor of the night never slides over the sand below.
      speed = 0;
      way = 1;
      const at = length() > 1 ? clamp((y - rest.start) / length()) * END : film.time;
      if (Math.abs(at - film.time) > 0.01) film.seek(at);
    } else if (held && !pull) hold(now, dt, moved);
    else if (!pull && !calm && !scroll.touching && (scroll.gliding || (now - scroll.input > 90 && now - moving > 90))) {
      // A turn of the wheel says at once where it will end. A finger's momentum has to run out.
      const to = restFor(scroll.goal, way, rest);
      if (to !== null) pullTo(to);
    }

    const seen = y < rest.end + rest.view;
    if (seen !== sight) {
      sight = seen;
      onSight(seen);
      if (!seen) film.seek(END); // what a visitor who scrolls back up finds
    }
    // Reloaded or jumped to below the film: it is day there, like the sand under it.
    if (y > rest.end + 1 && !pull && !scroll.going && !film.playing && film.time < END - 0.01) film.seek(END);
    const share = clamp((y - rest.top) / (rest.start - rest.top || 1));
    const next = calm ? Math.round(share) : share;
    if (next !== rise) {
      rise = next;
      onRise(rise);
      if (rise === 0 && now - turned > 900) film.seek(0);
    }
  }

  measure();
  const sizes = new ResizeObserver(measure);
  for (const node of [root, opening, how]) sizes.observe(node);
  // Turning a phone moves the page as well. This runs before the next frame, which would take that
  // for the visitor's own scrolling. The bars of a phone's browser change the height alone.
  let width = globalThis.innerWidth;
  globalThis.addEventListener?.("resize", () => {
    if (globalThis.innerWidth === width) return;
    width = globalThis.innerWidth;
    turned = performance.now();
    const below = last - rest.end; // how far under the film the page stands
    measure();
    if (!held && !pull && below > 0 && below < rest.view) move(rest.end + below);
  });
  scroll.each(frame);

  return {
    /** The film is playing in front of the visitor, or the page is on its way to it. */
    get playing() {
      return film.playing && Boolean(held || pull);
    },
    /** The film has come to its end, and the page still stands there. */
    get over() {
      return Boolean(held) && film.time >= END;
    },
    /** The picture is on its way out at the top. */
    get leaving() {
      return last > rest.end + rest.view * 0.3;
    },
    /** Where a link to one of the sections should take the page. */
    placeOf(section) {
      if (section === how) return rest.start;
      if (section.contains(root)) return 0;
      return landing(section, scroll.y);
    },
    /** The film was sent to another moment, so the page has to be where that can be seen. */
    show() {
      if (held) return follow();
      chosen = scroll.y < rest.start;
      pullTo(chosen ? rest.start : rest.end, 1); // from below as well, the film plays on
    },
  };
}

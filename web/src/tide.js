// Under the sand, everything comes in with the scroll and goes out with it. A cue gets two
// numbers: --in runs from 0 to 1 while it comes up from the lower edge of the screen, --out while
// it leaves at the top. The stylesheet, or the cue's own `show`, says what that looks like.
//
// A phone scrolls the page by itself and tells us afterwards. What follows the scroll there comes a
// little too late every time, and trembles. So on a touch screen the scroll only says when a thing
// comes or goes, and it does so in its own time.
const clamp = (x) => Math.min(1, Math.max(0, x));
const soft = (x) => x * x * (3 - 2 * x);

/**
 * How far a cue has come in and gone out. Everything is in pixels from the top of the page: `y` is
 * where the screen starts, `view` its height and `end` the furthest the page scrolls. `late` counts for
 * less on a low screen, or things would still be coming in while they leave.
 */
export function tideAt({ top, bottom, late = 0, span = 0.3 }, { y, view, end }) {
  // Far from the screen everything is in place, so a picture of the whole page is complete.
  if (top > y + view * 2 || bottom < y - view) return [1, 0];
  const base = Math.min(view, 900);
  const start = Math.min(top + late * Math.min(1, view / 700) - view + base * 0.03, end - span * base);
  return [soft(clamp((y - start) / (span * base))), soft(clamp((y + base * 0.15 - bottom) / (base * 0.14)))];
}

/** Whether something that takes its own time should be in place, or gone. In between it stays as it is. */
export const turnOf = (was, share, [low, high]) => (share >= high ? 1 : share <= low ? 0 : was);
const COME = [0.01, 0.12];
const GO = [0.15, 0.5];
const SETTLED = 1500; // ms until the last letter has come up

const pageTop = (node) => {
  let y = 0;
  for (let n = node; n; n = n.offsetParent) y += n.offsetTop;
  return y;
};

export function createTide({ scroll, timed = false }) {
  const cues = [];
  let size = { view: 1, end: 1 };
  let drawn = null;

  function measure() {
    size = { view: window.innerHeight, end: document.documentElement.scrollHeight - window.innerHeight };
    for (const cue of cues) {
      cue.fit?.();
      cue.top = pageTop(cue.node);
      cue.bottom = cue.top + cue.node.offsetHeight;
    }
    drawn = null;
  }

  function put(cue, come, gone) {
    if (come === cue.come && gone === cue.gone) return;
    cue.come = come;
    cue.gone = gone;
    cue.show(come, gone);
  }

  /** What draws itself step by step gets the same steps from the clock. */
  const running = new Set();
  function step(dt) {
    for (const cue of running) {
      const { come, gone } = cue.goal;
      const near = (from, to) => from + Math.sign(to - from) * Math.min(Math.abs(to - from), dt / (to ? 1.1 : 0.5));
      cue.at = { come: near(cue.at.come, come), gone: near(cue.at.gone, gone) };
      put(cue, soft(cue.at.come), soft(cue.at.gone));
      if (cue.at.come === come && cue.at.gone === gone) running.delete(cue);
    }
  }

  scroll.each((dt) => {
    if (running.size) step(dt);
    const y = scroll.y;
    if (y === drawn) return;
    drawn = y;
    for (const cue of cues) {
      const [come, gone] = tideAt(cue, { y, ...size });
      if (!timed) put(cue, come, gone);
      else {
        const goal = { come: turnOf(cue.goal.come, come, COME), gone: turnOf(cue.goal.gone, gone, GO) };
        if (goal.come === cue.goal.come && goal.gone === cue.goal.gone) continue;
        cue.goal = goal;
        if (cue.steps) running.add(cue);
        else cue.show(goal.come, goal.gone);
      }
    }
  });

  let waiting = 0;
  const later = () => {
    cancelAnimationFrame(waiting);
    waiting = requestAnimationFrame(measure);
  };
  new ResizeObserver(later).observe(document.body);
  window.addEventListener("resize", later);
  document.fonts.addEventListener("loadingdone", later);

  return {
    /**
     * `late` holds a cue back by some pixels of scrolling, `span` is the share of a screen it needs.
     * `fit` runs whenever the page has been laid out anew. `steps` is for what has to be told every
     * step of the way, because it draws itself or because its parts come one by one.
     */
    add(node, { late = 0, span = 0.3, show = null, fit = null, steps = Boolean(show) } = {}) {
      let done = 0;
      const drift = (come, gone) => {
        node.style.setProperty("--in", come.toFixed(3));
        node.style.setProperty("--out", gone.toFixed(3));
        const away = come < 1 || gone > 0;
        clearTimeout(done);
        // It is on its way for a while yet, and only then is it like any other text again.
        if (timed && !steps && !away) done = setTimeout(() => node.classList.remove("drifting"), SETTLED);
        else node.classList.toggle("drifting", away);
      };
      cues.push({ node, late, span, show: show ?? drift, fit, steps, goal: { come: 1, gone: 0 }, at: { come: 1, gone: 0 } });
      if (timed && !steps) node.classList.add("timed");
      later();
    },
  };
}

/** Puts the letters into groups, in the order in which they rise. */
function swarm(letters, count) {
  const turn = (node) => Number(node.style.getPropertyValue("--n"));
  const order = [...letters].sort((a, b) => turn(a) - turn(b));
  return Array.from({ length: count }, (_, k) => {
    const group = document.createElement("b");
    group.style.setProperty("--n", (k / (count - 1)).toFixed(2));
    group.append(...order.filter((_, i) => Math.floor((i * count) / order.length) === k));
    return group;
  });
}

/**
 * Lays a copy of a heading over it, letter by letter. The copy is only seen while the heading comes
 * and goes: every letter rises to its place on its own, like a bubble. Returns what puts the
 * letters where the browser has set the heading's own.
 *
 * With `swarms` the letters rise in that many groups. Neighbours are hardly ever in the same one, so
 * it looks much the same, and a phone has only a few things to move instead of every letter.
 */
export function intoBubbles(heading, swarms = 0) {
  const words = document.createElement("span");
  words.className = "words";
  words.append(...heading.childNodes);
  const air = document.createElement("span");
  air.className = "air";
  air.setAttribute("aria-hidden", "true");
  const text = words.firstChild;
  const letters = [...text.data].flatMap((letter, i) => {
    if (letter === " ") return [];
    const node = document.createElement("i");
    node.textContent = letter;
    // Mostly from left to right, but no two of them exactly in step.
    const stray = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    node.style.setProperty("--n", (0.6 * (i / text.length) + 0.4 * Math.abs(stray)).toFixed(3));
    node.style.setProperty("--sway", ((i * 0.618) % 1 < 0.5 ? -1 : 1) * (0.5 + Math.abs(stray) / 2).toFixed(2));
    return [{ node, i }];
  });
  if (swarms) air.append(...swarm(letters.map(({ node }) => node), swarms));
  else air.append(...letters.map(({ node }) => node));
  heading.append(words, air);
  heading.classList.add("bubbles");

  const range = document.createRange();
  const boxOf = (node, from, to) => {
    range.setStart(node, from);
    range.setEnd(node, to);
    return range.getBoundingClientRect();
  };
  let fitted = "";
  return () => {
    // New figures elsewhere on the page do not move the letters. Another width or font does.
    const size = `${heading.offsetWidth} ${words.offsetWidth} ${words.offsetHeight}`;
    if (size === fitted) return;
    fitted = size;
    const box = heading.getBoundingClientRect();
    const first = letters[0].node;
    const lift = boxOf(first.firstChild, 0, 1).top - first.getBoundingClientRect().top;
    const spots = letters.map(({ i }) => boxOf(text, i, i + 1));
    letters.forEach(({ node }, n) => {
      node.style.left = `${(spots[n].left - box.left).toFixed(2)}px`;
      node.style.top = `${(spots[n].top - box.top - lift).toFixed(2)}px`;
    });
  };
}

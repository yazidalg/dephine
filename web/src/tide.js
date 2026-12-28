// Under the sand, everything comes in with the scroll and goes out with it. A cue gets two
// numbers: --in runs from 0 to 1 while it comes up from the lower edge of the screen, --out while
// it leaves at the top. The stylesheet, or the cue's own `show`, says what that looks like.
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

const pageTop = (node) => {
  let y = 0;
  for (let n = node; n; n = n.offsetParent) y += n.offsetTop;
  return y;
};

export function createTide({ scroll }) {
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

  scroll.each(() => {
    const y = scroll.y;
    if (y === drawn) return;
    drawn = y;
    for (const cue of cues) {
      const [come, gone] = tideAt(cue, { y, ...size });
      if (come === cue.come && gone === cue.gone) continue;
      cue.come = come;
      cue.gone = gone;
      cue.show(come, gone);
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
     * `fit` runs whenever the page has been laid out anew.
     */
    add(node, { late = 0, span = 0.3, show = null, fit = null } = {}) {
      const drift = (come, gone) => {
        node.style.setProperty("--in", come.toFixed(3));
        node.style.setProperty("--out", gone.toFixed(3));
        node.classList.toggle("drifting", come < 1 || gone > 0);
      };
      cues.push({ node, late, span, show: show ?? drift, fit });
      later();
    },
  };
}

/**
 * Lays a copy of a heading over it, letter by letter. The copy is only seen while the heading comes
 * and goes: every letter rises to its place on its own, like a bubble. Returns what puts the
 * letters where the browser has set the heading's own.
 */
export function intoBubbles(heading) {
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
  air.append(...letters.map(({ node }) => node));
  heading.append(words, air);
  heading.classList.add("bubbles");

  const range = document.createRange();
  const boxOf = (node, from, to) => {
    range.setStart(node, from);
    range.setEnd(node, to);
    return range.getBoundingClientRect();
  };
  return () => {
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

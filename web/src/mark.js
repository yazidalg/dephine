// The logo as numbers. The wave between its two halves is one curve, and each half stands off
// from it by its own share, so the gap follows the wave however far it opens or closes.
const WAVE = [[0, 24.67], [11.07, 30.4], [17.62, 40.62], [30, 40.62], [42.19, 40.62], [48.73, 30.74], [59.4, 24.96]];
const APART = [[0, 3.39], [-1.26, 3.27], [-0.76, 3], [0, 3], [0.93, 3], [1.43, 2.97], [0.54, 3.12]]; // from the wave to the water
const SHORE = 24.8; // the height at which the wave meets the outline
export const REST = { gap: 1, depth: 1 };

/** The outlines of both halves. `gap` 0 is closed, `depth` is how far the wave bends down. */
export function outlines({ gap, depth }) {
  const edge = (side) =>
    WAVE.map(([x, y], i) => {
      const at = SHORE + (y - SHORE) * depth + side * gap * APART[i][1];
      // The ends stay on the round side of the D, or on its straight one.
      return [i === 6 ? 30 + Math.sqrt(900 - (at - 30) ** 2) : x + side * gap * APART[i][0], at].map((v) => v.toFixed(2)).join(" ");
    });
  const [h, w] = [edge(-1), edge(1)];
  return {
    hull: `M0 8A8 8 0 0 1 8 0H30A30 30 0 0 1 ${h[6]}C${h[5]} ${h[4]} ${h[3]}C${h[2]} ${h[1]} ${h[0]}Z`,
    water: `M${w[0]}C${w[1]} ${w[2]} ${w[3]}C${w[4]} ${w[5]} ${w[6]}A30 30 0 0 1 30 60H8A8 8 0 0 1 0 52Z`,
  };
}

const ease = (u) => u * u * (3 - 2 * u);

/** Moves the two halves of one drawn logo. */
export function createMark(svg, { calm = false } = {}) {
  const [hull, water] = [svg.querySelector(".mark-hull"), svg.querySelector(".mark-water")];
  let now = { ...REST };
  let turn = 0;

  function draw(next) {
    now = next;
    const { hull: a, water: b } = outlines(now);
    hull.setAttribute("d", a);
    water.setAttribute("d", b);
  }

  /** Goes through [shape, milliseconds] one after the other, starting from how it looks now. */
  function play(...steps) {
    const mine = ++turn;
    if (calm) return draw({ ...now, ...steps[steps.length - 1][0] });
    let from = now;
    let began = null;
    requestAnimationFrame(function frame(time) {
      if (mine !== turn) return;
      began ??= time;
      const [to, length] = steps[0];
      const u = Math.min(1, (time - began) / length);
      const next = { ...from };
      for (const key of Object.keys(to)) next[key] = from[key] + (to[key] - from[key]) * ease(u);
      draw(next);
      if (u === 1) {
        steps.shift();
        from = now;
        began = time;
      }
      if (steps.length) requestAnimationFrame(frame);
    });
  }

  return {
    play,
    /** Closes along the whole wave, holds, and opens again. */
    bite: (hold = 90) => play([{ gap: 0, depth: 1 }, 170], [{ gap: 0 }, hold], [{ gap: 1 }, 460]),
  };
}

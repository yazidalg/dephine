// The lower edge of the beach. Waves run up the sand, stop, and slide back, and where they have
// been the sand stays dark. Everything past the edge is the water of the dive.
const STEP = 22; // pixels between two points of an edge

const dry = (x) => 30 + 8 * Math.sin(x / 190 + 1) + 5 * Math.sin(x / 83) + 3 * Math.sin(x / 37 + 2);

/** Where the water ends on the sand: quick on the way up, slow on the way back. */
export function reachAt(x, t, late = 0) {
  const turn = (((t - late) / 6.4) % 1 + 1) % 1;
  const up = turn < 0.34 ? Math.sin((turn / 0.34) * (Math.PI / 2)) : 0.5 + 0.5 * Math.cos(((turn - 0.34) / 0.66) * Math.PI);
  return 118 - 52 * up + 13 * Math.sin(x / 210 + t * 0.22 + late) + 7 * Math.sin(x / 96 - t * 0.35) + 3 * Math.sin(x / 41 + t * 0.6);
}

/** A slow device draws it on every second frame only, which nobody can see in waves this slow. */
export function createShore(svg, { calm = false, slow = false } = {}) {
  const [wet, shallow, wash, foam] = ["wet", "shallow", "wash", "foam"].map((name) => svg.querySelector(`.shore-${name}`));
  const sand = svg.querySelector(".shore-sand");
  let width = 0;
  let seen = false;
  let frame = 0;
  let turn = 0;

  /** A smooth line through an edge, from left to right or back. */
  function line(edge, back = false) {
    const points = [];
    for (let x = -STEP; x <= width + STEP * 2; x += STEP) points.push([x, edge(x)]);
    if (back) points.reverse();
    return points.slice(1).map(([x, y], i) => `${((points[i][0] + x) / 2).toFixed(1)} ${((points[i][1] + y) / 2).toFixed(1)}`).join("L");
  }
  const above = (edge) => `M${-STEP} -2L${line(edge)}L${width + STEP} -2Z`;
  const between = (a, b) => `M${line(a)}L${line(b, true)}Z`;

  function draw(t) {
    const edge = (x) => reachAt(x, t);
    const second = (x) => Math.max(reachAt(x, t, 2.7) + 46, edge(x) + 16);
    const thick = (x) => 5 + 3.5 * Math.sin(x / 29 + t) + 2.5 * Math.sin(x / 13 - t * 1.6);
    wet.setAttribute("d", above(edge));
    shallow.setAttribute("d", between(edge, () => 300));
    wash.setAttribute("d", between((x) => edge(x) - 1, (x) => edge(x) + 5 + thick(x)));
    foam.setAttribute("d", between(second, (x) => second(x) + Math.max(0.8, thick(x + 60) * 0.6)));
  }

  function tick(time) {
    frame = seen && !document.hidden ? requestAnimationFrame(tick) : 0;
    if (!slow || turn++ % 2) draw(time / 1000);
  }
  function resize() {
    width = svg.clientWidth;
    svg.setAttribute("viewBox", `0 0 ${width} 300`);
    sand.setAttribute("d", above(dry));
    draw(performance.now() / 1000);
  }
  const wake = () => {
    if (seen && !calm && !frame && !document.hidden) frame = requestAnimationFrame(tick);
  };
  new ResizeObserver(resize).observe(svg);
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    wake();
  }, { rootMargin: "80px" }).observe(svg);
  document.addEventListener("visibilitychange", wake);
}

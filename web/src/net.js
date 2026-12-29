// The mouse is a hand net. Its pictures are the browser's own pointers, so the net never lags behind
// the hand. This chooses which one is shown: the bag trails the way the net is moved, anything that
// can be clicked pushes the net up on end, and a press swings it over that from left to right and back.
// While something is on its way the net pops away and a lifebuoy pops up in its place. The turning of
// the lifebuoy is an animation in styles.css, so it goes on while the page is busy.
const POSES = ["left-2", "left-1", "still", "right-1", "right-2"];
const RAISED = ["up-left", "up-left", "up", "up-right", "up-right"]; // the same five for a net on end
const FAST = 1.5; // pixels per millisecond that swing the bag all the way out
const BEAT = 45; // milliseconds for the picture between two poses
const SWEEP = 40; // for each of the three pictures of a net on its way down
const DOWN = 250; // from the press until it goes back at the soonest
const POPS = ["net-big", "net-small", "buoy-small", "buoy-big"]; // from the net to the lifebuoy
const POP = 48; // for each of them
const LOOK = 120; // how often to look at what lies under a mouse that rests

/** The bag as a weight on a spring: it lags behind the net, and swings past the middle when that stops. */
export function swing({ out, speed }, pull, dt) {
  const next = speed + ((pull - out) * 150 - speed * 13) * dt;
  return { out: out + next * dt, speed: next };
}

/** The pose for a bag that far out. It keeps the one it has until the bag is well past it. */
export function poseOf(out, held = "still") {
  const at = Math.min(2, Math.max(-2, out));
  return Math.abs(at - (POSES.indexOf(held) - 2)) < 0.65 ? held : POSES[Math.round(at) + 2];
}

/**
 * The picture for a moment. `over` says whether the net is over something that can be clicked, and the
 * others are how many milliseconds ago it got there or left (`turned`), was pressed there (`struck`)
 * and was let go (`freed`, null while it is held).
 */
export function pictureFor({ over, turned, struck, freed, pose }) {
  if (struck < 3 * SWEEP) return `swing-${1 + Math.floor(Math.max(0, struck) / SWEEP)}`;
  if (struck < DOWN || freed === null) return "swing-4";
  if (Math.min(freed, struck - DOWN) < BEAT) return "swing-5";
  if (turned < BEAT) return "rise";
  return over ? RAISED[POSES.indexOf(pose)] : pose;
}

/**
 * The picture for a wait that began `begun` milliseconds ago and has been over for `done` (null while
 * it goes on). Null once the net is back.
 */
export function waitingFor({ begun, done }) {
  if (begun < 0) return null;
  if (done === null) return POPS[Math.floor(begun / POP)] ?? "buoy";
  return POPS[POPS.length - 1 - Math.floor(done / POP)] ?? null;
}

export function wireNet(scroll) {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const page = document.documentElement;
  let bag = { out: 0, speed: 0 };
  let moved = 0; // pixels to the right since the last frame
  let pace = 0;
  let pose = "still";
  let posed = 0;
  let target = null; // what the net is over, until that has been looked at
  let [x, y] = [-1, -1];
  let looked = 0;
  let over = false;
  let busy = false; // over something that is at work
  let [turned, struck, freed] = [-Infinity, -Infinity, -Infinity];
  // The page starts with the lifebuoy. The script in its head sets that turning.
  let wait = page.classList.contains("is-loading") ? { from: Number.NEGATIVE_INFINITY, to: null } : null;
  let shown = wait ? "buoy" : "still";

  const mouse = (type, fn) => window.addEventListener(type, (e) => e.pointerType === "mouse" && fn(e), { passive: true });
  mouse("pointermove", (e) => {
    moved += e.movementX;
    [x, y] = [e.clientX, e.clientY];
    target = e.target;
    if (!e.buttons && freed === null) freed = performance.now(); // let go outside the window
  });
  mouse("pointerover", (e) => (target = e.target));
  mouse("pointerdown", () => over && ([struck, freed] = [performance.now(), null]));
  for (const type of ["pointerup", "pointercancel"]) mouse(type, () => freed === null && (freed = performance.now()));

  scroll.each((dt, now) => {
    if (!dt) return;
    if (now - looked > LOOK) {
      target ??= document.elementFromPoint(x, y); // a button may have gone to work since
      looked = now;
    }
    if (target) {
      // The style sheet says what can be clicked, and what is at work: it asks for those pointers there.
      const { cursor } = getComputedStyle(target);
      const next = /(pointer|grab|grabbing)$/.test(cursor);
      if (next !== over) [over, turned] = [next, now];
      busy = /progress$/.test(cursor);
      target = null;
    }
    if (busy || page.classList.contains("is-loading")) {
      // A swing ends before the net goes.
      if (!wait || wait.to !== null) wait = { from: Math.max(now, struck + DOWN + BEAT), to: null };
    } else if (wait && wait.to === null) wait.to = now;
    pace += (moved / (dt * 1000) - pace) * (1 - Math.exp(-dt * 18));
    moved = 0;
    if (Math.abs(pace) + Math.abs(bag.out) + Math.abs(bag.speed) >= 0.02) {
      bag = swing(bag, Math.min(2.2, Math.max(-2.2, (pace / FAST) * 2)), dt);
      const next = poseOf(bag.out, pose);
      if (next !== pose && now - posed >= BEAT) [pose, posed] = [next, now];
    }
    const waiting = wait && waitingFor({ begun: now - wait.from, done: wait.to === null ? null : now - wait.to });
    if (!waiting && wait && wait.to !== null) wait = null;
    const next = waiting || pictureFor({ over, turned: now - turned, struck: now - struck, freed: freed === null ? null : now - freed, pose });
    if (next === shown) return;
    shown = next;
    page.dataset.net = shown;
  });

  // Pictures that were never shown would flash the plain pointer the first time.
  for (const name of [...POSES, ...new Set(RAISED), "dip", "rise", ...[1, 2, 3, 4, 5].map((n) => `swing-${n}`), ...POPS]) new Image().src = `net/${name}${devicePixelRatio > 1 ? "@2x" : ""}.png`;
}

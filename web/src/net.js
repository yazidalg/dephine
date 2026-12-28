// The mouse is a hand net. Its pictures are the browser's own pointers, so the net never lags behind
// the hand. This chooses which one is shown: the bag trails the way the net is moved, anything that
// can be clicked pushes the net up on end, and a press swings it over that from left to right and back.
const POSES = ["left-2", "left-1", "still", "right-1", "right-2"];
const RAISED = ["up-left", "up-left", "up", "up-right", "up-right"]; // the same five for a net on end
const FAST = 1.5; // pixels per millisecond that swing the bag all the way out
const BEAT = 45; // milliseconds for the picture between two poses
const SWEEP = 40; // for each of the three pictures of a net on its way down
const DOWN = 250; // from the press until it goes back at the soonest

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

export function wireNet(scroll) {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const page = document.documentElement;
  let bag = { out: 0, speed: 0 };
  let moved = 0; // pixels to the right since the last frame
  let pace = 0;
  let pose = "still";
  let posed = 0;
  let target = null; // what the net is over, until that has been looked at
  let over = false;
  let [turned, struck, freed] = [-Infinity, -Infinity, -Infinity];
  let shown = "still";

  const mouse = (type, fn) => window.addEventListener(type, (e) => e.pointerType === "mouse" && fn(e), { passive: true });
  mouse("pointermove", (e) => {
    moved += e.movementX;
    target = e.target;
  });
  mouse("pointerover", (e) => (target = e.target));
  mouse("pointerdown", () => over && ([struck, freed] = [performance.now(), null]));
  for (const type of ["pointerup", "pointercancel"]) mouse(type, () => freed === null && (freed = performance.now()));

  scroll.each((dt, now) => {
    if (!dt) return;
    if (target) {
      // The style sheet says what can be clicked: it asks for the pointing hand there.
      const next = target.isConnected && /(pointer|grab|grabbing)$/.test(getComputedStyle(target).cursor);
      if (next !== over) [over, turned] = [next, now];
      target = null;
    }
    pace += (moved / (dt * 1000) - pace) * (1 - Math.exp(-dt * 18));
    moved = 0;
    if (Math.abs(pace) + Math.abs(bag.out) + Math.abs(bag.speed) >= 0.02) {
      bag = swing(bag, Math.min(2.2, Math.max(-2.2, (pace / FAST) * 2)), dt);
      const next = poseOf(bag.out, pose);
      if (next !== pose && now - posed >= BEAT) [pose, posed] = [next, now];
    }
    const next = pictureFor({ over, turned: now - turned, struck: now - struck, freed: freed === null ? null : now - freed, pose });
    if (next === shown) return;
    shown = next;
    page.dataset.net = shown;
  });

  // Pictures that were never shown would flash the plain pointer the first time.
  for (const name of [...POSES, ...new Set(RAISED), "dip", "rise", ...[1, 2, 3, 4, 5].map((n) => `swing-${n}`)]) new Image().src = `net/${name}${devicePixelRatio > 1 ? "@2x" : ""}.png`;
}

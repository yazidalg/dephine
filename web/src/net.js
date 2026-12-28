// The mouse is a hand net. Its pictures are the browser's own pointers, so the net never lags
// behind the hand. All this does is choose the one whose bag trails the way it is being moved.
const POSES = ["left-2", "left-1", "still", "right-1", "right-2"];
const FAST = 1.5; // pixels per millisecond that swing the bag all the way out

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

export function wireNet(scroll) {
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  const page = document.documentElement;
  let bag = { out: 0, speed: 0 };
  let moved = 0; // pixels to the right since the last frame
  let pace = 0;
  let pose = "still";
  let since = 0;
  window.addEventListener("pointermove", (e) => e.pointerType === "mouse" && (moved += e.movementX), { passive: true });
  scroll.each((dt, now) => {
    if (!dt) return;
    pace += (moved / (dt * 1000) - pace) * (1 - Math.exp(-dt * 18));
    moved = 0;
    if (Math.abs(pace) + Math.abs(bag.out) + Math.abs(bag.speed) < 0.02) return;
    bag = swing(bag, Math.min(2.2, Math.max(-2.2, (pace / FAST) * 2)), dt);
    const next = poseOf(bag.out, pose);
    if (next === pose || now - since < 45) return;
    pose = next;
    since = now;
    page.dataset.net = pose;
  });
  // Pictures that were never shown would flash the plain pointer the first time.
  for (const name of [...POSES, "dip", "star", "catch"]) new Image().src = `net/${name}${devicePixelRatio > 1 ? "@2x" : ""}.png`;
}

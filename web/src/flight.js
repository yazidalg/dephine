// How an animal leaves its way and comes back to it. A click only ever changes where the animal
// wants to be. The body follows on a spring with a top speed, so however many clicks come, nothing
// jumps and nothing starts over.
const TAU = Math.PI * 2;
const point = () => ({ x: 0, y: 0, z: 0 });

/** What an animal carries for this. `at` counts the seconds since its last answer began. */
export const flight = () => ({ off: point(), vel: point(), want: point(), flee: point(), at: Infinity, k: 0 });

export function set(p, x, y, z) {
  p.x = x;
  p.y = y;
  p.z = z;
}

/** Moves `f.off` towards `f.want` for `dt` seconds. It never gets faster than `top`. */
export function steer(f, dt, pull, drag, top) {
  const { off, vel, want } = f;
  const keep = Math.exp(-drag * dt);
  vel.x = (vel.x + (want.x - off.x) * pull * dt) * keep;
  vel.y = (vel.y + (want.y - off.y) * pull * dt) * keep;
  vel.z = (vel.z + (want.z - off.z) * pull * dt) * keep;
  const speed = Math.sqrt(vel.x * vel.x + vel.y * vel.y + vel.z * vel.z);
  const slow = speed > top ? top / speed : 1;
  off.x += (vel.x *= slow) * dt;
  off.y += (vel.y *= slow) * dt;
  off.z += (vel.z *= slow) * dt;
}

/**
 * A click reaches an animal: `k` says how near it was, `wait` how long it takes to notice. A second
 * click in the first `busy` seconds only bends what the animal is doing already.
 */
export function startle(f, k, wait, busy) {
  const going = f.at < busy;
  f.k = going ? Math.max(k, f.k) : k;
  if (!going) f.at = -wait;
}

/** How far a point lies from the stretch between two others. */
export function apart(x, y, ax, ay, bx, by) {
  const [dx, dy] = [bx - ax, by - ay];
  const long = dx * dx + dy * dy;
  const t = long > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / long)) : 0;
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

/** `share` of the short way round from one angle to another, and no more than `most`. */
export function turned(from, to, share, most = Infinity) {
  const way = ((((to - from + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return from + Math.min(most, Math.max(-most, way * share));
}

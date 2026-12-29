// What happens once the chest on the sea floor is opened, as arithmetic over the seconds since the
// click. Nothing is simulated step by step, so it ends the same however many frames were drawn.
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export const OPEN = 1.95; // how far the lid stands open, in radians

/** The lid jumps up, swings a little too far, and settles. */
export const lidAt = (s) => (s > 0 ? OPEN * (1 - Math.exp(-5.2 * s) * Math.cos(6.4 * s)) : 0);

/** While it is shut, the lid knocks now and then, so that somebody has a look. */
export function knockAt(t) {
  const s = t % 4.6;
  return s < 0.9 ? 0.075 * Math.abs(Math.sin(s * 15)) * Math.exp(-3.2 * s) : 0;
}

/**
 * A coin on its way from the chest to the sand: it shoots out, hangs, and sinks from side to side.
 * Writes the place into `into` and returns how much of its tumbling is still to come, 1 to 0.
 */
export function coinAt({ from, to, rise, wait, long, sway }, s, into) {
  const u = clamp((s - wait) / long);
  const along = 1 - (1 - u) ** 2.2;
  const top = Math.max(from.y, to.y) + rise;
  const up = clamp(u / 0.3);
  const down = clamp((u - 0.3) / 0.7);
  into.x = from.x + (to.x - from.x) * along + sway * Math.sin(down * TAU * 1.5) * down * (1 - down) * 4;
  into.z = from.z + (to.z - from.z) * along;
  into.y = down > 0 ? to.y + (top - to.y) * (1 - down * down * (1.6 - 0.6 * down)) : from.y + (top - from.y) * (1 - (1 - up) ** 2);
  return (1 - u) ** 1.5;
}

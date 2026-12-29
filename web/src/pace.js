// Weak graphics chips get fewer pixels before they get a jerky picture. What one 3D view has found out
// about the chip holds for the other one as well.
const STEPS = [1.75, 1.25, 1]; // pixels of the picture to one of the layout
const LATE = 27; // ms from one frame to the next that are too many
const PATIENCE = 45; // slow frames, less one for every two good ones

let step = 0;

/** How many pixels to draw, at most `limit`. */
export const sharpness = (limit = STEPS[0]) => Math.min(globalThis.devicePixelRatio || 1, limit, STEPS[step]);

/** Gets the time between two frames, and calls `fewer` when there have to be fewer pixels from now on. */
export function createPace(fewer) {
  let slow = 0;
  return (ms) => {
    if (ms > 200) return; // a tab that was asleep, not a slow frame
    slow = Math.max(0, slow + (ms > LATE ? 1 : -0.5));
    if (slow < PATIENCE || step === STEPS.length - 1) return;
    slow = 0;
    step++;
    fewer();
  };
}

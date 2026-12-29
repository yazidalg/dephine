// Weak graphics chips get fewer pixels before they get a jerky picture. What one 3D view has found out
// about the chip holds for the other one as well.
const STEPS = [1.75, 1.25, 1]; // pixels of the picture to one of the layout
const LATE = 27; // ms from one frame to the next that are too many
const PATIENCE = 45; // slow frames, less one for every two good ones

// Many phones ask for 120 pictures a second and cannot draw them. Then quick and slow ones take turns,
// and that looks worse than fewer of them in an even beat. So a touch screen gets 60 a second at most,
// and 30 once every other one of those would come too late.
const FULL = 10; // ms until the next picture may come, so a screen with 120 leaves out every other one
const HALF = 29;
const BUSY = 23; // ms of work for a frame that are too many for 60 a second
const EASY = 16; // and so few that it can have them again

let step = 0;
let work = 0;
let halved = false;

/** How many pixels to draw, at most `limit`. */
export const sharpness = (limit = STEPS[0]) => Math.min(globalThis.devicePixelRatio || 1, limit, STEPS[step]);

/** Notes how many ms a frame with a picture in it kept the processor busy. */
export function noteWork(ms) {
  if (ms > 200) return; // that was something else
  work += (ms - work) / 20;
  if (halved ? work < EASY : work > BUSY) halved = !halved;
}

let watch = null;
let begun = 0;
/** Times the frame we are in. A message has its turn when the browser has done its own part of it, too. */
function timeFrame() {
  if (begun) return;
  if (!watch) {
    watch = new MessageChannel();
    watch.port1.onmessage = () => {
      noteWork(performance.now() - begun);
      begun = 0;
    };
  }
  begun = performance.now();
  watch.port2.postMessage(0);
}

/**
 * Gets the time since the last picture of a view and says whether the next one is due. Calls `fewer` before
 * a picture that has to do with fewer pixels from then on. With `even`, for a touch screen, the pictures
 * keep a beat: `half` asks for the slower one, and `hurry` for the quicker one whatever it costs.
 */
export function createPace(fewer, { even = false } = {}) {
  let slow = 0;
  return (ms, { half = false, hurry = false } = {}) => {
    const beat = !even ? 0 : (half || halved) && !hurry ? HALF : FULL;
    if (ms < beat) return false;
    if (even) timeFrame();
    if (ms > 200) return true; // a tab that was asleep, not a slow frame
    slow = Math.max(0, slow + (ms > LATE + (beat === HALF ? 17 : 0) ? 1 : -0.5));
    if (slow < PATIENCE || step === STEPS.length - 1) return true;
    slow = 0;
    step++;
    fewer();
    return true;
  };
}

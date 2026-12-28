// The loading screen: a small ship that comes in from the horizon. The approach itself is a CSS
// animation, so it starts with the first paint, always takes its time, and stays smooth while the
// page is busy building the sea. On a slow connection the ship waits off the harbour.
//
// At the top of the page the opening is one shot: the camera has been looking up at the night sky,
// the stars come out, and it tilts down until the sea, the ship and the words are in the picture.
const WAIT = 0.62; // the share of the approach that needs nothing to be ready
const REST = 600; // ms, the least that is left for the ship to come in
const TILT = 2700; // ms, as long as the longest part of it in styles.css

export function createLoading(root, { calm = false, onOpen = () => {} } = {}) {
  const page = document.documentElement.classList;
  const [approach] = root.querySelector(".loading-ship").getAnimations();
  const { duration } = approach?.effect.getComputedTiming() ?? {};
  let ready = false;
  // The page itself lifts a loading screen that takes too long, and then it has to scroll as well.
  const late = setTimeout(onOpen, Math.max(0, 15_000 - performance.now()));

  // The ship's own place decides this and not the clock: a busy page shows its first frames late.
  // One that has arrived stays, because a new speed would send it back to the horizon.
  const hold = () => {
    if (ready || approach.playState === "finished") return;
    const left = duration * WAIT - approach.currentTime;
    if (left > 0) setTimeout(hold, left);
    else approach.updatePlaybackRate(0.06);
  };
  if (approach) hold();

  return {
    /** Little is left to do, so the ship comes in meanwhile, a bit slower than it could. */
    near() {
      if (approach?.playState !== "running") return;
      ready = true;
      approach.updatePlaybackRate(0.6);
    },
    /** Everything is there: the ship comes in, and then the page opens. */
    async open() {
      ready = true;
      clearTimeout(late);
      if (approach?.playState === "running") {
        const left = duration - approach.currentTime;
        approach.updatePlaybackRate(Math.max(1, left / Math.max(REST, duration - performance.now())));
        await approach.finished.catch(() => {}); // hidden while it was still on its way
      }
      const top = page.contains("is-loading") && !calm && window.scrollY < 8;
      if (top) page.add("is-opening");
      page.remove("is-loading");
      root.classList.add("leaving");
      setTimeout(() => {
        page.remove("is-opening");
        root.remove();
        onOpen();
      }, top ? TILT : 700);
    },
  };
}

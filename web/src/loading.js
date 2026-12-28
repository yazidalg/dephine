// The loading screen: a small ship that comes in from the horizon. The approach itself is a CSS
// animation, so it starts with the first paint, always takes its time, and stays smooth while the
// page is busy building the sea. On a slow connection the ship waits off the harbour.
//
// At the top of the page the opening is one shot: the camera has been looking up at the night sky,
// the stars come out, and it tilts down until the sea, the ship and the words are in the picture.
const WAIT = 0.62; // the share of the approach that needs nothing to be ready
const TILT = 2700; // ms, as long as the longest part of it in styles.css

export function createLoading(root, { calm = false, onOpen = () => {} } = {}) {
  const page = document.documentElement.classList;
  const [approach] = root.querySelector(".loading-ship").getAnimations();
  let ready = false;
  // The page itself lifts a loading screen that takes too long, and then it has to scroll as well.
  const late = setTimeout(onOpen, Math.max(0, 15_000 - performance.now()));

  if (approach) {
    const { duration } = approach.effect.getComputedTiming();
    setTimeout(() => ready || approach.updatePlaybackRate(0.06), Math.max(0, duration * WAIT - approach.currentTime));
  }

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
        approach.updatePlaybackRate(1);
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

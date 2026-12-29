// Heavy, eased scrolling with Lenis, and the page's only animation loop outside the 3D view.
// With reduced motion, or when Lenis does not load, the browser scrolls as it always does.

const EASED = { duration: 1.15, easing: (t) => 1 - (1 - t) ** 4 };
const SCROLL_KEYS = new Set([" ", "ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", "Tab"]);

export function createScroll({ calm = false } = {}) {
  let lenis = null;
  let input = Number.NEGATIVE_INFINITY; // when the visitor last used wheel, screen or keys
  let push = 0; // which way that was: 1 down, -1 up, 0 for a finger
  let touching = false;
  let going = false; // a link is taking the page somewhere
  let locked = false;
  const everyFrame = new Set();
  const gliding = () => lenis?.isScrolling === "smooth";

  const hand = (way = 0) => {
    input = performance.now();
    push = way;
    going = false;
  };
  const passive = { passive: true };
  window.addEventListener("wheel", (e) => e.ctrlKey || hand(Math.sign(e.deltaY)), passive);
  window.addEventListener("touchstart", () => (hand(), (touching = true)), passive);
  window.addEventListener("touchmove", () => hand(), passive);
  for (const type of ["touchend", "touchcancel"]) window.addEventListener(type, (e) => (hand(), (touching = e.touches.length > 0)), passive);
  window.addEventListener("keydown", (e) => SCROLL_KEYS.has(e.key) && hand());

  if (!calm) {
    import("lenis").then(
      ({ default: Lenis }) => {
        lenis = new Lenis({ ...EASED, smoothWheel: true });
        lock(locked);
      },
      () => {},
    );
  }

  // Where the page is, asked once when it moves. Whoever asks the browser after something has been written
  // makes it lay the page out on the spot, and on a phone that alone used to take half the frame.
  let place = null; // as long as a frame lasts
  let told = window.scrollY;
  window.addEventListener("scroll", () => (told = window.scrollY), passive);
  let last = 0;
  requestAnimationFrame(function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    lenis?.raf(now);
    place = gliding() ? window.scrollY : told;
    for (const fn of everyFrame) fn(dt, now);
    place = null;
  });

  /** While on, the wheel does not move the page. Turning it on ends whatever Lenis was easing towards. */
  function lock(on) {
    locked = on;
    if (on) lenis?.stop();
    else lenis?.start();
  }
  const halt = () => {
    lock(true);
    lock(false);
  };

  return {
    get y() {
      return place ?? window.scrollY;
    },
    /** Where the page is heading: past the present position while a wheel turn is easing out. */
    get goal() {
      return gliding() ? lenis.targetScroll : (place ?? window.scrollY);
    },
    get gliding() {
      return gliding();
    },
    get input() {
      return input;
    },
    get push() {
      return push;
    },
    get touching() {
      return touching;
    },
    get going() {
      return going;
    },
    lock,
    halt,
    jump(y) {
      if (gliding()) halt();
      window.scrollTo({ top: y, behavior: "instant" });
      told = window.scrollY;
      if (place !== null) place = told;
    },
    /** Travels there the way a click on a link does. */
    go(y, done = () => {}) {
      lock(false); // a link in the menu travels before the menu has closed
      going = true;
      const arrived = () => {
        going = false;
        done();
      };
      if (lenis) return lenis.scrollTo(y, { duration: 1.5, onComplete: arrived });
      window.scrollTo({ top: y, behavior: calm ? "instant" : "smooth" });
      setTimeout(arrived, calm ? 0 : 900);
    },
    /** Runs on every frame, after the page has moved. */
    each(fn) {
      everyFrame.add(fn);
    },
  };
}

/** Where the page stands when a link has led to a section, with the room the stylesheet asks for. */
export const landing = (section, y) =>
  section.getBoundingClientRect().top + y - (Number.parseFloat(getComputedStyle(section).scrollMarginTop) || 0);

/** Links inside the page travel instead of jumping, and leave the focus where they went. */
export function wireLinks(scroll, placeOf) {
  document.addEventListener("click", (e) => {
    const link = e.target.closest?.('a[href^="#"]:not(.skip)');
    if (!link || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target) return;
    e.preventDefault();
    history.pushState(null, "", link.hash);
    scroll.go(placeOf(target), () => {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    });
  });
}

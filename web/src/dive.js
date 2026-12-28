// Ties the deep water to the page. It is built once the opening is on screen, sinks with the
// scroll, and only draws while some of it can be seen.
export function createDive({ canvas, root, foot, scroll, calm = false }) {
  const wide = matchMedia("(min-width: 960px)");
  const find = (selector) => root.querySelector(selector);
  let deep = null;
  let top = 0; // of the dive, in pixels from the top of the page
  let near = false;

  const placeOf = (node) => node.getBoundingClientRect().top + scroll.y - top;
  function measure() {
    top = root.getBoundingClientRect().top + scroll.y;
    if (!deep) return;
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const length = foot.getBoundingClientRect().bottom + scroll.y - top;
    const head = (id) => placeOf(find(`#${id} h2`));
    const end = (id) => placeOf(find(`#${id}`)) + find(`#${id}`).offsetHeight;
    deep.setLayout({
      w, h, length, wide: wide.matches,
      at: {
        manta: head("checks") + h * (wide.matches ? 0.02 : -0.2), // on a phone it passes above the words
        shoals: [head("checks") + h * 0.34, head("limits") - h * 0.1],
        whale: head("incident") - h * 0.42,
        wreck: head("incident") + h * 0.2,
        angler: head("integrate") + h * (wide.matches ? 0.1 : -0.17),
      },
      cave: [head("integrate") - h * 0.75, end("integrate") + h * 0.3],
      bells: [head("market") - h * 0.6, end("market") + h * 0.1],
      ground: foot.getBoundingClientRect().bottom - foot.querySelector(".button").getBoundingClientRect().top + 14,
      // Glass has its own way of keeping words readable. These stand in the open water.
      text: [...root.querySelectorAll("h2, .intro, .book, .columns p, .code figcaption, .answers, .ids, .limits ul, .name p, .meanings")].map((n) => {
        const box = n.getBoundingClientRect();
        const y = box.top + scroll.y - top;
        return [box.left - 12, y - 12, box.right + 12, y + box.height + 12];
      }),
    });
    deep.setScroll(scroll.y - top);
  }

  function run() {
    if (near && !document.hidden) deep?.play();
    else deep?.pause();
  }
  scroll.each(() => {
    const y = scroll.y - top;
    const now = y > -window.innerHeight;
    if (now) deep?.setScroll(y);
    if (now === near) return;
    near = now;
    run();
  });
  document.addEventListener("visibilitychange", run);

  /** Taps and the pointer reach the water wherever no text or control is in the way. */
  const at = (e) => [e.clientX / canvas.clientWidth, e.clientY / canvas.clientHeight];
  for (const part of [root, foot]) {
    part.addEventListener("pointermove", (e) => e.pointerType === "mouse" && deep?.point(...at(e)), { passive: true });
    part.addEventListener("pointerleave", () => deep?.point());
    part.addEventListener("click", (e) => e.target.closest("a, button, .dot, .tell") || deep?.touch(...at(e)));
  }

  return {
    async open() {
      const { createDeep } = await import("./deep.js");
      const made = createDeep(canvas, { calm });
      deep = made;
      measure();
      await made.prepare();
      new ResizeObserver(measure).observe(document.body);
      new ResizeObserver(measure).observe(canvas);
      run();
      document.documentElement.classList.add("deep");
    },
  };
}

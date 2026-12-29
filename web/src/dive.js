// Ties the deep water to the page. It is built once the opening is on screen, sinks with the
// scroll, and only draws while some of it can be seen.
export function createDive({ canvas, root, foot, scroll, calm = false, touch = false }) {
  const wide = matchMedia("(min-width: 960px)");
  const find = (selector) => root.querySelector(selector);
  let deep = null;
  let top = 0; // of the dive, in pixels from the top of the page
  let near = false;
  let view = window.innerHeight; // asked for once, because on a phone the answer takes a layout
  window.addEventListener("resize", () => (view = window.innerHeight));
  const over = touch ? 160 : 0; // how far the canvas reaches past the screen where a finger moves the page
  let size = [1, 1]; // of the screen, without that
  if (over) canvas.style.setProperty("--over", `${over}px`);
  canvas.classList.toggle("travels", touch);

  // The chest on the floor is drawn, so an unseen button lies over it, for the keyboard as well.
  const lid = foot.querySelector(".chest");
  let below = Infinity; // where the foot begins on the page
  let covered = "";
  function cover() {
    if (!deep || scroll.y + view < below - 400) return;
    const { x, y, w, h } = deep.chest;
    const place = `width:${w.toFixed()}px;height:${h.toFixed()}px;transform:translate(${x.toFixed(1)}px,${(y - below + scroll.y).toFixed(1)}px)`;
    if (place !== covered) lid.style.cssText = covered = place;
  }
  /** Where a part of the foot will be once it has drifted in: a transform does not count here. */
  function inFoot(node) {
    let [x, y] = [0, 0];
    for (let n = node; n && n !== foot; n = n.offsetParent) [x, y] = [x + n.offsetLeft, y + n.offsetTop];
    return [x, y];
  }

  const placeOf = (node) => node.getBoundingClientRect().top + scroll.y - top;
  function measure() {
    top = root.getBoundingClientRect().top + scroll.y;
    if (!deep) return;
    const [w, h] = (size = [canvas.clientWidth, canvas.clientHeight - 2 * over]);
    const length = foot.getBoundingClientRect().bottom + scroll.y - top;
    const head = (id) => placeOf(find(`#${id} h2`));
    const button = foot.querySelector(".button");
    const [left, up] = inFoot(button);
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
      ground: foot.offsetHeight - up + 14,
      beside: left + button.offsetWidth + 14,
      // Glass has its own way of keeping words readable. These stand in the open water.
      text: [...root.querySelectorAll("h2, .intro, .book, .columns p, .code figcaption, .answers, .ids, .limits ul, .name p, .meanings")].map((n) => {
        const box = n.getBoundingClientRect();
        const y = box.top + scroll.y - top;
        return [box.left - 12, y - 12, box.right + 12, y + box.height + 12];
      }),
    });
    deep.setScroll(scroll.y - top);
    below = foot.getBoundingClientRect().top + scroll.y;
    cover();
  }

  function run() {
    if (near && !document.hidden) deep?.play();
    else deep?.pause();
  }
  scroll.each(() => {
    const y = scroll.y - top;
    const now = y > -view - over;
    if (now) {
      deep?.setScroll(y);
      cover();
    }
    if (now === near) return;
    near = now;
    run();
  });
  document.addEventListener("visibilitychange", run);

  /** Taps and the pointer reach the water wherever no text or control is in the way. */
  const at = (e) => [e.clientX / size[0], e.clientY / size[1]];
  for (const part of [root, foot]) {
    part.addEventListener("pointermove", (e) => e.pointerType === "mouse" && deep?.point(...at(e)), { passive: true });
    part.addEventListener("pointerleave", () => deep?.point());
    part.addEventListener("click", (e) => e.target.closest("a, button, .dot, .tell") || deep?.touch(...at(e)));
  }
  lid.addEventListener("click", (e) => {
    if (e.detail) deep.touch(...at(e)); // not from the keyboard, which has no place to touch
    deep.openChest();
    lid.setAttribute("aria-expanded", "true");
    lid.setAttribute("aria-label", "Treasure chest with XLM and BTC coins");
  });

  return {
    async open() {
      const { createDeep } = await import("./deep.js");
      const made = createDeep(canvas, { calm, over, move: (y) => (canvas.style.transform = `translate3d(0, ${(top + y).toFixed(2)}px, 0)`) });
      deep = made;
      measure();
      await made.prepare();
      lid.hidden = false;
      new ResizeObserver(measure).observe(document.body);
      new ResizeObserver(measure).observe(canvas);
      run();
      document.documentElement.classList.add("deep");
    },
  };
}

// The menu on a phone. Water rises until it fills the screen, and the links come up in it. The
// button gets out of the way while the page goes down and comes back as soon as it goes up.

/** Whether the button is away, from how far the page has moved one way since it last turned. */
export function awayAfter(away, run, y = Number.POSITIVE_INFINITY) {
  if (y < 80) return false;
  if (run > 40) return true;
  return run < -14 ? false : away;
}

/** The section the page is in: the last one that has come past the middle of the screen. */
export const sectionAt = (tops, middle) => tops.reduce((found, top, i) => (top <= middle ? i : found), -1);

export function wireMenu({ button, menu, scroll, behind, narrow }) {
  const page = document.documentElement;
  const links = [...menu.querySelectorAll('a[href^="#"]')];
  const sections = links.map((a) => document.getElementById(a.hash.slice(1)));
  [...menu.querySelectorAll("a")].forEach((a, i) => a.style.setProperty("--n", i));
  const isOpen = () => page.classList.contains("menu-open");

  function set(open) {
    if (open === isOpen()) return;
    if (open) {
      const at = sectionAt(sections.map((s) => s.getBoundingClientRect().top), window.innerHeight / 2);
      links.forEach((a, i) => (i === at ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
    }
    page.classList.toggle("menu-open", open);
    button.setAttribute("aria-expanded", String(open));
    button.setAttribute("aria-label", open ? "Close the menu" : "Menu");
    for (const part of behind) part.inert = open;
    scroll.lock(open);
  }

  button.addEventListener("click", () => set(!isOpen()));
  // It has to close first: the page only travels to a link once it may move again.
  menu.addEventListener("click", (e) => e.target.closest("a") && set(false), { capture: true });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !isOpen()) return;
    set(false);
    button.focus();
  });
  narrow.addEventListener("change", () => set(false));

  let last = scroll.y;
  let run = 0;
  let away = false;
  scroll.each(() => {
    const y = scroll.y;
    if (y === last) return;
    run = Math.sign(y - last) === Math.sign(run) ? run + y - last : y - last;
    last = y;
    const next = awayAfter(away, run, y);
    if (next === away) return;
    away = next;
    button.classList.toggle("away", away);
  });
}

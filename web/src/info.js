// The small "i" circles. What stands behind one opens when it is pointed at, tapped or pressed, and
// stays with it while the page moves. Without this file the browser still opens them on a click.
const GAP = 12; // pixels between a circle and what it opens
const EDGE = 16; // and between that and the edge of the screen

/** Below the circle, or above it when there is more room, and whole on the screen either way. */
export function placeFor(spot, size, view) {
  const [above, below] = [spot.top - GAP - EDGE, view.h - spot.bottom - GAP - EDGE];
  const under = size.h <= below || below >= above;
  const left = Math.max(EDGE, Math.min(spot.left + spot.width / 2 - 36, view.w - size.w - EDGE));
  // On a phone held sideways a tall pane fits neither above nor below, so it covers a part of the text.
  const top = under ? spot.bottom + GAP : spot.top - GAP - size.h;
  return { left, top: Math.max(EDGE, Math.min(top, view.h - size.h - EDGE)), under };
}

export function wireInfo(scroll) {
  if (!HTMLElement.prototype.showPopover) return;
  let shown = null; // the circle and the pane that are open

  function place() {
    const { button, pane } = shown;
    const spot = button.getBoundingClientRect();
    if (spot.bottom < 0 || spot.top > window.innerHeight) return pane.hidePopover();
    const view = { w: document.documentElement.clientWidth, h: window.innerHeight };
    const { left, top, under } = placeFor(spot, { w: pane.offsetWidth, h: pane.offsetHeight }, view);
    pane.style.translate = `${left.toFixed(1)}px ${top.toFixed(1)}px`;
    pane.style.transformOrigin = `${(spot.left + spot.width / 2 - left).toFixed(1)}px ${under ? "0%" : "100%"}`;
  }
  scroll.each(() => shown && place());

  for (const button of document.querySelectorAll(".info")) {
    const pane = document.getElementById(button.getAttribute("popovertarget"));
    let timer = 0;
    let kept = false; // opened with a click, so it stays when the mouse leaves
    const soon = (fn, ms) => {
      clearTimeout(timer);
      timer = setTimeout(fn, ms);
    };
    const show = () => {
      if (pane.matches(":popover-open")) return;
      pane.showPopover();
      shown = { button, pane };
      place();
    };
    const hide = () => pane.matches(":popover-open") && pane.hidePopover();

    button.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && soon(show, 90));
    pane.addEventListener("pointerenter", () => clearTimeout(timer));
    for (const node of [button, pane]) node.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && !kept && soon(hide, 240));
    button.addEventListener("click", (e) => {
      e.preventDefault(); // the browser would close what pointing at it has just opened
      clearTimeout(timer);
      if (kept) return hide();
      show();
      kept = true;
    });
    pane.addEventListener("beforetoggle", (e) => {
      if (e.newState === "open") return;
      kept = false;
      if (shown?.pane === pane) shown = null;
    });
  }
}

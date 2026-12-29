// Every asset Keel measured, placed by how much its market could absorb. Filled dots
// would get a limit from the guard, open ones would be refused at any size (D-1).

const NS = "http://www.w3.org/2000/svg";
const LABELLED = new Set(["yUSDC", "XLM", "USTRY", "EURC", "sUSD", "AQUA", "BTC", "XRP"]);

export const allowed = (row) => row.band === "LOW" || row.band === "MEDIUM";

/** Dollars for reading: whole above ten, cents below, and a floor for dust. Chart only. */
export function dollars(text) {
  const [whole, frac = ""] = text.split(".");
  if (whole.length > 1) return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
  const cents = `${whole}.${frac.padEnd(2, "0").slice(0, 2)}`;
  return cents === "0.00" ? "less than $0.01" : `$${cents}`;
}

const svg = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

/**
 * Positions for one row of dots that would overlap: each goes to the free height
 * nearest the middle line. Assets under one dollar share a block at the left edge.
 */
export function layout(rows, { width, radius, start, max }) {
  const gap = radius * 2 + 3;
  const usd = (r) => Number.parseFloat(r.maxSafeCollateral); // screen position only
  const x = (v) => start + (Math.log10(v) / Math.log10(max)) * (width - start - radius - 4);
  const sorted = [...rows].sort((a, b) => usd(b) - usd(a));
  const placed = [];
  for (const row of sorted.filter((r) => usd(r) >= 1)) {
    const cx = x(usd(row));
    let cy = 0;
    for (let k = 0; ; k++) {
      cy = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (gap / 2);
      if (placed.every((p) => Math.hypot(p.cx - cx, p.cy - cy) >= gap)) break;
    }
    placed.push({ row, cx, cy });
  }
  const dust = sorted.filter((r) => usd(r) < 1);
  const cols = Math.max(1, Math.floor((start - gap * 1.6) / gap));
  const lines = Math.ceil(dust.length / cols);
  dust.forEach((row, i) =>
    placed.push({ row, cx: radius + 2 + (i % cols) * gap, cy: (Math.floor(i / cols) - (lines - 1) / 2) * gap }),
  );
  return { placed, x, dustWidth: cols * gap };
}

/**
 * Names for a few dots, above the dots or below them, each on the nearest line where it
 * does not run into the name before it.
 */
export function placeNames(dots, { width, radius, measure }) {
  const line = 19;
  const seen = new Set();
  const named = dots.filter(({ row }) => LABELLED.has(row.code) && !seen.has(row.code) && seen.add(row.code)).sort((a, b) => a.cx - b.cx);
  const near = dots.filter((d) => named.length && d.cx > named[0].cx - 30);
  const edges = { up: Math.min(...near.map((d) => d.cy)) - radius - 13, down: Math.max(...near.map((d) => d.cy)) + radius + 22 };
  const used = { up: [], down: [] }; // where the last name on each line ends
  const names = named.map((dot) => {
    const side = dot.cy > 0 ? "down" : "up";
    const w = measure(dot.row.code) + 12;
    const left = Math.min(Math.max(0, dot.cx - w / 2), width - w);
    let k = used[side].findIndex((end) => end <= left);
    if (k < 0) k = used[side].length;
    used[side][k] = left + w;
    return { dot, side, k, w, left };
  });
  // The line to a name further out must not run through this one, so it moves over a little.
  for (const name of names) {
    const beside = names.filter((n) => n !== name && n.side === name.side && n.k === name.k);
    for (const { dot } of names.filter((n) => n.side === name.side && n.k > name.k)) {
      if (dot.cx <= name.left + 2 || dot.cx >= name.left + name.w - 2) continue;
      const left = name.dot.cx <= dot.cx ? dot.cx - name.w + 2 : dot.cx - 2;
      if (left < 0 || left + name.w > width || beside.some((n) => left < n.left + n.w && left + name.w > n.left)) continue;
      name.left = left;
    }
  }
  return names.map(({ dot, side, k, w, left }) => {
    const y = side === "up" ? edges.up - k * line : edges.down + k * line;
    const lead = Math.min(Math.max(dot.cx, left + 9), left + w - 9); // under the name, as near to the dot as it can be
    return { dot, x: left + w / 2, y, lead, from: side === "up" ? y + 5 : y - 14, to: dot.cy + (side === "up" ? -radius - 1 : radius + 1) };
  });
}

export function drawMarket(host, rows) {
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  const legend = document.createElement("p");
  legend.className = "legend";
  legend.innerHTML = "<span>Gets a limit</span><span>Refused at any size</span>";
  host.replaceChildren(legend, tip);
  let chart = null;
  let lastWidth = 0;

  function draw() {
    const width = host.clientWidth;
    if (!width || width === lastWidth) return;
    lastWidth = width;
    const small = width < 640;
    const radius = small ? 4.5 : 7;
    const start = small ? 82 : 190;
    const { placed, x } = layout(rows, { width, radius, start, max: 300_000 });
    const pen = document.createElement("canvas").getContext("2d");
    pen.font = '700 13.5px "Murecho", sans-serif';
    const names = placeNames(placed, { width, radius, measure: (text) => pen.measureText(text).width });
    const top = Math.min(...placed.map((p) => p.cy - radius), ...names.map((n) => n.y - 12)) - 12;
    const bottom = Math.max(...placed.map((p) => p.cy + radius), ...names.map((n) => n.y + 4)) + 12;
    const next = svg("svg", { viewBox: `0 ${top} ${width} ${bottom - top + 34}`, height: bottom - top + 34, role: "group", "aria-label": "85 Stellar assets by the collateral their market could absorb, from under one dollar to about 195,000 dollars" });

    // On the smallest screens there is no room for all four.
    for (const [v, label] of [[1, "$1"], [100, "$100"], [10_000, small ? "$10k" : "$10,000"], [100_000, small ? "$100k" : "$100,000"]]) {
      if (width < 300 && v === 10_000) continue;
      const at = x(v);
      next.append(
        svg("line", { class: "axis", x1: at, x2: at, y1: top + 8, y2: bottom }),
        svg("text", { x: at, y: bottom + 20, "text-anchor": v === 1 ? "start" : "middle" }, label),
      );
    }
    next.append(svg("text", { x: 0, y: bottom + 20 }, "Under $1"));

    // Side by side in a few shoals. A phone moves those, and not every dot on its own.
    const shoals = Array.from({ length: 5 }, (_, k) => svg("g", { class: "shoal", style: `--late:${k / 4}` }));
    next.append(...shoals);
    for (const { row, cx, cy } of placed) {
      const text = `${row.code}, ${dollars(row.maxSafeCollateral)}, rated ${row.band}`;
      const dot = svg("g", { class: "dot", role: "img", "aria-label": text, style: `--late:${(cx / width).toFixed(2)}` },
        svg("circle", { class: allowed(row) ? "allowed" : "refused", cx, cy, r: radius - 1 }),
        svg("circle", { class: "hit", cx, cy, r: radius + 4 }));
      const show = () => {
        dot.classList.add("on");
        const name = document.createElement("b");
        name.textContent = row.code;
        tip.replaceChildren(name, `${dollars(row.maxSafeCollateral)} of depth, rated ${row.band}`);
        tip.hidden = false;
        const y = legend.offsetHeight + 10 + cy - top;
        const left = Math.min(Math.max(0, cx - tip.offsetWidth / 2), width - tip.offsetWidth);
        tip.style.transform = `translate(${left}px, ${y - tip.offsetHeight - radius - 10}px)`;
      };
      const hide = () => {
        dot.classList.remove("on");
        tip.hidden = true;
      };
      dot.addEventListener("pointerenter", show);
      dot.addEventListener("pointerleave", hide);
      shoals[Math.min(4, Math.floor((cx / width) * 5))].append(dot);
    }
    const tags = svg("g", { class: "tags" });
    next.append(tags);
    for (const { dot, x: at, y, lead, from, to } of names) {
      tags.append(
        svg("line", { class: "lead", x1: lead, y1: from, x2: dot.cx, y2: to }),
        svg("text", { class: "tag", x: at, y, "text-anchor": "middle" }, dot.row.code),
      );
    }
    chart?.remove();
    chart = next;
    host.append(next);
  }

  draw();
  new ResizeObserver(draw).observe(host);
}

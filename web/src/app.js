// Wires the page to the guard. The page works in this order: draw the sea, connect to
// testnet, read what the guard has on chain, then ask it about the deposit on screen.
import { CONFIG, contractUrl, txUrl } from "./config.js";
import { amountText, clock, dayAndTime, ONE, parseAmount, priceText, shortId, span, usdText, valueOf } from "./format.js";
import { connect, spreadBps } from "./guard.js";
import { explain, withAmount } from "./explain.js";
import { createDemo, plan } from "./demo.js";
import { createDive } from "./dive.js";
import { createFilm } from "./film.js";
import { wireInfo } from "./info.js";
import { createLoading } from "./loading.js";
import { createMark, REST } from "./mark.js";
import { allowed, dollars, drawMarket } from "./market.js";
import { wireMenu } from "./menu.js";
import { wireNet } from "./net.js";
import { createScroll, landing, wireLinks } from "./scroll.js";
import { createShore } from "./shore.js";
import { sizesOf } from "./sizes.js";
import { createSky } from "./sky.js";
import { createTide, intoBubbles } from "./tide.js";
import { createTopbar } from "./topbar.js";
import { createVoyage } from "./voyage.js";

const SDK = {
  src: "https://cdn.jsdelivr.net/npm/@stellar/stellar-sdk@17.4.0/dist/stellar-sdk.min.js",
  integrity: "sha384-XFLlFedMV0w1RG+x1e/VrR49BGtuDQzvn5/guUY+sDYOP/+yiKIVgBn8OuTH/eye",
};
const DAY = 86_400;
const { XLM, BTC } = CONFIG.assets;

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};
const link = (href, text) => el("a", { href }, text);
const nowSecs = () => Math.floor(Date.now() / 1000);
const wide = matchMedia("(min-width: 960px)");
const narrow = matchMedia("(max-width: 899.98px), (max-width: 1023.98px) and (max-height: 500px)"); // the links are behind a button
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const touch = matchMedia("(pointer: coarse)"); // a phone or a tablet

const state = {
  asset: XLM,
  amount: XLM.start,
  live: {}, // per asset name: { band, total, verdict }
  prices: {}, // per asset name: each oracle's own answer
  readings: [],
  answered: null, // { name, amount, verdict }: the last real answer for what is on screen
  reader: null,
  sdk: null,
};
let sea = null;
let inFilm = false; // the ship carries the film's deposit instead of the visitor's
const scroll = createScroll({ calm: calm.matches, touch: touch.matches });
scroll.lock(true);
const loading = createLoading($("loading"), { calm: calm.matches, onOpen: () => scroll.lock(false) });
let voyage = null;
const stars = { sky: createSky($("stage")), spot: null };
export const film = createFilm({
  root: $("how"),
  stage: $("stage"),
  stars,
  calm: calm.matches,
  onShow: () => voyage?.show(),
  onBoard: (on) => {
    inFilm = on;
    sea.setName(on ? "XLM" : state.asset.name);
    drawBed();
    if (!on) render();
  },
});

// ---------------------------------------------------------------- the deposit on screen

const live = () => state.live[state.asset.name];
const bandIsFresh = (band) => Boolean(band) && band.validUntil > nowSecs();

/** The slider runs a third past the limit, so there is room to go too far. */
function sliderEnd() {
  const cap = live()?.verdict.cap ?? 0n;
  return cap > 0n ? (cap * 135n) / 100n : (state.asset.most ?? state.asset.start * 2n);
}

function amountAt(position) {
  const step = state.asset === XLM ? 1000n * ONE : ONE / 100n;
  const raw = (sliderEnd() * BigInt(position)) / 1000n;
  const rounded = ((raw + step / 2n) / step) * step;
  return rounded > 0n ? rounded : step;
}

function currentVerdict() {
  const known = live();
  if (!known) return null;
  const { answered, asset, amount } = state;
  // A reading runs out by itself. From then on the contract gives no answer, so the page must not either.
  if (known.verdict.cap > 0n && !bandIsFresh(known.band)) {
    return { verdict: { ...known.verdict, status: "Unevaluated", reasons: ["BandExpired"], cap: 0n }, real: false };
  }
  if (answered && answered.name === asset.name && answered.amount === amount) return { verdict: answered.verdict, real: true };
  return { verdict: withAmount(known.verdict, amount + known.total), real: false };
}

function render() {
  const { asset, amount } = state;
  const end = sliderEnd();
  const at = Number((amount * 1000n) / end);
  const size = $("size");
  if (document.activeElement !== size) size.value = String(Math.min(1000, at));
  // The lifebuoy's middle travels 34 px less than the channel, and the limit has to line up with it.
  const along = (share) => `calc(17px + (100% - 34px) * ${Math.min(1, share)})`;
  const slider = size.parentElement;
  slider.style.setProperty("--fill", along(at / 1000));
  size.setAttribute("aria-valuetext", `${amountText(amount)} ${asset.name}`);

  const known = live();
  if (!known) return;
  const { verdict, real } = currentVerdict();
  const { band, total } = known;

  const tick = $("slider-limit");
  tick.hidden = verdict.cap === 0n;
  slider.style.setProperty("--at", along(Number((verdict.cap * 1000n) / end) / 1000));

  const value = valueOf(amount, verdict.price);
  const worth = $("worth");
  worth.textContent = verdict.price > 0n ? `About ${usdText(value)}, at the middle of ${verdict.oraclesUsed} oracle prices.` : "No price right now.";

  const words = explain({ verdict, asset, amount, held: total, band });
  $("answer-title").textContent = words.title;
  stamp($("seal"), words.result);
  $("answer-detail").textContent = words.detail;
  $("answer-source").textContent = real ? `From the contract, testnet ledger ${verdict.ledger.toLocaleString("en-US")}.` : "Checking with the contract.";
  $("raw-open").hidden = !real;

  const shallow = Boolean(band) && bandIsFresh(band) && band.maxSafeUsd < 20_000n * ONE;
  $("harbour").dataset.ground = shallow ? "sand" : "water";
  // Screen drawing only, so a float is fine here.
  if (!inFilm) sea?.setDeposit({ usd: Number(valueOf(amount + total, verdict.price)) / 1e7, load: at / 1000 });
}

/** The three seals: 可 allowed, 否 refused, 未 not yet. The words next to them say the same. */
const SEALS = { fits: "可", over: "否", refused: "否", unknown: "未" };
function stamp(node, result) {
  if (node.dataset.is === result) return;
  node.dataset.is = result;
  node.textContent = SEALS[result];
}
const seal = (result) => el("span", { class: "seal", "data-is": result, "aria-hidden": "true" }, SEALS[result]);

let asking = 0;
let askTimer = 0;
/** Asks the real contract once the amount has been still for a moment. */
function askSoon(delay = 350) {
  const turn = ++asking;
  clearTimeout(askTimer);
  askTimer = setTimeout(async () => {
    const { reader, asset, amount } = state;
    const known = live();
    if (!reader || !known) return;
    try {
      const verdict = await reader.check(asset, amount + known.total);
      if (turn !== asking) return;
      state.answered = { name: asset.name, amount, verdict };
      known.verdict = verdict;
      render();
    } catch {
      if (turn === asking) $("answer-source").textContent = "No reply from testnet. This is worked out from the last answer.";
    }
  }, delay);
}

function setAmount(amount, { typed = false } = {}) {
  state.amount = amount;
  if (!typed) $("amount").value = amountText(amount);
  $("amount").removeAttribute("aria-invalid");
  render();
  askSoon();
}

function setAsset(asset) {
  state.asset = asset;
  $("amount").value = amountText(asset.start);
  if (!inFilm) sea?.setName(asset.name);
  drawBed();
  setAmount(asset.start);
}

function wireForm() {
  $("size").addEventListener("input", (e) => setAmount(amountAt(e.target.value)));
  $("amount").addEventListener("input", (e) => {
    const amount = parseAmount(e.target.value);
    if (amount) return setAmount(amount, { typed: true });
    e.target.setAttribute("aria-invalid", "true");
    $("worth").textContent = "Enter an amount above zero with at most 7 decimals, such as 250000 or 0.5.";
  });
  // Without the separators while somebody types, so that deleting a zero from 500,000 leaves 50000.
  $("amount").addEventListener("focus", (e) => {
    e.target.value = amountText(state.amount).replaceAll(",", "");
  });
  $("amount").addEventListener("blur", () => {
    $("amount").value = amountText(state.amount);
    $("amount").removeAttribute("aria-invalid");
    render();
  });
  $("deposit").addEventListener("submit", (e) => {
    e.preventDefault();
    $("amount").blur();
  });
  for (const radio of document.querySelectorAll('input[name="asset"]')) {
    radio.addEventListener("change", () => setAsset(CONFIG.assets[radio.value]));
    if (radio.checked && radio.value !== state.asset.name) setAsset(CONFIG.assets[radio.value]); // restored by the browser
  }
  $("raw-open").addEventListener("click", () => {
    const { verdict } = state.answered;
    const { asset, amount } = state;
    $("raw-body").textContent = [
      `guard   ${CONFIG.guard}`,
      `call    check(asset, amount)`,
      `asset   ${asset.id} (${asset.name})`,
      `amount  ${amount + live().total} (${amountText(amount)} + ${amountText(live().total)} already in the vault, 7 decimals)`,
      `ledger  ${verdict.ledger}`,
      "",
      `status        ${verdict.status}`,
      `reasons       ${verdict.reasons.join(", ") || "none"}`,
      `price         ${verdict.price} (14 decimals)`,
      `value_usd     ${verdict.valueUsd} (7 decimals)`,
      `cap_amount    ${verdict.cap} (7 decimals)`,
      `oracles_used  ${verdict.oraclesUsed}`,
    ].join("\n");
    openSheet("raw");
  });
}

/** A sheet lies over the page, and the page behind it stands still. */
function openSheet(id) {
  if (id === "readings") renderLog(true);
  $(id).showModal();
  scroll.lock(true);
}

function wireSheets() {
  for (const button of document.querySelectorAll("[data-opens]")) button.addEventListener("click", () => openSheet(button.dataset.opens));
  for (const sheet of document.querySelectorAll("dialog")) {
    sheet.addEventListener("close", () => scroll.lock(false));
    // A click beside the sheet closes it too.
    sheet.addEventListener("click", (e) => {
      const { left, right, top, bottom } = sheet.getBoundingClientRect();
      const beside = e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom;
      if (e.target === sheet && beside) sheet.close();
    });
  }
}

// ---------------------------------------------------------------- the sea

const history = (asset) => state.readings.filter((r) => r.asset === asset.name).reverse(); // oldest first

function drawBed() {
  if (!sea) return;
  const asset = inFilm ? XLM : state.asset; // the film is always about XLM
  const known = state.live[asset.name];
  if (!known && !inFilm) return;
  const from = nowSecs() - DAY;
  const usd = (value) => Number(value) / 1e7; // for drawing only
  sea.setReading({
    expired: !inFilm && !bandIsFresh(known.band),
    limitUsd: known?.band ? usd(known.band.maxSafeUsd) : inFilm ? 80_000 : 0,
    // The film tells one deposit, so it leaves the day's history out.
    history: inFilm ? [] : history(asset).map((r) => ({ at: (r.at - from) / DAY, usd: usd(r.maxSafeUsd) })),
  });
  if (!inFilm) writeCaptions();
}

/** What the film shows, from the same live answers as the opening. */
function briefFilm() {
  const known = state.live.XLM;
  if (!known || known.verdict.cap <= 0n || known.verdict.price <= 0n) return film.setFacts(null);
  const { verdict: { cap, price }, band, total } = known;
  const round = (amount) => (amount / (1000n * ONE)) * 1000n * ONE;
  const amount = XLM.start + total < cap ? XLM.start : round((cap * 2n) / 3n);
  const over = round((cap * 5n) / 4n);
  const load = (a) => Number((a * 1000n) / cap) / 1350; // the opening's slider ends at 1.35 limits
  const usd = (a) => Number(valueOf(a, price)) / 1e7;
  const prices = (state.prices.XLM?.sources ?? []).map((s) => (s.price === null ? null : s));
  film.setFacts({
    cap,
    limitUsd: band.maxSafeUsd,
    prices,
    middle: prices.findIndex((p) => p?.price === price),
    fits: { usd: usd(amount + total), load: load(amount), text: `${amountText(amount)} XLM`, worth: `${amountText(amount)} XLM, worth ${usdText(valueOf(amount, price))}` },
    over: { usd: usd(over), load: load(over), text: `${amountText(over)} XLM` },
  });
}

const captions = { past: "", low: null, now: "", gutter: 0 };
const captionSize = sizesOf(["cap-past", "cap-low", "cap-now"].map($));
function writeCaptions() {
  const past = history(state.asset);
  const { band } = live();
  const fresh = bandIsFresh(band);
  const [first, low] = [past[0], past.reduce((a, b) => (b.maxSafeUsd < a.maxSafeUsd ? b : a), past[0])];
  const set = (id, strong, rest) => $(id).replaceChildren(el("b", {}, strong), ` ${rest}`);
  captions.low = null;
  $("cap-past").replaceChildren();
  $("cap-low").replaceChildren();
  if (first) set("cap-past", usdText(first.maxSafeUsd), "a day ago");
  if (low && low !== first && state.asset === XLM) {
    set("cap-low", usdText(low.maxSafeUsd), `at ${clock(low.at)}, the day's lowest`);
    captions.low = (low.at - (nowSecs() - DAY)) / DAY;
  }
  if (fresh) set("cap-now", `${usdText(band.maxSafeUsd)} limit`, `until ${clock(band.validUntil)}`);
  else $("cap-now").textContent = "The last reading has expired";
}

/** Keeps the captions under the points of the bed they describe. */
function placeCaptions({ toScreen, view, floor, berthLeft, berthRight }) {
  const put = (node, x, y, show = true) => {
    node.style.visibility = show && node.textContent ? "visible" : "hidden";
    node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  const { gutter } = captions;
  const wideOf = (node) => captionSize(node)[0];
  const bedY = toScreen(0, -floor).y + 14;
  const nowNode = $("cap-now");
  if (!wide.matches) {
    put(nowNode, gutter, bedY);
    put($("cap-past"), 0, 0, false);
    put($("cap-low"), 0, 0, false);
    return;
  }
  // On dry ground the answer itself stands where the captions would go.
  const y = Math.max(bedY, $("harbour").dataset.ground === "sand" ? view.h - 44 : 0);
  const pastNode = $("cap-past");
  const lowNode = $("cap-low");
  const nowX = Math.min(toScreen(berthLeft, 0).x + 26, view.w - wideOf(nowNode) - gutter);
  put(pastNode, gutter, y);
  put(nowNode, nowX, y);
  if (captions.low === null) return put(lowNode, 0, 0, false);
  const lowX = toScreen(view.left + (berthLeft - view.left) * captions.low, 0).x;
  const left = Math.max(gutter + wideOf(pastNode) + 28, Math.min(lowX - 20, nowX - wideOf(lowNode) - 28));
  put(lowNode, left, y, left + wideOf(lowNode) + 20 < nowX && lowX > left - 60);
}

const STILL_HORIZON = 0.93; // units above the waterline in sea.webp, see tools/still.html
/** Puts the ship in the room the opening's text leaves for it. */
function layoutSea() {
  const [w, h] = [$("stage").clientWidth, $("harbour").offsetHeight];
  captions.gutter = $("title").getBoundingClientRect().left;
  let water;
  let unit;
  if (wide.matches) {
    water = $("answer").offsetTop - 26;
    unit = Math.min((h - water - 88) / 1.7, w * 0.081, water * 0.235);
  } else {
    const room = $("berth");
    unit = Math.min(w / 7.5, room.offsetHeight / 5.4);
    water = room.offsetTop + room.offsetHeight - unit * 1.7 - 52;
  }
  const shipX = wide.matches ? (w < 1200 ? 0.745 : 0.72) : 0.55;
  // The picture that stands in for the 3D view needs the same measures.
  for (const [name, px] of [["--surface", water], ["--ship", shipX * w], ["--unit", unit]]) $("stage").style.setProperty(name, `${px.toFixed(1)}px`);
  if (!sea) $("stage").style.setProperty("--horizon", ((water - STILL_HORIZON * unit) / $("stage").clientHeight).toFixed(4));
  sea?.setLayout({ waterline: water / $("stage").clientHeight, shipX, unit });
  // The ship made of stars stands over the bow of the ship on the water.
  stars.spot = { x: shipX * w - unit * 0.9, y: water - unit * 2.5, high: innerHeight * 0.26, unit: Math.max(210, unit * 3) };
  stars.sky.place(stars.spot.x, stars.spot.y, stars.spot.unit, 0);
}

/** Taps and the mouse reach the water wherever no text or control is in the way. */
function wireWater() {
  const root = $("voyage");
  const free = (e) => !e.target.closest("a, button, input, label, h1, h2, h3, p");
  const at = (e) => {
    const box = $("sea").getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  root.addEventListener("click", (e) => free(e) && sea.touch(...at(e)));
  root.addEventListener("pointermove", (e) => e.pointerType === "mouse" && root.classList.toggle("touchable", free(e) && sea.look(...at(e))), { passive: true });
  root.addEventListener("pointerleave", () => sea.look());
}

async function openSea() {
  layoutSea();
  try {
    const [{ createHarbour }] = await Promise.all([import("./harbour.js"), document.fonts.load('800 40px "Murecho"', "Dephine XLM").catch(() => {})]);
    sea = createHarbour($("sea"), {
      reducedMotion: calm.matches,
      // On its way out it leaves every other frame of a phone to the water that is coming in.
      every: () => (touch.matches && voyage?.leaving ? 2 : 1),
      onTick: film.tick,
      onFrame: (frame) => {
        placeCaptions(frame);
        film.place(frame);
      },
    });
    afloat();
    await sea.prepare();
  } catch (error) {
    console.warn("The 3D view could not start; a picture takes its place.", error);
    sea = null;
    document.documentElement.classList.add("flat");
    const room = new ResizeObserver(layoutSea);
    for (const node of [$("stage"), document.querySelector(".ask")]) room.observe(node);
    return;
  }
  film.attach(sea);
  wireWater();
  // A phone that runs out of memory takes the 3D view away for a moment, and gives it back.
  $("sea").addEventListener("webglcontextlost", () => $("stage").classList.add("lost"));
  $("sea").addEventListener("webglcontextrestored", () => $("stage").classList.remove("lost"));
  let seen = true;
  const run = () => (seen && !document.hidden ? sea.play() : sea.pause());
  const rising = document.querySelectorAll(".ask, .answer, .answer-title, .answer-detail, .answer-source, .captions, .film-head > *, .frame");
  voyage = createVoyage({
    root: $("voyage"),
    stage: $("stage"),
    opening: $("harbour"),
    how: $("how"),
    scroll,
    film,
    calm: calm.matches,
    onRise: (k) => {
      for (const node of rising) node.style.setProperty("--rise", k.toFixed(4));
      film.setRise(k);
    },
    onSight: (on) => {
      seen = on;
      run();
    },
  });
  // The text above the water decides where the water starts, so its size matters too.
  const sizes = new ResizeObserver(() => {
    layoutSea();
    film.layout();
  });
  for (const node of [$("stage"), $("frame"), document.querySelector(".ask")]) sizes.observe(node);
  if (!inFilm) sea.setName(state.asset.name);
  setSeaScale();
  if (live()) {
    drawBed();
    render();
  }
  document.addEventListener("visibilitychange", run);
  film.layout();
  film.prime();
  $("stage").classList.add("ready");
}

let scaled = false;
/** One scale for every asset: XLM's limit sets how deep a dollar is drawn. */
function setSeaScale() {
  const band = state.live.XLM?.band;
  if (!sea || scaled || !band || band.maxSafeUsd <= 0n) return;
  sea.setScale(Number(band.maxSafeUsd) / 1e7);
  scaled = true;
}

// ---------------------------------------------------------------- what the guard reads

const cells = (row) => $(row).querySelectorAll("td");

function renderStandings() {
  [XLM, BTC].forEach((asset, i) => {
    const known = state.live[asset.name];
    if (!known) return;
    const { band, verdict } = known;
    cells("row-depth")[i].replaceChildren(
      ...(band
        ? [
            el("strong", {}, usdText(band.maxSafeUsd)),
            el("span", { class: "sub" }, `Risk band ${band.band}, ${bandIsFresh(band) ? "valid until" : "expired at"} ${clock(band.validUntil)}.`),
          ]
        : [el("strong", {}, "No reading on chain")]),
    );
    const answer = cells("row-answer")[i];
    const takes = verdict.status === "Ok" || verdict.status === "Reduce";
    answer.dataset.result = takes ? "fits" : "refused";
    answer.replaceChildren(
      seal(takes ? "fits" : verdict.status === "Reject" ? "refused" : "unknown"),
      el("strong", {}, takes ? `Up to ${amountText(verdict.cap, 0)} ${asset.name}` : verdict.status === "Reject" ? "Nothing" : "No answer"),
      el("span", { class: "sub" }, `Status ${[verdict.status, ...verdict.reasons.filter((r) => r !== "AboveMaxSafe").map((r) => `reason ${r}`)].join(", ")}.`),
    );
  });
}

/** The three prices on a line that is as long as the guard's tolerance. */
function spreadStrip(prices, median, maxBps) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const add = (tag, attrs) => {
    const n = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    svg.append(n);
  };
  svg.setAttribute("class", "spread");
  svg.setAttribute("viewBox", "0 0 330 30");
  svg.setAttribute("aria-hidden", "true");
  add("line", { x1: 1, x2: 329, y1: 15, y2: 15 });
  for (const x of [1, 329]) add("line", { class: "end", x1: x, x2: x, y1: 5, y2: 25 });
  for (const p of prices) {
    const bps = Number(((p - median) * 100_000n) / median) / 10; // screen position only
    add("circle", { cx: 165 + (bps / maxBps) * 164, cy: 15, r: 6 });
  }
  return svg;
}

function renderPrices(i, { sources, maxAge, maxDevBps }) {
  const now = nowSecs();
  $("max-age").textContent = span(maxAge);
  const list = el("div", { class: "prices" });
  for (const s of sources) {
    const age = s.at === null ? null : now - s.at;
    list.append(
      el("span", {}, s.name),
      el("span", {}, s.price === null ? "no answer" : priceText(s.price)),
      el("span", { class: "sub" }, age === null ? "" : `${span(age)} old${age > maxAge ? ", too old to count" : ""}`),
    );
  }
  cells("row-prices")[i].replaceChildren(list);
  const fresh = sources.filter((s) => s.price !== null && now - s.at <= maxAge).map((s) => s.price);
  if (fresh.length < 2) return cells("row-spread")[i].replaceChildren(el("strong", {}, "Too few fresh prices"));
  const { median, bps } = spreadBps(fresh);
  const pct = (b) => `${(b / 100).toFixed(2)}%`;
  cells("row-spread")[i].replaceChildren(
    el("strong", {}, pct(bps)),
    el("span", { class: "sub" }, `Up to ${pct(maxDevBps)} is allowed.`),
    spreadStrip(fresh, median, maxDevBps),
  );
}

/** The table is long, so it is only written for somebody who looks at it. */
function renderLog(open = $("readings").open) {
  $("log-count").textContent = state.readings.length ? `(${state.readings.length})` : "";
  if (!open) return;
  const rows = state.readings.map((r) =>
    el("tr", {},
      el("td", {}, dayAndTime(r.at)),
      el("td", {}, r.asset),
      el("td", {}, usdText(r.maxSafeUsd)),
      el("td", {}, `${r.band}, ${r.confidence} confidence`),
      el("td", {}, r.sourceLedger.toLocaleString("en-US")),
      el("td", {}, link(txUrl(r.tx), shortId(r.tx)))));
  $("log").replaceChildren(...(rows.length ? rows : [el("tr", {}, el("td", { colspan: "6" }, "No reading was written in the last day."))]));
}

// ---------------------------------------------------------------- three real deposits

function wireDemo() {
  const button = $("demo-run");
  const note = $("demo-note");
  const results = [...$("runs").querySelectorAll(".run-result")];
  const show = (i, stateName, ...content) => {
    results[i].dataset.state = stateName;
    results[i].replaceChildren(...content);
  };
  let demo = null;
  // The water in the button shows how far it has come.
  const fill = (share) => button.style.setProperty("--full", share);
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = "Sending";
    fill(0.05);
    results.forEach((_, i) => show(i, "idle", "Waiting"));
    let step = 0;
    try {
      note.textContent = "Connecting to testnet.";
      await ready;
      if (!state.reader) throw new Error("The page could not reach Stellar testnet.");
      demo ??= createDemo(state.sdk, state.reader);
      note.textContent = "Creating and funding a throwaway account.";
      const { address } = await demo.open();
      for (; step < 3; step++) {
        // The limit moves with every price, so each deposit is sized from what the guard says right now.
        const { asset, amount } = plan(CONFIG.assets, (await state.reader.check(XLM, ONE)).cap)[step];
        fill(0.25 + step * 0.25);
        note.textContent = `Depositing ${amountText(amount)} ${asset.name}.`;
        show(step, "idle", "Sending");
        const done = await demo.deposit({ asset, amount });
        if (done.accepted) show(step, "accepted", seal("fits"), `Accepted in ledger ${done.ledger.toLocaleString("en-US")}. `, link(txUrl(done.hash), "See the transaction"));
        else show(step, "refused", seal("refused"), `Refused by the vault with error ${done.error.code}, ${done.error.name}. No tokens moved.`);
      }
      note.replaceChildren("Done. The deposits came from ", link(`https://stellar.expert/explorer/testnet/account/${address}`, shortId(address)), ".");
      button.textContent = "Send them again";
      refresh().catch(() => {});
    } catch (error) {
      if (step < 3) show(step, "failed", "Did not finish");
      note.textContent = `${error.message} Try again in a moment.`;
      button.textContent = "Try again";
    } finally {
      button.disabled = false;
      button.style.removeProperty("--full");
    }
  });
}

// ---------------------------------------------------------------- static parts

async function showMarket() {
  const { rows } = await (await fetch("data/market.json")).json();
  drawMarket($("plot"), rows);
  const count = rows.filter(allowed).length;
  $("market-allowed").textContent = String(count);
  $("market-refused").textContent = String(rows.length - count);
  const deepest = [...rows].sort((a, b) => Number.parseFloat(b.maxSafeCollateral) - Number.parseFloat(a.maxSafeCollateral));
  $("market-table").replaceChildren(
    ...deepest.map((r) =>
      el("tr", {},
        el("td", {}, r.code),
        el("td", {}, dollars(r.maxSafeCollateral)),
        el("td", {}, allowed(r) ? "Gets a limit" : "Refused"),
        el("td", {}, `${r.band}, ${r.confidence} confidence`))));
}

function showIds() {
  const ids = [["Dephine contract", CONFIG.guard], ["Demo vault contract", CONFIG.vault]];
  $("ids").replaceChildren(
    ...ids.map(([name, id]) => {
      const copy = el("button", { type: "button", "aria-label": `Copy the ${name.toLowerCase()} id` }, "Copy");
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(id);
          copy.textContent = "Copied";
        } catch {
          copy.textContent = "Blocked";
        }
        setTimeout(() => (copy.textContent = "Copy"), 1600);
      });
      return el("div", {}, el("dt", {}, `${name}, testnet`), el("dd", {}, link(contractUrl(id), id)), copy);
    }),
  );
}

/** The logo in the bar bites when it is pointed at. */
function wireBrand() {
  const brand = document.querySelector(".brand");
  const mark = createMark(brand.querySelector("svg"), { calm: calm.matches });
  brand.addEventListener("pointerenter", () => mark.bite());
  brand.addEventListener("focus", () => mark.bite());
}

/** Each of the five meanings moves the part of the logo it is about. */
function wireName() {
  const figure = $("name-figure");
  const mark = createMark(figure.querySelector("svg"), { calm: calm.matches });
  const moves = {
    security: () => mark.play([{ gap: 2.3, depth: 1 }, 520]),
    leverage: () => mark.play([{ gap: 1, depth: 1.62 }, 620], [{ depth: 1.42 }, 340]),
    liquidity: () => mark.play([{ gap: 1, depth: 0.55 }, 420], [{ depth: 1.3 }, 460], [{ depth: 0.85 }, 420], [{ depth: 1 }, 380]),
    orbit: () => mark.play([REST, 420]),
    meaning: () => mark.bite(1100),
  };
  for (const button of document.querySelectorAll(".meanings button")) {
    const show = () => {
      if (figure.dataset.part === button.dataset.part && button.dataset.part !== "meaning") return;
      figure.dataset.part = button.dataset.part;
      moves[button.dataset.part]();
      for (const b of document.querySelectorAll(".meanings button")) b.setAttribute("aria-pressed", String(b === button));
    };
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", show);
    button.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && show());
  }
}

// ---------------------------------------------------------------- under the sand

/** What comes in and goes out with the scroll, and how. */
function wireTide() {
  const tide = createTide({ scroll, timed: touch.matches });
  const each = (selector, fn) => document.querySelectorAll(selector).forEach(fn);
  /** Lets something drift in from a side, in pixels. */
  const drift = (node, { x = 0, y = 46, lean = 0, ...when } = {}) => {
    node.style.setProperty("--from-x", `${x}px`);
    node.style.setProperty("--from-y", `${y}px`);
    if (lean) node.style.setProperty("--lean", `${lean}deg`);
    tide.add(node, when);
  };
  each(".demo h2, .dive h2", (h) => {
    tide.add(h, { span: 0.36, fit: intoBubbles(h, touch.matches ? 4 : 0) });
  });
  each(".demo h2 ~ *, .intro, .name h2 ~ p", (n) => drift(n, { y: 34 }));
  // The deposits come down like cargo on a crane.
  each(".runs li", (n, i) => drift(n, { y: -24, lean: 1.6, late: i * 30 }));
  each(".pane", (n) => drift(n, { y: 70 }));
  if (wide.matches) each(".compare th, .compare td", (n) => drift(n, { x: n.cellIndex * 22, y: 22, late: n.cellIndex * 26 }));
  else each(".compare tr", (n) => drift(n, { y: 22 }));
  each(".more, .book figcaption", (n) => drift(n));
  each(".columns p", (n, i) => drift(n, { y: 90, late: wide.matches ? i * 60 : 0, span: 0.36 }));
  each(".answers div, .ids div, .limits li, .meanings li", (n, i) => drift(n, { x: (i % 2 ? 1 : -1) * (wide.matches ? 54 : 14), y: 20 }));
  each(".foot .wrap > *", (n) => drift(n, { y: 40 }));
  tide.add($("name-figure"), { span: 0.5 });
  // These three take their time, but stand still by the time all of them can be seen.
  tide.add($("plot"), { span: 0.5 });

  // The price runs along the scale the way the oracle followed it. Its line shows once it has left
  // the first price behind, and its figure once there is room for both.
  const scale = document.querySelector(".book-scale");
  const [first, end] = scale.querySelectorAll(".book-mark");
  const [low, high] = [1.057, 106.74];
  const part = (x) => Math.min(1, Math.max(0, x));
  let [left, room] = [0, 0];
  tide.add(scale, {
    span: 0.5,
    late: 40,
    fit() {
      const at = end.style.getPropertyValue("--at");
      end.style.setProperty("--at", "97.03%"); // squeezed against the left edge, its text would wrap
      left = Math.min(0.7, first.offsetWidth / scale.offsetWidth);
      room = Math.min(0.88, (first.offsetWidth + end.offsetWidth) / scale.offsetWidth);
      end.style.setProperty("--at", at);
    },
    show(come) {
      end.firstElementChild.textContent = (low + (high - low) * come).toFixed(2);
      end.firstElementChild.style.opacity = part((come - room) * 9);
      end.style.setProperty("--at", `${(0.961 + 96.069 * come).toFixed(3)}%`);
      end.style.opacity = part((come - left) * 12);
      scale.style.setProperty("--run", come.toFixed(4));
      scale.classList.toggle("running", come < 0.985);
    },
  });

  // The last line is there from the start, and the check comes in above it, line after line.
  const code = document.querySelector(".code");
  const lines = [...code.querySelectorAll(".line")];
  tide.add(code, {
    span: 0.5,
    fit() {
      const [first, last] = [lines[0].offsetTop, lines.at(-1).offsetTop];
      for (const n of lines) n.style.setProperty("--late", ((n.offsetTop - first) / (last - first)).toFixed(3));
    },
  });
}

/** Every line of the code on its own: the check opens up inside a vault that only had its last line. */
function splitCode() {
  const code = document.querySelector(".code code");
  const lines = code.textContent.split("\n");
  code.replaceChildren(
    ...lines.flatMap((text, i) => {
      const last = i === lines.length - 1;
      const line = el("span", { class: last ? "line base" : text ? "line add" : "line" }, text);
      line.style.setProperty("--hang", `${text.search(/\S|$/) + 2}ch`);
      return last ? [line] : [line, "\n"];
    }),
  );
}

/** Water and stars that nobody sees stand still, on a phone also while a finger moves the page. */
function restUnseen() {
  const seen = new Set();
  let moving = false;
  const watch = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        seen[isIntersecting ? "add" : "delete"](target);
        target.classList.toggle("still", moving || !isIntersecting);
      }
    },
    { rootMargin: "60px" },
  );
  for (const node of document.querySelectorAll(".sky, .button, .film-button, .ids button, .more, .burger")) watch.observe(node);
  if (!touch.matches || calm.matches) return;
  let [last, step, until] = [scroll.y, 0, 0];
  scroll.each((dt, now) => {
    const { y } = scroll;
    if (Math.abs(y - last) > 0.4) {
      if (now - step < 100) until = now + 180; // the film moves the page as well, but only now and then
      step = now;
    }
    last = y;
    if (now < until === moving) return;
    moving = !moving;
    for (const node of seen) node.classList.toggle("still", moving);
  });
}

function wireDepths() {
  splitCode();
  restUnseen();
  createShore($("shore"), { calm: calm.matches, slow: touch.matches });
  if (!calm.matches) wireTide();
}

/** The water below the sand, built while the visitor is still looking at the ship. */
async function openDeep() {
  const dive = createDive({ canvas: $("deep"), root: $("dive"), foot: $("foot"), scroll, calm: calm.matches, touch: touch.matches });
  try {
    await dive.open();
  } catch (error) {
    console.warn("The deep water could not start; a plain gradient takes its place.", error);
  }
}

// ---------------------------------------------------------------- live data

function loadSdk() {
  return new Promise((resolve, reject) => {
    const script = el("script", { src: SDK.src, integrity: SDK.integrity, crossorigin: "anonymous" });
    script.addEventListener("load", () => resolve(window.StellarSdk));
    script.addEventListener("error", () => reject(new Error("The Stellar SDK did not load.")));
    document.head.append(script);
  });
}

async function readAsset(asset) {
  const standing = await state.reader.standing(asset);
  const amount = (asset === state.asset ? state.amount : asset.start) + standing.total;
  state.live[asset.name] = { ...standing, verdict: await state.reader.check(asset, amount) };
}

async function refresh() {
  // One asset without an answer leaves the other one standing.
  const read = await Promise.allSettled([XLM, BTC].map(readAsset));
  if (read.every((r) => r.status === "rejected")) throw read[0].reason;
  setSeaScale();
  drawBed();
  renderStandings();
  render();
  briefFilm();
  askSoon(0);
  // These add detail but the answer does not wait for them.
  [XLM, BTC].forEach(async (asset, i) => {
    try {
      state.prices[asset.name] = await state.reader.prices(asset);
      renderPrices(i, state.prices[asset.name]);
      briefFilm();
    } catch {
      // The row keeps its last values; the next refresh tries again.
    }
  });
  try {
    state.readings = await state.reader.readings();
    drawBed();
    renderLog();
  } catch {
    $("log").replaceChildren(el("tr", {}, el("td", { colspan: "6" }, "Testnet did not return the readings. The page tries again within a minute.")));
  }
}

/**
 * A link to a section leads there although the numbers above it are still coming in and push it
 * down. The page stays with the section until the visitor moves it.
 */
function land() {
  const section = document.getElementById(location.hash.slice(1));
  if (!section || performance.getEntriesByType("navigation")[0]?.type !== "navigate") return;
  scroll.jump(placeOf(section));
  if (section.closest("#voyage")) return; // the film moves the page there
  const sizes = new ResizeObserver(() => (scroll.input > 0 ? sizes.disconnect() : scroll.jump(placeOf(section))));
  sizes.observe($("main"));
  setTimeout(() => sizes.disconnect(), 8000);
}

function wireBar() {
  const film = $("how");
  const floor = film.querySelector(".film-foot");
  let sand = [0, 0, 0]; // where it starts, how much of it the film has by day, and where the water is
  const top = (node) => node.getBoundingClientRect().top + scroll.y;
  new ResizeObserver(() => {
    const flat = document.documentElement.matches(".flat"); // then the film stands on sand from its heading on
    sand = [top(flat ? film : $("demo")), flat ? 0 : floor.offsetHeight + 50, top($("shore")) + 125];
  }).observe($("main"));
  createTopbar({
    bar: document.querySelector(".bar"),
    room: document.querySelectorAll(".film-head, .film-verdict"),
    narrow,
    scroll,
    voyage: () => voyage,
    beach: () => [sand[0] - (film.matches(".sunlit") ? sand[1] : 0), sand[2]],
    calm: calm.matches,
  });
}

async function start() {
  state.sdk = await loadSdk();
  state.reader = await connect(state.sdk);
  await refresh();
}

wireForm();
wireSheets();
wireInfo(scroll);
wireMenu({ button: $("burger"), menu: $("menu"), scroll, behind: [$("main"), $("foot")], narrow });
wireBar();
wireDemo();
wireBrand();
wireName();
const placeOf = (section) => voyage?.placeOf(section) ?? landing(section, scroll.y);
wireLinks(scroll, placeOf);
showIds();
showMarket().catch(() => {});
wireDepths();
if (!calm.matches) wireNet(scroll);
// While the graphics chip is busy with the sea, the water below it is built.
let afloat;
const built = new Promise((done) => (afloat = done));
const opened = openSea();
const below = Promise.race([built, opened]).then(openDeep);
const ready = start().catch((error) => {
  console.error(error);
  $("answer-title").textContent = "Testnet is not answering";
  $("answer-detail").textContent = "The page could not read the contract. Reload to try again.";
  $("worth").textContent = "";
});
// The first answer belongs in the picture, but a slow testnet must not keep anybody out.
const patience = new Promise((done) => setTimeout(done, 3200));
opened.then(loading.near);
Promise.all([opened, below]).then(() => Promise.race([ready, patience])).then(land).then(loading.open);
const again = () => state.reader && !document.hidden && refresh().catch(render);
setInterval(again, 60_000);
document.addEventListener("visibilitychange", again);

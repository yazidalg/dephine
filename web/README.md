# The Dephine page

The site at https://dephine.vercel.app. It is made of static files with no build step, and it talks to Stellar testnet straight from the browser.

## Run it

From the root of the repository:

```bash
python3 -m http.server 8000 -d web   # then open http://localhost:8000
```

Any static server will do. Opening `index.html` from disk won't work, because browsers don't load ES modules from `file://`.

three.js 0.188.0, Lenis 1.1.20 and the Stellar SDK 17.4.0 come from public CDNs, each pinned to its version and checked with an integrity hash. The typeface, Murecho, comes from Google Fonts.

## What it reads and sends

`src/guard.js` asks the contract with simulated calls (`check`, `get_band`, `get_config`) and lists its `band` events with `getEvents`. None of that is signed. Only "Send the three deposits" sends anything: `src/demo.js` creates an account in the page, has friendbot fund it, and forgets it when the page closes.

Contract ids are in `src/config.js`, copied from the deployment of record in [docs/DEPLOYMENTS.md](../docs/DEPLOYMENTS.md). Change them after a redeploy. A test fails when the two differ.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `styles.css` | The words, the layout, the loading screen and the panes of glass |
| `src/app.js` | Starts everything and connects the page to the contract |
| `src/guard.js`, `src/demo.js`, `src/config.js` | The contract calls, the three deposits and the contract ids |
| `src/reader.js` | Runs those calls and the Stellar SDK on a thread of their own, so the sea does not wait for them |
| `src/explain.js`, `src/format.js` | Put an answer into words, and turn fixed point amounts into text without a float |
| `src/harbour.js`, `src/ship.js`, `src/wash.js`, `src/reef.js`, `src/lights.js`, `src/glsl.js` | The sea at the top of the page: water, ship, the stream behind its propeller, reef, lamps, and the shader code they share |
| `sea.webp`, `tools/still.html` | A picture of that sea for browsers without WebGL, and the page that draws it |
| `src/sky.js` | The night sky. Its bright stars are Argo Navis, from the Hipparcos catalogue |
| `src/film.js`, `src/voyage.js` | "How it works", and how the page holds still until it ends |
| `src/shore.js`, `src/deep.js`, `src/creatures.js`, `src/flight.js`, `src/dive.js` | The beach, the water below it, the animals in it and how they answer a click |
| `src/abyss.js`, `src/chest.js`, `src/spill.js` | The sea floor: three animals that live that deep, and a treasure chest that spills coins of XLM and BTC when it is opened |
| `src/market.js`, `data/market.json` | The chart of 85 assets. `node web/tools/build-market.mjs` copies its data from [fixtures/bands.json](../fixtures/bands.json) |
| `src/scroll.js`, `src/tide.js` | Eased scrolling, and what comes in and goes out with it |
| `src/weld.js`, `src/pace.js`, `src/sizes.js` | What keeps phones smooth: fewer parts to draw, fewer pixels and an even beat on a weak chip, fewer questions to the browser about sizes |
| `src/topbar.js` | The bar at the top of a wide page, which leaves for the film and comes back when it is over |
| `src/loading.js`, `src/menu.js`, `src/info.js`, `src/mark.js` | The loading screen, the menu on phones, the "i" circles and the logo that opens |
| `src/net.js`, `net/`, `tools/net.html` | The mouse pointer |
| `og.png`, `tools/poster.html` | The picture for shared links, and the page that draws it |
| `robots.txt`, `sitemap.xml`, `google*.html`, `site.webmanifest`, `favicon.*`, `icon-*.png` | What search engines, browser tabs and home screens ask for |

In the opening, depth stands for money. The sea bed lies at the limit the contract gives, the ship's draft is the value of the deposit, and both use one linear scale, so the keel touches the ground when the deposit reaches the limit.

## The mouse pointer

The pointer is a hand net. Its pictures are ordinary CSS cursors, so the browser moves them and they never lag behind the hand. `src/net.js` picks the picture that fits: the bag trails the way the net is moved, the net stands up over anything that can be clicked, and a press swings it.

`tools/net.html` draws the pictures from a small 3D model. To change one, open `/tools/net.html` on your local server, edit `POSES`, click a picture to save it into `net/`, once at 1x and once at 2x, and reduce it to 256 colours. A new pose also needs its line at the end of `styles.css`.

## Tests

```bash
node --test "web/test/*.test.js"
```

They need Node 22.12 or later, no packages and no network.

## With less motion, less glass or no WebGL

- With `prefers-reduced-motion` the browser scrolls as it always does, the sea is drawn only when something in it changes, the film becomes one still picture per chapter, and nothing drifts in from the side.
- With `prefers-reduced-transparency` the glass panes are opaque.
- Without WebGL a picture takes the place of the sea and a gradient that of the deep water, and "How it works" is told in words only. Every question still goes to the contract.
- Without JavaScript the words stay, with a line that points to `./scripts/demo.sh`.

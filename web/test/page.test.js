// The page has no build step that would notice a broken reference. This reads the files as they are
// served and follows every one of them.
import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { test } from "node:test";

const web = new URL("../", import.meta.url);
const repo = new URL("../../", import.meta.url);
const read = (path, from = web) => readFile(new URL(path, from), "utf8");
const exists = (path, from = web) => access(new URL(path, from)).then(() => true, () => false);
const all = (text, pattern) => [...text.matchAll(pattern)].map((match) => match.slice(1).find((group) => group !== undefined));

const html = (await read("index.html")).replace(/<!--[\s\S]*?-->/g, "");
const css = await read("styles.css");
const scripts = Object.fromEntries(await Promise.all((await readdir(new URL("src/", web))).map(async (name) => [name, await read(`src/${name}`)])));
const importmap = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]);

const ids = all(html, /\sid="([^"]+)"/g);
const once = (id) => ids.filter((other) => other === id).length === 1;
const missing = async (paths, from) => {
  const found = await Promise.all(paths.map((path) => exists(path, from)));
  return paths.filter((_, i) => !found[i]);
};

test("every id is given once", () => {
  assert.deepEqual(ids.filter((id) => !once(id)), []);
});

test("what the markup refers to is in it: links, labels, panes, sheets and fills", () => {
  const named = all(html, /\s(?:for|popovertarget|data-opens|aria-controls|aria-labelledby|aria-describedby)="([^"]+)"/g).flatMap((list) => list.split(" "));
  const referred = [...named, ...all(html, /\shref="#([^"]+)"/g), ...all(html, /url\(#([^)]+)\)/g)];
  assert.ok(referred.length > 40);
  assert.deepEqual(referred.filter((id) => !once(id)), []);
});

test("what the scripts look up is in the page", () => {
  const byId = Object.values(scripts).flatMap((code) => all(code, /getElementById\("([^"]+)"\)|querySelector(?:All)?\("#([\w-]+)/g));
  const inApp = all(scripts["app.js"], /\$\("([^"]+)"\)|\bcells\("([^"]+)"\)|\bopenSheet\("([^"]+)"\)|\bset\("([^"]+)"/g);
  const inDive = all(scripts["dive.js"], /\b(?:head|end)\("([^"]+)"\)/g);
  assert.ok(inApp.length > 60 && inDive.length > 5);
  assert.deepEqual([...new Set([...byId, ...inApp, ...inDive])].filter((id) => !once(id)), []);

  // Classes come from the markup, or from a script that makes the element.
  const wanted = Object.values(scripts).flatMap((code) => all(code, /(?:querySelector(?:All)?|closest|\$|find|each)\("([^"]*\.[a-z][^"]*)"/g)).flatMap((selector) => all(selector, /\.([a-z][\w-]*)/g));
  const given = new Set(all(html, /\sclass="([^"]+)"/g).flatMap((list) => list.split(" ")));
  const making = Object.values(scripts).flatMap((code) => all(code, /\bclass(?:Name)?(?:: | = )([^,;}\n]+)/g));
  const made = new Set(making.flatMap((value) => all(value, /"([^"]+)"/g)).flatMap((list) => list.split(" ")));
  assert.ok(wanted.length > 20);
  assert.deepEqual([...new Set(wanted)].filter((name) => !given.has(name) && !made.has(name)), []);
});

test("every circle opens the pane next to it, and every sheet button a sheet", () => {
  const circles = [...html.matchAll(/popovertarget="([^"]+)" aria-label="([^"]+)">i<\/button><\/span><span class="tell glass" id="([^"]+)" popover>/g)];
  assert.equal(circles.length, all(html, /\spopovertarget="([^"]+)"/g).length);
  for (const [, target, , pane] of circles) assert.equal(target, pane);
  for (const id of all(html, /\sdata-opens="([^"]+)"/g)) assert.match(html, new RegExp(`<dialog [^>]*id="${id}"`));
});

test("every button and field says what it is for", () => {
  for (const [tag, text] of html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)) {
    const words = text.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]*>/g, "").trim();
    assert.ok(/ aria-label="[^"]+"/.test(tag) || words.length > 1, tag);
  }
  for (const [tag] of html.matchAll(/<input\b[^>]*>/g)) {
    const id = / id="([^"]+)"/.exec(tag)?.[1];
    assert.ok(/ aria-label="/.test(tag) || (id && html.includes(`<label for="${id}"`)) || html.includes(`<label>${tag}`), tag);
  }
});

test("every file the page asks for is there", async () => {
  const local = (url) => !/^(?:https?:|data:|mailto:|#)/.test(url);
  const inHtml = all(html, /\s(?:src|href)="([^"]+)"/g).filter(local);
  const inCss = all(css, /url\("([^"]+)"\)/g).filter(local);
  const inCode = Object.values(scripts).flatMap((code) => all(code, /\bfetch\("([^"]+)"\)/g)).filter(local);
  // The picture for links in chats has a full address, because it is fetched from elsewhere.
  const shared = all(html, /property="og:image" content="([^"]+)"/g).map((url) => new URL(url, "https://dephine.invalid/").pathname.slice(1));
  assert.ok(inHtml.length > 3 && inCss.length > 10 && shared.length === 1);
  assert.deepEqual(await missing([...new Set([...inHtml, ...inCss, ...inCode, ...shared])]), []);
});

test("code from other servers is pinned to one version and checked against a hash", () => {
  const pinned = (url, integrity) => {
    assert.match(url, /^https:\/\/.*[@/]\d+\.\d+\.\d+\//, url);
    assert.match(integrity ?? "", /^sha384-[\w+/]{64}$/, url);
  };
  for (const url of Object.values(importmap.imports)) pinned(url, importmap.integrity[url]);
  for (const [tag] of html.matchAll(/<script\b[^>]*\ssrc="https?:[^>]*>/g)) {
    assert.match(tag, /\scrossorigin\b/);
    pinned(/\ssrc="([^"]+)"/.exec(tag)[1], /\sintegrity="([^"]+)"/.exec(tag)?.[1]);
  }
  // The Stellar SDK is not a module, so reader.js gets it by itself, and the browser compares the hash.
  const loaded = Object.values(scripts).flatMap((code) => [...code.matchAll(/"(https:[^"]+\.m?js)"(?:,\s*integrity: "([^"]+)")?/g)]);
  assert.equal(loaded.length, 1);
  for (const [, url, integrity] of loaded) pinned(url, integrity);
  assert.match(scripts["reader.js"], /fetch\(SDK\.src, \{ integrity: SDK\.integrity \}\)/);
  // Google serves every browser its own style sheet, so that one cannot have a hash.
  for (const url of all(html, /<link rel="stylesheet" href="(https?:[^"]+)"/g)) assert.equal(new URL(url).hostname, "fonts.googleapis.com");
});

test("the typeface is asked for with every character the page can show", () => {
  const asked = new Set(new URL(all(html, /href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/g)[0]).searchParams.get("text"));
  const written = Object.values(scripts).flatMap((code) => all(code, /("[^"\n]*"|`[^`]*`)/g));
  const typed = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
  const shown = new Set([html.slice(html.indexOf("<body")), ...written, ...typed].join("").replace(/[\n\r]/g, ""));
  // The Greek letters only name the stars of the Milky Way in sky.js.
  assert.deepEqual([...shown].filter((letter) => !asked.has(letter) && !/\p{Script=Greek}/u.test(letter)), []);
});

test("links into this repository lead to files it has", async () => {
  const paths = all(html, /href="https:\/\/github\.com\/yazidalg\/dephine\/blob\/main\/([^"#]+)/g);
  assert.ok(paths.length > 3);
  assert.deepEqual(await missing(paths, repo), []);
});

test("the code to copy is the demo vault's own", async () => {
  const vault = await read("contracts/demo-vault/src/lib.rs", repo);
  const lines = new Set(vault.split(/\r?\n/).map((line) => line.trim()));
  const shown = /<pre class="glass"[^>]*><code>([\s\S]*?)<\/code>/.exec(html)[1].replaceAll("&gt;", ">").replaceAll("&lt;", "<").replaceAll("&amp;", "&");
  const arms = all(shown, /^\s*(Status::.*)$/gm);
  assert.equal(arms.length, 5);
  assert.deepEqual(arms.filter((arm) => !lines.has(arm)), []);
});

test("every module is asked for at once, with the same hash as in the import map", () => {
  const links = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"(?: integrity="([^"]+)")?/g)].map(([, href, hash]) => [href, hash]);
  const own = links.map(([href]) => href).filter((href) => href.startsWith("src/"));
  assert.deepEqual(own.toSorted(), Object.keys(scripts).map((name) => `src/${name}`).toSorted());
  assert.deepEqual(Object.fromEntries(links.filter(([href]) => href.startsWith("https:"))), importmap.integrity);
});

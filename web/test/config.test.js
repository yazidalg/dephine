import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { CONFIG, contractUrl, txUrl } from "../src/config.js";

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");
const { XLM, BTC } = CONFIG.assets;

// scripts/deploy.sh adds one block per run, and the last one is the deployment of record.
const blocks = (await read("docs/DEPLOYMENTS.md")).split(/^### /m);
const record = blocks.filter((block) => /^\S+, testnet \(stellar /.test(block)).at(-1);
const inRecord = (pattern) => pattern.exec(record)?.[1];

test("the page reads the contracts of the deployment of record", () => {
  assert.equal(CONFIG.guard, inRecord(/^\| keel-guard \| `(C\w{55})`/m));
  assert.equal(CONFIG.vault, inRecord(/^\| demo-vault \| `(C\w{55})`/m));
});

test("both assets are the ones that deployment was set up with", () => {
  assert.equal(XLM.id, inRecord(/`set_asset` XLM SAC `(C\w{55})`/));
  assert.equal(BTC.id, inRecord(/`set_asset` `BTC:G\w{55}` SAC `(C\w{55})`/));
  assert.equal(BTC.issuer, inRecord(/`set_asset` `BTC:(G\w{55})`/));
});

test("the scheduled publisher writes to the guard the page reads", async () => {
  const workflow = await read(".github/workflows/publisher.yml");
  assert.equal(/^ *GUARD_CONTRACT_ID: (\w+)/m.exec(workflow)?.[1], CONFIG.guard);
});

test("everything stays on testnet", () => {
  assert.equal(CONFIG.networkPassphrase, "Test SDF Network ; September 2015");
  assert.match(CONFIG.rpcUrl, /^https:\/\/[\w.-]*testnet[\w.-]*$/);
  assert.match(contractUrl(CONFIG.guard), new RegExp(`/testnet/contract/${CONFIG.guard}$`));
  assert.match(txUrl("ab12"), /\/testnet\/tx\/ab12$/);
});

test("no link leads to the BTC token's contract, which does not exist on testnet", async () => {
  const scripts = (await readdir(new URL("../src/", import.meta.url))).map((name) => `web/src/${name}`);
  for (const path of ["web/index.html", ...scripts]) {
    const text = await read(path);
    assert.ok(!text.includes(contractUrl(BTC.id)), path);
    // Links are built from ids, so no asset's id may be handed on either.
    assert.doesNotMatch(text, /contractUrl\([^)]*asset/i, path);
  }
});

test("the page opens with an amount its slider can show", () => {
  for (const asset of [XLM, BTC]) assert.ok(asset.start > 0n, asset.name);
  assert.ok(BTC.start <= BTC.most);
});

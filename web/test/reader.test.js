import assert from "node:assert/strict";
import { after, test } from "node:test";
import { CONFIG } from "../src/config.js";
import { ask, openDesk, serve } from "../src/reader.js";

const { XLM, BTC } = CONFIG.assets;
const ports = [];
after(() => ports.forEach((port) => port.close()));

/** Both ends of a line like the one between the page and its other thread. */
function line(desk) {
  const { port1, port2 } = new MessageChannel();
  ports.push(port1);
  serve(port2, desk);
  return ask(port1);
}

test("every question gets its own answer, and amounts stay whole numbers on the way", async () => {
  const reader = line({
    check: async (asset, amount) => {
      if (asset.name === "XLM") await new Promise((next) => setTimeout(next, 20)); // the first one takes longer
      return { status: "Ok", reasons: [], cap: amount * 2n };
    },
  });
  const answers = await Promise.all([reader.check(XLM, 9_007_199_254_740_993n), reader.check(BTC, 1n)]);
  assert.deepEqual(answers.map((a) => a.cap), [18_014_398_509_481_986n, 2n]);
});

test("a failure arrives with its words, and the next question works", async () => {
  const reader = line({
    standing: async () => {
      throw new Error("The vault did not answer.");
    },
    prices: () => Promise.reject("no reply"),
    readings: async () => [],
  });
  await assert.rejects(reader.standing(XLM), { message: "The vault did not answer." });
  await assert.rejects(reader.prices(XLM), { message: "no reply" });
  assert.deepEqual(await reader.readings(), []);
});

test("the desk answers everything the page can ask, and keeps the keys of the account", async () => {
  const keys = { publicKey: () => "GTEST", secret: () => "STEST" };
  const sdk = {
    Keypair: { random: () => keys },
    rpc: { Server: class {} },
    contract: { Client: { from: async () => ({}) }, basicNodeSigner: () => ({ signTransaction: () => {} }) },
  };
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true });
  try {
    const desk = await openDesk(sdk);
    for (const name of Object.keys(ask({}))) assert.equal(typeof desk[name], "function", name);
    assert.equal(await line(desk).open(), "GTEST");
  } finally {
    globalThis.fetch = real;
  }
});

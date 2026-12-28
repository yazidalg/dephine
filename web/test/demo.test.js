import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, test } from "node:test";
import { CONFIG } from "../src/config.js";
import { createDemo, plan, vaultError } from "../src/demo.js";
import { ONE } from "../src/format.js";

const { XLM, BTC } = CONFIG.assets;
const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

/** The SDK, friendbot and the vault, with a note of everything that was asked of them. */
function world({ error = null, status = "SUCCESS", friendbot = 200 } = {}) {
  const log = { fetched: [], deposits: [], sent: 0, keys: 0 };
  globalThis.fetch = async (url) => {
    log.fetched.push(String(url));
    return { ok: friendbot === 200, status: friendbot };
  };
  const vault = {
    deposit: async (args) => {
      log.deposits.push(args);
      return {
        simulation: error ? { error } : {},
        signAndSend: async () => {
          log.sent += 1;
          return { sendTransactionResponse: { hash: "ab12" }, getTransactionResponse: { status, ledger: 4242 } };
        },
      };
    },
  };
  const sdk = {
    Keypair: {
      random: () => {
        const name = `TEST${(log.keys += 1)}`;
        return { publicKey: () => `G${name}`, secret: () => `S${name}` };
      },
    },
    contract: { basicNodeSigner: () => ({ signTransaction: () => {} }), Client: { from: async () => vault } },
  };
  return { log, demo: createDemo(sdk, { network: { rpcUrl: CONFIG.rpcUrl, networkPassphrase: CONFIG.networkPassphrase } }) };
}

test("the vault's errors have the contract's names", async () => {
  const rust = await readFile(new URL("../../contracts/demo-vault/src/lib.rs", import.meta.url), "utf8");
  const variants = [.../pub enum VaultError \{([^}]*)\}/.exec(rust)[1].matchAll(/(\w+) = (\d+)/g)];
  assert.ok(variants.length > 0);
  for (const [, name, code] of variants) {
    assert.deepEqual(vaultError(`HostError: Error(Contract, #${code})\n\nEvent log (newest first):`), { code: Number(code), name });
  }
  assert.equal(vaultError("Error(Contract, #99)").name, "Unknown");
  for (const other of [undefined, "", "HostError: Error(Budget, ExceededLimit)"]) assert.equal(vaultError(other), null);
});

test("the second deposit is one token more than the guard allows right now", () => {
  const cap = 758_054_1234567n;
  assert.deepEqual(plan(CONFIG.assets, cap), [
    { asset: XLM, amount: 100n * ONE },
    { asset: XLM, amount: cap + ONE },
    { asset: BTC, amount: ONE },
  ]);
});

test("an accepted deposit is signed, sent and confirmed", async () => {
  const { demo, log } = world();
  assert.deepEqual(await demo.deposit({ asset: XLM, amount: 100n * ONE }), { accepted: true, hash: "ab12", ledger: 4242 });
  assert.deepEqual(log.deposits, [{ user: "GTEST1", asset: XLM.id, amount: 100n * ONE }]);
  assert.equal(log.sent, 1);
});

test("a refused deposit never becomes a transaction", async () => {
  const { demo, log } = world({ error: "HostError: Error(Contract, #5)" });
  assert.deepEqual(await demo.deposit({ asset: XLM, amount: ONE }), { accepted: false, error: { code: 5, name: "AboveCap" } });
  assert.equal(log.sent, 0);
});

test("a deposit the network did not confirm is not shown as accepted", async () => {
  const { demo } = world({ status: "FAILED" });
  await assert.rejects(demo.deposit({ asset: XLM, amount: ONE }), /did not confirm/);
});

test("one throwaway account serves all three deposits, and its secret stays in the page", async () => {
  const { demo, log } = world();
  for (const deposit of plan(CONFIG.assets, ONE)) await demo.deposit(deposit);
  assert.equal(log.keys, 1);
  assert.deepEqual(log.fetched, [`${CONFIG.friendbotUrl}/?addr=GTEST1`]);
});

test("when friendbot does not answer, nothing is deposited and the next try starts afresh", async () => {
  const { demo, log } = world({ friendbot: 429 });
  await assert.rejects(demo.deposit({ asset: XLM, amount: ONE }), /429/);
  await assert.rejects(demo.deposit({ asset: XLM, amount: ONE }), /429/);
  assert.equal(log.deposits.length, 0);
  assert.equal(log.fetched.length, 2);
});

// The three deposits of scripts/demo.sh, sent from the browser. The account is created
// here, funded by friendbot with worthless testnet XLM, and forgotten with the page.
import { ONE } from "./format.js";
import { CONFIG } from "./config.js";

const VAULT_ERROR = { 1: "NotInitialized", 2: "AlreadyInitialized", 3: "Rejected", 4: "Unevaluated", 5: "AboveCap", 6: "GuardFailed", 7: "InvalidAmount" };

/** The vault's error in a failed simulation, or null. */
export function vaultError(message) {
  const code = /Error\(Contract, #(\d+)\)/.exec(String(message))?.[1];
  return code ? { code: Number(code), name: VAULT_ERROR[code] ?? "Unknown" } : null;
}

/** The deposits to try, given what the guard says right now. */
export function plan({ XLM, BTC }, cap) {
  return [
    { asset: XLM, amount: 100n * ONE },
    { asset: XLM, amount: cap + ONE },
    { asset: BTC, amount: ONE },
  ];
}

export function createDemo(sdk, reader, cfg = CONFIG) {
  let account = null;

  async function open() {
    if (account) return account;
    const keys = sdk.Keypair.random();
    const res = await fetch(`${cfg.friendbotUrl}/?addr=${encodeURIComponent(keys.publicKey())}`);
    if (!res.ok) throw new Error(`The testnet faucet did not fund the account (HTTP ${res.status}).`);
    const { signTransaction } = sdk.contract.basicNodeSigner(keys, cfg.networkPassphrase);
    const vault = await sdk.contract.Client.from({
      contractId: cfg.vault,
      ...reader.network,
      publicKey: keys.publicKey(),
      signTransaction,
    });
    account = { address: keys.publicKey(), vault };
    return account;
  }

  /**
   * One deposit. A deposit the vault refuses fails in simulation, so it never becomes
   * a transaction; an accepted one is signed, sent and waited for.
   */
  async function deposit({ asset, amount }) {
    const { address, vault } = await open();
    const tx = await vault.deposit({ user: address, asset: asset.id, amount });
    const refused = vaultError(tx.simulation?.error);
    if (refused) return { accepted: false, error: refused };
    const sent = await tx.signAndSend();
    if (sent.getTransactionResponse?.status !== "SUCCESS") throw new Error("The network did not confirm the deposit.");
    return { accepted: true, hash: sent.sendTransactionResponse.hash, ledger: sent.getTransactionResponse.ledger };
  }

  return { open, deposit };
}

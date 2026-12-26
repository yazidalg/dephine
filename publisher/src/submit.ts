// Submits publish_band to the guard. The contract client is built from the
// deployed contract's own spec, so the BandRecord struct is encoded exactly as the
// guard expects it. The secret only ever lives in a Keypair: never printed.
import { Keypair, contract, rpc } from "@stellar/stellar-sdk";
import type { ContractBandRecord } from "./map.ts";

export interface SubmitConfig {
  rpcUrl: string;
  networkPassphrase: string;
  guardId: string;
  publisherSecret: string;
}

export interface GuardClient {
  publish_band(args: {
    publisher: string;
    asset: string;
    record: ContractBandRecord;
  }): Promise<contract.AssembledTransaction<unknown>>;
  /** The signing account: `publish_band` names it as the publisher. */
  readonly publisher: string;
}

/**
 * Reads the submit settings from the environment; names what is missing. Each
 * publisher has its own key (D-9): `PUBLISHER_SECRET` for Keel,
 * `HORIZON_PUBLISHER_SECRET` for the Horizon source.
 */
export function submitConfig(env: NodeJS.ProcessEnv, secretVar = "PUBLISHER_SECRET"): SubmitConfig {
  const need = ["STELLAR_RPC_URL", "STELLAR_NETWORK_PASSPHRASE", "GUARD_CONTRACT_ID", secretVar];
  const missing = need.filter((k) => !env[k]);
  if (missing.length > 0) throw new Error(`missing in .env: ${missing.join(", ")}`);
  return {
    rpcUrl: env.STELLAR_RPC_URL!,
    networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE!,
    guardId: env.GUARD_CONTRACT_ID!,
    publisherSecret: env[secretVar]!,
  };
}

export async function guardClient(cfg: SubmitConfig): Promise<GuardClient> {
  const keypair = Keypair.fromSecret(cfg.publisherSecret);
  const { signTransaction } = contract.basicNodeSigner(keypair, cfg.networkPassphrase);
  const client = await contract.Client.from<Omit<GuardClient, "publisher">>({
    contractId: cfg.guardId,
    networkPassphrase: cfg.networkPassphrase,
    rpcUrl: cfg.rpcUrl,
    publicKey: keypair.publicKey(),
    signTransaction,
  });
  return Object.assign(client, { publisher: keypair.publicKey() });
}

/**
 * A tx that was signed and handed to the network but not confirmed as SUCCESS. It
 * carries the hash, so the run can still record it: it may land later, or it may
 * have failed on chain, and either way it must not disappear from the record.
 */
export class UnconfirmedError extends Error {
  constructor(
    readonly hash: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Simulates, signs, then sends. Returns the tx hash. A failed simulation is never
 * sent. The hash is taken from the signed envelope BEFORE sending, so a send that
 * times out or fails still reports which tx it was (UnconfirmedError).
 */
export async function publishBand(
  client: GuardClient,
  asset: string,
  record: ContractBandRecord,
): Promise<string> {
  const tx = await client.publish_band({ publisher: client.publisher, asset, record });
  if (tx.simulation && rpc.Api.isSimulationError(tx.simulation)) {
    throw new Error(`simulation failed for ${asset}: ${tx.simulation.error}`);
  }
  await tx.sign();
  const signedHash = tx.built?.hash();
  const hash = signedHash ? Buffer.from(signedHash).toString("hex") : undefined;
  if (!hash) throw new Error(`no tx hash after signing for ${asset}`);
  let status: string | undefined;
  try {
    const sent = await tx.send();
    status = sent.getTransactionResponse?.status;
  } catch (e) {
    throw new UnconfirmedError(hash, `tx ${hash} for ${asset} not confirmed: ${e instanceof Error ? e.message : e}`);
  }
  if (status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new UnconfirmedError(hash, `tx ${hash} for ${asset} ended with status ${status}`);
  }
  return hash;
}

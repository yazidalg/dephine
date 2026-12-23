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
    asset: string;
    record: ContractBandRecord;
  }): Promise<contract.AssembledTransaction<unknown>>;
}

/** Reads the submit settings from the environment; names what is missing. */
export function submitConfig(env: NodeJS.ProcessEnv): SubmitConfig {
  const need = ["STELLAR_RPC_URL", "STELLAR_NETWORK_PASSPHRASE", "GUARD_CONTRACT_ID", "PUBLISHER_SECRET"];
  const missing = need.filter((k) => !env[k]);
  if (missing.length > 0) throw new Error(`missing in .env: ${missing.join(", ")}`);
  return {
    rpcUrl: env.STELLAR_RPC_URL!,
    networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE!,
    guardId: env.GUARD_CONTRACT_ID!,
    publisherSecret: env.PUBLISHER_SECRET!,
  };
}

export async function guardClient(cfg: SubmitConfig): Promise<GuardClient> {
  const keypair = Keypair.fromSecret(cfg.publisherSecret);
  const { signTransaction } = contract.basicNodeSigner(keypair, cfg.networkPassphrase);
  return contract.Client.from<GuardClient>({
    contractId: cfg.guardId,
    networkPassphrase: cfg.networkPassphrase,
    rpcUrl: cfg.rpcUrl,
    publicKey: keypair.publicKey(),
    signTransaction,
  });
}

/** Simulates, then signs and sends. Returns the tx hash. A failed simulation is never sent. */
export async function publishBand(
  client: GuardClient,
  asset: string,
  record: ContractBandRecord,
): Promise<string> {
  const tx = await client.publish_band({ asset, record });
  if (tx.simulation && rpc.Api.isSimulationError(tx.simulation)) {
    throw new Error(`simulation failed for ${asset}: ${tx.simulation.error}`);
  }
  const sent = await tx.signAndSend();
  const hash = sent.sendTransactionResponse?.hash;
  if (!hash) throw new Error(`no tx hash returned for ${asset}`);
  const status = sent.getTransactionResponse?.status;
  if (status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`tx ${hash} for ${asset} ended with status ${status}`);
  }
  return hash;
}

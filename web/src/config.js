// Contract ids come from the deployment of record in docs/DEPLOYMENTS.md; test/config.test.js
// fails when they drift apart, so a redeploy cannot leave the page on an old guard.
export const CONFIG = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  guard: "CC4P2GUERSTKUSSCQXVVV3TXAYGABOZA6TX6M6JVD3FIGAKME7JOVTG7",
  vault: "CABJYDGRSPE2S5LU6PLV2DYQ42ZPSDYNOMHAJJLVBHDQLDG6NIBHOUY3",
  assets: {
    XLM: {
      name: "XLM",
      id: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
      start: 500_000n * 10_000_000n, // what the page opens with
    },
    BTC: {
      name: "BTC",
      id: "CAHRMPCSBR7SFREJCQU3HMPIP43UX7UJQLQ5EXMEWBLFDTJ3QM5FBFZK",
      issuer: "GDPJALI4AZKUU2W426U5WKMAT6CN3AJRPIIRYR2YM54TL2GDWO5O2MZM",
      start: 10_000_000n,
      most: 20_000_000n, // the slider's end when the guard gives no limit to scale it by
    },
  },
  dayLedgers: 17_280, // about one day
};

const explorer = "https://stellar.expert/explorer/testnet";
export const contractUrl = (id) => `${explorer}/contract/${id}`;
export const txUrl = (hash) => `${explorer}/tx/${hash}`;

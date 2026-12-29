// Everything the page asks testnet. Reading an answer of the network keeps the Stellar SDK busy for a
// good while, so it works on a thread of its own and the sea keeps moving. This file is both ends of
// the line: the page imports it, and the other thread runs it.
import { createDemo } from "./demo.js";
import { connect } from "./guard.js";

const SDK = {
  src: "https://cdn.jsdelivr.net/npm/@stellar/stellar-sdk@17.4.0/dist/stellar-sdk.min.js",
  integrity: "sha384-XFLlFedMV0w1RG+x1e/VrR49BGtuDQzvn5/guUY+sDYOP/+yiKIVgBn8OuTH/eye",
};
const CALLS = ["check", "standing", "prices", "readings", "open", "deposit"];

async function loadSdk() {
  try {
    const file = await fetch(SDK.src, { integrity: SDK.integrity }); // refused when a byte of it has changed
    await import(URL.createObjectURL(new Blob([await file.text()], { type: "text/javascript" })));
  } catch {
    throw new Error("The Stellar SDK did not load.");
  }
  return globalThis.StellarSdk; // it is no module, it leaves its name here
}

/** What can be asked. Only plain values go in and out, and the keys of the demo's account stay inside. */
export async function openDesk(sdk) {
  const reader = await connect(sdk);
  const demo = createDemo(sdk, reader);
  return { ...reader, deposit: demo.deposit, open: async () => (await demo.open()).address };
}

/** Answers what comes in on a port. */
export function serve(port, desk) {
  port.onmessage = async ({ data: [id, name, args] }) => {
    try {
      port.postMessage([id, await desk[name](...args)]);
    } catch (error) {
      port.postMessage([id, null, String(error?.message ?? error)]);
    }
  };
}

/** The desk's functions, at the other end of the port. */
export function ask(port) {
  const waiting = new Map();
  let last = 0;
  port.onmessage = ({ data: [id, answer, error] }) => {
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error === undefined) resolve(answer);
    else reject(new Error(error));
  };
  const call = (name) => (...args) =>
    new Promise((resolve, reject) => {
      waiting.set(++last, { resolve, reject });
      port.postMessage([last, name, args]);
    });
  return Object.fromEntries(CALLS.map((name) => [name, call(name)]));
}

export async function createReader() {
  const thread = new Worker(import.meta.url, { type: "module" });
  const works = await new Promise((done) => {
    thread.onmessage = ({ data }) => done(data);
    thread.onerror = () => done(false);
  });
  // Browsers from before 2023 may not run modules there. Then the page does all of it by itself.
  return works ? ask(thread) : openDesk(await loadSdk());
}

if (typeof WorkerGlobalScope === "function") {
  loadSdk()
    .then(openDesk)
    .then((desk) => serve(globalThis, desk))
    .then(
      () => postMessage(true),
      () => postMessage(false),
    );
}

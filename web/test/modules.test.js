// One misspelt import stops the whole page. This links every module the way the browser does, with
// a stand-in for the two libraries that come from other servers.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { test } from "node:test";

const src = new URL("../src/", import.meta.url);
const names = await readdir(src);
const code = (await Promise.all(names.map((name) => readFile(new URL(name, src), "utf8")))).join("\n");

// Whatever is called, made or read of it gives the same thing again.
const parts = new Set([...code.matchAll(/\bTHREE\.(\w+)/g)].map(([, part]) => part));
const standIn = `
  const any = new Proxy(function () {}, {
    get: (_, key) => (key === Symbol.toPrimitive ? () => 1 : any), set: () => true, apply: () => any, construct: () => any,
  });
  export { any as default, ${[...parts].map((part) => `any as ${part}`).join(", ")} };`;
registerHooks({
  resolve: (name, context, next) =>
    ["three", "lenis"].includes(name) ? { url: `data:text/javascript,${encodeURIComponent(standIn)}`, shortCircuit: true } : next(name, context),
});

for (const name of names.filter((name) => name !== "app.js")) {
  test(`${name} loads without a browser`, async () => {
    assert.ok(Object.keys(await import(new URL(name, src))).length > 0);
  });
}

test("app.js links, and stops only where it needs a browser", async () => {
  // A name that a module does not export would be a SyntaxError, before anything runs.
  await assert.rejects(import(new URL("app.js", src)), ReferenceError);
});

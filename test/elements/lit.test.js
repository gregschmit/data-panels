// The package loads the bundle of Lit, and the console of the page stays clean.

import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { test } from "node:test"

import { GlobalRegistrator } from "@happy-dom/global-registrator"

const SRC = new URL("../../src/", import.meta.url)

test("loads Lit with no warning, and leaves the flag of the page as it was", async (t) => {
  GlobalRegistrator.register({ url: "http://localhost:8080/" })
  t.after(() => GlobalRegistrator.unregister())
  const warn = t.mock.method(console, "warn", () => {})

  const lit = await import(new URL("lit.js", SRC))
  assert.equal(typeof lit.html, "function")
  assert.equal(warn.mock.callCount(), 0)
  // A page can load a Lit of its own, which says what it has to say.
  assert.equal("litDisableBundleWarning" in globalThis, false)
})

test("loads Lit only through the module that keeps the warning out", () => {
  const files = readdirSync(SRC, { recursive: true }).filter(
    (file) => file.endsWith(".js") && !file.startsWith("vendor"),
  )
  assert.ok(files.length > 15)
  const direct = files.filter((file) =>
    readFileSync(new URL(file, SRC), "utf8").includes("lit-all"),
  )

  assert.deepEqual(direct, ["lit.js"])
})

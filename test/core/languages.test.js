import assert from "node:assert/strict"
import { readdirSync } from "node:fs"
import { test } from "node:test"

import { phrase, WORDS } from "../../src/core/words.js"

const folder = new URL("../../src/words/", import.meta.url)
const languages = readdirSync(folder)
  .filter((file) => file.endsWith(".js"))
  .map((file) => file.replace(/\.js$/, ""))

const marks = (text) => [...text.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort()
// The values that the panel gives to an entry that is a function in English.
const VALUES = {
  deleteManyQuestion: { count: 12 },
  deleted: { count: 12 },
  deletedSome: { done: 3, count: 12, error: "No." },
}

test("ships the tables of these languages", () => {
  assert.deepEqual(languages, ["ar", "de", "es", "fr", "ja", "pt", "zh"])
})

for (const language of languages) {
  test(`has every word of the panel in the table of "${language}"`, async () => {
    const { default: table } = await import(new URL(`${language}.js`, folder))

    assert.deepEqual(Object.keys(table), Object.keys(WORDS), "the same keys, in the same order")
    for (const [key, english] of Object.entries(WORDS)) {
      const entry = table[key]
      assert.ok(["string", "function"].includes(typeof entry), key)

      // A text has the marks of the English text: no value is lost, and none is unknown.
      if (typeof entry === "string" && typeof english === "string") {
        assert.deepEqual(marks(entry), marks(english), key)
      }

      // An entry with a number says the number, and no mark is left in the text.
      const values =
        VALUES[key] ?? Object.fromEntries(marks(String(english)).map((name) => [name, 12]))
      for (const count of [0, 1, 2, 3, 11, 100]) {
        const given = "count" in values ? { ...values, count } : values
        const text = phrase(table, key, given)
        assert.ok(text.trim(), key)
        assert.deepEqual(marks(text), [], `${key}: ${text}`)
        if ("error" in given) {
          assert.ok(text.includes(given.error), `${key}: ${text}`)
        }
        if ("count" in given && count > 2) {
          assert.ok(text.includes(String(count)), `${key}: ${text}`)
        }
      }
    }
  })
}

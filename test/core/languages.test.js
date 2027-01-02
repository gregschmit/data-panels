import assert from "node:assert/strict"
import { readdirSync } from "node:fs"
import { test } from "node:test"

import { phrase, WORDS } from "../../src/core/words.js"

const folder = new URL("../../src/words/", import.meta.url)
const languages = readdirSync(folder)
  .filter((file) => file.endsWith(".js"))
  .map((file) => file.replace(/\.js$/, ""))

const marks = (text) => [...text.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort()
// A value for each mark. No two are the same, so a text shows which value it left out.
const VALUES = {
  count: 12,
  done: 3,
  error: "No.",
  shown: 4,
  number: 7,
  record: "User",
  field: "Email",
  id: 9,
}
// The values that the panel gives to an entry that is a function in English.
const GIVEN = {
  deleteManyQuestion: ["count"],
  deleted: ["count"],
  deletedSome: ["done", "count", "error"],
  doneSome: ["done", "count", "error"],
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

      // An entry says each value that it gets, and no mark is left in the text.
      assert.ok(typeof english === "string" || GIVEN[key], `the values of ${key}`)
      const names = GIVEN[key] ?? marks(english)
      for (const count of [0, 1, 2, 3, 11, 100]) {
        const given = Object.fromEntries(names.map((name) => [name, VALUES[name]]))
        if ("count" in given) {
          given.count = count
        }
        const text = phrase(table, key, given)
        assert.ok(text.trim() && !text.includes("undefined"), `${key}: ${text}`)
        assert.deepEqual(marks(text), [], `${key}: ${text}`)
        for (const [name, value] of Object.entries(given)) {
          // A language can write a small number as a word.
          if (name !== "count" || count > 2) {
            assert.ok(text.includes(String(value)), `${key} has no ${name}: ${text}`)
          }
        }
      }
    }
  })
}

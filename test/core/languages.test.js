// The source has each text of the panel in English. A table of `src/words` has the text of
// another language for each of them, and for nothing else.

import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { test } from "node:test"

import { phrase, phraseCount } from "../../src/core/words.js"

const SRC = new URL("../../src/", import.meta.url)
const folder = new URL("words/", SRC)
const languages = readdirSync(folder)
  .filter((file) => file.endsWith(".js"))
  .map((file) => file.replace(/\.js$/, ""))

// The helpers that say a text, and the places of the English text in their arguments. A text
// for a count of one is no entry of a table.
const HELPERS = {
  _t: { texts: [0] },
  phrase: { texts: [1] },
  _n: { one: 0, texts: [1] },
  phraseCount: { one: 1, texts: [2] },
}
// A helper hands its own argument on to the next one.
const HANDED_ON = ["text", "one", "many"]

// The arguments of a call, from the place after its open parenthesis.
function argumentsAt(source, start) {
  const list = [""]
  let depth = 0
  for (let i = start; i < source.length; i++) {
    const char = source[i]
    if (`"'\``.includes(char)) {
      let end = i + 1
      while (end < source.length && source[end] !== char) {
        end += source[end] === "\\" ? 2 : 1
      }
      assert.ok(end < source.length, "a text with no end")
      list[list.length - 1] += source.slice(i, end + 1)
      i = end
    } else if (char === "," && depth === 0) {
      list.push("")
    } else if (")]}".includes(char) && depth-- === 0) {
      return list.map((argument) => argument.trim())
    } else {
      depth += "([{".includes(char) ? 1 : 0
      list[list.length - 1] += char
    }
  }

  throw new Error("a call with no end")
}

// The texts of an argument: one text, or the two texts of a choice (`a === "x" ? "y" : "z"`),
// which are after its question mark.
function literals(argument, where) {
  // Each second part is a text.
  const parts = argument.split(/("(?:[^"\\]|\\.)*")/)
  const choice = parts.findIndex((part, i) => i % 2 === 0 && /\?(?!\.)/.test(part))
  const found = parts.filter((part, i) => i % 2 === 1 && i > choice).map((part) => JSON.parse(part))
  assert.ok(found.length || HANDED_ON.includes(argument), `${where}: no text in (${argument})`)
  // A text in other quotes would have no entry in the tables, and no test would say so.
  const rest = parts.filter((part, i) => i % 2 === 0).join("")
  assert.ok(!/['`]/.test(rest), `${where}: a text must be in double quotes`)

  return found
}

// Every text that the source says, as `xgettext` finds the texts of a program.
function textsOfSource() {
  const texts = new Set()
  const counts = []
  const files = ["core", "elements"].flatMap((name) =>
    readdirSync(new URL(`${name}/`, SRC)).map((file) => `${name}/${file}`),
  )
  for (const file of files) {
    const source = readFileSync(new URL(file, SRC), "utf8")
    for (const match of source.matchAll(/\b(_t|_n|phrase|phraseCount)\(/g)) {
      const helper = HELPERS[match[1]]
      const given = argumentsAt(source, match.index + match[0].length)
      const where = `${file}: ${match[0]}${given.join(", ")})`
      const found = helper.texts.flatMap((place) => literals(given[place], where))
      found.forEach((text) => texts.add(text))
      if ("one" in helper && found.length) {
        counts.push({ one: literals(given[helper.one], where)[0], many: found[0] })
      }
    }
  }

  return { texts: [...texts], counts }
}

const SOURCE = textsOfSource()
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

test("finds the texts of the panel in its source", () => {
  assert.ok(SOURCE.texts.length > 80, `${SOURCE.texts.length} texts`)
  assert.ok(SOURCE.texts.includes("No records."))
  assert.ok(SOURCE.texts.includes("{field} from"), "a text of a choice")
  assert.ok(SOURCE.counts.length >= 4, "texts with a count")
  for (const text of SOURCE.texts) {
    marks(text).forEach((name) => assert.ok(name in VALUES, `${text}: the test has no ${name}`))
  }
})

test("says a count of one in English with the values of the other counts", () => {
  for (const { one, many } of SOURCE.counts) {
    assert.deepEqual(
      marks(one),
      marks(many).filter((name) => name !== "count"),
      one,
    )
    assert.ok(one.includes("1"), one)
    const given = Object.fromEntries(marks(many).map((name) => [name, VALUES[name]]))
    assert.equal(phraseCount(null, one, many, { ...given, count: 1 }), phrase(null, one, given))
    assert.ok(phraseCount(null, one, many, given).includes("12"), many)
  }
})

test("ships the tables of these languages", () => {
  assert.deepEqual(languages, ["ar", "de", "es", "fr", "ja", "pt", "zh"])
})

const { default: german } = await import(new URL("de.js", folder))

for (const language of languages) {
  test(`has every text of the panel in the table of "${language}"`, async () => {
    const { default: table } = await import(new URL(`${language}.js`, folder))

    assert.deepEqual(Object.keys(table).sort(), [...SOURCE.texts].sort(), "the texts of the source")
    assert.deepEqual(Object.keys(table), Object.keys(german), "the order of the other tables")
    for (const [english, entry] of Object.entries(table)) {
      assert.ok(["string", "function"].includes(typeof entry), english)

      // A text has the marks of the English text: no value is lost, and none is unknown.
      if (typeof entry === "string") {
        assert.deepEqual(marks(entry), marks(english), english)
      }

      // An entry says each value that it gets, and no mark is left in the text.
      for (const count of [0, 1, 2, 3, 11, 100]) {
        const given = Object.fromEntries(marks(english).map((name) => [name, VALUES[name]]))
        if ("count" in given) {
          given.count = count
        }
        const text = phrase(table, english, given)
        assert.ok(text.trim() && !text.includes("undefined"), `${english}: ${text}`)
        assert.deepEqual(marks(text), [], `${english}: ${text}`)
        for (const [name, value] of Object.entries(given)) {
          // A language can write a small number as a word.
          if (name !== "count" || count > 2) {
            assert.ok(text.includes(String(value)), `${english} has no ${name}: ${text}`)
          }
        }
      }
    }
  })
}

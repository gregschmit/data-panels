// The pages of the demo: each page has its place in the menu and on the site, and each example
// of a page works as the page shows it.

import assert from "node:assert/strict"
import { access, readdir, readFile } from "node:fs/promises"
import { test } from "node:test"

import markdownit from "markdown-it"

import { PAGES } from "../../dev/pages.js"
import { BUNDLES, COPIES, isReady } from "../../scripts/editors.js"
import * as format from "../../src/core/format.js"
import de from "../../src/words/de.js"
import { defaults, html, mount } from "../support/panel.js"

const { cleanHtml, codemirror, lexical, tinymce } = await import("../../src/index.js")

const ROOT = new URL("../../", import.meta.url)
const DEV = new URL("dev/", ROOT)
const EXAMPLES = PAGES.map((page) => page.path).filter(Boolean)
// What an example can import, by the name that the example gives it.
const IMPORTS = {
  html,
  format,
  de,
  defaults,
  cleanHtml,
  codemirror,
  lexical,
  tinymce,
  // The page of rich text loads markdown-it with a script, which gives the page this name.
  markdownit,
}
// The editors of other projects are not in the repository: `scripts/editors.js` collects them.
const EDITORS = "dev/vendor/editors/"
const COLLECTED = isReady()
const PLACES = [...Object.keys(BUNDLES), ...COPIES.map(([, place]) => place)]
const collects = (name) =>
  Object.hasOwn(BUNDLES, name) ||
  COPIES.some(([, place]) => name === place || name.startsWith(`${place}/`)) ||
  // The folder of each editor has the licenses of its packages.
  PLACES.some((place) => name === `${place.split("/")[0]}/LICENSES.txt`)

test("has an entry of the menu for each page of examples, and a page for each entry", async () => {
  const files = (await readdir(new URL("examples/", DEV))).map((name) => `examples/${name}`)
  assert.deepEqual([...EXAMPLES].sort(), files.sort())
  assert.equal(PAGES[0].path, "", "the first page of the site is the first entry")
})

test("copies each file of the demo to the site", async () => {
  const workflow = await readFile(new URL(".github/workflows/ci.yml", ROOT), "utf8")
  for (const name of await readdir(DEV)) {
    // The site has no server.
    if (name !== "server.js") {
      assert.ok(workflow.includes(`dev/${name}`), name)
    }
  }
})

for (const path of EXAMPLES) {
  test(`runs each example of ${path} with no warning`, async (t) => {
    const page = await readFile(new URL(path, DEV), "utf8")
    const map = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(page)[1]).imports
    const scripts = [...page.matchAll(/<script type="module" class="shown">([\s\S]*?)<\/script>/g)]
    assert.ok(scripts.length > 0)
    // The site has the pages of `dev/examples` in `examples`, beside `dev` and `src`. Each file
    // that the page names is there.
    const named = [...page.matchAll(/(?:href|src)="(\.[^"]+)"/g)].map((match) => match[1])
    assert.ok(named.length >= 2)
    for (const file of [...named, ...Object.values(map)]) {
      const url = new URL(file, new URL(path, ROOT))
      const [, editor] = url.pathname.split(EDITORS)
      if (editor) {
        assert.ok(collects(editor), `scripts/editors.js does not collect ${editor}`)
      }
      if (!editor || COLLECTED) {
        await access(url)
      }
    }

    const warnings = []
    t.mock.method(console, "warn", (message) => warnings.push(message))
    // An example can say how each resource looks, for the panels after it.
    t.after(() => delete defaults.resources)
    for (const [, script] of scripts) {
      // The page gets each import from its import map. Here the test gives them. The parts
      // of an editor of another project are not here: the example only hands them on.
      const parts = {}
      const body = script.replace(/^\s*import (.+) from "(.+)"$/gm, (line, names, name) => {
        assert.ok(name in map, `${name} is not in the import map`)
        if (map[name].includes(EDITORS)) {
          for (const part of names.replace(/[{}]/g, "").split(",")) {
            parts[part.trim()] = () => ({})
          }
        }

        return ""
      })
      const given = { ...IMPORTS, ...parts }

      const holders = {}
      const fake = {
        querySelector: (selector) => (holders[selector] ??= {}),
        querySelectorAll: () => [],
        addEventListener: () => {},
      }
      new Function("document", ...Object.keys(given), body)(fake, ...Object.values(given))
      // A script can also connect the panels of the page, and give no configuration.
      if (!Object.keys(holders).length) {
        continue
      }
      const [[selector, { config }]] = Object.entries(holders)
      assert.equal(Object.keys(holders).length, 1, "one panel for each script")
      assert.ok(page.includes(`<data-panel id="${selector.slice(1)}"></data-panel>`), selector)

      // A text that the panel does not have would change nothing, and say nothing.
      for (const text of Object.keys(config.words ?? {})) {
        assert.ok(text in de, `${selector}: the panel has no text "${text}"`)
      }

      const panel = await mount(config.src, config)
      assert.ok(panel.querySelector("tbody tr.dp-record, .dp-view dd, form"), selector)
      // No DOM node goes to `assert.equal`: the report of a failure would take a minute.
      assert.ok(panel.querySelector(".dp-alert-error") === null, selector)
    }

    assert.deepEqual(warnings, [])
  })
}

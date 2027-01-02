// Rich text: the Markdown or the HTML of a field in the table and in the detail view, the
// editor of the panel, and the editors of other projects.

import assert from "node:assert/strict"
import { test } from "node:test"

import markdownit from "markdown-it"

import {
  click,
  createMockApi,
  mock,
  mount,
  rows,
  cells,
  settle,
  submit,
  text,
} from "../support/panel.js"

const { cleanHtml, editors } = await import("../../src/index.js")
const { isRich, markdownParser, richContent, richText } = await import("../../src/elements/rich.js")

// The page has loaded markdown-it, which the package does not bring.
globalThis.markdownit = markdownit

// The HTML of the clean content of a text.
function clean(html) {
  const box = document.createElement("div")
  box.append(cleanHtml(html))

  return box.innerHTML
}
// A node in an `assert.equal` that fails takes a minute to print.
const none = (node, message = undefined) => assert.ok(node === null, message)
const form = (panel) => panel.querySelector(".dp-view-row form")
const shown = (panel) => panel.querySelector(".dp-view-row .dp-show")
const editorOf = (panel, name) =>
  form(panel).querySelector(`[name="${name}"]`).closest(".dp-editor")
const dialog = (panel) => panel.querySelector(":scope > dialog.dp-inline-dialog")
const config = { src: "/api/articles", listFields: ["title", "body", "notes"] }
// The HTML of the clean content of the value of a field.
function content(type, value, markdown = undefined) {
  const box = document.createElement("div")
  box.append(richContent(type, value, markdown))

  return box.innerHTML
}
// The last request that changed a record: the list loads again after it.
const saved = () => mock.calls.findLast((call) => call.method !== "GET")
const savedAs = () => `${saved().method} ${saved().path}`

test("keeps the elements of rich text, and leaves the others out", () => {
  assert.equal(
    clean("<p>A <strong>b</strong> <em>c</em> <code>d</code></p><ul><li>e</li></ul>"),
    "<p>A <strong>b</strong> <em>c</em> <code>d</code></p><ul><li>e</li></ul>",
  )
  // The content of an element that is no rich text stays.
  assert.equal(clean('<section><span style="color:red">a</span> <font>b</font></section>'), "a b")
  assert.equal(
    clean(
      '<action-text-attachment sgid="x"><figure><img src="/i.png"></figure></action-text-attachment>',
    ),
    '<figure><img src="/i.png" loading="lazy"></figure>',
  )
  assert.equal(clean("<b>a</b><i>b</i><strike>c</strike>"), "<strong>a</strong><em>b</em><s>c</s>")
  for (const nothing of ["", null, undefined]) {
    assert.equal(clean(nothing), "")
  }
  assert.equal(clean(5), "5")
  assert.equal(clean("a &lt;b&gt; c"), "a &lt;b&gt; c")
})

test("leaves out what can run a script", () => {
  assert.equal(clean("a<script>alert(1)</script>b"), "ab")
  assert.equal(clean("a<style>p { color: red }</style>b"), "ab")
  assert.equal(clean('a<iframe src="https://x.test"></iframe>b'), "ab")
  assert.equal(clean('<p onclick="alert(1)" id="x" class="y" style="z">a</p>'), "<p>a</p>")
  assert.equal(clean('<a href="javascript:alert(1)">a</a>'), "<a>a</a>")
  assert.equal(clean('<a href="JaVa\nScRiPt:alert(1)">a</a>'), "<a>a</a>")
  assert.equal(clean('<a href=" \u0001javascript:alert(1)">a</a>'), "<a>a</a>")
  assert.equal(clean('<a href="data:text/html,x">a</a>'), "<a>a</a>")
  assert.equal(
    clean('<a href="https://x.test" target="_blank" onmouseover="x">a</a>'),
    '<a href="https://x.test" rel="noopener noreferrer">a</a>',
  )
  assert.equal(
    clean('<img src="javascript:alert(1)" onerror="alert(2)" alt="a">'),
    '<img alt="a" loading="lazy">',
  )
  assert.equal(clean('<img src="data:image/svg+xml,x">'), '<img loading="lazy">')
  assert.equal(clean('a<svg onload="alert(1)"><circle></circle></svg>b'), "ab")
  assert.equal(clean("a<math><mi>x</mi></math>b"), "ab")
  assert.equal(clean('<form action="/x"><input name="a"><button>b</button>c</form>'), "c")
  assert.equal(clean("<textarea>a</textarea><select><option>b</option></select>c"), "c")

  const bad = clean(
    '<div><object data="x"></object><embed src="x"><video src="x"></video>' +
      '<meta http-equiv="refresh" content="0"><base href="//x.test"><link rel="stylesheet">' +
      '<details open ontoggle="alert(1)"><summary>s</summary>t</details></div>',
  )
  assert.equal(bad, '<div><details open=""><summary>s</summary>t</details></div>')
})

test("keeps the attributes that say what the text is", () => {
  assert.equal(
    clean('<a href="/a" title="t">a</a> <a href="mailto:a@b.c">b</a> <a href="tel:+1">c</a>'),
    '<a href="/a" title="t" rel="noopener noreferrer">a</a> ' +
      '<a href="mailto:a@b.c" rel="noopener noreferrer">b</a> ' +
      '<a href="tel:+1" rel="noopener noreferrer">c</a>',
  )
  assert.equal(
    clean('<img src="https://x.test/i.png" alt="a" title="t" width="10" height="20px">'),
    '<img src="https://x.test/i.png" alt="a" title="t" width="10" loading="lazy">',
  )
  assert.equal(
    clean(
      '<table><tr><th scope="col" colspan="2" align="CENTER" bgcolor="red">a</th></tr></table>',
    ),
    '<table><tbody><tr><th colspan="2" align="CENTER" scope="col">a</th></tr></tbody></table>',
  )
  assert.equal(
    clean('<ol start="3" reversed type="a"><li>a</li></ol>'),
    '<ol start="3" reversed=""><li>a</li></ol>',
  )
  assert.equal(
    clean('<pre><code class="language-js">a</code></pre><code class="x language-js">b</code>'),
    '<pre><code class="language-js">a</code></pre><code>b</code>',
  )
  assert.equal(
    clean('<p dir="rtl" lang="ar">a</p><p dir="x" lang="a b">b</p>'),
    '<p dir="rtl" lang="ar">a</p><p>b</p>',
  )
})

test("keeps the side of a column that a parser gives as a style", () => {
  const table = (cell) => `<table><tbody><tr>${cell}</tr></tbody></table>`

  // markdown-it writes the side of a column of a table in this way.
  assert.equal(
    clean(table('<td style="text-align:center">a</td><th style="text-align: Right;">b</th>')),
    table('<td align="center">a</td><th align="right">b</th>'),
  )
  assert.equal(
    clean(table('<td style="color: red; text-align:left; margin: 0">a</td>')),
    table('<td align="left">a</td>'),
  )
  // No other style stays, and no other value.
  assert.equal(
    clean(table('<td style="text-align: justify">a</td><td style="x-text-align: left">b</td>')),
    table("<td>a</td><td>b</td>"),
  )
  assert.equal(clean('<p style="text-align:center">a</p>'), "<p>a</p>")
  assert.equal(
    clean(table('<td align="left" style="text-align:right">a</td>')),
    table('<td align="left">a</td>'),
  )
  assert.equal(
    content("markdown", "| A | B |\n|:---:|---:|\n| 1 | 2 |")
      .match(/align="\w+"/g)
      .join(" "),
    'align="center" align="right" align="center" align="right"',
  )
})

test("keeps a box of a list of tasks, which the user cannot change", () => {
  const box = document.createElement("div")
  box.append(cleanHtml('<ul><li><input type="checkbox" checked name="x" onclick="y"> a</li></ul>'))
  const input = box.querySelector("input")

  assert.equal(input.type, "checkbox")
  assert.ok(input.disabled)
  assert.ok(input.checked)
  assert.equal(input.getAttribute("name"), null)
  assert.equal(input.getAttribute("onclick"), null)
  assert.equal(clean('<input type="text" value="a"><input type="submit">b'), "b")
})

test("keeps the text of elements that are too deep", () => {
  const deep = "<div>".repeat(200) + "text" + "</div>".repeat(200)
  const box = document.createElement("div")
  box.append(cleanHtml(deep))

  assert.equal(box.textContent, "text")
  assert.ok(box.querySelectorAll("div").length < 100)
})

test("gives the words of rich text, with no marks", () => {
  assert.equal(
    richText("html", "<h1>Title</h1><p>One<br>two</p><ul><li>a</li><li>b</li></ul>"),
    "Title One two a b",
  )
  assert.equal(
    richText("markdown", "# Title\n\nSome **bold** [link](/x)\n\n- a\n- b"),
    "Title Some bold link a b",
  )
  assert.equal(richText("html", '<p>An <img src="/i.png" alt="image"> here</p>'), "An image here")
  assert.equal(richText("markdown", "word ".repeat(30), 14), "word word word…")
  assert.equal(richText("markdown", "😀".repeat(20), 5), "😀😀😀😀😀…")
  // What shows as one character stays whole: a family, a flag, a letter with its mark.
  const family = "👨‍👩‍👧‍👦"
  assert.equal(richText("markdown", family.repeat(4), 2), `${family}${family}…`)
  assert.equal(richText("markdown", family.repeat(2), 2), family.repeat(2))
  assert.equal(richText("markdown", "🇩🇪🇫🇷🇯🇵", 2), "🇩🇪🇫🇷…")
  assert.equal(richText("markdown", "e\u0301e\u0301e\u0301", 2), "e\u0301e\u0301…")
  assert.equal(richText("html", null), "")
})

test("reads the rich text fields from the description of the API", async () => {
  const panel = await mount("/api/articles")
  const { fields } = panel._resource

  assert.equal(fields.body.type, "markdown")
  assert.equal(fields.notes.type, "html")
  assert.equal(fields.title.type, "string")
})

test("shows the first words of rich text in the table", async () => {
  mock.api = createMockApi()
  mock.api.articles[1].body = `# Long\n\n${"word ".repeat(40)}`
  const panel = await mount("/api/articles", config)

  assert.deepEqual(cells(rows(panel)[0]).slice(0, 3), [
    "Welcome",
    "Welcome This text is Markdown. The panel shows it with its marks, and the form h…",
    "Notes are HTML, as Action Text keeps them. The API is not the page: the panel cl…",
  ])
  assert.match(cells(rows(panel)[1])[1], /^Long (word )+word…$/)
  assert.equal(cells(rows(panel)[1])[1].length, 80)
  assert.deepEqual(cells(rows(panel)[4]).slice(1, 3), ["", ""])
  none(panel.querySelector("td .dp-rich"))
})

test("shows rich text with its marks in the detail view", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Show")
  const [body, notes] = shown(panel).querySelectorAll(".dp-rich")
  assert.equal(text(body.querySelector("h1")), "Welcome")
  assert.equal(text(body.querySelector("strong")), "Markdown")
  assert.equal(body.querySelectorAll("li").length, 2)
  assert.equal(body.querySelector("a").getAttribute("href"), "https://example.com")
  assert.equal(text(body.querySelector("blockquote")), "A quote, for what someone else said.")
  assert.equal(text(notes.querySelector("strong")), "HTML")
  assert.equal(notes.querySelector("a").getAttribute("rel"), "noopener noreferrer")
})

test("runs no script of a rich text", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[3], "Show")
  const [body, notes] = shown(panel).querySelectorAll(".dp-rich")
  assert.match(text(body), /<script>alert\("markdown"\)<\/script>/)
  none(body.querySelector("a"), "no link that runs a script")
  none(panel.querySelector("script"))
  assert.equal(panel.querySelectorAll("[onclick], [onerror]").length, 0)
  assert.equal(notes.querySelector("a").getAttribute("href"), null)
  assert.equal(notes.querySelector("img").getAttribute("src"), null)
  // The parser of the page makes no link of such an address: the text shows as it is.
  assert.equal(panel.querySelectorAll('[href^="javascript:" i], [src^="javascript:" i]').length, 0)
})

test("keeps the content of a detail view when the panel shows again", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Show")
  const heading = shown(panel).querySelector(".dp-rich h1")
  panel.requestUpdate()
  await settle(panel)

  assert.ok(shown(panel).querySelector(".dp-rich h1") === heading, "the same node")
})

test("has an editor for a rich text field in the form", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[1], "Edit")
  const body = editorOf(panel, "body")
  const notes = editorOf(panel, "notes")
  assert.equal(body.dataset.format, "markdown")
  assert.equal(notes.dataset.format, "html")
  assert.equal(
    notes.querySelector("textarea").value,
    "<h2>Risks</h2><p>The date is <strong>not</strong> fixed.</p>",
  )

  const input = body.querySelector("textarea")
  const toggle = body.querySelector(".dp-editor-toggle")
  const preview = body.querySelector(".dp-editor-preview")
  assert.ok(form(panel).querySelector(`label[for="${input.id}"]`), "the label of the field")
  // The one button of the editor: the panel has no button that changes the text.
  assert.deepEqual([...body.querySelectorAll("button")].map(text), ["Preview"])
  assert.equal(toggle.type, "button")
  assert.equal(toggle.getAttribute("aria-pressed"), "false")
  assert.equal(toggle.getAttribute("aria-controls"), preview.id)
  assert.equal(preview.getAttribute("role"), "group")
  assert.equal(preview.getAttribute("aria-label"), "Preview")
  assert.ok(preview.hidden)
  none(body.querySelector("[contenteditable]"))
})

test("has a plain text box for Markdown when the page has no parser", async (t) => {
  const panel = await mount("/api/articles", { ...config, markdown: false })

  await click(panel, rows(panel)[1], "Edit")
  const input = form(panel).querySelector('textarea[name="body"]')
  const plain = input.closest(".dp-editor")
  assert.ok(plain.matches(".dp-editor-plain"))
  assert.equal(plain.querySelectorAll("button").length, 0)
  assert.ok(plain.querySelector(".dp-editor-preview").hidden)
  assert.ok(input.value.startsWith("## Steps"))
  assert.ok(form(panel).querySelector(`label[for="${input.id}"]`), "the label of the field")
  // HTML needs no parser.
  assert.ok(editorOf(panel, "notes").querySelector(".dp-editor-toggle"))
  input.value = "Changed"
  await submit(panel, form(panel))
  assert.deepEqual(saved().body, { body: "Changed" })

  // A page that did not load markdown-it has no parser either.
  delete globalThis.markdownit
  t.after(() => (globalThis.markdownit = markdownit))
  const bare = await mount("/api/articles", config)
  await click(bare, rows(bare)[1], "Edit")
  none(editorOf(bare, "body").querySelector(".dp-editor-toggle"))
})

test("keeps what the user wrote when the page loads its parser after the form", async (t) => {
  delete globalThis.markdownit
  t.after(() => (globalThis.markdownit = markdownit))
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[1], "Edit")
  const input = form(panel).querySelector('textarea[name="body"]')
  none(editorOf(panel, "body").querySelector(".dp-editor-toggle"))
  input.value = "# Draft"

  globalThis.markdownit = markdownit
  panel.requestUpdate()
  await settle(panel)
  const body = editorOf(panel, "body")
  assert.ok(body.querySelector("textarea") === input, "the same text box")
  assert.equal(input.value, "# Draft")
  assert.ok(!body.matches(".dp-editor-plain"))
  body.querySelector(".dp-editor-toggle").click()
  assert.equal(text(body.querySelector(".dp-editor-preview h1")), "Draft")

  // The page takes its parser away: the text box comes back, with the text.
  delete globalThis.markdownit
  panel.requestUpdate()
  await settle(panel)
  assert.ok(!input.hidden)
  assert.ok(body.querySelector(".dp-editor-preview").hidden)
  none(body.querySelector(".dp-editor-toggle"))
  assert.equal(input.value, "# Draft")
})

test("reads the text of a record of a subform with the parser of its resource", async () => {
  const shout = (value) => `<h3>${value.toUpperCase()}</h3>`
  const emails = (form) => ({
    src: "/api/users",
    markdown: shout,
    updateFields: ["login", "emails"],
    fieldConfig: {
      emails: {
        association: {
          input: "form",
          src: "/api/emails",
          foreignKey: "user_id",
          panel: false,
          form: { recordTitle: "Email", fieldConfig: { email: { type: "markdown" } }, ...form },
        },
      },
    },
  })
  const editor = (panel) =>
    panel.querySelector(".dp-edit form [data-dp-sub=emails] [name=email]").closest(".dp-editor")

  // The subform has the parser of its panel.
  const panel = await mount("/api/users", emails({}))
  await click(panel, rows(panel)[1], "Edit")
  editor(panel).querySelector(".dp-editor-toggle").click()
  assert.equal(
    editor(panel).querySelector(".dp-editor-preview").innerHTML,
    "<h3>BOB2@EXAMPLE.COM</h3>",
  )

  // A subform that says so has none.
  const other = await mount("/api/users", emails({ markdown: false }))
  await click(other, rows(other)[1], "Edit")
  assert.ok(editor(other).matches(".dp-editor-plain"))
  none(editor(other).querySelector(".dp-editor-toggle"))
})

test("shows Markdown as text when the page has no parser", async () => {
  mock.api = createMockApi()
  mock.api.articles[1].body = `# Long\n\n${"word ".repeat(40)}`
  const panel = await mount("/api/articles", { ...config, markdown: false })

  // The table has the first words, with the marks as they are.
  assert.match(cells(rows(panel)[1])[1], /^# Long (word )+wor…$/)
  assert.equal(cells(rows(panel)[1])[1].length, 81)

  await click(panel, rows(panel)[0], "Show")
  const body = shown(panel).querySelector(".dp-text")
  assert.ok(body.textContent.startsWith("# Welcome\n\nThis text is **Markdown**."))
  assert.equal(body.children.length, 0)
  // The notes are HTML: they show with their marks.
  assert.equal(shown(panel).querySelectorAll(".dp-rich").length, 1)
  assert.equal(text(shown(panel).querySelector(".dp-rich strong")), "HTML")
})

test("shows the marks of a text when the page loads its parser late", async (t) => {
  delete globalThis.markdownit
  t.after(() => (globalThis.markdownit = markdownit))
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Show")
  assert.ok(shown(panel).querySelector(".dp-text"))
  none(shown(panel).querySelector(".dp-rich h1"))

  globalThis.markdownit = markdownit
  panel.requestUpdate()
  await settle(panel)
  none(shown(panel).querySelector(".dp-text"))
  assert.equal(text(shown(panel).querySelector(".dp-rich h1")), "Welcome")
})

test("reads one text with the parser of each panel", async (t) => {
  const { defaults } = await import("../../src/index.js")
  t.after(() => delete defaults.markdown)
  defaults.markdown = (value) => `<h4>${value.length}</h4>`
  const first = await mount("/api/articles", config)
  const second = await mount("/api/articles", {
    ...config,
    markdown: (value) => `<h5>${value.length}</h5>`,
  })
  const third = await mount("/api/articles", { ...config, markdown: false })

  for (const panel of [first, second, third]) {
    await click(panel, rows(panel)[0], "Show")
  }
  assert.ok(shown(first).querySelector(".dp-rich h4"))
  none(shown(first).querySelector("h5"))
  assert.ok(shown(second).querySelector(".dp-rich h5"))
  none(shown(second).querySelector("h4"))
  assert.ok(shown(third).querySelector(".dp-text"))
})

test("takes the parser that the page gives, and cleans what it makes", async () => {
  const shout = (value) => `<h3 onclick="alert(1)">${value.toUpperCase()}</h3><script>x()</script>`
  const panel = await mount("/api/articles", { ...config, markdown: shout })

  assert.equal(cells(rows(panel)[0])[1].slice(0, 9), "# WELCOME")
  await click(panel, rows(panel)[0], "Show")
  const heading = shown(panel).querySelector(".dp-rich h3")
  assert.ok(heading.textContent.startsWith("# WELCOME"))
  none(heading.getAttribute("onclick"))
  none(panel.querySelector("script"))

  // The preview of the form reads the text with the same parser.
  await click(panel, rows(panel)[1], "Edit")
  const body = editorOf(panel, "body")
  body.querySelector("textarea").value = "new"
  body.querySelector(".dp-editor-toggle").click()
  assert.equal(body.querySelector(".dp-editor-preview").innerHTML, "<h3>NEW</h3>")
})

test("knows the parsers of Markdown that a page can give", (t) => {
  const own = markdownParser(undefined)
  assert.equal(own("**b**").trim(), "<p><strong>b</strong></p>")
  assert.ok(markdownParser(null) === own, "one parser of markdown-it for the page")

  const upper = (value) => value.toUpperCase()
  assert.ok(markdownParser(upper) === upper)
  // A parser of markdown-it, with the settings of the page.
  const given = markdownit({ breaks: true })
  assert.equal(markdownParser(given)("a\nb").trim(), "<p>a<br>\nb</p>")
  assert.ok(markdownParser(given) === markdownParser(given))
  assert.equal(content("markdown", "a\nb", given), "<p>a<br>\nb</p>\n")
  assert.equal(content("markdown", "a\nb"), "<p>a\nb</p>\n")

  // A parser that lets HTML through: the panel still cleans it.
  const open = markdownit({ html: true })
  assert.equal(
    content("markdown", '<b onclick="x()">a</b><script>x()</script>', open),
    "<p><strong>a</strong></p>\n",
  )

  none(markdownParser(false))
  none(markdownParser("markdown-it"))
  none(markdownParser({}))
  assert.ok(isRich({ type: "markdown" }))
  assert.ok(!isRich({ type: "markdown" }, false))
  assert.ok(isRich({ type: "html" }, false))
  assert.ok(!isRich({ type: "text" }))

  // A page can also give the page-wide name a parser, not what makes one.
  globalThis.markdownit = given
  t.after(() => (globalThis.markdownit = markdownit))
  assert.equal(markdownParser(undefined)("a\nb").trim(), "<p>a<br>\nb</p>")
  // One function as what makes the parser, and as the function of a panel.
  const both = (value) =>
    value === undefined ? { render: (value) => `made ${value}` } : `direct ${value}`
  globalThis.markdownit = both
  assert.equal(markdownParser(undefined)("a"), "made a")
  assert.equal(markdownParser(both)("a"), "direct a")
  assert.equal(markdownParser(undefined)("a"), "made a")

  delete globalThis.markdownit
  none(markdownParser(undefined))
  assert.ok(!isRich({ type: "markdown" }))
  assert.ok(markdownParser(upper) === upper)
  // One text, read in three ways: each parser has its own values.
  assert.equal(content("markdown", "*a*"), '<div class="dp-text">*a*</div>')
  assert.equal(content("markdown", "*a*", upper), "*A*")
  assert.equal(content("markdown", "*a*", given), "<p><em>a</em></p>\n")
  assert.equal(content("html", "*a*"), "*a*")
  assert.equal(richText("markdown", "# Title", 80, false), "# Title")
})

test("has no parser when the page-wide name makes none", (t) => {
  const warn = t.mock.method(console, "warn", () => {})
  t.after(() => (globalThis.markdownit = markdownit))

  globalThis.markdownit = () => {
    throw new Error("no")
  }
  none(markdownParser(undefined))
  none(markdownParser(undefined))
  assert.ok(!isRich({ type: "markdown" }))
  assert.equal(content("markdown", "*a*"), '<div class="dp-text">*a*</div>')
  assert.equal(warn.mock.calls.length, 1, "one warning for the page")

  globalThis.markdownit = () => ({})
  none(markdownParser(undefined))
  assert.equal(warn.mock.calls.length, 2)
  assert.equal(content("html", "<b>a</b>"), "<strong>a</strong>")
})

test("shows the text as it is when the parser fails", (t) => {
  const warn = t.mock.method(console, "warn", () => {})
  const broken = () => {
    throw new Error("no")
  }
  const silent = () => undefined

  // The text keeps its lines, as Markdown with no parser does.
  assert.equal(
    content("markdown", "# <b>Title</b>\n\nText", broken),
    '<div class="dp-text"># &lt;b&gt;Title&lt;/b&gt;\n\nText</div>',
  )
  assert.equal(content("markdown", "# Title", silent), '<div class="dp-text"># Title</div>')
  assert.equal(content("markdown", "", broken), "")
  assert.equal(richText("markdown", "# Title", 80, broken), "# Title")
  assert.equal(warn.mock.calls.length, 1, "one warning for the page")
  assert.match(warn.mock.calls[0].arguments[0], /parser of Markdown failed/)
})

test("shows a preview of the text, and goes back to the text", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  const input = body.querySelector("textarea")
  const preview = body.querySelector(".dp-editor-preview")
  const toggle = body.querySelector(".dp-editor-toggle")
  input.value = "# Title\n\n<script>alert(1)</script> [x](javascript:alert(2))"
  assert.ok(preview.hidden)

  toggle.click()
  assert.equal(toggle.getAttribute("aria-pressed"), "true")
  assert.notEqual(preview.contentEditable, "true")
  assert.ok(input.hidden)
  assert.ok(!preview.hidden)
  assert.equal(text(preview.querySelector("h1")), "Title")
  none(preview.querySelector("script"))
  none(preview.querySelector("a"))

  // The panel can show again: the preview stays.
  panel.requestUpdate()
  await settle(panel)
  assert.ok(input.hidden)
  assert.equal(text(preview.querySelector("h1")), "Title")

  toggle.click()
  assert.equal(toggle.getAttribute("aria-pressed"), "false")
  assert.ok(!input.hidden)
  assert.ok(preview.hidden)
  assert.equal(preview.childNodes.length, 0)

  // The preview is of the text as it is now.
  input.value = "## Other"
  toggle.click()
  assert.equal(text(preview.querySelector("h2")), "Other")
  none(preview.querySelector("h1"))

  // The form sends the text also from the preview.
  await submit(panel, form(panel))
  assert.deepEqual(saved().body, { body: "## Other" })
})

test("opens a link of the preview in another tab", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  body.querySelector(".dp-editor-toggle").click()
  const link = body.querySelector(".dp-editor-preview a")

  // The form has text that the user did not save: the page stays.
  assert.equal(link.getAttribute("href"), "https://example.com")
  assert.equal(link.getAttribute("target"), "_blank")
  assert.equal(link.getAttribute("rel"), "noopener noreferrer")
})

test("shows what the user wrote in the preview when the record changes", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  const input = body.querySelector("textarea")
  input.value = "# Mine"
  input.dispatchEvent(new Event("input", { bubbles: true }))
  body.querySelector(".dp-editor-toggle").click()

  mock.api.articles[0].body = "# Of another user"
  await panel.refresh()
  await settle(panel)
  assert.equal(input.value, "# Mine")
  assert.equal(text(body.querySelector(".dp-editor-preview h1")), "Mine")
})

test("gives the focus to the button of the preview when the text box is hidden", async () => {
  const panel = await mount("/api/articles", {
    ...config,
    inlineEdit: true,
    fieldConfig: { body: { inlineModal: false } },
  })
  const cell = (name) => rows(panel)[1].querySelector(`td[data-inline="${name}"]`)

  cell("body").click()
  await settle(panel)
  const editor = rows(panel)[1].querySelector("form.dp-inline .dp-editor")
  const input = editor.querySelector("textarea")
  input.value = "Changed"
  input.dispatchEvent(new Event("input", { bubbles: true }))
  editor.querySelector(".dp-editor-toggle").click()

  // The user goes to another value with a change that is not saved: the focus comes back.
  cell("title").click()
  await settle(panel)
  assert.ok(rows(panel)[1].querySelector("form.dp-inline .dp-editor") === editor)
  assert.ok(document.activeElement === editor.querySelector(".dp-editor-toggle"))
})

test("shows a preview of HTML, with nothing that can run", async () => {
  const panel = await mount("/api/articles", { ...config, markdown: false })

  await click(panel, rows(panel)[0], "Edit")
  const notes = editorOf(panel, "notes")
  const preview = notes.querySelector(".dp-editor-preview")
  notes.querySelector("textarea").value =
    '<h2 onclick="alert(1)">Title</h2><script>alert(2)</script><a href="javascript:x()">x</a>'
  notes.querySelector(".dp-editor-toggle").click()

  assert.equal(preview.innerHTML, "<h2>Title</h2><a>x</a>")
})

test("goes back to the text box at a click on the label of the field", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  const input = body.querySelector("textarea")
  const toggle = body.querySelector(".dp-editor-toggle")
  toggle.click()
  assert.ok(input.hidden)

  form(panel).querySelector(`label[for="${input.id}"]`).click()
  assert.ok(!input.hidden)
  assert.ok(body.querySelector(".dp-editor-preview").hidden)
  assert.equal(toggle.getAttribute("aria-pressed"), "false")
  assert.ok(document.activeElement === input)
})

test("shows the new text of the record in a preview that the user did not touch", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  const preview = body.querySelector(".dp-editor-preview")
  body.querySelector(".dp-editor-toggle").click()
  assert.equal(text(preview.querySelector("h1")), "Welcome")
  const shown = preview.firstChild

  // The same text: the preview stays as it is.
  panel.requestUpdate()
  await settle(panel)
  assert.ok(preview.firstChild === shown)

  mock.api.articles[0].body = "# Of another user"
  await panel.refresh()
  await settle(panel)
  assert.equal(body.querySelector("textarea").value, "# Of another user")
  assert.equal(text(preview.querySelector("h1")), "Of another user")
})

test("leaves the preview when the browser refuses the text", async () => {
  const panel = await mount("/api/articles", {
    ...config,
    fieldConfig: { body: { inputOptions: { required: true } } },
  })

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  const input = body.querySelector("textarea")
  const toggle = body.querySelector(".dp-editor-toggle")
  assert.ok(input.required)
  toggle.click()
  assert.ok(input.hidden)

  // The browser tells a control that it is not valid before it shows why.
  input.dispatchEvent(new Event("invalid", { cancelable: true }))
  assert.ok(!input.hidden)
  assert.equal(toggle.getAttribute("aria-pressed"), "false")
  // With the text box there, the event changes nothing.
  input.dispatchEvent(new Event("invalid", { cancelable: true }))
  assert.ok(!input.hidden)
})

test("shows the label of a choice of rich text", async () => {
  const panel = await mount("/api/articles", {
    ...config,
    fieldConfig: {
      notes: {
        options: [
          { value: "<h2>Risks</h2><p>The date is <strong>not</strong> fixed.</p>", label: "Risks" },
          { value: "", label: "None" },
        ],
      },
    },
  })

  assert.equal(cells(rows(panel)[1])[2], "Risks")
  await click(panel, rows(panel)[1], "Show")
  // The body is the one rich text of the view.
  assert.equal(shown(panel).querySelectorAll(".dp-rich").length, 1)
  assert.match(text(shown(panel)), /Notes Risks/)
})

test("opens the editor of a value of the table in a dialog", async () => {
  const panel = await mount("/api/articles", { ...config, inlineEdit: true })
  const cell = (row, name) => rows(panel)[row].querySelector(`td[data-inline="${name}"]`)

  cell(1, "body").click()
  await settle(panel)
  const input = dialog(panel).querySelector(".dp-editor[data-format=markdown] textarea")
  assert.ok(input.value.startsWith("## Steps"))
  assert.ok(document.activeElement === input)
  input.value = "Changed"
  input.dispatchEvent(new Event("input", { bubbles: true }))
  await submit(panel, dialog(panel).querySelector("form"))
  assert.equal(savedAs(), "PATCH /api/articles/2")
  assert.deepEqual(saved().body, { body: "Changed" })
  none(dialog(panel))

  // A text field has its input in the cell.
  cell(1, "title").click()
  await settle(panel)
  none(dialog(panel))
  assert.ok(rows(panel)[1].querySelector("form.dp-inline input"))
})

test("opens the editor in the cell when the field says so", async () => {
  const panel = await mount("/api/articles", {
    ...config,
    inlineEdit: true,
    fieldConfig: { body: { inlineModal: false } },
  })

  rows(panel)[1].querySelector('td[data-inline="body"]').click()
  await settle(panel)
  none(dialog(panel))
  assert.ok(rows(panel)[1].querySelector("form.dp-inline .dp-editor textarea"))
})

// An editor of another project, as far as the panel knows it.
function fake() {
  const editor = { contexts: [], destroyed: 0, focused: 0 }
  editor.mount = (context) => {
    editor.contexts.push(context)
    editor.connected = context.host.isConnected
    const box = document.createElement("div")
    box.id = context.id
    box.textContent = context.value
    context.host.append(box)

    return { destroy: () => editor.destroyed++, focus: () => editor.focused++ }
  }
  editor.last = () => editor.contexts.at(-1)

  return editor
}

test("puts the editor of the page in the form, and sends its text", async () => {
  const editor = fake()
  const panel = await mount("/api/articles", { ...config, editors: { html: editor.mount } })

  await click(panel, rows(panel)[1], "Edit")
  assert.equal(editor.contexts.length, 1)
  const context = editor.last()
  const store = form(panel).querySelector('textarea[name="notes"]')
  assert.ok(editor.connected, "the element of the editor is in the page")
  assert.ok(context.host.matches(".dp-editor-mounted > .dp-editor-host"))
  assert.equal(context.value, "<h2>Risks</h2><p>The date is <strong>not</strong> fixed.</p>")
  assert.equal(context.format, "html")
  assert.equal(context.label, "Notes")
  assert.equal(context.field.name, "notes")
  assert.equal(context.record.id, 2)
  assert.ok(context.panel === panel)
  assert.ok(form(panel).querySelector(`label[for="${context.id}"]`), "the label points at the id")
  assert.ok(store.hidden)
  assert.equal(store.id, "")
  // The other rich text field has the editor of the panel.
  assert.ok(editorOf(panel, "body").querySelector(".dp-editor-toggle"))

  let inputs = 0
  form(panel).addEventListener("input", () => inputs++)
  context.change("<p>New</p>")
  context.change("<p>New</p>")
  assert.equal(inputs, 1, "one change, told once")
  await submit(panel, form(panel))
  assert.equal(savedAs(), "PATCH /api/articles/2")
  assert.deepEqual(saved().body, { notes: "<p>New</p>" })
  assert.equal(editor.destroyed, 1, "the editor goes with the form")
  none(form(panel))

  // A change of an editor that is gone does nothing.
  context.change("<p>Late</p>")
  assert.equal(inputs, 1)
})

test("gives the editor the attributes of the input, and the error of the field", async () => {
  const editor = fake()
  const panel = await mount("/api/articles", {
    ...config,
    editors: { html: editor.mount },
    fieldConfig: { notes: { inputOptions: { "data-direct-upload-url": "/uploads" } } },
    createFields: ["title", "notes"],
  })

  await click(panel, panel.querySelector(":scope > .dp-header"), "New")
  const context = editor.last()
  assert.equal(context.record, null)
  assert.equal(context.value, "")
  assert.equal(context.attributes["data-direct-upload-url"], "/uploads")
  const box = context.host.querySelector("div")
  assert.equal(box.getAttribute("aria-invalid"), null)

  // The API refuses a record with no title.
  await submit(panel, panel.querySelector("form"))
  assert.equal(savedAs(), "POST /api/articles")
  assert.equal(editor.contexts.length, 1, "the same editor")
  assert.equal(box.getAttribute("aria-invalid"), null, "the error is of another field")
})

test("marks the editor of the page when the API refuses its text", async () => {
  const editor = fake()
  mock.api = createMockApi()
  let refuse = true
  mock.api.handle = ((handle) => (request) =>
    request.method === "PATCH" && refuse
      ? new Response(JSON.stringify({ errors: { notes: ["is too long"] } }), {
          status: 422,
          headers: { "Content-Type": "application/json" },
        })
      : handle(request))(mock.api.handle)
  const panel = await mount("/api/articles", { ...config, editors: { html: editor.mount } })

  await click(panel, rows(panel)[1], "Edit")
  const box = editor.last().host.querySelector("div")
  editor.last().change("<p>Long</p>")
  await submit(panel, form(panel))
  assert.equal(editor.contexts.length, 1, "the same editor")
  assert.equal(box.getAttribute("aria-invalid"), "true")
  assert.equal(text(document.getElementById(box.getAttribute("aria-describedby"))), "is too long")

  refuse = false
  await submit(panel, form(panel))
  assert.deepEqual(saved().body, { notes: "<p>Long</p>" })
  none(form(panel))
})

test("puts the focus in the editor of the page", async () => {
  const editor = fake()
  const panel = await mount("/api/articles", {
    ...config,
    inlineEdit: true,
    editors: { html: editor.mount },
  })

  rows(panel)[1].querySelector('td[data-inline="notes"]').click()
  await settle(panel)
  assert.ok(dialog(panel).querySelector(".dp-editor-host > div"))
  assert.equal(editor.focused, 1)
})

test("puts the focus in the editor of the page at a click on the label", async () => {
  const editor = fake()
  const panel = await mount("/api/articles", { ...config, editors: { html: editor.mount } })

  await click(panel, rows(panel)[1], "Edit")
  const label = form(panel).querySelector(`label[for="${editor.last().id}"]`)
  label.click()
  assert.equal(editor.focused, 1)

  // The label of a form that shows again has no second listener.
  panel.remove()
  await settle(panel)
  document.body.append(panel)
  await settle(panel)
  form(panel).querySelector(`label[for="${editor.last().id}"]`).click()
  assert.equal(editor.focused, 2)
})

test("puts the focus in the input of the cell, not in an editor of another form", async () => {
  const panel = await mount("/api/articles", { ...config, inlineEdit: true })
  // A panel in this panel can have a form of its own, with an editor.
  const other = document.createElement("form")
  other.className = "dp-inline"
  other.innerHTML = '<div class="dp-editor-host" data-for="other"></div>'
  let stolen = 0
  other.firstChild.focus = () => stolen++
  panel.append(other)

  rows(panel)[1].querySelector('td[data-inline="title"]').click()
  await settle(panel)
  assert.equal(stolen, 0)
  assert.ok(document.activeElement === rows(panel)[1].querySelector("form.dp-inline input"))
})

test("takes the name of an editor, and the editor of one field", async () => {
  const editor = fake()
  const other = fake()
  editors.mine = editor.mount
  try {
    const panel = await mount("/api/articles", {
      ...config,
      editors: { markdown: "mine", html: "mine" },
      fieldConfig: { notes: { editor: other.mount } },
    })

    await click(panel, rows(panel)[0], "Edit")
    assert.deepEqual(
      editor.contexts.map((context) => [context.field.name, context.format]),
      [["body", "markdown"]],
    )
    assert.deepEqual(
      other.contexts.map((context) => context.field.name),
      ["notes"],
    )
  } finally {
    delete editors.mine
  }
})

test("keeps the editor of the panel for a field that says so, and for a name it does not know", async (t) => {
  const warn = t.mock.method(console, "warn", () => {})
  const editor = fake()
  const panel = await mount("/api/articles", {
    ...config,
    editors: { html: editor.mount, markdown: "nothing" },
    fieldConfig: { notes: { editor: false } },
  })

  await click(panel, rows(panel)[0], "Edit")
  assert.equal(editor.contexts.length, 0)
  assert.ok(editorOf(panel, "notes").querySelector(".dp-editor-toggle"))
  assert.ok(editorOf(panel, "body").querySelector(".dp-editor-toggle"))
  assert.ok(
    warn.mock.calls.some(
      (call) => call.arguments[0] === 'data-panels: "nothing" is no editor of `editors`',
    ),
  )
})

test("has an editor for a text that is no rich text", async () => {
  const editor = fake()
  const panel = await mount("/api/articles", {
    ...config,
    editors: { text: editor.mount, boolean: editor.mount },
    fieldConfig: { title: { type: "text" } },
  })

  await click(panel, rows(panel)[0], "Edit")
  assert.deepEqual(
    editor.contexts.map((context) => [context.field.name, context.format, context.value]),
    [["title", "text", "Welcome"]],
  )
  assert.equal(form(panel).querySelector('[name="published"]').type, "checkbox")
})

test("gives an editor the text of a field of JSON, and sends the value", async () => {
  const editor = fake()
  mock.api = createMockApi()
  mock.api.articles[0].meta = { a: 1 }
  const panel = await mount("/api/articles", {
    ...config,
    schema: false,
    editors: { json: editor.mount },
    fieldConfig: { title: {}, meta: { type: "json" } },
  })

  await click(panel, rows(panel)[0], "Edit")
  assert.equal(editor.last().format, "text")
  assert.equal(editor.last().value, '{\n  "a": 1\n}')
  editor.last().change('{"a": [2]}')
  await submit(panel, form(panel))
  assert.deepEqual(saved().body, { meta: { a: [2] } })

  // A text that is no JSON does not leave the form.
  await click(panel, rows(panel)[0], "Edit")
  const calls = mock.calls.length
  editor.last().change("{oops")
  await submit(panel, form(panel))
  assert.equal(mock.calls.length, calls)
  assert.ok(form(panel).querySelector(".dp-invalid-text"))
})

test("shows a plain text box when the editor of the page fails", async (t) => {
  const error = t.mock.method(console, "error", () => {})
  let late
  const panel = await mount("/api/articles", {
    ...config,
    editors: {
      html: ({ change }) => {
        late = change
        throw new Error("no editor")
      },
    },
  })

  await click(panel, rows(panel)[1], "Edit")
  const store = form(panel).querySelector('textarea[name="notes"]')
  assert.equal(error.mock.calls.length, 1)
  assert.ok(!store.hidden)
  assert.ok(store.closest(".dp-editor").querySelector(".dp-editor-host").hidden)
  assert.ok(
    form(panel).querySelector(`label[for="${store.id}"]`),
    "the label points at the text box",
  )

  store.value = "<p>Typed</p>"
  // The editor that failed kept the function that tells of a change. The text box is not its.
  late("<p>Late</p>")
  assert.equal(store.value, "<p>Typed</p>")
  await submit(panel, form(panel))
  assert.deepEqual(saved().body, { notes: "<p>Typed</p>" })
})

test("gives the plain text box the attributes of the input, and the error of the field", async (t) => {
  t.mock.method(console, "error", () => {})
  mock.api = createMockApi()
  let refuse = true
  mock.api.handle = ((handle) => (request) =>
    request.method === "PATCH" && refuse
      ? new Response(JSON.stringify({ errors: { notes: ["is too long"] } }), {
          status: 422,
          headers: { "Content-Type": "application/json" },
        })
      : handle(request))(mock.api.handle)
  const panel = await mount("/api/articles", {
    ...config,
    editors: { html: "trix" },
    fieldConfig: { notes: { inputOptions: { placeholder: "Write", maxlength: 500 } } },
  })

  await click(panel, rows(panel)[1], "Edit")
  const store = form(panel).querySelector('textarea[name="notes"]')
  assert.ok(!store.hidden)
  assert.equal(store.placeholder, "Write")
  assert.equal(store.getAttribute("maxlength"), "500")
  assert.equal(store.getAttribute("aria-invalid"), null)

  store.value = "<p>Long</p>"
  await submit(panel, form(panel))
  assert.equal(store.getAttribute("aria-invalid"), "true")
  assert.equal(text(document.getElementById(store.getAttribute("aria-describedby"))), "is too long")
  refuse = false
  await submit(panel, form(panel))
  assert.deepEqual(saved().body, { notes: "<p>Long</p>" })
})

test("does not take a change of an editor that is gone for the text of the new one", async () => {
  const editor = fake()
  mock.api = createMockApi()
  const panel = await mount("/api/articles", { ...config, editors: { html: editor.mount } })

  await click(panel, rows(panel)[1], "Edit")
  const [first] = editor.contexts
  mock.api.articles[1].notes = "<p>Of another user</p>"
  await panel.refresh()
  await settle(panel)
  const store = form(panel).querySelector('textarea[name="notes"]')
  assert.equal(editor.contexts.length, 2)

  // The first editor is late with a change.
  first.change("<p>Late</p>")
  assert.equal(store.value, "<p>Of another user</p>")
  editor.last().change("<p>Mine</p>")
  first.change("<p>Late</p>")
  await submit(panel, form(panel))
  assert.deepEqual(saved().body, { notes: "<p>Mine</p>" })
})

test("does not read the inputs of the editor of the page as inputs of the form", async () => {
  const panel = await mount("/api/articles", {
    ...config,
    editors: {
      html: ({ host, change }) => {
        host.innerHTML = '<input name="notes" value="of the editor"><input name="title" value="x">'
        change("<p>Of the panel</p>")
      },
    },
  })

  await click(panel, rows(panel)[1], "Edit")
  await submit(panel, form(panel))
  assert.deepEqual(saved().body, { notes: "<p>Of the panel</p>" })
})

test("starts the editor again for a new text, but keeps what the user typed", async () => {
  const editor = fake()
  const panel = await mount("/api/articles", { ...config, editors: { html: editor.mount } })

  await click(panel, rows(panel)[1], "Edit")
  mock.api.articles[1].notes = "<p>Of another user</p>"
  await panel.refresh()
  await settle(panel)
  assert.equal(editor.contexts.length, 2)
  assert.equal(editor.destroyed, 1)
  assert.equal(editor.last().value, "<p>Of another user</p>")

  editor.last().change("<p>Mine</p>")
  mock.api.articles[1].notes = "<p>Of a third user</p>"
  await panel.refresh()
  await settle(panel)
  assert.equal(editor.contexts.length, 2, "the editor stays")
  await submit(panel, form(panel))
  assert.deepEqual(saved().body, { notes: "<p>Mine</p>" })
})

test("stops the editor of the page when the panel leaves the page, and starts it on return", async () => {
  const editor = fake()
  const panel = await mount("/api/articles", { ...config, editors: { html: editor.mount } })

  await click(panel, rows(panel)[1], "Edit")
  editor.last().change("<p>Mine</p>")
  panel.remove()
  await settle(panel)
  assert.equal(editor.destroyed, 1)

  document.body.append(panel)
  await settle(panel)
  assert.equal(editor.contexts.length, 2)
  assert.equal(editor.last().value, "<p>Mine</p>", "with the text of the user")
  await submit(panel, form(panel))
  assert.deepEqual(saved().body, { notes: "<p>Mine</p>" })
})

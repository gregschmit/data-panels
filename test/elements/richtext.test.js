// Rich text: the Markdown or the HTML of a field in the table and in the detail view, the
// editor of the panel, and the editors of other projects.

import assert from "node:assert/strict"
import { test } from "node:test"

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
const { MARKS, continueList, prefixLines, wrapSelection } =
  await import("../../src/elements/editor.js")
const { richText } = await import("../../src/elements/rich.js")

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
// Select a part of the text of a text box, by the text itself.
function select(input, part) {
  const start = input.value.indexOf(part)
  input.setSelectionRange(start, start + part.length)
}
const apply = (value, part, edit) => {
  const start = part === null ? value.length : value.indexOf(part)
  const end = part === null ? start : start + part.length
  const { from, to, text: put, start: a, end: b } = edit({ value, start, end })
  const next = value.slice(0, from) + put + value.slice(to)

  return [next, next.slice(a, b)]
}
const config = { src: "/api/articles", listFields: ["title", "body", "notes"] }
// The editor with a preview only: the user changes the text as the API stores it.
const textOnly = { ...config, fieldConfig: { body: { visual: false } } }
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
  assert.doesNotMatch(panel.innerHTML, /javascript:/)
})

test("keeps the content of a detail view when the panel shows again", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Show")
  const heading = shown(panel).querySelector(".dp-rich h1")
  panel.requestUpdate()
  await settle(panel)

  assert.ok(shown(panel).querySelector(".dp-rich h1") === heading, "the same node")
})

test("puts marks around the selection, and takes them away", () => {
  const bold = (state) => wrapSelection(state, "**", "**")

  assert.deepEqual(apply("a word here", "word", bold), ["a **word** here", "word"])
  assert.deepEqual(apply("a **word** here", "word", bold), ["a word here", "word"])
  assert.deepEqual(apply("a **word** here", "**word**", bold), ["a word here", "word"])
  assert.deepEqual(apply("text", null, bold), ["text****", ""])
  assert.deepEqual(apply("a word", "word", MARKS.markdown.italic), ["a _word_", "word"])
  assert.deepEqual(apply("a word", "word", MARKS.markdown.code), ["a `word`", "word"])
  assert.deepEqual(apply("one\ntwo", "one\ntwo", MARKS.markdown.code), [
    "```\none\ntwo\n```",
    "one\ntwo",
  ])
  assert.deepEqual(apply("a word", "word", MARKS.html.bold), ["a <strong>word</strong>", "word"])
  assert.deepEqual(apply("a <em>word</em>", "word", MARKS.html.italic), ["a word", "word"])
  assert.deepEqual(apply("Title", "Title", MARKS.html.heading), ["<h2>Title</h2>", "Title"])
  assert.deepEqual(apply("a\nb", "a\nb", MARKS.html.code), ["<pre><code>a\nb</code></pre>", "a\nb"])
})

test("puts a mark before each line of the selection, and takes it away", () => {
  const { bullets, numbers, quote, heading } = MARKS.markdown

  assert.deepEqual(apply("one\ntwo\nthree", "two", bullets), ["one\n- two\nthree", "- two"])
  assert.deepEqual(apply("one\ntwo", "ne\ntw", bullets), ["- one\n- two", "- one\n- two"])
  assert.deepEqual(apply("- one\n- two", "one\n- two", bullets), ["one\ntwo", "one\ntwo"])
  assert.deepEqual(apply("one\n\ntwo", "one\n\ntwo", numbers), [
    "1. one\n\n2. two",
    "1. one\n\n2. two",
  ])
  assert.deepEqual(apply("1. one\n2. two", "1. one\n2. two", numbers), ["one\ntwo", "one\ntwo"])
  assert.deepEqual(apply("one", null, quote), ["> one", "> one"])
  assert.deepEqual(apply("> one", "one", quote), ["one", "one"])
  assert.deepEqual(apply("Title", null, heading), ["## Title", "## Title"])
  assert.deepEqual(apply("### Title", "Title", heading), ["Title", "Title"])
  // A line with no text takes the mark when it is alone.
  assert.deepEqual(apply("", null, bullets), ["- ", "- "])
  // A selection that ends at the start of a line does not take that line.
  assert.deepEqual(apply("one\ntwo", "one\n", bullets), ["- one\ntwo", "- one"])
  assert.deepEqual(
    apply("a\nb", "a\nb", (state) => prefixLines(state, /^x /, (i) => `${i}: `)),
    ["0: a\n1: b", "0: a\n1: b"],
  )
  assert.deepEqual(apply("one\ntwo", "one\ntwo", MARKS.html.bullets), [
    "<ul>\n  <li>one</li>\n  <li>two</li>\n</ul>",
    "<ul>\n  <li>one</li>\n  <li>two</li>\n</ul>",
  ])
  assert.deepEqual(apply("one", "one", MARKS.html.numbers), [
    "<ol>\n  <li>one</li>\n</ol>",
    "<ol>\n  <li>one</li>\n</ol>",
  ])
})

test("takes a list away with its button, and changes its kind with the other button", () => {
  const twice = (text, first, second) => {
    const [made, selected] = apply(text, text, first)

    return apply(made, selected, second)[0]
  }
  const { html, markdown } = MARKS

  assert.equal(twice("one\ntwo", html.bullets, html.bullets), "one\ntwo")
  assert.equal(twice("one\ntwo", html.numbers, html.numbers), "one\ntwo")
  assert.equal(
    twice("one\ntwo", html.bullets, html.numbers),
    "<ol>\n  <li>one</li>\n  <li>two</li>\n</ol>",
  )
  assert.equal(twice("one", html.numbers, html.bullets), "<ul>\n  <li>one</li>\n</ul>")
  // Lines that are no items of one list get a list around them.
  assert.equal(
    apply("<ul>\nfree\n</ul>", "<ul>\nfree\n</ul>", html.bullets)[0],
    "<ul>\n  <li><ul></li>\n  <li>free</li>\n  <li></ul></li>\n</ul>",
  )

  assert.equal(twice("one\ntwo", markdown.bullets, markdown.numbers), "1. one\n2. two")
  assert.equal(twice("one\n\ntwo", markdown.numbers, markdown.bullets), "- one\n\n- two")
  assert.equal(twice("one\ntwo", markdown.bullets, markdown.bullets), "one\ntwo")
  // A line with no mark among the items is an item with a list in it.
  assert.equal(apply("- one\ntwo", "- one\ntwo", markdown.numbers)[0], "1. - one\n2. two")
})

test("writes a link around the selection, with the address to type selected", () => {
  assert.deepEqual(apply("see this", "this", MARKS.markdown.link), [
    "see [this](https://)",
    "https://",
  ])
  assert.deepEqual(apply("see ", null, MARKS.markdown.link), ["see [](https://)", "https://"])
  assert.deepEqual(apply("https://x.test", "https://x.test", MARKS.markdown.link), [
    "[](https://x.test)",
    "",
  ])
  assert.deepEqual(apply("see this", "this", MARKS.html.link), [
    'see <a href="https://">this</a>',
    "https://",
  ])
  assert.deepEqual(apply('https://x.test/?a="b"&c', 'https://x.test/?a="b"&c', MARKS.html.link), [
    '<a href="https://x.test/?a=&quot;b&quot;&amp;c">https://x.test/?a="b"&c</a>',
    'https://x.test/?a="b"&c',
  ])
})

test("starts the next item of a list at the Enter key", () => {
  const enter = (value) => apply(value, null, continueList)[0]

  assert.equal(enter("- one"), "- one\n- ")
  assert.equal(enter("text\n  * one"), "text\n  * one\n  * ")
  assert.equal(enter("1. one"), "1. one\n2. ")
  assert.equal(enter("9) one"), "9) one\n10) ")
  assert.equal(enter("- [x] done"), "- [x] done\n- [ ] ")
  // An item with no text ends the list.
  assert.equal(enter("- one\n- "), "- one\n")
  assert.equal(enter("1. "), "")
  assert.equal(continueList({ value: "text", start: 4, end: 4 }), null)
  assert.equal(continueList({ value: "- one", start: 2, end: 5 }), null, "a selection")
  // The text after the cursor goes to the new item.
  assert.deepEqual(continueList({ value: "- one two", start: 5, end: 5 }), {
    from: 5,
    to: 5,
    text: "\n- ",
    start: 8,
    end: 8,
  })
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

  const bar = body.querySelector("[role=toolbar]")
  const input = body.querySelector("textarea")
  assert.equal(bar.getAttribute("aria-label"), "Formatting")
  // The bar is for the text box, and for the view that takes its place in the visual mode.
  assert.equal(bar.getAttribute("aria-controls"), `${input.id} ${input.id}-visual`)
  assert.ok(body.querySelector(".dp-editor-preview").id === `${input.id}-visual`)
  assert.ok(form(panel).querySelector(`label[for="${input.id}"]`), "the label of the field")
  assert.deepEqual(
    [...bar.querySelectorAll("button")].map((button) => [text(button), button.tabIndex]),
    [
      ["Bold", 0],
      ["Italic", -1],
      ["Heading", -1],
      ["Link", -1],
      ["Bulleted list", -1],
      ["Numbered list", -1],
      ["Quote", -1],
      ["Code", -1],
      ["Visual", -1],
    ],
  )
  none(body.querySelector("[data-action=preview]"))
})

test("changes the text with the buttons of the editor, and saves it", async () => {
  const panel = await mount("/api/articles", config)
  let inputs = 0

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  const input = body.querySelector("textarea")
  form(panel).addEventListener("input", () => inputs++)
  input.value = "Some words here"
  select(input, "words")
  body.querySelector("[data-action=mark-bold]").click()
  assert.equal(input.value, "Some **words** here")
  assert.equal(input.value.slice(input.selectionStart, input.selectionEnd), "words")
  assert.equal(inputs, 1, "the form knows of the change")
  assert.ok(document.activeElement === input)

  select(input, "Some **words** here")
  body.querySelector("[data-action=mark-quote]").click()
  assert.equal(input.value, "> Some **words** here")

  const notes = editorOf(panel, "notes").querySelector("textarea")
  notes.value = "New"
  select(notes, "New")
  editorOf(panel, "notes").querySelector("[data-action=mark-italic]").click()
  assert.equal(notes.value, "<em>New</em>")

  await submit(panel, form(panel))
  assert.equal(savedAs(), "PATCH /api/articles/1")
  assert.deepEqual(saved().body, { body: "> Some **words** here", notes: "<em>New</em>" })
  assert.equal(cells(rows(panel)[0])[1], "Some words here")
})

test("takes the keys of bold, italic and link, and the Enter key in a list", async () => {
  const panel = await mount("/api/articles", config)
  const key = (input, init) => {
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })
    input.dispatchEvent(event)

    return event.defaultPrevented
  }

  await click(panel, rows(panel)[0], "Edit")
  const input = editorOf(panel, "body").querySelector("textarea")
  input.value = "word"
  select(input, "word")
  assert.ok(key(input, { key: "b", ctrlKey: true }))
  assert.equal(input.value, "**word**")
  assert.ok(key(input, { key: "I", metaKey: true }))
  assert.equal(input.value, "**_word_**")
  assert.ok(key(input, { key: "k", ctrlKey: true }))
  assert.equal(input.value, "**_[word](https://)_**")
  // Another key with Ctrl, and a key of the editor with Alt, are of the browser.
  assert.ok(!key(input, { key: "s", ctrlKey: true }))
  assert.ok(!key(input, { key: "b", ctrlKey: true, altKey: true }))
  assert.ok(!key(input, { key: "b" }))

  input.value = "- one"
  input.setSelectionRange(5, 5)
  assert.ok(key(input, { key: "Enter" }))
  assert.equal(input.value, "- one\n- ")
  assert.ok(!key(input, { key: "Enter", shiftKey: true }))
  input.value = "plain"
  input.setSelectionRange(5, 5)
  assert.ok(!key(input, { key: "Enter" }))

  // HTML has no list that the Enter key goes on with.
  const notes = editorOf(panel, "notes").querySelector("textarea")
  notes.value = "- one"
  notes.setSelectionRange(5, 5)
  assert.ok(!key(notes, { key: "Enter" }))
})

test("goes from button to button of the bar with the arrow keys", async () => {
  const panel = await mount("/api/articles", config)
  const key = (target, name) =>
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
    )

  await click(panel, rows(panel)[0], "Edit")
  const buttons = [...editorOf(panel, "body").querySelectorAll("[role=toolbar] button")]
  buttons[0].focus()
  key(buttons[0], "ArrowRight")
  assert.ok(document.activeElement === buttons[1])
  assert.deepEqual(buttons.map((button) => button.tabIndex).slice(0, 3), [-1, 0, -1])
  key(buttons[1], "End")
  assert.ok(document.activeElement === buttons.at(-1))
  key(buttons.at(-1), "ArrowRight")
  assert.ok(document.activeElement === buttons[0], "around to the start")
  key(buttons[0], "ArrowLeft")
  assert.ok(document.activeElement === buttons.at(-1))
  key(buttons.at(-1), "Home")
  assert.ok(document.activeElement === buttons[0])
})

test("shows a preview of the text, and goes back to the text", async () => {
  const panel = await mount("/api/articles", textOnly)

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  const input = body.querySelector("textarea")
  const preview = body.querySelector(".dp-editor-preview")
  const toggle = body.querySelector("[data-action=preview]")
  input.value = "# Title\n\n<script>alert(1)</script> [x](javascript:alert(2))"
  assert.ok(preview.hidden)
  assert.equal(text(toggle), "Preview")
  none(body.querySelector(".dp-editor-link"), "no row for a link: the preview does not change")
  none(preview.getAttribute("role"))

  toggle.click()
  assert.equal(toggle.getAttribute("aria-pressed"), "true")
  assert.equal(body.dataset.mode, "preview")
  assert.notEqual(preview.contentEditable, "true")
  assert.ok(input.hidden)
  assert.ok(!preview.hidden)
  assert.equal(text(preview.querySelector("h1")), "Title")
  none(preview.querySelector("script"))
  none(preview.querySelector("a"))
  assert.equal(body.querySelectorAll("button:disabled").length, 8)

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
  assert.equal(body.querySelectorAll("button:disabled").length, 0)

  // The form sends the text also from the preview.
  toggle.click()
  await submit(panel, form(panel))
  assert.deepEqual(saved().body, { body: input.value })
})

test("keeps one button of the bar for the Tab key, also in the preview", async () => {
  const panel = await mount("/api/articles", textOnly)
  const stops = (editor) =>
    [...editor.querySelectorAll("[role=toolbar] button")]
      .filter((button) => button.tabIndex === 0 && !button.disabled)
      .map(text)

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  const toggle = body.querySelector("[data-action=preview]")
  assert.deepEqual(stops(body), ["Bold"])
  body.querySelector("[data-action=mark-quote]").click()
  assert.deepEqual(stops(body), ["Quote"])
  toggle.click()
  assert.deepEqual(stops(body), ["Preview"])
  toggle.click()
  assert.deepEqual(stops(body), ["Preview"])
})

test("shows the new text of the record in a preview that the user did not touch", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/articles", textOnly)

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  const preview = body.querySelector(".dp-editor-preview")
  body.querySelector("[data-action=preview]").click()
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
    fieldConfig: { body: { visual: false, inputOptions: { required: true } } },
  })

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  const input = body.querySelector("textarea")
  const toggle = body.querySelector("[data-action=preview]")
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
  assert.ok(editorOf(panel, "body").querySelector("[role=toolbar]"))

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
  assert.ok(editorOf(panel, "notes").querySelector("[role=toolbar]"))
  assert.ok(editorOf(panel, "body").querySelector("[role=toolbar]"))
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

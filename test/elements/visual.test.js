// The visual mode of the editor of the panel: the text of what the user made there, and the
// editor itself. A browser does the changes of the text, so these tests put the result of a
// change in the page, and check what the panel reads.

import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

import {
  click,
  createMockApi,
  mock,
  mount,
  place,
  rows,
  settle,
  submit,
  text,
} from "../support/panel.js"

const { markdownBlocks, markdownToHtml } = await import("../../src/core/markdown.js")
const { cleanHtml } = await import("../../src/elements/rich.js")
const {
  CURSOR_HOLD,
  holdsCursor,
  htmlToMarkdown,
  keepsText,
  modelOf,
  pastedHtml,
  visualContent,
  visualHtml,
  visualText,
  writeBlocks,
} = await import("../../src/elements/visual.js")

const box = (html) => {
  const node = document.createElement("div")
  node.innerHTML = html

  return node
}
// What the visual mode shows for a text, in an element.
const view = (format, value) => {
  const node = document.createElement("div")
  node.append(visualContent(format, value))

  return node
}
const read = (markdown) => modelOf(cleanHtml(markdownToHtml(markdown)))
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
// The words of a model, with no marks.
const words = (value) =>
  JSON.stringify(value, (key, part) => (key === "t" || key === "type" ? undefined : part))

test("writes the Markdown of what the page shows", () => {
  const cases = [
    [
      '<h2>Title</h2><p>A <b>bold</b> and <i>slanted</i> <del>gone</del> <code>x</code> <a href="https://e.com">link</a></p>',
      "## Title\n\nA **bold** and _slanted_ ~~gone~~ `x` [link](https://e.com)",
    ],
    ["<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul>", "- a\n- b\n  - c"],
    ['<ol start="3"><li>a</li><li>b</li></ol>', "3. a\n4. b"],
    [
      '<ul><li><input type="checkbox" checked> done</li><li><input type="checkbox"> open</li></ul>',
      "- [x] done\n- [ ] open",
    ],
    ["<blockquote><p>a</p><p>b</p></blockquote>", "> a\n>\n> b"],
    ['<pre><code class="language-js">a\nb\n</code></pre>', "```js\na\nb\n```"],
    // A browser writes the end of a line of code as a break. The fence is longer than the
    // marks in the code.
    ["<pre>one ``` two<br>three</pre>", "````\none ``` two\nthree\n````"],
    ["<p>a</p><hr><p>b</p>", "a\n\n***\n\nb"],
    [
      '<table><thead><tr><th>A</th><th align="right">B</th></tr></thead><tbody><tr><td>1</td><td>x | y</td></tr></tbody></table>',
      "| A | B |\n| --- | --: |\n| 1 | x \\| y |",
    ],
    ["<p>a<br>b</p>", "a\\\nb"],
    [
      '<p><img src="https://e.com/a.png" alt="An image" title="T"> <a href="https://e.com/a b" title="Say &quot;hi&quot;">t</a></p>',
      '![An image](https://e.com/a.png "T") [t](<https://e.com/a b> "Say \\"hi\\"")',
    ],
    // A space at the end of a mark is after the mark.
    ["<p><b>a </b>b<i> c</i></p>", "**a** b _c_"],
    ["<p>x<b>y</b>z</p>", "x**y**z"],
    ["<ul><li><p>a</p><p>b</p></li><li><p>c</p></li></ul>", "- a\n\n  b\n\n- c"],
    // Two lists are two lists when they read back.
    ["<ul><li>a</li></ul><ul><li>b</li></ul>", "- a\n\n+ b"],
    // Text with no paragraph around it, as a browser leaves it.
    ["<p>one</p>two<div>three</div>", "one\n\ntwo\n\nthree"],
  ]
  for (const [html, markdown] of cases) {
    assert.equal(htmlToMarkdown(box(html)), markdown, html)
    // The Markdown shows what the page showed.
    assert.ok(same(read(markdown), modelOf(box(html))), html)
  }
})

test("puts a backslash only before text that the panel would read as a mark", () => {
  const cases = [
    ["<p>*not* a _mark_</p>", "\\*not\\* a \\_mark\\_"],
    ["<p>1. no</p>", "1\\. no"],
    ["<p># no</p>", "\\# no"],
    ["<p>- no</p>", "\\- no"],
    ["<p>&gt; no</p>", "\\> no"],
    ["<p>a `c` b</p>", "a \\`c\\` b"],
    ["<p>see [x](y)</p>", "see \\[x\\](y)"],
    ["<p>https://e.com</p>", "https\\://e.com"],
    ["<p>&amp;amp; is an entity</p>", "\\&amp; is an entity"],
    // Text that is no mark for the panel stays as it is.
    ["<p>snake_case_name and 5 * 3 and a [note]</p>", "snake_case_name and 5 * 3 and a [note]"],
    ["<p>a &lt;b&gt; tag, and R&amp;D</p>", "a <b> tag, and R&D"],
    ["<p>1.5 and #1 and -1</p>", "1.5 and #1 and -1"],
  ]
  for (const [html, markdown] of cases) {
    assert.equal(htmlToMarkdown(box(html)), markdown, html)
    assert.ok(same(read(markdown), modelOf(box(html))), html)
  }
})

test("reads back each Markdown text that it writes", () => {
  const samples = [
    "# Title\n\nA paragraph with **bold**, _slanted_, ~~struck~~ and `code`.",
    "- one\n- two\n  - deep\n    1. deeper\n- three",
    "1. one\n2. two\n\n   more of two\n3. three",
    "> A quote\n>\n> - with a list\n> - of two",
    "```js\nconst a = `tick`\n```\n\n~~~\nplain\n~~~",
    "| A | B |\n| :-- | :-: |\n| 1 | **2** |\n| 3 | `4` |",
    "- [ ] open\n- [x] done",
    "Line one  \nline two\\\nline three",
    '[link](https://e.com/a_b "A title") and <https://e.com> and https://e.com/x',
    "![image](https://e.com/i.png) then ***both***",
    "Setext\n======\n\nUnder\n-----\n\n***\n\n___",
    "a \\* b \\_ c \\` d \\[ e \\] f \\< g",
    "**bold _and slanted_ text** with _**both**_",
    "Restaurer\u00a0: un texte, « ici ».",
  ]
  for (const sample of samples) {
    const model = read(sample)
    const written = htmlToMarkdown(cleanHtml(markdownToHtml(sample)))
    assert.ok(same(read(written), model), sample)
    // The text that the panel writes is the text that it writes again.
    assert.equal(htmlToMarkdown(cleanHtml(markdownToHtml(written))), written, sample)
    assert.ok(keepsText("markdown", sample), sample)
  }
})

test("never writes other words than the page shows", () => {
  // Pieces that Markdown reads as marks, in an order that no user writes.
  let seed = 12345
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  const pick = (list) => list[Math.floor(random() * list.length)]
  const pieces = (
    "* _ ~ ` [ ] ( ) < > # - + = . ! & | : \\ / 1 2 a b word http://x.y/z https://e.com " +
    "&amp; &#35; 1. 2) ~~ ** __ ``` --- === x_y_z ![ ]( é 日本"
  )
    .split(" ")
    .concat([" ", " ", " ", "- ", "# ", "> ", "| a | b |", "\u00a0"])
  const levels = { "-1": 0, 0: 0, 1: 0, 2: 0 }

  for (let n = 0; n < 1500; n++) {
    const value = Array.from({ length: 1 + Math.floor(random() * 12) }, () => pick(pieces)).join("")
    const root = document.createElement("div")
    const paragraph = document.createElement("p")
    if (n % 4 === 0) {
      paragraph.textContent = value
      root.append(paragraph)
    } else if (n % 4 === 1) {
      const strong = document.createElement("strong")
      strong.textContent = value
      paragraph.append("see ", strong, " end")
      root.append(paragraph)
    } else if (n % 4 === 2) {
      const list = document.createElement("ul")
      const item = document.createElement("li")
      item.append(value, document.createElement("br"), pick(pieces) + value)
      list.append(item)
      root.append(list)
    } else {
      const link = document.createElement("a")
      link.setAttribute("href", `https://e.com/${encodeURIComponent(value).slice(0, 12)}`)
      link.textContent = value
      const em = document.createElement("em")
      em.textContent = `${pick(pieces)}x`
      paragraph.append(value, document.createElement("br"), link, em)
      root.append(paragraph)
    }

    const model = modelOf(root)
    const level = [-1, 0, 1, 2].find((one) => same(model, read(writeBlocks(model, one))))
    assert.notEqual(level, undefined, `a level for ${JSON.stringify(value)}`)
    levels[level]++
    const written = htmlToMarkdown(root)
    assert.equal(words(read(written)), words(model), JSON.stringify(value))
    assert.ok(same(read(written), model), JSON.stringify(value))
  }
  // Most texts need no backslash, and each has its marks.
  assert.ok(levels[-1] > 300, JSON.stringify(levels))
  assert.equal(levels[1] + levels[2], 0, JSON.stringify(levels))
})

test("gives the parts of a Markdown text as the text has them", () => {
  const value = "# One\ntext\n\n\n* a\n* b\n\n~~~\ncode\n\nmore\n~~~\n"
  assert.deepEqual(markdownBlocks(value), {
    lead: "",
    blocks: [
      { text: "# One", gap: "\n" },
      { text: "text", gap: "\n\n\n" },
      { text: "* a\n* b", gap: "\n\n" },
      { text: "~~~\ncode\n\nmore\n~~~", gap: "\n" },
    ],
  })
  assert.deepEqual(markdownBlocks(""), { lead: "", blocks: [] })
  assert.deepEqual(markdownBlocks(null), { lead: "", blocks: [] })
  assert.deepEqual(markdownBlocks(" \n\n"), { lead: " \n\n", blocks: [] })

  // The parts and what is between them are the text, to each character: the tab of a line
  // of code, the end of a line as another system writes it, and the lines with no text at
  // the two ends.
  for (const text of [
    value,
    "\n\n  \none\n\ntwo",
    "~~~\n\tx\n~~~\n\n\tend\n",
    "x\r\ny\r\n\r\nend\r\n",
    "a\rb\r\rc",
    "a\0b\n\n- c\n\n\n",
    "no end",
  ]) {
    const { lead, blocks } = markdownBlocks(text)
    assert.equal(lead + blocks.map((part) => part.text + part.gap).join(""), text)
  }
  assert.deepEqual(markdownBlocks("\n\ta\r\n\r\nb"), {
    lead: "\n",
    blocks: [
      { text: "\ta", gap: "\r\n\r\n" },
      { text: "b", gap: "" },
    ],
  })
})

test("keeps the Markdown of the blocks that the user did not change", () => {
  const value =
    "* a\n* b\n\n\n__bold__ text\n\nSetext\n===\n\n<b>raw</b> and [ref][1]\n\n[1]: https://e.com\n\n~~~\ncode\n~~~\n"
  let shown = view("markdown", value)
  // With no change, the text is the text, to the last character.
  assert.equal(visualText("markdown", shown, value), value)

  // A change of one paragraph: the other blocks are as they were, with their own marks and
  // the lines between them.
  shown.querySelector("p").append(" more")
  assert.equal(
    visualText("markdown", shown, value),
    "* a\n* b\n\n**bold** text more\n\nSetext\n===\n\n<b>raw</b> and [ref][1]\n\n[1]: https://e.com\n\n~~~\ncode\n~~~\n",
  )

  // What the panel does not read as Markdown stays as it is in a block that changes: a
  // page that reads more of Markdown reads it as before.
  shown = view("markdown", value)
  shown.querySelectorAll("p")[1].append(" here")
  assert.ok(visualText("markdown", shown, value).includes("\n\n<b>raw</b> and [ref][1] here\n\n"))

  // A new block at the end, and a block that went away.
  shown = view("markdown", value)
  shown.querySelector("ul").remove()
  const added = document.createElement("p")
  added.textContent = "*new*"
  shown.append(added)
  assert.equal(
    visualText("markdown", shown, value),
    "__bold__ text\n\nSetext\n===\n\n<b>raw</b> and [ref][1]\n\n[1]: https://e.com\n\n~~~\ncode\n~~~\n\n\\*new\\*\n",
  )

  // A new block in the middle.
  shown = view("markdown", value)
  shown.querySelector("h1").before(added)
  assert.equal(
    visualText("markdown", shown, value),
    "* a\n* b\n\n\n__bold__ text\n\n\\*new\\*\n\nSetext\n===\n\n<b>raw</b> and [ref][1]\n\n[1]: https://e.com\n\n~~~\ncode\n~~~\n",
  )
})

test("writes all the blocks anew when a kept block would change the next", () => {
  const value = "- a\n- b\n\ntext"
  const shown = view("markdown", value)
  // A second list after the first: with the same mark the two would be one list.
  const list = shown.querySelector("ul").cloneNode(true)
  shown.querySelector("ul").after(list)
  const written = visualText("markdown", shown, value)
  assert.equal(written, "- a\n- b\n\n+ a\n+ b\n\ntext")
  assert.ok(same(read(written), modelOf(shown)))
})

test("keeps each character of a block that the user did not change", () => {
  const edit = (value, to = "edited") => {
    const shown = view("markdown", value)
    ;[...shown.querySelectorAll("p, li")].at(-1).textContent = to

    return visualText("markdown", shown, value)
  }

  // An empty line in a block of code, and the marks of the block.
  assert.equal(edit("~~~js\na\n\n~~~\n\nend"), "~~~js\na\n\n~~~\n\nedited")
  assert.equal(edit("```\n\n\n```\n\nend"), "```\n\n\n```\n\nedited")
  // The tab of a line of code.
  assert.equal(edit("~~~\n\tx\n~~~\n\nend"), "~~~\n\tx\n~~~\n\nedited")
  // The ends of the lines of another system.
  assert.equal(edit("x\r\ny\r\n\r\nend"), "x\r\ny\n\nedited")
  // The lines with no text before the first block and after the last.
  assert.equal(edit("\n\none\n\nend\n\n"), "\n\none\n\nedited\n\n")
  assert.equal(edit("end\n"), "edited\n")
  // The box of a task before a heading.
  assert.equal(edit("- [x] # heading\n- item", "new"), "- [x] # heading\n- new")
  // A character that the editor itself uses to hold the cursor.
  assert.equal(edit(`a${CURSOR_HOLD}b\n\nend`), `a${CURSOR_HOLD}b\n\nedited`)
  assert.ok(!holdsCursor(`a${CURSOR_HOLD}b`))
  assert.ok(holdsCursor("ab"))
})

test("writes anew only the blocks beside a new block that would read as another", () => {
  // A new list after a list with the same mark would be one list with it.
  const value = "__keep__\n\n- one\n\n+ two\n\n__end__"
  const shown = view("markdown", value)
  shown.querySelectorAll("li")[1].textContent = "two!"
  assert.equal(visualText("markdown", shown, value), "__keep__\n\n- one\n\n+ two!\n\n__end__")

  // A block of code with no end takes all the text after it. It gets its end.
  const open = "__keep__\n\n```\ncode"
  const after = view("markdown", open)
  after.append(Object.assign(document.createElement("p"), { textContent: "new" }))
  assert.equal(visualText("markdown", after, open), "__keep__\n\n```\ncode\n```\n\nnew")
})

test("writes what Markdown can say of a block that it cannot say", () => {
  const value = "__keep__\n\nA"
  const write = (html) => {
    const shown = view("markdown", value)
    shown.querySelectorAll("p")[1].innerHTML = html

    return visualText("markdown", shown, value)
  }

  // Two codes with nothing between them show as one code.
  assert.equal(write("<code>a</code><code>b</code>"), "__keep__\n\n`ab`")
  // No mark of emphasis can end after `!` and before a letter. The words stay, and so does
  // the emphasis that Markdown can say. The other block is not written anew.
  assert.equal(write("<em>!</em>abc and <b>bold</b>"), "__keep__\n\n!abc and **bold**")
  assert.equal(htmlToMarkdown(box("<p><em>!</em>abc</p>")), "!abc")
})

test("keeps the box of a task with no text, and the cells of each row of a table", () => {
  // The words of a task went away, and its box did not.
  const shown = view("markdown", "- [x] done\n- [ ] open")
  shown.querySelector("li").lastChild.remove()
  const written = visualText("markdown", shown, "- [x] done\n- [ ] open")
  assert.equal(written, "- [x] \n- [ ] open")
  assert.ok(same(read(written), modelOf(shown)))
  assert.ok(keepsText("markdown", written))

  // The first row of a table of HTML can have fewer cells than the others.
  const table = "<table><tr><th>A</th></tr><tr><td>B</td><td>C</td></tr></table>"
  assert.equal(htmlToMarkdown(box(table)), "| A |  |\n| --- | --- |\n| B | C |")
  assert.equal(
    pastedHtml("markdown", table),
    "<table><thead><tr><th>A</th><th></th></tr></thead><tbody><tr><td>B</td><td>C</td></tr></tbody></table>",
  )
})

test("reads a text with a long run of spaces in the time of its length", () => {
  const space = "\u00a0".repeat(200000)
  const root = box(`<p>a${space}b <b>c${space}</b>${space}<br>d</p>`)
  const from = performance.now()
  const [paragraph] = modelOf(root)
  assert.ok(performance.now() - from < 1000, "no pattern looks at the run once for each space")
  assert.equal(paragraph.inline[0].text, `a${space}b `)

  // A space that does not break is part of a plain space beside it, and stays with none.
  assert.equal(htmlToMarkdown(box("<p>x\u00a0 y, 5\u00a0km</p>")), "x y, 5\u00a0km")
})

test("says which texts the visual mode can change with nothing lost", () => {
  for (const value of [
    "",
    "  \n",
    "# a\n\n[x](javascript:alert(1))",
    "<b>raw</b> html",
    "[ref][1]\n\n[1]: https://e.com",
    "* a\n* b",
    "line one\nline two",
    // A part that shows nothing in a block that shows something.
    "- a\n- ##\n- c",
    "a [](/url) b",
  ]) {
    assert.ok(keepsText("markdown", value), value)
  }
  // A block that shows nothing has no place in the view, so the mode would not keep it.
  for (const value of ["##\n\nend", "[](/url)\n\nend", "one\n\n#\n\ntwo"]) {
    assert.ok(!keepsText("markdown", value), value)
  }
  for (const value of [
    "<p>a</p>",
    "<div>a<br>b</div>",
    '<a href="https://e.com" target="_blank" rel="noopener">x</a>',
    "plain text",
    "<p>a</p>\n<p>b</p>",
    "<p>a &amp; b</p>",
    "<P>a</P>",
    "<p>a<br/>b</p>",
  ]) {
    assert.ok(keepsText("html", value), value)
  }
  // What the cleaner takes away is not for this editor: the user did not see it, and the
  // text after a change would not have it.
  for (const value of [
    '<p class="x">a</p>',
    "<p>a</p><!-- c -->",
    '<action-text-attachment sgid="x"></action-text-attachment>',
    '<p style="color:red">a</p>',
    "<script>x</script><p>a</p>",
    '<p onclick="x()">a</p>',
    '<a href="javascript:x()">a</a>',
  ]) {
    assert.ok(!keepsText("html", value), value)
  }
})

test("shows a text for the visual mode with each space once", () => {
  const shown = (format, value) => view(format, value).innerHTML

  // A browser puts the cursor in a line. With no text there is no line.
  assert.equal(shown("markdown", ""), "<p><br></p>")
  assert.equal(shown("html", ""), "<p><br></p>")
  assert.equal(
    shown("markdown", "# T\n\nline one\nline two\n\n- a\n- b\n\n```js\ncode\n```"),
    '<h1>T</h1><p>line one line two</p><ul><li>a</li><li>b</li></ul><pre><code class="language-js">code</code></pre>',
  )
  // An empty last line of a block of code shows with a break after it, and so does a block
  // with no line.
  assert.equal(shown("markdown", "```\na\n\n```"), "<pre><code>a\n<br></code></pre>")
  assert.equal(shown("markdown", "```\n```"), "<pre><code><br></code></pre>")
  assert.equal(shown("markdown", "a  \nb"), "<p>a<br>b</p>")
  assert.equal(
    shown("html", "<p> a  <b> b </b> c </p>\n<p>d</p>\n<pre> e\n  f\n</pre>"),
    // The code of a field of HTML is as its writer made it.
    "<p>a <strong>b </strong>c</p><p>d</p><pre> e\n  f\n</pre>",
  )
  assert.equal(shown("html", "<div>a<br>\n b</div>"), "<div>a<br>b</div>")
  // The user can set the box of a task. The view keeps that the reader cannot.
  assert.equal(
    shown("markdown", "- [ ] task"),
    '<ul><li><input type="checkbox" data-disabled=""> task</li></ul>',
  )
  assert.equal(shown("html", '<input type="checkbox">'), '<input type="checkbox">')
  // No script, as in each view of rich text.
  assert.equal(shown("html", '<p onclick="x()">a<script>x</script></p>'), "<p>a</p>")
})

test("writes the HTML of what the user made", () => {
  const cases = [
    // The break that a browser ends a line with. A line with only a break is an empty line.
    ["<p>a<br></p><p><br></p>", "<p>a</p><p><br></p>"],
    ["<ul><li>a<br></li></ul>", "<ul><li>a</li></ul>"],
    ["<p><br></p>", ""],
    ["", ""],
    // Text alone is a value of one line. Text beside a block is a paragraph.
    ["text", "text"],
    ["a<div>b</div>", "<p>a</p><div>b</div>"],
    [`<p>a${CURSOR_HOLD}</p>`, "<p>a</p>"],
    // The end of a line in the text is a break that the user made. Not in code.
    ["<p>a\nb</p><pre>c\nd</pre>", "<p>a<br>b</p><pre>c\nd</pre>"],
    ['<p><span style="color:red">a</span></p>', "<p>a</p>"],
    [
      '<p><a href="https://e.com" target="_blank">x</a></p>',
      '<p><a href="https://e.com" target="_blank">x</a></p>',
    ],
    ['<p><a href="javascript:x()">x</a><script>y</script></p>', "<p><a>x</a></p>"],
    // The end of a line in a block of code stays, with text after it or with none.
    ["<pre><code>x\n</code>tail</pre>", "<pre><code>x\n</code>tail</pre>"],
    ["<pre><code>x\n</code></pre>", "<pre><code>x\n</code></pre>"],
  ]
  for (const [html, written] of cases) {
    assert.equal(visualHtml(box(html)), written, html)
    assert.equal(visualText("html", box(html), "before"), written, html)
  }

  // The view of an HTML text has the code as its writer made it, so a view that the user did
  // not change is the text of the field.
  const code = "<pre><code>x\n</code></pre><pre><code>\n</code></pre>"
  assert.equal(view("html", code).innerHTML, code)
  assert.equal(visualText("html", view("html", code), code), code)

  // A box that the reader cannot change stays so, with the state that the user gave it.
  const boxes = view("html", '<p><input type="checkbox" disabled> a <input type="checkbox"></p>')
  assert.ok(!boxes.querySelector("input").disabled, "the user can set it")
  boxes.querySelector("input").setAttribute("checked", "")
  assert.equal(
    visualHtml(boxes),
    '<p><input type="checkbox" disabled="" checked=""> a <input type="checkbox"></p>',
  )

  // A text that has the character that holds the cursor keeps each one.
  const held = `<p>a${CURSOR_HOLD}b</p>`
  assert.equal(visualText("html", view("html", held), held), held)
})

test("reads a list that a browser put in a paragraph", () => {
  // No parser makes this tree: a browser makes it for the command of a list.
  const root = box("<p>one</p>")
  const paragraph = document.createElement("p")
  paragraph.append("before", box("<ul><li>x</li></ul>").firstChild, "after")
  root.append(paragraph)
  assert.equal(root.innerHTML, "<p>one</p><p>before<ul><li>x</li></ul>after</p>")

  assert.equal(visualHtml(root), "<p>one</p><p>before</p><ul><li>x</li></ul><p>after</p>")
  assert.equal(visualText("markdown", root), "one\n\nbefore\n\n- x\n\nafter")
  // The page is not changed.
  assert.equal(root.innerHTML, "<p>one</p><p>before<ul><li>x</li></ul>after</p>")
})

test("never writes the text that holds the cursor", () => {
  const root = box(`<p>a <code>b</code>${CURSOR_HOLD} c</p>`)
  assert.equal(visualText("markdown", root), "a `b` c")
  assert.equal(visualText("html", root), "<p>a <code>b</code> c</p>")
  assert.ok(root.innerHTML.includes(CURSOR_HOLD), "the page keeps it")
})

test("takes from HTML that the user pastes only what the field keeps", () => {
  // Google Docs: a `b` that is not bold around the text, and the marks as styles.
  const docs =
    '<meta charset="utf-8"><b style="font-weight:normal" id="docs-internal-guid-1"><p><span style="font-weight:700">Bold</span> and <span style="font-style:italic">it</span> <span style="text-decoration:line-through">gone</span></p></b>'
  for (const format of ["markdown", "html"]) {
    // The words of one paragraph go in the line of the cursor.
    assert.equal(pastedHtml(format, docs), "<strong>Bold</strong> and <em>it</em> <del>gone</del>")
    assert.equal(pastedHtml(format, "<p>one</p>\n<p>two</p>"), "<p>one</p><p>two</p>")
    assert.equal(
      pastedHtml(format, '<h1 style="font-weight:700">T</h1><script>x</script>'),
      "<h1>T</h1>",
    )
    const pasted = box(
      pastedHtml(
        format,
        '<p onclick="x()">a <a href="javascript:x()">b</a> <img src="x" onerror="y()"></p>',
      ),
    )
    assert.equal(text(pasted), "a b")
    assert.ok(pasted.querySelector("[onclick], [onerror], [href]") === null)
  }
  // Text beside the paragraph stays.
  assert.equal(pastedHtml("html", "before<p>middle</p>after"), "before<p>middle</p>after")
  assert.equal(
    pastedHtml("markdown", "before<p>middle</p>after"),
    "<p>before</p><p>middle</p><p>after</p>",
  )
  // The user can set the box of a task that came with the text.
  for (const format of ["markdown", "html"]) {
    const list = box(
      pastedHtml(format, '<ul><li><input type="checkbox" disabled checked> a</li></ul>'),
    )
    assert.ok(!list.querySelector("input").disabled, format)
    assert.ok(list.querySelector("input").hasAttribute("data-disabled"), format)
  }
  // Markdown has no place for what it cannot say.
  assert.equal(pastedHtml("markdown", "<p>a <sup>2</sup> <u>b</u></p>"), "a 2 b")
  assert.equal(pastedHtml("html", "<p>a <sup>2</sup> <u>b</u></p>"), "a <sup>2</sup> <u>b</u>")
})

// The editor. A browser changes the text for a command: here a stand-in takes the commands,
// and the tests change the page as a browser would.
const config = { src: "/api/articles", listFields: ["title", "body", "notes"] }
const form = (panel) => panel.querySelector(".dp-view-row form")
const editorOf = (panel, name) =>
  form(panel).querySelector(`[name="${name}"]`).closest(".dp-editor")
const saved = () => mock.calls.findLast((call) => call.method !== "GET")
const parts = (editor) => ({
  input: editor.querySelector("textarea"),
  shown: editor.querySelector(".dp-editor-preview"),
  toggle: editor.querySelector(".dp-editor-toggle"),
  note: editor.querySelector(".dp-editor-note"),
  row: editor.querySelector(".dp-editor-link"),
})
// What the user did in the view: a change of the page, then the event of the browser.
const typed = (shown, inputType = "insertText") =>
  shown.dispatchEvent(new InputEvent("input", { bubbles: true, inputType }))
// The cursor at the end of a node, or a selection of its content.
function cursorIn(node, all = false) {
  const selection = document.getSelection()
  selection.selectAllChildren(node)
  if (!all) {
    selection.collapseToEnd()
  }
}
const commands = []
// The setting of the page for a new line, which the editor changes while the user is in the
// view.
const separators = []
const realCommand = document.execCommand
function takeCommands(act = () => true) {
  commands.length = 0
  separators.length = 0
  document.execCommand = (name, ui, value) => {
    if (name === "defaultParagraphSeparator") {
      separators.push(value)
      return true
    }
    commands.push(value === null || value === undefined ? name : `${name} ${value}`)

    return act(name, value)
  }
}
afterEach(() => {
  document.execCommand = realCommand
})

test("changes the text as the reader sees it, and saves it", async () => {
  const panel = await mount("/api/articles", config)
  let inputs = 0

  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, "body")
  const { input, shown, toggle, note, row } = parts(editor)
  const before = input.value
  form(panel).addEventListener("input", () => inputs++)
  assert.equal(text(toggle), "Visual")
  assert.equal(editor.dataset.mode, "text")
  assert.ok(shown.hidden)
  assert.ok(row.hidden)

  toggle.click()
  assert.equal(toggle.getAttribute("aria-pressed"), "true")
  assert.equal(editor.dataset.mode, "visual")
  assert.ok(input.hidden)
  assert.ok(!shown.hidden)
  assert.equal(shown.contentEditable, "true")
  assert.equal(shown.getAttribute("role"), "textbox")
  assert.equal(shown.getAttribute("aria-multiline"), "true")
  assert.equal(shown.getAttribute("aria-readonly"), "false")
  assert.equal(shown.getAttribute("aria-label"), "Body")
  assert.equal(shown.tabIndex, 0)
  assert.ok(note.hidden)
  assert.equal(editor.querySelectorAll("button:disabled").length, 0)
  assert.equal(text(shown.querySelector("h1")), "Welcome")
  // The mode alone changes nothing of the text, and says nothing to the form.
  assert.equal(input.value, before)
  assert.equal(inputs, 0)

  // The user writes a word in the heading.
  shown.querySelector("h1").append(" back")
  typed(shown)
  assert.ok(input.value.startsWith("# Welcome back\n\n"), input.value)
  // The blocks that the user did not change are as they were.
  assert.equal(input.value.slice("# Welcome back".length), before.slice("# Welcome".length))
  // The form hears of one change, from its input.
  assert.equal(inputs, 1)

  // The panel can show again: the view stays, with what the user made.
  const heading = shown.querySelector("h1")
  panel.requestUpdate()
  await settle(panel)
  assert.ok(shown.querySelector("h1") === heading)
  assert.equal(editor.dataset.mode, "visual")

  await submit(panel, form(panel))
  assert.equal(saved().body.body, input.value)
})

test("goes back to the text with what the user made, and to the view again", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, "body")
  const { input, shown, toggle } = parts(editor)
  toggle.click()
  shown.replaceChildren(
    ...[..."ab"].map((word) => Object.assign(document.createElement("p"), { textContent: word })),
  )
  typed(shown)
  assert.equal(input.value, "a\n\nb")

  toggle.click()
  assert.equal(editor.dataset.mode, "text")
  assert.equal(toggle.getAttribute("aria-pressed"), "false")
  assert.ok(!input.hidden)
  assert.ok(shown.hidden)
  assert.equal(shown.childNodes.length, 0)
  assert.notEqual(shown.contentEditable, "true")

  // A change of the text shows in the view.
  input.value = "a\n\n**c**"
  toggle.click()
  assert.equal(shown.innerHTML, "<p>a</p><p><strong>c</strong></p>")
})

test("changes the HTML of a field as the reader sees it", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[1], "Edit")
  const editor = editorOf(panel, "notes")
  const { input, shown, toggle } = parts(editor)
  assert.equal(input.value, "<h2>Risks</h2><p>The date is <strong>not</strong> fixed.</p>")
  toggle.click()
  assert.equal(editor.dataset.mode, "visual")

  // What a browser makes for a bold word and a new line.
  const line = document.createElement("p")
  line.innerHTML = 'A <b style="font-weight: 700">new</b> line<br>'
  shown.append(line)
  typed(shown)
  assert.equal(
    input.value,
    "<h2>Risks</h2><p>The date is <strong>not</strong> fixed.</p><p>A <strong>new</strong> line</p>",
  )
  // The look that a browser writes as a style is not in the view after the change.
  assert.ok(shown.querySelector("[style]") === null)

  await submit(panel, form(panel))
  assert.equal(saved().body.notes, input.value)
})

test("shows a text that the visual mode cannot keep, and does not change it", async () => {
  mock.api = createMockApi()
  mock.api.articles[1].notes = '<p class="lead">Kept <!-- by hand --> as it is.</p>'
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[1], "Edit")
  const editor = editorOf(panel, "notes")
  const { input, shown, toggle, note } = parts(editor)
  toggle.click()
  assert.equal(editor.dataset.mode, "preview")
  assert.notEqual(shown.contentEditable, "true")
  assert.equal(shown.getAttribute("aria-readonly"), "true")
  assert.equal(shown.tabIndex, -1)
  assert.ok(!note.hidden)
  assert.equal(
    text(note),
    "This text has parts that the visual editor cannot keep. Change it as text.",
  )
  assert.equal(text(shown), "Kept as it is.")
  assert.equal(editor.querySelectorAll("button:disabled").length, 8)
  // An event from the view is no change.
  typed(shown)
  assert.equal(input.value, '<p class="lead">Kept <!-- by hand --> as it is.</p>')

  // In the text box the user takes the parts away: the view then takes changes.
  toggle.click()
  assert.ok(note.hidden)
  assert.equal(editor.querySelectorAll("button:disabled").length, 0)
  input.value = "<p>Kept as it is.</p>"
  toggle.click()
  assert.equal(editor.dataset.mode, "visual")
  assert.ok(note.hidden)
})

test("opens the form in the visual mode when the page says so", async () => {
  const panel = await mount("/api/articles", {
    ...config,
    fieldConfig: { body: { visual: "first" } },
  })

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  const { input, shown, toggle } = parts(body)
  assert.equal(body.dataset.mode, "visual")
  assert.equal(toggle.getAttribute("aria-pressed"), "true")
  assert.ok(input.hidden)
  assert.equal(text(shown.querySelector("h1")), "Welcome")
  // The other field opens as text.
  assert.equal(editorOf(panel, "notes").dataset.mode, "text")

  // The mode changes nothing of the text.
  assert.equal(input.value, mock.api.articles[0].body)

  // The user can go to the text, and the form does not go back by itself.
  toggle.click()
  panel.requestUpdate()
  await settle(panel)
  assert.equal(body.dataset.mode, "text")
})

test("shows the new text of the record in a view that the user did not touch", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, "body")
  const { input, shown, toggle } = parts(editor)
  toggle.click()
  mock.api.articles[0].body = "# Of another user"
  await panel.refresh()
  await settle(panel)
  assert.equal(input.value, "# Of another user")
  assert.equal(shown.innerHTML, "<h1>Of another user</h1>")
  assert.equal(editor.dataset.mode, "visual")
})

test("leaves the visual mode when the browser refuses the text", async () => {
  const panel = await mount("/api/articles", {
    ...config,
    fieldConfig: { body: { inputOptions: { required: true } } },
  })

  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, "body")
  const { input, toggle } = parts(editor)
  toggle.click()
  assert.ok(input.hidden)
  input.dispatchEvent(new Event("invalid", { cancelable: true }))
  assert.ok(!input.hidden)
  assert.equal(editor.dataset.mode, "text")
  assert.equal(toggle.getAttribute("aria-pressed"), "false")
})

test("gives the buttons of the bar to the browser in the visual mode", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, "body")
  const { input, shown, toggle } = parts(editor)
  const press = (name) => editor.querySelector(`[data-action=mark-${name}]`).click()
  const before = input.value
  toggle.click()
  takeCommands()

  // In a paragraph.
  cursorIn(shown.querySelector("p"))
  press("bold")
  press("italic")
  press("heading")
  press("bullets")
  press("numbers")
  press("quote")
  press("code")
  assert.deepEqual(commands, [
    "bold",
    "italic",
    "formatBlock h2",
    "insertUnorderedList",
    "insertOrderedList",
    "indent",
    "formatBlock pre",
  ])
  // The text box is not changed by a button: the view is.
  assert.equal(input.value, before)

  // In a heading: the heading is a paragraph again, and bold is nothing there.
  takeCommands()
  cursorIn(shown.querySelector("h1"))
  press("heading")
  press("bold")
  assert.deepEqual(commands, ["formatBlock p"])

  // In an item of a list of that kind: the item is a paragraph again.
  takeCommands()
  cursorIn(shown.querySelector("li"))
  press("bullets")
  assert.deepEqual(commands, ["insertUnorderedList", "formatBlock p"])
  takeCommands()
  press("numbers")
  assert.deepEqual(commands, ["insertOrderedList"])
  takeCommands()
  press("quote")
  assert.deepEqual(commands, ["formatBlock blockquote"])

  // In a quote: out of it.
  takeCommands()
  cursorIn(shown.querySelector("blockquote p"))
  press("quote")
  assert.deepEqual(commands, ["outdent", "formatBlock p"])

  // Words that the user selected are a code, with the cursor after it.
  takeCommands()
  cursorIn(shown.querySelector("strong"), true)
  press("code")
  assert.deepEqual(commands, [`insertHTML <code>Markdown</code>${CURSOR_HOLD}`])

  // The keys of the bar.
  takeCommands()
  const key = (name) =>
    shown.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, ctrlKey: true, bubbles: true, cancelable: true }),
    )
  cursorIn(shown.querySelector("p"))
  assert.ok(!key("b"), "the panel takes the key")
  assert.ok(!key("i"))
  assert.ok(key("u"), "a key that is not of the bar is for the browser")
  assert.deepEqual(commands, ["bold", "italic"])
})

test("takes a code away with the button of the bar", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, "body")
  const { input, shown, toggle } = parts(editor)
  const press = (name) => editor.querySelector(`[data-action=mark-${name}]`).click()
  input.value = "a `b` c\n\n```\none\ntwo\n```"
  toggle.click()
  takeCommands()

  cursorIn(shown.querySelector("p code"))
  press("code")
  assert.equal(shown.querySelector("p").innerHTML, "a b c")
  assert.equal(input.value, "a b c\n\n```\none\ntwo\n```")

  cursorIn(shown.querySelector("pre code"))
  press("code")
  assert.equal(shown.innerHTML, "<p>a b c</p><p>one<br>two</p>")
  assert.equal(input.value, "a b c\n\none\\\ntwo")
  assert.deepEqual(commands, [], "the browser has no command for this")
})

test("makes a new line in a block of code, and leaves the block at an empty line", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, "body")
  const { input, shown, toggle } = parts(editor)
  input.value = "```\none\n```"
  toggle.click()
  const enter = () =>
    shown.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    )
  const code = shown.querySelector("pre code")
  // The browser puts a break in the code for the command.
  takeCommands((name) => {
    if (name === "insertLineBreak") {
      code.append(document.createElement("br"), document.createElement("br"))
      cursorIn(code)
      document.getSelection().collapse(code, code.childNodes.length - 1)
    }
    return true
  })

  cursorIn(code)
  assert.ok(!enter(), "the panel takes the key")
  assert.deepEqual(commands, ["insertLineBreak"])
  assert.equal(shown.querySelectorAll("pre").length, 1)

  // The cursor is in an empty line at the end: the key ends the block.
  assert.ok(!enter())
  assert.deepEqual(commands, ["insertLineBreak"], "no second break")
  assert.equal(shown.innerHTML, "<pre><code>one</code></pre><p><br></p>")
  assert.ok(document.getSelection().anchorNode === shown.querySelector("p"))
  assert.equal(input.value, "```\none\n```")

  // In a paragraph the key is for the browser.
  assert.ok(enter())
})

test("asks for the address of a link in a row of the editor", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, "body")
  const { input, shown, toggle, row } = parts(editor)
  const address = row.querySelector("input")
  const key = (node, name, more = {}) =>
    node.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...more }),
    )
  toggle.click()
  takeCommands()
  assert.ok(address.name === "", "the address is no value of the record")
  assert.equal(address.getAttribute("aria-label"), "Address of the link")

  // Words that the user selected.
  cursorIn(shown.querySelector("strong"), true)
  editor.querySelector("[data-action=mark-link]").click()
  assert.ok(!row.hidden)
  assert.ok(document.activeElement === address)
  assert.equal(address.value, "")

  // An address that is not safe stays in the row.
  address.value = "javascript:alert(1)"
  assert.ok(!key(address, "Enter"), "the key does not send the form")
  assert.ok(!row.hidden)
  assert.equal(address.getAttribute("aria-invalid"), "true")
  assert.deepEqual(commands, [])

  // A name of a site with nothing before it gets `https`.
  address.value = " example.com/a "
  key(address, "Enter")
  assert.ok(row.hidden)
  assert.deepEqual(commands, ["createLink https://example.com/a"])
  assert.ok(document.activeElement === shown)
  assert.ok(document.getSelection().anchorNode === shown.querySelector("strong"))

  // The key of the bar, in a link: the row has the address, and the link gets the new one.
  takeCommands()
  const link = shown.querySelector("a")
  cursorIn(link)
  key(shown, "k", { ctrlKey: true })
  assert.ok(!row.hidden)
  assert.equal(address.value, "https://example.com")
  address.value = "/docs"
  row.querySelector("[data-action=link-save]").click()
  assert.equal(link.getAttribute("href"), "/docs")
  assert.ok(input.value.includes("[links](/docs)"), input.value)
  assert.deepEqual(commands, [])

  // With no address the link goes away.
  cursorIn(link)
  key(shown, "k", { ctrlKey: true })
  address.value = ""
  key(address, "Enter")
  assert.deepEqual(commands, ["unlink"])

  // The cursor with no selection: the address is the text of the link.
  takeCommands()
  cursorIn(shown.querySelector("p"))
  key(shown, "k", { ctrlKey: true })
  address.value = "https://e.com/?a=1&b=2"
  key(address, "Enter")
  assert.deepEqual(commands, [
    `insertHTML <a href="https://e.com/?a=1&amp;b=2">https://e.com/?a=1&amp;b=2</a>${CURSOR_HOLD}`,
  ])

  // Escape closes the row, and makes no link.
  takeCommands()
  key(shown, "k", { ctrlKey: true })
  address.value = "https://e.com"
  assert.ok(!key(address, "Escape"))
  assert.ok(row.hidden)
  assert.ok(document.activeElement === shown)
  assert.deepEqual(commands, [])
  key(shown, "k", { ctrlKey: true })
  assert.equal(address.value, "", "a new row has no address of the last one")
  row.querySelector("[data-action=link-cancel]").click()
  assert.ok(row.hidden)

  // The row goes away with the mode.
  key(shown, "k", { ctrlKey: true })
  toggle.click()
  assert.ok(row.hidden)
})

test("puts in the view only what the field keeps of what the user pastes", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const { shown, toggle } = parts(editorOf(panel, "body"))
  const paste = (data) => {
    const event = new Event("paste", { bubbles: true, cancelable: true })
    event.clipboardData = { getData: (type) => data[type] ?? "" }

    return shown.dispatchEvent(event)
  }

  // In the text mode the view takes nothing.
  takeCommands()
  assert.ok(paste({ "text/html": "<b>x</b>" }))
  toggle.click()
  assert.ok(
    !paste({
      "text/html":
        '<p style="color: red">A <span style="font-weight: 700">heavy</span> <i onclick="x()">word</i><script>x()</script></p>',
      "text/plain": "A heavy word",
    }),
    "the panel takes the paste",
  )
  assert.deepEqual(commands, ["insertHTML A <strong>heavy</strong> <em>word</em>"])

  // Text with no HTML is for the browser.
  takeCommands()
  assert.ok(paste({ "text/plain": "plain" }))
  assert.deepEqual(commands, [])
})

test("sets the box of a task in the view", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, "body")
  const { input, shown, toggle } = parts(editor)
  input.value = "* [ ] one\n* [x] two\n\nAn other block"
  toggle.click()
  const [one, two] = shown.querySelectorAll("input[type=checkbox]")
  assert.ok(!one.disabled)
  assert.ok(two.checked)

  one.click()
  assert.equal(input.value, "- [x] one\n- [x] two\n\nAn other block")
  two.click()
  assert.equal(input.value, "- [x] one\n- [ ] two\n\nAn other block")
})

test("makes the first line a paragraph again when the user takes all the text away", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, "body")
  const { input, shown, toggle } = parts(editor)
  toggle.click()
  takeCommands()

  // What a browser leaves of a text that started with a heading.
  shown.innerHTML = "<h1><br></h1>"
  cursorIn(shown.querySelector("h1"))
  typed(shown, "deleteContentBackward")
  assert.deepEqual(commands, ["formatBlock p"])
  assert.equal(input.value, "")

  // An empty heading that the user made with the button stays.
  takeCommands()
  typed(shown, "formatBlock")
  assert.deepEqual(commands, [])

  // A quote: out of it first.
  shown.innerHTML = "<blockquote><p><br></p></blockquote>"
  cursorIn(shown.querySelector("p"))
  typed(shown, "deleteContentBackward")
  assert.deepEqual(commands, ["outdent"])

  // With text left, nothing.
  takeCommands()
  shown.innerHTML = "<h1>a</h1>"
  cursorIn(shown.querySelector("h1"))
  typed(shown, "deleteContentBackward")
  assert.deepEqual(commands, [])
  assert.equal(input.value, "# a")
})

test("makes a new line of the view a paragraph, and gives the setting of the page back", async () => {
  const panel = await mount("/api/articles", config)

  await click(panel, rows(panel)[0], "Edit")
  const { shown, toggle } = parts(editorOf(panel, "body"))
  toggle.click()
  takeCommands()
  document.queryCommandValue = () => "div"

  shown.dispatchEvent(new Event("focus"))
  assert.deepEqual(separators, ["p"])
  // Another editor of the page can need the setting that was there.
  shown.dispatchEvent(new Event("blur"))
  assert.deepEqual(separators, ["p", "div"])
  shown.dispatchEvent(new Event("blur"))
  assert.deepEqual(separators, ["p", "div"])
  delete document.queryCommandValue
})

test("has the preview only for a field that says so", async () => {
  const panel = await mount("/api/articles", {
    ...config,
    fieldConfig: { body: { visual: false } },
  })

  await click(panel, rows(panel)[0], "Edit")
  const body = editorOf(panel, "body")
  assert.equal(text(parts(body).toggle), "Preview")
  assert.ok(parts(body).row === null)
  assert.equal(text(parts(editorOf(panel, "notes")).toggle), "Visual")
  parts(body).toggle.click()
  assert.equal(body.dataset.mode, "preview")
  assert.notEqual(parts(body).shown.contentEditable, "true")
  assert.ok(parts(body).note.hidden)
})

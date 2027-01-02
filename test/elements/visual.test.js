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
    "a\n\n~~~\nx\n\n\n",
  ]) {
    const { lead, blocks } = markdownBlocks(text)
    assert.equal(lead + blocks.map((part) => part.text + part.gap).join(""), text)
  }
  // A fence with no end has all the text after it: the lines with no text are lines of its
  // code, and not what is between two blocks.
  assert.deepEqual(markdownBlocks("a\n\n~~~\nx\n\n\n"), {
    lead: "",
    blocks: [
      { text: "a", gap: "\n\n" },
      { text: "~~~\nx\n\n\n", gap: "" },
    ],
  })
  assert.deepEqual(markdownBlocks("~~~\nx\n~~~\n\n"), {
    lead: "",
    blocks: [{ text: "~~~\nx\n~~~", gap: "\n\n" }],
  })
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
    const holds = holdsCursor(shown)
    ;[...shown.querySelectorAll("p, li")].at(-1).textContent = to

    return visualText("markdown", shown, value, holds)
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
  // A character that the editor itself uses to hold the cursor, also as a code of the
  // character. The editor puts none in the view of such a text.
  assert.equal(edit(`a${CURSOR_HOLD}b\n\nend`), `a${CURSOR_HOLD}b\n\nedited`)
  assert.equal(edit("a&#65279;b\n\nend"), "a&#65279;b\n\nedited")
  assert.equal(edit("end\n\na&#xFEFF;b", "a\ufeffb!"), "end\n\na\ufeffb!")
  assert.ok(!holdsCursor(view("markdown", `a${CURSOR_HOLD}b`)))
  assert.ok(!holdsCursor(view("markdown", "a&#65279;b")))
  assert.ok(!holdsCursor(view("markdown", `[x](y "a${CURSOR_HOLD}b")`)))
  assert.ok(!holdsCursor(view("html", "<p>a&#xfeff;b</p>")))
  assert.ok(holdsCursor(view("markdown", "ab")))
  // The spaces of a code.
  assert.equal(edit("` a`\n\n` `\n\n`b `\n\nend"), "` a`\n\n` `\n\n`b `\n\nedited")
  // A block of code with no end has each line after it, also the lines with no text.
  assert.equal(edit("end\n\n~~~\nx\n\n\n"), "edited\n\n~~~\nx\n\n\n")
  for (const fence of [
    "~~~\nx",
    "~~~\nx\n",
    "~~~\nx\n\n",
    "a\n\n```\nx\n\n\n",
    "~~~\n",
    "- ~~~\n  x\n",
  ]) {
    const shown = view("markdown", fence)
    assert.ok(keepsText("markdown", fence), fence)
    assert.equal(visualText("markdown", shown, fence), fence)
  }
})

test("writes anew only the blocks beside a new block that would read as another", () => {
  // A new list after a list with the same mark would be one list with it.
  const value = "__keep__\n\n- one\n\n+ two\n\n__end__"
  const shown = view("markdown", value)
  shown.querySelectorAll("li")[1].textContent = "two!"
  assert.equal(visualText("markdown", shown, value), "__keep__\n\n- one\n\n+ two!\n\n__end__")

  // A changed list takes the mark of the list after it. Only that list is written anew,
  // and not the paragraph before.
  const lists = "__keep__\n\n+ a\n\n- b\n\n__end__"
  const beside = view("markdown", lists)
  beside.querySelector("li").textContent = "a!"
  assert.equal(visualText("markdown", beside, lists), "__keep__\n\n- a!\n\n+ b\n\n__end__")

  // Two lists with one mark, and the paragraph between them goes away.
  const apart = "__keep__\n\n- a\n\nbetween\n\n- b\n\n__end__"
  const together = view("markdown", apart)
  together.querySelectorAll("p")[1].remove()
  assert.equal(visualText("markdown", together, apart), "__keep__\n\n- a\n\n+ b\n\n__end__")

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

  // The parser cuts a row at each `|`, also in the address of a link. With a backslash the
  // character stays in its cell, and the cells after it stay too.
  const piped = "a|b\n---|---\n[x](abc)|y"
  const cells = view("markdown", piped)
  const link = cells.querySelector("a")
  link.setAttribute("href", "a|bc")
  link.setAttribute("title", "t|u")
  const code = Object.assign(document.createElement("code"), { textContent: "m|n" })
  link.after(Object.assign(document.createElement("img"), { src: "i|j", alt: "k|l" }), " ", code)
  const row = visualText("markdown", cells, piped)
  assert.equal(row, '| a | b |\n| --- | --- |\n| [x](a\\|bc "t\\|u")![k\\|l](i\\|j) `m\\|n` | y |')
  assert.ok(same(read(row), modelOf(cells)))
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
  // The end of a line in a code of HTML shows as a space. Markdown keeps the spaces of a
  // code as they are.
  assert.equal(shown("html", "<p><code>a\n  b</code></p>"), "<p><code>a b</code></p>")
  assert.equal(shown("markdown", "``a  b``"), "<p><code>a  b</code></p>")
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
  const heldView = view("html", "<p>a&#65279;b</p>")
  assert.equal(visualText("html", heldView, held, holdsCursor(heldView)), held)

  // A break after a break is a line with no text, which the reader sees. One break at the
  // end of a line shows nothing.
  assert.equal(
    visualHtml(box("<p>A</p><p>x<br><br></p><p>y<br></p><p><br></p>")),
    "<p>A</p><p>x<br><br></p><p>y</p><p><br></p>",
  )

  // The spaces of a block of code are text. Spaces with no block of code show nothing.
  const spaces = view("html", "<pre>    </pre>")
  assert.equal(visualText("html", spaces, "<pre>    </pre>"), "<pre>    </pre>")
  spaces.querySelector("pre").textContent = "   "
  assert.equal(visualText("html", spaces, "<pre>    </pre>"), "<pre>   </pre>")
  assert.equal(visualHtml(box("<p>   </p><h2> </h2>")), "")
  assert.equal(visualHtml(box("<pre><br></pre>")), "")

  // A change of a paragraph writes no break for the end of a line in a code of another.
  const lines = view("html", "<p><code>a\nb</code></p><p>end</p>")
  lines.lastChild.append("x")
  assert.equal(visualText("html", lines, ""), "<p><code>a b</code></p><p>endx</p>")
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
  // The end of a line in a code of HTML is a space, as the other page showed it.
  assert.equal(pastedHtml("html", "<p><code>a\n  b</code> c</p>"), "<code>a b</code> c")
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
// The setting of the page for the look of text: an element, or a style.
const styles = []
const realCommand = document.execCommand
function takeCommands(act = () => true) {
  commands.length = 0
  separators.length = 0
  styles.length = 0
  document.execCommand = (name, ui, value) => {
    if (name === "defaultParagraphSeparator") {
      separators.push(value)
      return true
    }
    if (name === "styleWithCSS") {
      styles.push(value)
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
  // The text does not change, and the view still takes the focus: it says why.
  assert.equal(shown.tabIndex, 0)
  assert.ok(!note.hidden)
  assert.equal(shown.getAttribute("aria-describedby"), note.id)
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
  assert.ok(!shown.hasAttribute("aria-describedby"))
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

  // In a quote: out of it. The paragraph of the quote stays a paragraph.
  takeCommands()
  cursorIn(shown.querySelector("blockquote p"))
  press("quote")
  assert.deepEqual(commands, ["outdent"])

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
  cursorIn(shown.querySelector("p"))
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

  // What the browser does for the commands.
  const act = (name) => {
    const quote = shown.querySelector("blockquote")
    if (name === "outdent") {
      quote.replaceWith(...quote.childNodes)
    } else if (name === "formatBlock") {
      shown.innerHTML = "<p><br></p>"
    } else if (name === "delete") {
      shown.replaceChildren()
    }
    if (shown.firstChild) {
      cursorIn(shown.querySelector("p") ?? shown.firstChild)
    }
    return true
  }
  takeCommands(act)

  // What a browser leaves of a text that started with a heading.
  shown.innerHTML = "<h1><br></h1>"
  cursorIn(shown.querySelector("h1"))
  typed(shown, "deleteContentBackward")
  assert.deepEqual(commands, ["formatBlock p"])
  assert.equal(shown.innerHTML, "<p><br></p>")
  assert.equal(input.value, "")

  // Spaces are text: the first spaces of a line of code, and a heading with no word yet.
  for (const html of ["<pre><code>    </code></pre>", "<h2>   </h2>"]) {
    takeCommands(act)
    shown.innerHTML = html
    cursorIn(shown.firstChild)
    typed(shown, "deleteContentBackward")
    assert.deepEqual(commands, [], html)
    assert.equal(shown.innerHTML, html)
  }

  // An empty heading that the user made with the button stays.
  takeCommands(act)
  shown.innerHTML = "<h1><br></h1>"
  typed(shown, "formatBlock")
  assert.deepEqual(commands, [])

  // A quote in a quote: out of each first.
  shown.innerHTML = "<blockquote><blockquote><p><br></p></blockquote></blockquote>"
  cursorIn(shown.querySelector("p"))
  typed(shown, "deleteContentBackward")
  assert.deepEqual(commands, ["outdent", "outdent"])
  assert.equal(shown.innerHTML, "<p><br></p>")

  // What a browser leaves of a code: the next text would be a code too. All of it goes.
  takeCommands(act)
  shown.innerHTML = "<p><code><br></code></p>"
  cursorIn(shown.querySelector("code"))
  typed(shown, "deleteContentBackward")
  assert.deepEqual(commands, ["delete", "formatBlock p"])
  assert.equal(shown.innerHTML, "<p><br></p>")

  // What a browser leaves after the line: a paragraph with no line in it.
  takeCommands(act)
  shown.innerHTML = "<p><br></p><p></p>"
  cursorIn(shown.querySelector("p"))
  typed(shown, "deleteContentBackward")
  assert.deepEqual(commands, ["delete", "formatBlock p"])
  assert.equal(shown.innerHTML, "<p><br></p>")
  // Lines with nothing in them that the user made stay.
  takeCommands(act)
  shown.innerHTML = "<p><br></p><p><br></p>"
  cursorIn(shown.querySelector("p"))
  typed(shown, "insertParagraph")
  assert.deepEqual(commands, [])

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

// An editor in the visual mode, with the text of the field.
async function visualEditor(name, value, more = {}) {
  mock.api = createMockApi()
  mock.api.articles[0][name] = value
  const panel = await mount("/api/articles", { ...config, ...more })
  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, name)
  parts(editor).toggle.click()
  const press = (mark) => editor.querySelector(`[data-action=mark-${mark}]`).click()

  return { panel, editor, press, ...parts(editor) }
}
const keyOn = (node, name, more = {}) =>
  node.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...more }),
  )

test("writes no text for a view that is as it was made", async () => {
  // The HTML that the panel writes is not the text of the field, character by character.
  const value = "<p>one</p>\n<p>two</p>"
  const { panel, input, shown, row, press } = await visualEditor("notes", value)
  let inputs = 0
  form(panel).addEventListener("input", () => inputs++)
  takeCommands()

  // The row of a link, and no link.
  cursorIn(shown.querySelector("p"))
  press("link")
  assert.ok(!row.hidden)
  row.querySelector("[data-action=link-cancel]").click()
  assert.equal(input.value, value)
  assert.equal(inputs, 0)

  // A change, and the change taken back: the text is the text of the field again.
  shown.querySelector("p").append("!")
  typed(shown)
  assert.equal(input.value, "<p>one!</p><p>two</p>")
  shown.querySelector("p").lastChild.remove()
  typed(shown, "historyUndo")
  assert.equal(input.value, value)
  assert.equal(inputs, 2)
})

test("keeps the blocks of the text of the field, not of the text that it wrote last", async () => {
  const value = "__one__\n\n* two"
  const { input, shown } = await visualEditor("body", value)

  shown.querySelector("strong").append("!")
  typed(shown)
  assert.equal(input.value, "**one!**\n\n* two")
  // The change taken back: the paragraph is as the field has it.
  shown.querySelector("strong").lastChild.remove()
  typed(shown, "historyUndo")
  assert.equal(input.value, value)
})

test("saves the link only for the Enter key in the address, and says a wrong address", async () => {
  const { panel, input, shown, row } = await visualEditor("body", "A [here](docs/intro) link")
  const address = row.querySelector("input")
  const link = shown.querySelector("a")
  let inputs = 0
  form(panel).addEventListener("input", () => inputs++)
  form(panel).addEventListener("change", () => inputs++)
  takeCommands()
  const open = () => {
    cursorIn(link)
    keyOn(shown, "k", { ctrlKey: true })
  }

  // The address is for a left to right text, and it is no input that a form starts at.
  assert.equal(address.getAttribute("dir"), "ltr")
  assert.ok(address.hidden)
  open()
  assert.ok(!address.hidden)
  assert.equal(address.value, "docs/intro")

  // The Enter key on the button that cancels is for that button.
  address.value = "docs/other"
  address.dispatchEvent(new Event("input", { bubbles: true }))
  address.dispatchEvent(new Event("change", { bubbles: true }))
  const cancel = row.querySelector("[data-action=link-cancel]")
  assert.ok(keyOn(cancel, "Enter"), "the key is not taken")
  assert.ok(!row.hidden)
  cancel.click()
  assert.ok(row.hidden)
  assert.ok(address.hidden)
  assert.equal(link.getAttribute("href"), "docs/intro")
  // What the user writes in the row is no change of the form.
  assert.equal(inputs, 0)

  // A key of a character that the user composes is not for the row.
  open()
  assert.ok(keyOn(address, "Enter", { isComposing: true }))
  assert.ok(keyOn(address, "Escape", { isComposing: true }))
  assert.ok(!row.hidden)

  // An address that is as it was stays as it was: a page of this site, also with a name
  // that a site can have.
  keyOn(address, "Enter")
  assert.ok(row.hidden)
  assert.equal(link.getAttribute("href"), "docs/intro")
  assert.equal(input.value, "A [here](docs/intro) link")
  link.setAttribute("href", "example.com/a")
  open()
  assert.equal(address.value, "example.com/a")
  keyOn(address, "Enter")
  assert.equal(link.getAttribute("href"), "example.com/a")

  // A name of a file is a page of this site. A name of a site gets `https`.
  for (const [given, href] of [
    ["intro.html", "intro.html"],
    ["docs/intro.md", "docs/intro.md"],
    ["report.docx", "report.docx"],
    ["data.yaml", "data.yaml"],
    ["archive.tar.gz", "archive.tar.gz"],
    ["example.com:8080/a.html", "https://example.com:8080/a.html"],
    ["www.example.org", "https://www.example.org"],
    ["münchen.de", "https://münchen.de"],
    ["例え.jp/path", "https://例え.jp/path"],
    ["пример.рф", "https://пример.рф"],
    // A letter and its mark can be two characters.
    ["cafe\u0301.example/path", "https://cafe\u0301.example/path"],
    ["उदाहरण.भारत", "https://उदाहरण.भारत"],
    // A computer with no name of a site has no certificate for `https`.
    ["localhost:3000", "http://localhost:3000"],
    ["LOCALHOST/a", "http://LOCALHOST/a"],
    ["127.0.0.1:8080/api", "http://127.0.0.1:8080/api"],
    // Not a site: a name with a dot in it and no ending of letters, and a word.
    ["v1.2", "v1.2"],
    ["localhosts", "localhosts"],
    ["mailto:a@example.com", "mailto:a@example.com"],
    ["#top", "#top"],
  ]) {
    open()
    address.value = given
    keyOn(address, "Enter")
    assert.equal(link.getAttribute("href"), href, given)
  }

  // A wrong address: the row says so, with the focus in it, until the user writes again.
  inputs = 0
  open()
  address.value = "javascript:alert(1)"
  row.querySelector("[data-action=link-save]").focus()
  row.querySelector("[data-action=link-save]").click()
  assert.ok(!row.hidden)
  assert.equal(address.getAttribute("aria-invalid"), "true")
  assert.ok(document.activeElement === address)
  address.dispatchEvent(new Event("input", { bubbles: true }))
  assert.ok(!address.hasAttribute("aria-invalid"))
  assert.equal(inputs, 0)
})

test("leaves the cursor alone when the place of a link went out of the view", async () => {
  const { shown, row } = await visualEditor("body", "One\n\nTwo")
  const [one, two] = shown.querySelectorAll("p")
  cursorIn(one)
  keyOn(shown, "k", { ctrlKey: true })
  assert.ok(!row.hidden)

  // A script of the page took the paragraph away.
  one.remove()
  cursorIn(two)
  row.querySelector("[data-action=link-cancel]").click()
  assert.ok(row.hidden)
  assert.ok(document.getSelection().anchorNode === two)
})

test("closes the row of a link when the view shows another text", async () => {
  const { panel, shown, row } = await visualEditor("body", "One")
  cursorIn(shown.querySelector("p"))
  keyOn(shown, "k", { ctrlKey: true })
  assert.ok(!row.hidden)

  mock.api.articles[0].body = "Of another user"
  await panel.refresh()
  await settle(panel)
  assert.equal(text(shown), "Of another user")
  assert.ok(row.hidden)
})

test("does nothing in a place where Markdown has no mark", async () => {
  const value = "a `code` b\n\n```\none\n```\n\n| A |\n| --- |\n| cell |\n| `in` |\n\nend"
  const { shown, press, row } = await visualEditor("body", value)
  const all = ["bold", "italic", "heading", "bullets", "numbers", "quote", "link"]
  const [first, end] = shown.querySelectorAll("p")
  const select = (from, start, to, stop) =>
    document.getSelection().setBaseAndExtent(from, start, to, stop)
  takeCommands()

  // In a block of code, only the button that takes the block away.
  cursorIn(shown.querySelector("pre code"))
  all.forEach(press)
  keyOn(shown, "b", { ctrlKey: true })
  keyOn(shown, "k", { ctrlKey: true })
  assert.deepEqual(commands, [])
  assert.ok(row.hidden, "a block of code has no link")

  // In a code, a block around the line and nothing in the code.
  cursorIn(shown.querySelector("p code"))
  ;["bold", "italic", "link"].forEach(press)
  keyOn(shown, "k", { ctrlKey: true })
  assert.deepEqual(commands, [])
  assert.ok(row.hidden, "a code has no link")
  press("heading")
  assert.deepEqual(commands, ["formatBlock h2"])

  // In a cell of a table, a mark and no block.
  for (const name of ["td", "th"]) {
    takeCommands()
    cursorIn(shown.querySelector(name))
    ;["heading", "bullets", "numbers", "quote", "code"].forEach(press)
    assert.deepEqual(commands, [], name)
    press("bold")
    cursorIn(shown.querySelector(name), true)
    press("code")
    const word = text(shown.querySelector(name))
    assert.deepEqual(commands, ["bold", `insertHTML <code>${word}</code>${CURSOR_HOLD}`])
  }

  // A code in a cell has neither.
  takeCommands()
  cursorIn(shown.querySelector("td code"))
  all.forEach(press)
  assert.deepEqual(commands, [])
  assert.ok(row.hidden)

  // A selection has two ends, and each part of it is text with its own rules. One that has
  // a part of a block of code in it has no button.
  const block = shown.querySelector("pre code").firstChild
  for (const ends of [
    [first.firstChild, 1, block, 2],
    [block, 2, first.firstChild, 1],
    [block, 1, end.firstChild, 1],
    // The block is all in the selection, and neither end is in it.
    [first.firstChild, 1, end.firstChild, 1],
  ]) {
    takeCommands()
    select(...ends)
    ;[...all, "code"].forEach(press)
    keyOn(shown, "b", { ctrlKey: true })
    assert.deepEqual(commands, [], String(ends[1]))
    assert.ok(row.hidden)
  }

  // One that has a part of a code in it has the blocks only.
  const span = shown.querySelector("p code").firstChild
  for (const ends of [
    [first.firstChild, 1, span, 2],
    [span, 2, first.lastChild, 1],
  ]) {
    takeCommands()
    select(...ends)
    ;["bold", "italic", "code", "link"].forEach(press)
    assert.deepEqual(commands, [])
    assert.ok(row.hidden)
    press("quote")
    assert.deepEqual(commands, ["indent"])
  }
  // The code is all in the selection: Markdown still has no mark in it.
  takeCommands()
  select(first.firstChild, 0, first.lastChild, 2)
  press("bold")
  assert.deepEqual(commands, ["bold"])

  // One that has a part of a cell in it has no block.
  const cell = shown.querySelector("td").firstChild
  for (const ends of [
    [end.firstChild, 1, cell, 2],
    [cell, 2, end.firstChild, 1],
  ]) {
    takeCommands()
    select(...ends)
    ;["heading", "bullets", "numbers", "quote", "code"].forEach(press)
    assert.deepEqual(commands, [])
    press("italic")
    assert.deepEqual(commands, ["italic"])
  }

  // One that has a part out of the view is not for the keys of the view.
  takeCommands()
  select(end.firstChild, 1, document.body, 0)
  keyOn(shown, "b", { ctrlKey: true })
  keyOn(shown, "k", { ctrlKey: true })
  assert.deepEqual(commands, [])
  assert.ok(row.hidden)

  // HTML has a place for each.
  const html = await visualEditor("notes", "<pre>one</pre>")
  takeCommands()
  cursorIn(html.shown.querySelector("pre"))
  html.press("bold")
  assert.deepEqual(commands, ["bold"])
  // Not for a selection with a part out of the view: not for the key, and not for a button,
  // which would do its work at the place where the cursor was.
  takeCommands()
  html.shown.dispatchEvent(new Event("focus"))
  cursorIn(html.shown.querySelector("pre"))
  document.dispatchEvent(new Event("selectionchange"))
  for (const ends of [
    [html.shown.querySelector("pre").firstChild, 1, document.body, 0],
    [document.body, 0, html.shown.querySelector("pre").firstChild, 1],
  ]) {
    select(...ends)
    keyOn(html.shown, "b", { ctrlKey: true })
    ;["bold", "heading", "link"].forEach(html.press)
    assert.deepEqual(commands, [])
    assert.ok(html.row.hidden)
  }
  // A selection that is all out of the view is no selection of the view: the button is for
  // the place where the cursor was.
  select(document.body, 0, document.body, 0)
  html.press("bold")
  assert.deepEqual(commands, ["bold"])
})

test("keeps the lists and the headings that a quote or a list has around the cursor", async () => {
  const value = "> ## Title\n\n> - item\n\n- a\n  - b\n\n- [x] task\n\nend\n\n1. one\n\n> bare"
  const { input, shown, press } = await visualEditor("body", value)
  const bare = document.createElement("blockquote")
  bare.textContent = "bare"
  shown.lastChild.replaceWith(bare)
  const unquote = (name) => {
    if (name === "outdent") {
      const quote = document.getSelection().anchorNode.parentElement.closest("blockquote")
      quote.replaceWith(...quote.childNodes)
    }
    return true
  }

  // A heading in a quote stays a heading.
  takeCommands(unquote)
  cursorIn(shown.querySelector("blockquote h2"))
  press("quote")
  assert.deepEqual(commands, ["outdent"])
  assert.equal(shown.firstChild.localName, "h2")

  // Text of a quote with no element around it gets a paragraph.
  takeCommands(unquote)
  cursorIn(shown.lastChild)
  press("quote")
  assert.deepEqual(commands, ["outdent", "formatBlock p"])

  // A list in a quote: a browser would take the item out of the list, so the panel takes
  // the quote away.
  takeCommands()
  const item = shown.querySelector("blockquote li")
  cursorIn(item)
  press("quote")
  assert.deepEqual(commands, [])
  assert.ok(item.isConnected && !item.closest("blockquote"))
  assert.ok(
    document.getSelection().anchorNode.parentNode === item ||
      item.contains(document.getSelection().anchorNode),
  )
  assert.ok(input.value.includes("\n\n- item\n\n"), input.value)

  // An item of a list in an item of a list: no command.
  takeCommands()
  cursorIn(shown.querySelector("li li"))
  press("bullets")
  press("numbers")
  assert.deepEqual(commands, [])

  // A selection from an item of a list to a paragraph is no list to take away.
  const task = shown.querySelector("input[type=checkbox]").closest("li")
  const end = [...shown.querySelectorAll("p")].find((part) => text(part) === "end")
  document.getSelection().setBaseAndExtent(task.lastChild, 1, end.firstChild, 1)
  press("bullets")
  assert.deepEqual(commands, ["insertUnorderedList"])

  // The box of a task goes away with its item, and so does the space after it. A browser
  // makes a new paragraph of the item, with a new element for the box.
  const unlist = (name) => {
    if (name === "insertUnorderedList") {
      const lines = [...task.childNodes].map((node) => node.cloneNode(true))
      task.parentElement.after(...lines)
      task.remove()
      document.getSelection().collapse(lines[0].lastChild, 0)
    }
    return true
  }
  takeCommands(unlist)
  // The cursor is before the first word, after the space.
  document.getSelection().collapse(task.querySelector("input").nextSibling, 1)
  press("bullets")
  assert.deepEqual(commands, ["insertUnorderedList", "formatBlock p"])
  assert.ok(shown.querySelector("input[type=checkbox]") === null)
  const made = [...shown.querySelectorAll("p")].find((part) => text(part) === "task")
  assert.equal(made.innerHTML, "task")
  // The cursor is still before that word, and not after the last word of the line before.
  assert.ok(document.getSelection().anchorNode === made.firstChild)
  assert.equal(document.getSelection().anchorOffset, 0)

  // A box that was in no item stays: HTML can have one in a paragraph.
  const html = await visualEditor(
    "notes",
    '<p><input type="checkbox"> free</p><ul><li><input type="checkbox"> task</li></ul>',
  )
  const boxed = html.shown.querySelector("li")
  takeCommands((name) => {
    if (name === "insertUnorderedList") {
      const paragraph = document.createElement("p")
      paragraph.append(...[...boxed.childNodes].map((node) => node.cloneNode(true)))
      boxed.parentElement.replaceWith(paragraph)
      document.getSelection().collapse(paragraph.lastChild, 0)
    }
    return true
  })
  // The cursor is after the box, before the space: it stays on its line.
  document.getSelection().collapse(boxed.lastChild, 0)
  html.press("bullets")
  assert.equal(html.shown.innerHTML, '<p><input type="checkbox"> free</p><p>task</p>')
  assert.ok(document.getSelection().anchorNode === html.shown.lastChild.firstChild)
  assert.equal(document.getSelection().anchorOffset, 0)

  // A browser that keeps the element of the box: the box goes away too.
  const kept = await visualEditor("body", "- [ ] keep")
  const keptItem = kept.shown.querySelector("li")
  takeCommands((name) => {
    if (name === "insertUnorderedList") {
      const paragraph = document.createElement("p")
      paragraph.append(...keptItem.childNodes)
      keptItem.parentElement.replaceWith(paragraph)
      document.getSelection().collapse(paragraph.lastChild, 2)
    }
    return true
  })
  cursorIn(keptItem)
  kept.press("bullets")
  assert.equal(kept.shown.innerHTML, "<p>keep</p>")

  // What a browser does for the button on all the items of a list: one paragraph, with a
  // break between the items, and a new element for each box.
  const unlistAll = (view) => (name) => {
    const list = view.querySelector("ul")
    if (name === "insertUnorderedList") {
      const paragraph = document.createElement("p")
      for (const item of list.children) {
        if (paragraph.firstChild) {
          paragraph.append(document.createElement("br"))
        }
        paragraph.append(...[...item.childNodes].map((node) => node.cloneNode(true)))
      }
      list.replaceWith(paragraph)
      document.getSelection().collapse(paragraph.lastChild, 1)
    }
    return true
  }

  // A box with text before it is no box of a task: it is of the writer of the text.
  const inner = '<ul><li>hello <input type="checkbox" checked=""> rest</li></ul>'
  const own = await visualEditor("notes", inner)
  takeCommands(unlistAll(own.shown))
  cursorIn(own.shown.querySelector("li"))
  own.press("bullets")
  assert.equal(own.shown.innerHTML, '<p>hello <input type="checkbox" checked=""> rest</p>')

  // The box of each item goes away, also the box after a break.
  const two = await visualEditor("body", "- [x] one\n- [ ] two")
  takeCommands(unlistAll(two.shown))
  const [from, to] = two.shown.querySelectorAll("li")
  document.getSelection().setBaseAndExtent(from.lastChild, 1, to.lastChild, 2)
  two.press("bullets")
  assert.equal(two.shown.innerHTML, "<p>one<br>two</p>")
  assert.equal(two.input.value, "one\\\ntwo")
})

test("puts text with its lines in a block of code, and one line in a code", async () => {
  const { shown } = await visualEditor("body", "a `code` b\n\n```\none\n```")
  const paste = (data) => {
    const event = new Event("paste", { bubbles: true, cancelable: true })
    event.clipboardData = { getData: (type) => data[type] ?? "" }

    return shown.dispatchEvent(event)
  }
  const data = { "text/html": "<div><b>x</b></div><p>y</p>", "text/plain": "x\r\n  y\n\nz" }
  takeCommands()

  cursorIn(shown.querySelector("pre code"))
  assert.ok(!paste(data), "the panel takes the paste")
  assert.deepEqual(commands, [
    "insertText x",
    "insertLineBreak",
    "insertText   y",
    "insertLineBreak",
    "insertLineBreak",
    "insertText z",
  ])

  takeCommands()
  cursorIn(shown.querySelector("p code"))
  assert.ok(!paste(data))
  assert.deepEqual(commands, ["insertText x y z"])

  // The text goes to the start of the selection: what the end is in makes no difference.
  const [paragraph] = shown.querySelectorAll("p")
  const block = shown.querySelector("pre code")
  takeCommands()
  document.getSelection().setBaseAndExtent(paragraph.firstChild, 1, block.firstChild, 2)
  assert.ok(!paste(data))
  assert.equal(commands.length, 1)
  assert.ok(commands[0].startsWith("insertHTML "), commands[0])
  // A selection that the user made from its end has the same start.
  takeCommands()
  document.getSelection().setBaseAndExtent(block.firstChild, 2, paragraph.lastChild, 1)
  assert.ok(!paste(data))
  assert.ok(commands[0].startsWith("insertHTML "), commands[0])
  takeCommands()
  document.getSelection().setBaseAndExtent(block.firstChild, 2, shown.lastChild, 0)
  assert.ok(!paste(data))
  assert.equal(commands[0], "insertText x")
  assert.equal(commands.length, 6)

  // A selection with a part out of the view is for the browser.
  takeCommands()
  document.getSelection().setBaseAndExtent(paragraph.firstChild, 1, document.body, 0)
  assert.ok(paste(data), "the panel does not take the paste")
  assert.deepEqual(commands, [])
})

test("puts one line of text in a cell of a Markdown table", async () => {
  const { shown } = await visualEditor("body", "| A |\n| --- |\n| cell |\n\nend")
  const paste = (view, data) => {
    const event = new Event("paste", { bubbles: true, cancelable: true })
    event.clipboardData = { getData: (type) => data[type] ?? "" }

    return view.dispatchEvent(event)
  }
  // A browser can put spaces before each item of a list.
  const data = { "text/html": "<ul><li>x</li><li>y</li></ul>", "text/plain": "    x\n    y\n" }

  // Markdown has no blocks in a cell.
  for (const name of ["td", "th"]) {
    takeCommands()
    cursorIn(shown.querySelector(name))
    assert.ok(!paste(shown, data))
    assert.deepEqual(commands, ["insertText x y"], name)
  }
  takeCommands()
  const end = shown.querySelector("p")
  document
    .getSelection()
    .setBaseAndExtent(shown.querySelector("td").firstChild, 1, end.firstChild, 1)
  assert.ok(!paste(shown, data))
  assert.deepEqual(commands, ["insertText x y"])

  // The spaces of text with one line are a part of it.
  takeCommands()
  cursorIn(shown.querySelector("td"))
  assert.ok(!paste(shown, { "text/plain": " x\t y " }))
  assert.deepEqual(commands, ["insertText  x y "])

  // HTML has them.
  const html = await visualEditor("notes", "<table><tbody><tr><td>cell</td></tr></tbody></table>")
  takeCommands()
  cursorIn(html.shown.querySelector("td"))
  assert.ok(!paste(html.shown, data))
  assert.deepEqual(commands, ["insertHTML <ul><li>x</li><li>y</li></ul>"])
})

test("makes a new line for the Enter key on a selection in a block of code", async () => {
  const { input, shown } = await visualEditor("body", "```\none two\n```\n\nend")
  const code = shown.querySelector("pre code")
  const end = shown.querySelector("p")
  takeCommands()

  // A selection with an end out of the block is for the browser.
  document.getSelection().setBaseAndExtent(code.firstChild, 1, end.firstChild, 1)
  assert.ok(keyOn(shown, "Enter"), "the key is for the browser")
  document.getSelection().setBaseAndExtent(end.firstChild, 1, code.firstChild, 1)
  assert.ok(keyOn(shown, "Enter"), "the key is for the browser")
  assert.deepEqual(commands, [])
  end.remove()

  // With words selected, the key is a new line in the place of the words.
  cursorIn(code, true)
  assert.ok(!keyOn(shown, "Enter"), "the panel takes the key")
  assert.deepEqual(commands, ["insertLineBreak"])
  assert.equal(shown.querySelectorAll("pre").length, 1)

  // On an empty line at the end, the key with Shift makes a line, and so does the key on
  // spaces that the user selected there. Only the key alone leaves the block.
  takeCommands()
  code.replaceChildren("one\n", document.createElement("br"))
  document.getSelection().collapse(code, 1)
  assert.ok(!keyOn(shown, "Enter", { shiftKey: true }))
  code.replaceChildren("one\n\n", "  ")
  document.getSelection().setBaseAndExtent(code.firstChild, 5, code.lastChild, 2)
  assert.ok(!keyOn(shown, "Enter"))
  // An empty line with a line after it is not the end of the block: not with an empty line
  // after it, and not with spaces.
  code.replaceChildren("one\n\n\n")
  document.getSelection().collapse(code.firstChild, 4)
  assert.ok(!keyOn(shown, "Enter"))
  code.replaceChildren("one\n", "  ")
  document.getSelection().collapse(code.firstChild, 4)
  assert.ok(!keyOn(shown, "Enter"))
  assert.deepEqual(commands, Array(4).fill("insertLineBreak"))
  assert.equal(shown.querySelectorAll("p").length, 0)
  code.replaceChildren("one two")

  // A cursor after the end of the last line is at the end of that line: the key makes a
  // line, and does not leave the block.
  const html = await visualEditor("notes", "<pre><code>one\n</code></pre>")
  takeCommands()
  cursorIn(html.shown.querySelector("code"))
  assert.ok(!keyOn(html.shown, "Enter"))
  assert.deepEqual(commands, ["insertLineBreak"])
  assert.equal(html.shown.querySelectorAll("p").length, 0)

  // The only line of a block, with no text: the key leaves the block, as it leaves a list at
  // an item with no text.
  const fresh = await visualEditor("body", "```\n```")
  takeCommands()
  document.getSelection().collapse(fresh.shown.querySelector("pre code"), 0)
  assert.ok(!keyOn(fresh.shown, "Enter"))
  assert.deepEqual(commands, [])
  assert.equal(fresh.shown.innerHTML, "<p><br></p>")
  assert.equal(fresh.input.value, "")

  // A block with no line left is no block: the paragraph takes its place.
  const block = document.createElement("pre")
  block.append(document.createElement("br"), document.createElement("br"))
  shown.replaceChildren(block)
  document.getSelection().collapse(block, 1)
  assert.ok(!keyOn(shown, "Enter"))
  assert.equal(shown.innerHTML, "<p><br></p>")
  assert.equal(input.value, "")
})

test("does not change a text that the page locks", async () => {
  mock.api = createMockApi()
  mock.api.articles[0].body = "- one"
  const panel = await mount("/api/articles", {
    ...config,
    fieldConfig: { body: { inputOptions: { readonly: true } }, notes: { visual: false } },
  })
  await click(panel, rows(panel)[0], "Edit")
  const editor = editorOf(panel, "body")
  const { input, shown, toggle, note } = parts(editor)
  const before = input.value
  const marks = () => [...editor.querySelectorAll("[data-action^=mark-]")]

  // As text: the buttons and the keys of the bar do nothing.
  assert.ok(marks().every((button) => button.disabled))
  assert.equal(toggle.tabIndex, 0, "the one button that works is the stop of the Tab key")
  input.setSelectionRange(2, 5)
  keyOn(input, "b", { ctrlKey: true })
  // At the end of an item of a list, where the key makes the next item.
  input.setSelectionRange(before.length, before.length)
  keyOn(input, "Enter")
  assert.equal(input.value, before)

  // As the reader sees it: the view does not change, and needs no reason for that.
  toggle.click()
  assert.equal(editor.dataset.mode, "preview")
  assert.notEqual(shown.contentEditable, "true")
  assert.equal(shown.getAttribute("aria-readonly"), "true")
  // It takes the focus, as a text box that the page locks does.
  assert.equal(shown.tabIndex, 0)
  assert.ok(!shown.hasAttribute("aria-disabled"))
  assert.ok(note.hidden)
  toggle.click()
  assert.ok(marks().every((button) => button.disabled))

  // A text box that is not locked has its buttons.
  assert.ok(
    [...editorOf(panel, "notes").querySelectorAll("[data-action^=mark-]")].every(
      (button) => !button.disabled,
    ),
  )
})

test("shows the view again when the page locks the text box", async () => {
  const { panel, editor, input, shown } = await visualEditor("body", "One [link](doc)")
  assert.equal(editor.dataset.mode, "visual")

  // The text is the same, and what the page says of the text box is not.
  input.readOnly = true
  panel.requestUpdate()
  await settle(panel)
  assert.equal(editor.dataset.mode, "preview")
  assert.notEqual(shown.contentEditable, "true")
  assert.ok([...editor.querySelectorAll("[data-action^=mark-]")].every((button) => button.disabled))
  assert.equal(shown.tabIndex, 0)
  assert.equal(shown.getAttribute("aria-readonly"), "true")
  assert.ok(!shown.querySelector("a").hasAttribute("tabindex"), "a link of a text is a stop")

  // A text box that is off takes no focus, and the view says that it is off. Nor do its
  // links.
  input.disabled = true
  panel.requestUpdate()
  await settle(panel)
  assert.ok(!shown.hasAttribute("tabindex"))
  assert.equal(shown.getAttribute("aria-disabled"), "true")
  assert.equal(shown.querySelector("a").getAttribute("tabindex"), "-1")
  assert.ok(!shown.hasAttribute("aria-readonly"))
  assert.notEqual(shown.contentEditable, "true")

  // The page gives the text box back.
  input.disabled = false
  input.readOnly = false
  panel.requestUpdate()
  await settle(panel)
  assert.equal(editor.dataset.mode, "visual")
  assert.equal(shown.contentEditable, "true")
  assert.equal(shown.tabIndex, 0)
  assert.equal(shown.getAttribute("aria-readonly"), "false")
  assert.ok(!shown.hasAttribute("aria-disabled"))
})

test("gives the settings of the page back when the page locks a view with the focus", async () => {
  const { panel, input, shown } = await visualEditor("body", "One")
  takeCommands()
  document.queryCommandValue = () => "div"
  document.queryCommandState = () => true

  shown.dispatchEvent(new Event("focus"))
  assert.deepEqual(separators, ["p"])
  // The view keeps the focus, and is no editor now: the browser has no word for that.
  // Some browsers take a setting only with the focus in an editor.
  const editable = []
  const take = document.execCommand
  document.execCommand = (...given) => {
    editable.push(shown.contentEditable)

    return take(...given)
  }
  input.readOnly = true
  panel.requestUpdate()
  await settle(panel)
  assert.deepEqual(separators, ["p", "div"])
  assert.deepEqual(styles, ["false", "true"])
  assert.deepEqual(editable, ["true", "true"])
  assert.notEqual(shown.contentEditable, "true")
  delete document.queryCommandValue
  delete document.queryCommandState
})

test("takes the settings of the page for the view with the focus, and gives them back", async () => {
  const one = await visualEditor("body", "One")
  const other = parts(editorOf(one.panel, "notes"))
  other.toggle.click()
  takeCommands()
  document.queryCommandValue = () => "div"
  document.queryCommandState = () => true

  one.shown.dispatchEvent(new Event("focus"))
  assert.deepEqual(separators, ["p"])
  assert.deepEqual(styles, ["false"])
  // The focus goes to the other view with no word of the browser to the first: the settings
  // go back for the first, and the other takes them.
  other.shown.dispatchEvent(new Event("focus"))
  assert.deepEqual(separators, ["p", "div", "p"])
  assert.deepEqual(styles, ["false", "true", "false"])

  // The mode goes away with the focus in the view.
  other.toggle.click()
  assert.deepEqual(separators, ["p", "div", "p", "div"])
  assert.deepEqual(styles, ["false", "true", "false", "true"])
  other.shown.dispatchEvent(new Event("blur"))
  assert.equal(separators.length, 4, "nothing to give back")

  // Another editor changed the setting while the focus was away: the view takes it again.
  one.shown.dispatchEvent(new Event("focus"))
  one.shown.dispatchEvent(new Event("focus"))
  assert.deepEqual(separators.slice(4), ["p", "p"])

  // The view goes out of the page with the focus in it.
  // The button of the form: the row of a link has one with the same name.
  form(one.panel).querySelector(":scope > button[type=button]").click()
  await settle(one.panel)
  await new Promise((done) => setTimeout(done))
  assert.deepEqual(separators.slice(4), ["p", "p", "div"])
  delete document.queryCommandValue
  delete document.queryCommandState
})

test("does the work of a button at the place where the cursor was", async () => {
  const { shown, press } = await visualEditor("body", "One\n\nTwo\n\nThree")
  const [first] = shown.querySelectorAll("p")
  takeCommands()

  // The browser tells of each place of the cursor while the view has the focus.
  shown.dispatchEvent(new Event("focus"))
  document.getSelection().collapse(first.firstChild, 2)
  document.dispatchEvent(new Event("selectionchange"))
  // The focus leaves the view, and a browser takes the selection away.
  document.getSelection().removeAllRanges()
  document.dispatchEvent(new Event("selectionchange"))
  shown.dispatchEvent(new Event("blur"))

  press("heading")
  const { anchorNode, anchorOffset } = document.getSelection()
  assert.ok(anchorNode === first.firstChild)
  assert.equal(anchorOffset, 2)
  assert.deepEqual(commands, ["formatBlock h2"])

  // A browser can move the cursor when the view gets the focus: the selection that was
  // there stays.
  takeCommands()
  const focus = shown.focus
  shown.focus = () => document.getSelection().collapse(shown, 0)
  document.getSelection().setBaseAndExtent(first.firstChild, 1, first.firstChild, 3)
  press("bold")
  shown.focus = focus
  const selection = document.getSelection()
  assert.ok(selection.anchorNode === first.firstChild && selection.focusNode === first.firstChild)
  assert.deepEqual([selection.anchorOffset, selection.focusOffset], [1, 3])
  assert.deepEqual(commands, ["bold"])
})

test("keeps the cursor when it takes away an element that a browser wrote a style with", async () => {
  const { input, shown } = await visualEditor("body", "One")
  const paragraph = shown.querySelector("p")
  const span = document.createElement("span")
  span.style.fontWeight = "400"
  span.append(document.createElement("br"))
  paragraph.replaceChildren("One", span)
  // The cursor is in the element that goes away, not in a text of it.
  document.getSelection().collapse(span, 0)

  typed(shown)
  assert.equal(paragraph.innerHTML, "One<br>")
  const { anchorNode, anchorOffset } = document.getSelection()
  assert.ok(anchorNode === paragraph)
  assert.equal(anchorOffset, 1)
  assert.equal(input.value, "One")
})

test("reads the text when the user has composed a character, not before", async () => {
  const { panel, input, shown } = await visualEditor("body", "One")
  let inputs = 0
  form(panel).addEventListener("input", () => inputs++)
  const composing = () =>
    shown.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true }))

  shown.querySelector("p").textContent = "One k"
  composing()
  shown.querySelector("p").textContent = "One か"
  composing()
  assert.equal(input.value, "One")
  assert.equal(inputs, 0)

  shown.dispatchEvent(new Event("compositionend", { bubbles: true }))
  assert.equal(input.value, "One か")
  assert.equal(inputs, 1)

  // A browser can end the text that the user composes when the focus leaves the view.
  shown.querySelector("p").textContent = "One かな"
  shown.dispatchEvent(new Event("blur"))
  assert.equal(input.value, "One かな")
})

// The test DOM has no `Selection.modify`. This one takes the selection one character on or
// back in the text of the page, as a browser does in a text from left to right.
const moves = []
function modify(alter, way) {
  moves.push(way)
  const forward = way === "forward" || way === "right"
  const texts = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    texts.push(text)
  }
  let i = texts.indexOf(this.focusNode)
  let at = this.focusOffset
  while (i !== -1 && (forward ? at >= texts[i].length : at <= 0)) {
    i += forward ? 1 : -1
    if (!texts[i]) {
      return
    }
    at = forward ? 0 : texts[i].length
  }
  if (i !== -1) {
    this.setBaseAndExtent(this.anchorNode, this.anchorOffset, texts[i], at + (forward ? 1 : -1))
  }
}

test("goes past the text that holds the cursor, and gives none to another page", async (t) => {
  const { shown } = await visualEditor("body", "One")
  const Selection = document.getSelection().constructor
  Selection.prototype.modify = modify
  t.after(() => delete Selection.prototype.modify)
  const paragraph = shown.querySelector("p")
  // A browser puts that text in a text of its own, after the code.
  const code = Object.assign(document.createElement("code"), { textContent: "b" })
  const held = document.createTextNode(CURSOR_HOLD)
  paragraph.replaceChildren("a ", code, held, " c")
  const [first, , , last] = paragraph.childNodes
  const place = () => {
    const { anchorNode, anchorOffset, isCollapsed } = document.getSelection()

    return isCollapsed ? [anchorNode, anchorOffset] : null
  }

  // A key that goes back starts before that text, and a key that goes on starts after it:
  // from that text, from the code before it, and from the text after it.
  for (const [name, from, to] of [
    ["Backspace", [held, 1], [held, 0]],
    ["ArrowLeft", [held, 1], [held, 0]],
    ["Backspace", [last, 0], [held, 0]],
    ["ArrowLeft", [last, 0], [held, 0]],
    ["Delete", [held, 0], [held, 1]],
    ["ArrowRight", [held, 0], [held, 1]],
    ["Delete", [code.firstChild, 1], [held, 1]],
    ["ArrowRight", [code.firstChild, 1], [held, 1]],
    // With another character beside the cursor, the cursor stays.
    ["Backspace", [last, 1], [last, 1]],
    ["ArrowRight", [first, 0], [first, 0]],
    ["Delete", [code.firstChild, 0], [code.firstChild, 0]],
    // Another key is not a key over that text.
    ["ArrowUp", [held, 1], [held, 1]],
  ]) {
    document.getSelection().collapse(...from)
    assert.ok(keyOn(shown, name), "the key is for the browser")
    const [node, at] = place()
    assert.ok(node === to[0], `${name} from ${from[0].textContent}`)
    assert.equal(at, to[1], `${name} from ${from[0].textContent}`)
  }
  // The arrows go by what the user sees, so the browser gets them as left and right.
  assert.deepEqual([...new Set(moves)].sort(), ["backward", "forward", "left", "right"])

  // Not a key with a selection, and not a key with the Alt key.
  moves.length = 0
  document.getSelection().setBaseAndExtent(last, 0, last, 1)
  keyOn(shown, "Backspace")
  document.getSelection().collapse(last, 0)
  keyOn(shown, "Backspace", { altKey: true })
  assert.deepEqual(moves, [])

  // A view with no such text: the browser gets no question.
  held.remove()
  document.getSelection().collapse(last, 0)
  keyOn(shown, "Backspace")
  assert.deepEqual(moves, [])
  code.after(held)

  // What the user copies has none of it.
  const copied = {}
  const copy = (type = "copy") => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    event.clipboardData = { setData: (type, data) => (copied[type] = data) }

    return shown.dispatchEvent(event)
  }
  takeCommands()
  document.getSelection().selectAllChildren(paragraph)
  assert.ok(!copy(), "the panel writes what goes to the other page")
  assert.equal(copied["text/html"], "a <code>b</code> c")
  assert.ok(!copied["text/plain"].includes(CURSOR_HOLD))
  assert.deepEqual(commands, [])
  // What the user cuts goes away too.
  assert.ok(!copy("cut"))
  assert.deepEqual(commands, ["delete"])

  // A selection with none of it is for the browser.
  document.getSelection().selectAllChildren(paragraph.querySelector("code"))
  assert.ok(copy())
  assert.ok(copy("cut"))
})

test("puts no text that holds the cursor in a text that has that character", async () => {
  const value = `a${CURSOR_HOLD}b word`
  const { input, shown, press } = await visualEditor("body", value)
  takeCommands()

  cursorIn(shown.querySelector("p"), true)
  press("code")
  assert.deepEqual(commands, [`insertHTML <code>a${CURSOR_HOLD}b word</code>`])
  // Each one in the text is of the writer of the text, and stays.
  shown.querySelector("p").append("!")
  typed(shown)
  assert.equal(input.value, `a${CURSOR_HOLD}b word!`)
})

test("does not go past a character of the writer that is as the text that holds the cursor", async (t) => {
  const { shown } = await visualEditor("body", `a${CURSOR_HOLD}b`)
  const Selection = document.getSelection().constructor
  Selection.prototype.modify = modify
  t.after(() => delete Selection.prototype.modify)

  moves.length = 0
  document.getSelection().collapse(shown.querySelector("p").firstChild, 2)
  assert.ok(keyOn(shown, "Backspace"))
  assert.deepEqual(moves, [])
  assert.equal(document.getSelection().anchorOffset, 2)
})

test("says in the view what the text box says of the field", async () => {
  mock.api = createMockApi()
  mock.api.handle = ((handle) => (request) =>
    request.method === "PATCH"
      ? new Response(JSON.stringify({ errors: { body: ["is too short"] } }), {
          status: 422,
          headers: { "Content-Type": "application/json" },
        })
      : handle(request))(mock.api.handle)
  const panel = await mount("/api/articles", {
    ...config,
    fieldConfig: { body: { visual: "first", inputOptions: { required: true } } },
  })
  await click(panel, rows(panel)[0], "Edit")
  const { input, shown } = parts(editorOf(panel, "body"))
  assert.equal(shown.getAttribute("aria-required"), "true")
  assert.ok(!shown.hasAttribute("aria-invalid"))

  shown.querySelector("h1").append("!")
  typed(shown)
  await submit(panel, form(panel))
  assert.equal(shown.getAttribute("aria-invalid"), "true")
  assert.equal(shown.getAttribute("aria-describedby"), input.getAttribute("aria-describedby"))
  assert.equal(
    text(document.getElementById(shown.getAttribute("aria-describedby"))),
    "is too short",
  )

  // A click on the label of the field is a click on the text box, which the view hides.
  takeCommands()
  input.dispatchEvent(new Event("click", { bubbles: true }))
  assert.ok(document.activeElement === shown)
})

test("opens the view of a field in a dialog with the focus in it", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/articles", {
    ...config,
    inlineEdit: true,
    fieldConfig: { body: { visual: "first" } },
  })
  takeCommands()

  rows(panel)[0].querySelector('td[data-inline="body"]').click()
  await settle(panel)
  const dialog = panel.querySelector(":scope > dialog.dp-inline-dialog")
  const { shown, row } = parts(dialog.querySelector(".dp-editor"))
  assert.equal(dialog.querySelector(".dp-editor").dataset.mode, "visual")
  assert.ok(document.activeElement === shown)
  // The text box had no height yet, so the view has the height of its styles.
  assert.equal(shown.style.minHeight, "")

  // An address that the user writes and cancels is no change of the value.
  cursorIn(shown.querySelector("p"))
  keyOn(shown, "k", { ctrlKey: true })
  const address = row.querySelector("input")
  address.value = "https://e.com"
  address.dispatchEvent(new Event("input", { bubbles: true }))
  keyOn(address, "Escape")
  assert.ok(!panel._inlineDirty)

  // The dialog closes by itself for the Escape key, and the browser takes the focus away
  // before it says so. The focus goes back to the value.
  document.body.tabIndex = -1
  document.body.focus()
  dialog.open = false
  dialog.dispatchEvent(new Event("close"))
  await settle(panel)
  assert.ok(document.activeElement === rows(panel)[0].querySelector('td[data-inline="body"]'))
  document.body.removeAttribute("tabindex")
})

test("gives the focus to a view that shows a text that the visual mode cannot keep", async () => {
  mock.api = createMockApi()
  // A heading with no text has no place in the view.
  mock.api.articles[0].body = "##\n\nend"
  const panel = await mount("/api/articles", {
    ...config,
    inlineEdit: true,
    fieldConfig: { body: { visual: "first" } },
  })

  rows(panel)[0].querySelector('td[data-inline="body"]').click()
  await settle(panel)
  const dialog = panel.querySelector(":scope > dialog.dp-inline-dialog")
  const { shown, note } = parts(dialog.querySelector(".dp-editor"))
  assert.equal(dialog.querySelector(".dp-editor").dataset.mode, "preview")
  assert.ok(!note.hidden)
  assert.notEqual(shown.contentEditable, "true")
  // The view is the text box of the field, and the first stop of the dialog.
  assert.ok(document.activeElement === shown)
})

test("starts a new form at the view of a field that opens in the visual mode", async () => {
  mock.api = createMockApi()
  const host = document.createElement("dialog")
  document.body.append(host)
  host.open = true
  const panel = place("/api/articles", {
    ...config,
    mode: "create",
    createFields: ["body", "title"],
    fieldConfig: { body: { visual: "first" } },
  })
  // The panel is in a dialog that the page opened.
  host.append(panel)
  await settle(panel)

  const view = panel.querySelector(".dp-editor-preview")
  assert.equal(view.contentEditable, "true")
  // Not the text box that the view hides, and not the address of a link, which shows nothing.
  assert.ok(document.activeElement === view)
  host.remove()
})

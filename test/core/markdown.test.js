// The Markdown of a rich text field, as HTML.

import assert from "node:assert/strict"
import { test } from "node:test"

import { escapeHtml, markdownToHtml, safeUrl } from "../../src/core/markdown.js"

// The HTML of a text, on one line.
const html = (text) => markdownToHtml(text).replace(/\n/g, "").trim()
const lines = (...list) => list.join("\n")

test("makes paragraphs, with the breaks of their lines", () => {
  assert.equal(markdownToHtml("one\ntwo\n\nthree"), "<p>one\ntwo</p>\n<p>three</p>\n")
  assert.equal(markdownToHtml("one  \ntwo"), "<p>one<br>\ntwo</p>\n")
  assert.equal(markdownToHtml("one\\\ntwo"), "<p>one<br>\ntwo</p>\n")
  assert.equal(markdownToHtml("  one \n   two  "), "<p>one\ntwo</p>\n")
  assert.equal(markdownToHtml("a\r\nb\rc"), "<p>a\nb\nc</p>\n")
})

test("gives no HTML for no text", () => {
  for (const nothing of ["", null, undefined, "\n\n  \n"]) {
    assert.equal(markdownToHtml(nothing), "")
  }
  assert.equal(html(0), "<p>0</p>")
})

test("makes headings, with marks before the text or a line below it", () => {
  assert.equal(html("# One"), "<h1>One</h1>")
  assert.equal(html("###### Six ######"), "<h6>Six</h6>")
  assert.equal(html("## With a # mark"), "<h2>With a # mark</h2>")
  assert.equal(html("#"), "<h1></h1>")
  assert.equal(html("#Not one"), "<p>#Not one</p>")
  assert.equal(html("####### Seven"), "<p>####### Seven</p>")
  assert.equal(html("Title\n====="), "<h1>Title</h1>")
  assert.equal(html("Two\nlines\n---"), "<h2>Twolines</h2>")
  assert.equal(html("# *Strong* `code`"), "<h1><em>Strong</em> <code>code</code></h1>")
})

test("makes emphasis as CommonMark does", () => {
  assert.equal(html("*a* _b_"), "<p><em>a</em> <em>b</em></p>")
  assert.equal(html("**a** __b__"), "<p><strong>a</strong> <strong>b</strong></p>")
  assert.equal(html("***a***"), "<p><em><strong>a</strong></em></p>")
  assert.equal(html("*a **b** c*"), "<p><em>a <strong>b</strong> c</em></p>")
  assert.equal(html("**a *b* c**"), "<p><strong>a <em>b</em> c</strong></p>")
  assert.equal(html("~~gone~~ and ~not~"), "<p><del>gone</del> and ~not~</p>")
  // A mark with no pair, or with a space on the wrong side, is text.
  assert.equal(html("*a and **b"), "<p>*a and **b</p>")
  assert.equal(html("2 * 3 * 4"), "<p>2 * 3 * 4</p>")
  assert.equal(html("a * b* c"), "<p>a * b* c</p>")
  // An underline in a word is part of the word.
  assert.equal(html("snake_case_name and _x_"), "<p>snake_case_name and <em>x</em></p>")
  assert.equal(html("*(a)* and _(b)_"), "<p><em>(a)</em> and <em>(b)</em></p>")
  assert.equal(html("**a*"), "<p>*<em>a</em></p>")
})

test("makes spans of code, which keep their marks", () => {
  assert.equal(html("`a *b* <c>`"), "<p><code>a *b* &lt;c&gt;</code></p>")
  assert.equal(html("`` a ` b ``"), "<p><code>a ` b</code></p>")
  assert.equal(html("a ` b"), "<p>a ` b</p>")
  assert.equal(html("`a\nb`"), "<p><code>a b</code></p>")
})

test("makes blocks of code from fences, with the language as a class", () => {
  assert.equal(
    markdownToHtml("```js\nconst a = 1 < 2\n\n  *b*\n```\nafter"),
    '<pre><code class="language-js">const a = 1 &lt; 2\n\n  *b*\n</code></pre>\n<p>after</p>\n',
  )
  assert.equal(markdownToHtml("~~~\n# no heading\n~~~"), "<pre><code># no heading\n</code></pre>\n")
  // A fence with no end takes the rest of the text.
  assert.equal(markdownToHtml("```\na\nb"), "<pre><code>a\nb\n</code></pre>\n")
  // The end of its last line is no line of the code. A line with no text after it is one.
  assert.equal(markdownToHtml("```\na\n"), "<pre><code>a\n</code></pre>\n")
  assert.equal(markdownToHtml("```\na\r\n\r\n"), "<pre><code>a\n\n</code></pre>\n")
  assert.equal(markdownToHtml("```\n"), "<pre><code></code></pre>\n")
  // A longer fence holds a shorter one.
  assert.equal(markdownToHtml("````\n```\n````"), "<pre><code>```\n</code></pre>\n")
  assert.equal(html('```"><script>\nx\n```'), "<pre><code>x</code></pre>")
  // Text with spaces before it is no code.
  assert.equal(html("    not code"), "<p>not code</p>")
})

test("makes lists, tight and loose, with lists in them", () => {
  assert.equal(html("- a\n- b"), "<ul><li>a</li><li>b</li></ul>")
  assert.equal(html("* a\n+ b"), "<ul><li>a</li></ul><ul><li>b</li></ul>")
  assert.equal(html("1. a\n2. b"), "<ol><li>a</li><li>b</li></ol>")
  assert.equal(html("3) a\n4) b"), '<ol start="3"><li>a</li><li>b</li></ol>')
  assert.equal(
    html("- a\n  - b\n  - c\n- d"),
    "<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul>",
  )
  // A blank line between two items makes each item a paragraph.
  assert.equal(html("- a\n\n- b"), "<ul><li><p>a</p></li><li><p>b</p></li></ul>")
  assert.equal(html("- a\n\n  more\n- b"), "<ul><li><p>a</p><p>more</p></li><li><p>b</p></li></ul>")
  // A line with no spaces before it goes on with the item.
  assert.equal(html("- a\nstill a\n- b"), "<ul><li>astill a</li><li>b</li></ul>")
  assert.equal(
    html("1. a\n   ```\n   code\n   ```"),
    "<ol><li>a<pre><code>code</code></pre></li></ol>",
  )
})

test("makes the boxes of a list of tasks", () => {
  assert.equal(
    html("- [ ] open\n- [x] done\n- [X] done too\n- [y] no box"),
    '<ul><li><input type="checkbox" disabled> open</li>' +
      '<li><input type="checkbox" disabled checked> done</li>' +
      '<li><input type="checkbox" disabled checked> done too</li><li>[y] no box</li></ul>',
  )
  assert.equal(
    html("- [ ] a\n\n- [x] b"),
    '<ul><li><p><input type="checkbox" disabled> a</p></li>' +
      '<li><p><input type="checkbox" disabled checked> b</p></li></ul>',
  )
})

test("ends a paragraph at a list only when the list is clear", () => {
  assert.equal(html("text\n- a"), "<p>text</p><ul><li>a</li></ul>")
  assert.equal(html("text\n1. a"), "<p>text</p><ol><li>a</li></ol>")
  // A number that is not 1, or a marker with no text, is of the paragraph.
  assert.equal(html("born in\n1986. A year"), "<p>born in1986. A year</p>")
  assert.equal(html("text\n-"), "<h2>text</h2>")
  assert.equal(html("text\n*"), "<p>text*</p>")
})

test("makes quotes, with blocks in them", () => {
  assert.equal(html("> a\n> b"), "<blockquote><p>ab</p></blockquote>")
  assert.equal(html("> a\nb\n\nc"), "<blockquote><p>ab</p></blockquote><p>c</p>")
  assert.equal(
    html("> # Title\n>\n> - item\n> > deep"),
    "<blockquote><h1>Title</h1><ul><li>item</li></ul><blockquote><p>deep</p></blockquote></blockquote>",
  )
  assert.equal(html(">no space"), "<blockquote><p>no space</p></blockquote>")
})

test("makes rules", () => {
  assert.equal(html("a\n\n---\n\nb"), "<p>a</p><hr><p>b</p>")
  assert.equal(html("***\n* * *\n___"), "<hr><hr><hr>")
  assert.equal(html("a\n***\nb"), "<p>a</p><hr><p>b</p>")
  assert.equal(html("--"), "<p>--</p>")
})

test("makes tables, with the sides of their columns", () => {
  assert.equal(
    html(lines("| a | b | c |", "|:--|:-:|--:|", "| 1 | 2 | 3 |", "| *x* | `y` |")),
    '<table><thead><tr><th align="left">a</th><th align="center">b</th>' +
      '<th align="right">c</th></tr></thead><tbody>' +
      '<tr><td align="left">1</td><td align="center">2</td><td align="right">3</td></tr>' +
      '<tr><td align="left"><em>x</em></td><td align="center"><code>y</code></td>' +
      '<td align="right"></td></tr></tbody></table>',
  )
  assert.equal(
    html("a | b\n--|--\n1 \\| 2 | 3"),
    "<table><thead><tr><th>a</th><th>b</th></tr></thead>" +
      "<tbody><tr><td>1 | 2</td><td>3</td></tr></tbody></table>",
  )
  assert.equal(
    html("text\na | b\n--|--\n\nafter"),
    "<p>text</p><table><thead><tr><th>a</th><th>b</th></tr></thead></table><p>after</p>",
  )
  // The line below the heads has as many cells as the heads.
  assert.equal(html("a | b\n--|--|--\nc"), "<p>a | b--|--|--c</p>")
})

test("makes links and images", () => {
  assert.equal(html("[a](https://x.test)"), '<p><a href="https://x.test">a</a></p>')
  assert.equal(
    html('[a *b*](/path "The title")'),
    '<p><a href="/path" title="The title">a <em>b</em></a></p>',
  )
  assert.equal(html("[a](<with space>)"), '<p><a href="with space">a</a></p>')
  assert.equal(html("[a](x(y)z)"), '<p><a href="x(y)z">a</a></p>')
  assert.equal(html("[a [b] c](x)"), '<p><a href="x">a [b] c</a></p>')
  assert.equal(html("[a]()"), '<p><a href="">a</a></p>')
  assert.equal(html("[a] (x) and [b]"), "<p>[a] (x) and [b]</p>")
  assert.equal(
    html('![an *image*](/i.png "Title")'),
    '<p><img src="/i.png" alt="an image" title="Title"></p>',
  )
  assert.equal(
    html("[![alt](/i.png)](/page)"),
    '<p><a href="/page"><img src="/i.png" alt="alt"></a></p>',
  )
  // A link has no link in it.
  assert.equal(html("[a [b](y) c](x)"), '<p><a href="x">a [b](y) c</a></p>')
})

test("keeps an entity in the text of an image, and makes no link in a link", () => {
  assert.equal(
    html('![Tom &amp; Jerry &copy; <b> "x"](/i.png)'),
    '<p><img src="/i.png" alt="Tom &amp; Jerry &copy; &lt;b&gt; &quot;x&quot;"></p>',
  )
  assert.equal(html("![*a* `b` **c**](/i.png)"), '<p><img src="/i.png" alt="a b c"></p>')
  assert.equal(
    html("[see <https://a.test> and <a@b.test>](https://b.test)"),
    '<p><a href="https://b.test">see &lt;https://a.test&gt; and &lt;a@b.test&gt;</a></p>',
  )
  assert.equal(
    html("[see https://a.test](https://b.test)"),
    '<p><a href="https://b.test">see https://a.test</a></p>',
  )
})

test("makes links of bare addresses", () => {
  assert.equal(
    html("See https://x.test/a?b=1, or <https://y.test>."),
    '<p>See <a href="https://x.test/a?b=1">https://x.test/a?b=1</a>, or ' +
      '<a href="https://y.test">https://y.test</a>.</p>',
  )
  assert.equal(
    html("(https://x.test/a_(b)) <me@x.test>"),
    '<p>(<a href="https://x.test/a_(b)">https://x.test/a_(b)</a>) ' +
      '<a href="mailto:me@x.test">me@x.test</a></p>',
  )
  assert.equal(html("xhttps://x.test"), "<p>xhttps://x.test</p>")
  assert.equal(html("`https://x.test`"), "<p><code>https://x.test</code></p>")
})

test("shows HTML as text", () => {
  assert.equal(
    html('<script>alert(1)</script> <b onclick="x">b</b>'),
    "<p>&lt;script&gt;alert(1)&lt;/script&gt; &lt;b onclick=&quot;x&quot;&gt;b&lt;/b&gt;</p>",
  )
  assert.equal(
    html("a & b &amp; &copy; &#169; &#xA9; &nope"),
    "<p>a &amp; b &amp; &copy; &#169; &#xA9; &amp;nope</p>",
  )
  assert.equal(html("<div>\n*a*\n</div>"), "<p>&lt;div&gt;<em>a</em>&lt;/div&gt;</p>")
})

test("leaves out an address that can run a script", () => {
  assert.equal(html("[a](javascript:alert(1))"), "<p>a</p>")
  assert.equal(html("[a](JaVaScRiPt:alert(1))"), "<p>a</p>")
  assert.equal(html("[a](  javascript:alert(1))"), "<p>a</p>")
  assert.equal(html("[a](java\tscript:alert)"), "<p>[a](java\tscript:alert)</p>")
  assert.equal(html("[a](data:text/html,x) [b](vbscript:x)"), "<p>a b</p>")
  assert.equal(html("![a](javascript:x) ![b](data:image/png;base64,AA)"), "<p>a b</p>")
  assert.equal(html("<javascript:alert(1)>"), "<p>javascript:alert(1)</p>")
  assert.equal(
    html("[a](mailto:me@x.test) [b](tel:+1)"),
    '<p><a href="mailto:me@x.test">a</a> <a href="tel:+1">b</a></p>',
  )
  // The marks of an attribute cannot end it.
  assert.equal(html('[a](x"y "t\\"<>")'), '<p><a href="x&quot;y" title="t&quot;&lt;&gt;">a</a></p>')
})

test("takes the backslash before a mark as the mark itself", () => {
  assert.equal(html("\\*a\\* \\# \\[b\\](c) \\\\ \\a"), "<p>*a* # [b](c) \\ \\a</p>")
  assert.equal(html("\\# no heading"), "<p># no heading</p>")
})

test("stays whole for text that is deep", () => {
  const deep = "> ".repeat(200) + "text"
  assert.match(markdownToHtml(deep), /text/)
  const list = Array.from({ length: 60 }, (_, i) => `${"  ".repeat(i)}- a`).join("\n")
  assert.match(markdownToHtml(list), /<ul>/)

  // The most elements that are open at one place of the HTML.
  const depth = (text, tag) => {
    let now = 0
    let most = 0
    for (const [mark] of markdownToHtml(text).matchAll(new RegExp(`</?${tag}\\b`, "g"))) {
      now += mark.startsWith("</") ? -1 : 1
      most = Math.max(most, now)
    }

    return most
  }
  // Emphasis, images and quotes go as deep as a person writes them, and no deeper: the
  // marks after that are text, and the program does not run out of stack.
  assert.equal(depth("*a ".repeat(20) + "b" + " a*".repeat(20), "em"), 20)
  assert.equal(depth("*a ".repeat(5000) + "b" + " a*".repeat(5000), "em"), 32)
  assert.equal(depth("*".repeat(5000) + "a" + "*".repeat(5000), "strong"), 32)
  assert.equal(depth("~~a ".repeat(5000) + "b" + " a~~".repeat(5000), "del"), 32)
  assert.equal(depth("> ".repeat(5000) + "a", "blockquote"), 16)
  const images = markdownToHtml("![".repeat(5000) + "x" + "](a)".repeat(5000))
  assert.equal(images.match(/<img/g).length, 1)
  assert.match(images, /alt="!\[!\[/)
  assert.match(markdownToHtml("[![".repeat(3000) + "x" + "](a)](b)".repeat(3000)), /<a href="b">/)
  assert.match(markdownToHtml("[a](" + "(".repeat(40) + ")".repeat(40) + ")"), /^<p>\[a\]/)
  assert.match(markdownToHtml("[a](" + "(".repeat(30) + ")".repeat(30) + ")"), /^<p><a href=/)
})

test("gives a short row of a table the cells that it does not have, to a limit", () => {
  assert.equal(
    html("| a | b | c |\n|---|---|---|\n| 1 |\n| 1 | 2 | 3 | 4 |"),
    "<table><thead><tr><th>a</th><th>b</th><th>c</th></tr></thead>" +
      "<tbody><tr><td>1</td><td></td><td></td></tr><tr><td>1</td><td>2</td><td>3</td></tr>" +
      "</tbody></table>",
  )

  // A table with a real text has each cell: ten columns, and rows with one cell less.
  const head = `|${"a|".repeat(10)}\n|${"-|".repeat(10)}\n`
  const full = markdownToHtml(head + `|${"b|".repeat(9)}\n`.repeat(500))
  assert.equal(full.split("<td>").length - 1, 5000)

  // Rows of one cell below a heading of a hundred: the first rows are whole, the last are not.
  const wide = `|${"a|".repeat(100)}\n|${"-|".repeat(100)}\n`
  const rows = markdownToHtml(wide + "b\n".repeat(50))
    .split("<tr>")
    .slice(2)
    .map((row) => row.split("<td>").length - 1)
  assert.deepEqual(rows.slice(0, 4), [100, 100, 62, 2])
  assert.deepEqual(rows.slice(4, 8), [2, 2, 2, 2])
  assert.equal(rows.length, 50)
})

test("reads a hostile text in a time that goes with its length", () => {
  const SIZE = 60_000
  const fill = (part) => part.repeat(Math.ceil(SIZE / part.length))
  const texts = [
    // Marks that pair with nothing.
    fill("["),
    fill("!["),
    fill("[a]("),
    fill("[a](b"),
    fill('[a](b "'),
    "[a](" + fill("[a](b (") + ")",
    fill("[a](<b"),
    "[".repeat(SIZE / 2) + "a" + "](x)".repeat(SIZE / 8),
    fill("a* "),
    fill("**a"),
    fill("*a_b~~c"),
    fill("`a"),
    "`".repeat(SIZE) + "a",
    // Runs of backticks of every length: a search for each length must not read the text.
    Array.from({ length: 340 }, (_, k) => "`".repeat(k + 1) + "a").join(""),
    fill("<a@"),
    fill("<http://a"),
    fill("&a"),
    // Emphasis that is too deep.
    "*a ".repeat(SIZE / 6) + "a*".repeat(SIZE / 6),
    "**a _b ".repeat(SIZE / 14) + "b_ a**".repeat(SIZE / 14),
    // A bare address with a long end.
    "https://x.test/" + ")".repeat(SIZE),
    "https://x.test/" + "?".repeat(SIZE) + "a",
    // A long line with a long run of spaces in it.
    "a" + " ".repeat(SIZE) + "b\nc",
    "# a" + " ".repeat(SIZE) + "b",
    "```" + " ".repeat(SIZE) + "`",
    "| a |\n-" + " ".repeat(SIZE) + "x",
    "- " + " ".repeat(SIZE) + "x",
    // Many lines of one block.
    fill("word word\n"),
    fill("a  \n"),
    fill("> a\n"),
    fill("- a\n"),
    fill("- a\n\n"),
    fill("| a | b |\n"),
    "| a |\n|---|\n" + fill("| b |\n"),
    fill("a\r\n"),
  ]
  // A heading of many columns, then rows of one cell.
  const wide = 8000
  const sparse = ["|" + "a|".repeat(wide), "|" + "-|".repeat(wide), ...Array(2000).fill("a")]
  texts.push(sparse.join("\n"))
  for (const text of texts) {
    const start = performance.now()
    const result = markdownToHtml(text)
    const time = performance.now() - start
    // The result is some times as long as the text, not its square.
    assert.ok(result.length < text.length * 40, `${JSON.stringify(text.slice(0, 24))}…: length`)
    // Each of these takes some milliseconds. A text that is read again at each of its marks
    // takes seconds.
    assert.ok(time < 1000, `${JSON.stringify(text.slice(0, 24))}…: ${Math.round(time)} ms`)
  }
})

test("lets a line with no mark go on only with a paragraph of a quote or of an item", () => {
  assert.equal(html("> text\nmore"), "<blockquote><p>textmore</p></blockquote>")
  assert.equal(html("> - item\nmore"), "<blockquote><ul><li>itemmore</li></ul></blockquote>")
  assert.equal(html("> # Title\nOutside"), "<blockquote><h1>Title</h1></blockquote><p>Outside</p>")
  assert.equal(
    html("> Title\n> ===\nOutside"),
    "<blockquote><h1>Title</h1></blockquote><p>Outside</p>",
  )
  assert.equal(html("> ---\nOutside"), "<blockquote><hr></blockquote><p>Outside</p>")
  assert.equal(
    html("> ```\n> code\n> ```\nOutside"),
    "<blockquote><pre><code>code</code></pre></blockquote><p>Outside</p>",
  )
  // A line of the code that starts as an item does not end the code.
  assert.equal(
    html("> ~~~\n> - ~~~\n> more\nOutside"),
    "<blockquote><pre><code>- ~~~more</code></pre></blockquote><p>Outside</p>",
  )
  assert.equal(
    html("> - ~~~\n>   > ~~~\n>   ~~~\n> text\nmore"),
    "<blockquote><ul><li><pre><code>&gt; ~~~</code></pre></li></ul><p>textmore</p></blockquote>",
  )
  // A block of code that has no end in the quote ends with the quote.
  assert.equal(
    html("> ```\n> code\nOutside"),
    "<blockquote><pre><code>code</code></pre></blockquote><p>Outside</p>",
  )
  assert.equal(
    html("> a\n\n> b"),
    "<blockquote><p>a</p></blockquote><blockquote><p>b</p></blockquote>",
  )

  assert.equal(html("- item\nmore"), "<ul><li>itemmore</li></ul>")
  assert.equal(html("- # Title\nOutside"), "<ul><li><h1>Title</h1></li></ul><p>Outside</p>")
  assert.equal(
    html("- ```\n  code\n  ```\nOutside"),
    "<ul><li><pre><code>code</code></pre></li></ul><p>Outside</p>",
  )
  assert.equal(
    html("- item\n| a |\n|---|\n| 1 |"),
    "<ul><li>item</li></ul><table><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>",
  )
  assert.equal(html("1. - \nOutside"), "<ol><li><ul><li></li></ul></li></ol><p>Outside</p>")
})

test("escapes text, and tells a safe address", () => {
  assert.equal(escapeHtml('<a href="x">&</a>'), "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;")
  assert.equal(safeUrl("/path?x=1"), "/path?x=1")
  assert.equal(safeUrl("https://x.test"), "https://x.test")
  assert.equal(safeUrl("javascript:alert(1)"), null)
  assert.equal(safeUrl("\u0001javascript:alert(1)"), null)
  assert.equal(safeUrl("mailto:a@b.c", ["http:", "https:"]), null)
  assert.equal(safeUrl(5), null)
})

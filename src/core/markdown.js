// Markdown to HTML, with no library. It reads the common part of CommonMark, and from GitHub
// the tables, the strikethrough, the task lists and the bare addresses. HTML in the text is
// text: it shows as it was typed. Code needs a fence: text with spaces before it is no code.

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }

/** Text as the content of an element, or as the value of an attribute in double quotes. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (char) => ESCAPES[char])
}

/** The schemes of a link in rich text. An address with no scheme is of the site of the page. */
export const LINK_SCHEMES = ["http:", "https:", "mailto:", "tel:"]
/** The schemes of an image in rich text. */
export const IMAGE_SCHEMES = ["http:", "https:"]

/**
 * The address, or null when its scheme is not one of the given: a link must never run a script
 * (`javascript:`).
 *
 * @param {*} url
 * @param {string[]} [schemes]
 * @returns {string|null}
 */
export function safeUrl(url, schemes = LINK_SCHEMES) {
  if (typeof url !== "string") {
    return null
  }

  try {
    // The parser of the browser decides what the scheme is, as it does for the link.
    return schemes.includes(new URL(url, "http://localhost/").protocol) ? url : null
  } catch {
    return null
  }
}

const FENCE = /^( {0,3})(`{3,}|~{3,})[ \t]*([^\s`]*)[^`]*$/
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+|$)(.*)$/
const UNDERLINE = /^ {0,3}(=+|-+)[ \t]*$/
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
const QUOTE = /^ {0,3}> ?/
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)(.*)$/
const TASK = /^\[([ xX])\][ \t]+/
const DELIMITER_ROW = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/
// A language of a block of code, as the class of its element (`language-ruby`).
const LANGUAGE = /^[\w+#.-]+$/

// Lists in lists and quotes in quotes, as deep as this. Deeper text is a paragraph.
const MAX_DEPTH = 16

const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/
const PUNCTUATION = /[\p{P}\p{S}]/u
const SPACE = /\s/
const TICKS = /`+/y
const ENTITY = /&(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6});/y
const ANGLE_LINK = /<([a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^\s<>]*)>/y
const ANGLE_EMAIL = /<([a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)>/y
const BARE_LINK = /https?:\/\/[^\s<]+/y

function matchAt(pattern, source, index) {
  pattern.lastIndex = index

  return pattern.exec(source)
}

// The index of the run of backticks that closes a span of code, or -1.
function closingTicks(source, from, length) {
  for (let i = from; i < source.length; i++) {
    if (source[i] !== "`") {
      continue
    }

    const run = matchAt(TICKS, source, i)[0].length
    if (run === length) {
      return i
    }
    i += run - 1
  }

  return -1
}

const unescape = (text) => text.replace(/\\([!-/:-@[-`{-~])/g, "$1")

/**
 * A link or an image that starts at a bracket: `[text](address "title")`.
 *
 * @returns {{text: string, href: string, title: string|null, end: number}|null}
 */
function readLink(source, open) {
  let depth = 0
  let close = -1
  for (let i = open; i < source.length; i++) {
    const char = source[i]
    if (char === "\\") {
      i++
    } else if (char === "`") {
      const run = matchAt(TICKS, source, i)[0].length
      const end = closingTicks(source, i + run, run)
      i = end === -1 ? i + run - 1 : end + run - 1
    } else if (char === "[") {
      depth++
    } else if (char === "]" && --depth === 0) {
      close = i
      break
    }
  }
  if (close === -1 || source[close + 1] !== "(") {
    return null
  }

  const skipSpace = (at) => {
    while (at < source.length && SPACE.test(source[at])) {
      at++
    }
    return at
  }
  let i = skipSpace(close + 2)
  let href = ""
  if (source[i] === "<") {
    const end = source.indexOf(">", i)
    if (end === -1 || /[\n<]/.test(source.slice(i + 1, end))) {
      return null
    }
    href = source.slice(i + 1, end)
    i = end + 1
  } else {
    const start = i
    let parens = 0
    for (; i < source.length; i++) {
      const char = source[i]
      if (char === "\\") {
        i++
      } else if (SPACE.test(char) || (char === ")" && parens-- === 0)) {
        break
      } else if (char === "(") {
        parens++
      }
    }
    href = source.slice(start, i)
  }

  let title = null
  const after = skipSpace(i)
  const quote = source[after]
  if (after > i && (quote === '"' || quote === "'" || quote === "(")) {
    const last = quote === "(" ? ")" : quote
    let end = after + 1
    while (end < source.length && source[end] !== last) {
      end += source[end] === "\\" ? 2 : 1
    }
    if (end >= source.length) {
      return null
    }
    title = unescape(source.slice(after + 1, end))
    i = end + 1
  }
  i = skipSpace(i)
  if (source[i] !== ")") {
    return null
  }

  return { text: source.slice(open + 1, close), href: unescape(href), title, end: i + 1 }
}

// A bare address ends before the marks that end a sentence, and before a bracket that the
// address did not open.
function trimBare(url) {
  let text = url.replace(/[?!.,:*_~'";]+$/, "")
  while (text.endsWith(")") && text.split(")").length > text.split("(").length) {
    text = text.slice(0, -1).replace(/[?!.,:*_~'";]+$/, "")
  }

  return text
}

/**
 * The parts of a line of text: words, code, links, and the marks of emphasis, which are not
 * paired yet.
 *
 * @param {string} source
 * @param {boolean} links  False in the text of a link: a link has no link in it.
 */
function tokenize(source, links) {
  const nodes = []
  let text = ""
  const flush = () => {
    if (text) {
      nodes.push({ type: "text", text })
      text = ""
    }
  }
  const put = (node) => {
    flush()
    nodes.push(node)
  }

  let i = 0
  while (i < source.length) {
    const char = source[i]
    const next = source[i + 1]

    if (char === "\\" && next === "\n") {
      put({ type: "break" })
      i += 2
    } else if (char === "\\" && next && ASCII_PUNCTUATION.test(next)) {
      text += next
      i += 2
    } else if (char === "\n") {
      // Two spaces at the end of a line break it.
      const hard = / {2,}$/.test(text)
      text = text.replace(/[ \t]+$/, "")
      if (hard) {
        put({ type: "break" })
      } else {
        text += "\n"
      }
      i++
      while (source[i] === " " || source[i] === "\t") {
        i++
      }
    } else if (char === "`") {
      const run = matchAt(TICKS, source, i)[0]
      const close = closingTicks(source, i + run.length, run.length)
      if (close === -1) {
        text += run
        i += run.length
        continue
      }

      let code = source.slice(i + run.length, close).replace(/\n/g, " ")
      if (code.startsWith(" ") && code.endsWith(" ") && code.trim()) {
        code = code.slice(1, -1)
      }
      put({ type: "code", text: code })
      i = close + run.length
    } else if (char === "&" && matchAt(ENTITY, source, i)) {
      const entity = matchAt(ENTITY, source, i)[0]
      put({ type: "entity", html: entity })
      i += entity.length
    } else if (
      char === "<" &&
      (matchAt(ANGLE_LINK, source, i) || matchAt(ANGLE_EMAIL, source, i))
    ) {
      const email = matchAt(ANGLE_EMAIL, source, i)
      const found = email ?? matchAt(ANGLE_LINK, source, i)
      const link = { type: "link", href: (email ? "mailto:" : "") + found[1], title: null }
      put({ ...link, children: [{ type: "text", text: found[1] }] })
      i += found[0].length
    } else if (char === "[" || (char === "!" && next === "[")) {
      const image = char === "!"
      const link = image || links ? readLink(source, image ? i + 1 : i) : null
      if (!link) {
        text += char
        i++
        continue
      }

      const children = emphasize(tokenize(link.text, false))
      put({ type: image ? "image" : "link", href: link.href, title: link.title, children })
      i = link.end
    } else if (
      char === "h" &&
      links &&
      !/\w/.test(source[i - 1] ?? " ") &&
      matchAt(BARE_LINK, source, i)
    ) {
      const url = trimBare(matchAt(BARE_LINK, source, i)[0])
      put({ type: "link", href: url, title: null, children: [{ type: "text", text: url }] })
      i += url.length
    } else if (char === "*" || char === "_" || char === "~") {
      let end = i
      while (source[end] === char) {
        end++
      }
      const count = end - i
      // Two tildes strike text through. Other counts are text.
      if (char === "~" && count !== 2) {
        text += source.slice(i, end)
        i = end
        continue
      }

      const before = source[i - 1] ?? " "
      const after = source[end] ?? " "
      const left =
        !SPACE.test(after) &&
        (!PUNCTUATION.test(after) || SPACE.test(before) || PUNCTUATION.test(before))
      const right =
        !SPACE.test(before) &&
        (!PUNCTUATION.test(before) || SPACE.test(after) || PUNCTUATION.test(after))
      // An underline in a word is part of the word.
      const open = char === "_" ? left && (!right || PUNCTUATION.test(before)) : left
      const close = char === "_" ? right && (!left || PUNCTUATION.test(after)) : right
      put({ type: "mark", char, count, size: count, open, close })
      i = end
    } else {
      text += char
      i++
    }
  }
  flush()

  return nodes
}

/**
 * Pair the marks of emphasis, as CommonMark says: a mark that closes takes the nearest mark
 * before it that opens. The text between them becomes the content of the emphasis.
 */
function emphasize(nodes) {
  let i = 0
  while (i < nodes.length) {
    const closer = nodes[i]
    if (closer.type !== "mark" || !closer.close) {
      i++
      continue
    }

    let found = -1
    for (let j = i - 1; j >= 0; j--) {
      const opener = nodes[j]
      if (opener.type !== "mark" || !opener.open || opener.char !== closer.char) {
        continue
      }

      // A mark that can open and close pairs only when the lengths of the two runs do not add
      // up to a multiple of three.
      const both = opener.close || closer.open
      const odd = (opener.size + closer.size) % 3 === 0
      if (!both || !odd || (opener.size % 3 === 0 && closer.size % 3 === 0)) {
        found = j
        break
      }
    }
    if (found === -1) {
      i++
      continue
    }

    const opener = nodes[found]
    const strong = closer.char === "~" || (opener.count >= 2 && closer.count >= 2)
    const used = strong ? 2 : 1
    const type = closer.char === "~" ? "del" : strong ? "strong" : "em"
    const children = nodes.splice(found + 1, i - found - 1)
    nodes.splice(found + 1, 0, { type, children })
    opener.count -= used
    closer.count -= used

    // The closer is now two places after the opener.
    i = found + 2
    if (opener.count === 0) {
      nodes.splice(found, 1)
      i--
    }
    if (closer.count === 0) {
      nodes.splice(i, 1)
    }
  }

  return nodes
}

// The words of the parts, with no marks: the text of an image for a reader who does not see it.
function plain(nodes) {
  return nodes
    .map((node) => {
      if (node.children) {
        return plain(node.children)
      }
      if (node.type === "mark") {
        return node.char.repeat(node.count)
      }

      return node.type === "break" ? " " : (node.text ?? "")
    })
    .join("")
}

function renderInline(nodes) {
  return nodes
    .map((node) => {
      switch (node.type) {
        case "text":
          return escapeHtml(node.text)
        case "entity":
          return node.html
        case "code":
          return `<code>${escapeHtml(node.text)}</code>`
        case "break":
          return "<br>\n"
        case "mark":
          return escapeHtml(node.char.repeat(node.count))
        case "link": {
          const href = safeUrl(node.href)
          const title = node.title ? ` title="${escapeHtml(node.title)}"` : ""
          const content = renderInline(node.children)

          return href === null ? content : `<a href="${escapeHtml(href)}"${title}>${content}</a>`
        }
        case "image": {
          const src = safeUrl(node.href, IMAGE_SCHEMES)
          const alt = escapeHtml(plain(node.children))
          const title = node.title ? ` title="${escapeHtml(node.title)}"` : ""

          return src === null ? alt : `<img src="${escapeHtml(src)}" alt="${alt}"${title}>`
        }
        default:
          return `<${node.type}>${renderInline(node.children)}</${node.type}>`
      }
    })
    .join("")
}

/** The HTML of one line of Markdown, or of the lines of a paragraph. */
function inline(source) {
  return renderInline(emphasize(tokenize(source.trim(), true)))
}

// The cells of a row of a table.
function cells(line) {
  let row = line.trim()
  if (row.startsWith("|")) {
    row = row.slice(1)
  }
  if (row.endsWith("|") && !row.endsWith("\\|")) {
    row = row.slice(0, -1)
  }

  return row.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"))
}

function isTable(lines, i) {
  return (
    lines[i].includes("|") &&
    i + 1 < lines.length &&
    DELIMITER_ROW.test(lines[i + 1]) &&
    cells(lines[i]).length === cells(lines[i + 1]).length
  )
}

function startsBlock(line) {
  return (
    HEADING.test(line) || FENCE.test(line) || QUOTE.test(line) || RULE.test(line) || ITEM.test(line)
  )
}

// A list ends a paragraph only when it is clear that it is a list: its first item has text,
// and a list with numbers starts at 1.
function interrupts(line) {
  if (HEADING.test(line) || FENCE.test(line) || QUOTE.test(line) || RULE.test(line)) {
    return true
  }

  const item = ITEM.exec(line)

  return Boolean(item && item[4].trim() && (!/\d/.test(item[2]) || item[2].slice(0, -1) === "1"))
}

const indentOf = (line) => line.length - line.trimStart().length
// The kind of a list: its bullet, or the mark after its numbers. Another kind is another list.
const listKind = (marker) => marker.at(-1)

function readTable(lines, start) {
  const align = cells(lines[start + 1]).map((cell) => {
    const left = cell.startsWith(":")
    const right = cell.endsWith(":")

    return left && right ? "center" : right ? "right" : left ? "left" : null
  })
  const row = (line, tag) => {
    const given = cells(line)
    const list = align.map((side, k) => {
      const attribute = side ? ` align="${side}"` : ""

      return `<${tag}${attribute}>${inline(given[k] ?? "")}</${tag}>`
    })

    return `<tr>${list.join("")}</tr>`
  }

  let i = start + 2
  const body = []
  while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
    body.push(row(lines[i], "td"))
    i++
  }
  const rows = body.length ? `\n<tbody>\n${body.join("\n")}\n</tbody>` : ""

  return {
    html: `<table>\n<thead>\n${row(lines[start], "th")}\n</thead>${rows}\n</table>`,
    next: i,
  }
}

function readList(lines, start, depth) {
  const first = ITEM.exec(lines[start])
  const kind = listKind(first[2])
  const ordered = /\d/.test(first[2])
  const items = []
  let loose = false
  let i = start

  while (i < lines.length) {
    const match = ITEM.exec(lines[i])
    if (!match || listKind(match[2]) !== kind || RULE.test(lines[i])) {
      break
    }

    // The text of the item starts after the marker and its spaces, and so do its other lines.
    const spaces = match[3].replace(/\t/g, "    ").length
    const offset = match[1].length + match[2].length + (spaces > 4 || !match[4] ? 1 : spaces)
    const body = [spaces > 4 ? " ".repeat(spaces - 1) + match[4] : match[4]]
    for (i++; i < lines.length; i++) {
      const line = lines[i]
      if (!line.trim()) {
        body.push("")
      } else if (indentOf(line) >= offset) {
        body.push(line.slice(offset))
      } else if (body.at(-1).trim() && !startsBlock(line)) {
        // A line of the paragraph above that has no spaces before it.
        body.push(line.trimStart())
      } else {
        break
      }
    }

    let gap = false
    while (body.length > 1 && body.at(-1) === "") {
      body.pop()
      gap = true
    }
    const next = i < lines.length ? ITEM.exec(lines[i]) : null
    // A blank line between two items makes the items paragraphs.
    loose ||= gap && Boolean(next) && listKind(next[2]) === kind

    const task = TASK.exec(body[0])
    if (task) {
      body[0] = body[0].slice(task[0].length)
    }
    const nodes = parseBlocks(body, depth + 1)
    // So does a blank line between two parts of one item.
    loose ||= nodes.some((node, k) => k > 0 && body[node.start - 1] === "")
    items.push({ nodes, box: task ? task[1] !== " " : null })
  }

  const rendered = items.map(({ nodes, box }) => {
    let content = renderBlocks(nodes, !loose)
    if (box !== null) {
      const input = `<input type="checkbox" disabled${box ? " checked" : ""}> `
      content = content.startsWith("<p>") ? `<p>${input}${content.slice(3)}` : input + content
    }

    // The text of an item with one part is on the line of the item.
    return loose || nodes.length > 1 ? `<li>\n${content}</li>` : `<li>${content.trimEnd()}</li>`
  })
  const number = Number(first[2].slice(0, -1))
  const tag = ordered ? "ol" : "ul"
  const open = ordered && number !== 1 ? `<ol start="${number}">` : `<${tag}>`

  return { html: `${open}\n${rendered.join("\n")}\n</${tag}>`, next: i }
}

/**
 * The blocks of the lines: paragraphs, headings, lists, quotes, code, tables and rules.
 *
 * @param {string[]} lines
 * @param {number} depth
 * @returns {Array<{kind: "p"|"block", html: string, start: number}>}  `start` is the index of
 *   the first line of the block.
 */
function parseBlocks(lines, depth) {
  const nodes = []
  const nest = depth < MAX_DEPTH
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const start = i
    if (!line.trim()) {
      i++
      continue
    }

    const fence = FENCE.exec(line)
    if (fence) {
      const [, indent, marks, language] = fence
      const close = new RegExp(`^ {0,3}${marks[0]}{${marks.length},}[ \\t]*$`)
      const body = []
      for (i++; i < lines.length && !close.test(lines[i]); i++) {
        body.push(lines[i].replace(new RegExp(`^ {0,${indent.length}}`), ""))
      }
      i++
      const name = LANGUAGE.test(language) ? ` class="language-${escapeHtml(language)}"` : ""
      const code = body.map((row) => escapeHtml(row) + "\n").join("")
      nodes.push({ kind: "block", start, html: `<pre><code${name}>${code}</code></pre>` })
      continue
    }

    const heading = HEADING.exec(line)
    if (heading) {
      const level = heading[1].length
      const text = heading[2].trim().replace(/(?:^|[ \t]+)#+$/, "")
      nodes.push({ kind: "block", start, html: `<h${level}>${inline(text)}</h${level}>` })
      i++
      continue
    }

    if (RULE.test(line)) {
      nodes.push({ kind: "block", start, html: "<hr>" })
      i++
      continue
    }

    if (nest && QUOTE.test(line)) {
      const body = []
      for (; i < lines.length; i++) {
        const current = lines[i]
        if (QUOTE.test(current)) {
          body.push(current.replace(QUOTE, ""))
        } else if (current.trim() && body.at(-1).trim() && !startsBlock(current)) {
          // A line of the paragraph above that has no mark before it.
          body.push(current)
        } else {
          break
        }
      }
      const content = renderBlocks(parseBlocks(body, depth + 1))
      nodes.push({ kind: "block", start, html: `<blockquote>\n${content}</blockquote>` })
      continue
    }

    if (nest && ITEM.test(line)) {
      const list = readList(lines, i, depth)
      nodes.push({ kind: "block", start, html: list.html })
      i = list.next
      continue
    }

    if (isTable(lines, i)) {
      const table = readTable(lines, i)
      nodes.push({ kind: "block", start, html: table.html })
      i = table.next
      continue
    }

    const body = [line]
    let level = 0
    for (i++; i < lines.length; i++) {
      const current = lines[i]
      const underline = UNDERLINE.exec(current)
      if (underline) {
        // A line of `=` or of `-` under a text makes the text a heading.
        level = underline[1][0] === "=" ? 1 : 2
        i++
        break
      }
      if (!current.trim() || (nest && interrupts(current)) || isTable(lines, i)) {
        break
      }
      body.push(current)
    }
    const html = inline(body.join("\n"))
    nodes.push(
      level
        ? { kind: "block", start, html: `<h${level}>${html}</h${level}>` }
        : { kind: "p", start, html },
    )
  }

  return nodes
}

// `tight` is for the items of a list with no blank lines: their text is no paragraph.
function renderBlocks(nodes, tight = false) {
  return nodes
    .map((node) => (node.kind === "p" && !tight ? `<p>${node.html}</p>` : node.html) + "\n")
    .join("")
}

/**
 * The HTML of a Markdown text. Each part of the text is escaped, and a link or an image with
 * an address that is not safe is left out, so the HTML runs no script.
 *
 * @param {*} text
 * @returns {string}
 */
export function markdownToHtml(text) {
  if (text === null || text === undefined) {
    return ""
  }

  const lines = String(text)
    .replace(/\r\n?/g, "\n")
    .replaceAll("\0", "\uFFFD")
    .split("\n")
    // A tab before the text of a line is four spaces.
    .map((line) => line.replace(/^[ \t]+/, (space) => space.replace(/\t/g, "    ")))

  return renderBlocks(parseBlocks(lines, 0))
}

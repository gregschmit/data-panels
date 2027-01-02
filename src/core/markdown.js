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

const FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+|$)(.*)$/
const UNDERLINE = /^ {0,3}(=+|-+)[ \t]*$/
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
const QUOTE = /^ {0,3}> ?/
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)(.*)$/
const TASK = /^\[([ xX])\][ \t]+/
// A cell of the row under the headings of a table.
const DELIMITER_CELL = /^:?-+:?$/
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

// The patterns of the lines have no two parts that can take the same run of spaces: a long
// line of a hostile text must not take a long time.

/**
 * The start of a block of code: three or more backticks or tildes, and the language.
 *
 * @returns {{indent: string, marks: string, language: string}|null}
 */
function fenceOf(line) {
  const found = FENCE.exec(line)
  // The text after the marks has no backtick: such a line is a span of code in a paragraph.
  if (!found || found[3].includes("`")) {
    return null
  }

  return { indent: found[1], marks: found[2], language: found[3].trim().split(/\s/)[0] }
}

// The text of a heading, with no marks at its end: `## Title ##`.
function headingText(text) {
  const trimmed = text.trim()
  let end = trimmed.length
  while (end > 0 && trimmed[end - 1] === "#") {
    end--
  }
  if (end === trimmed.length || (end > 0 && !" \t".includes(trimmed[end - 1]))) {
    return trimmed
  }

  return trimmed.slice(0, end).trimEnd()
}

// Where the runs of backticks of a text start, by the length of the run. One reading of the
// text finds them all: a search for each length would read a hostile text many times.
function tickRuns(source) {
  const runs = new Map()
  for (let i = source.indexOf("`"); i !== -1; i = source.indexOf("`", i)) {
    const length = matchAt(TICKS, source, i)[0].length
    if (!runs.has(length)) {
      runs.set(length, [])
    }
    runs.get(length).push(i)
    i += length
  }

  return runs
}

// The index of the run of backticks that closes a span of code, or -1.
function closingTicks(source, from, length, scan) {
  scan.ticks ??= tickRuns(source)
  const starts = scan.ticks.get(length) ?? []
  // The first run of this length that starts at `from` or after it.
  let low = 0
  let high = starts.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (starts[middle] < from) {
      low = middle + 1
    } else {
      high = middle
    }
  }

  return low < starts.length ? starts[low] : -1
}

const unescape = (text) => text.replace(/\\([!-/:-@[-`{-~])/g, "$1")

// An address in brackets can have brackets in it, as deep as this.
const MAX_PARENS = 32
// An image can be in the text of a link, and the other way round, as deep as this.
const MAX_LINKS = 8
// Emphasis in emphasis, as deep as this.
const MAX_EMPHASIS = 32
// The empty cells that a table can get, above the count of the cells that its text has.
const MAX_PADDING = 256

/**
 * What a search in a text found, for the searches after it. A hostile text can start many
 * links that have no end: each search must not read the text to its end again.
 *
 * @param {string} source
 */
function scanOf(source) {
  return {
    // By the index of a bracket that opens: the index of the bracket that closes it, -1 for
    // none, or UNKNOWN.
    close: new Int32Array(source.length).fill(UNKNOWN),
    // By the length of a run of backticks: where the runs of that length start. Null until a
    // search needs them.
    ticks: /** @type {Map<number, number[]>|null} */ (null),
    // By a mark that ends a title: the last search for it, `{ from, end }`.
    titles: {},
  }
}

const UNKNOWN = -2

// The index of the bracket that closes the bracket at `open`, or -1. The search also finds
// the end of each bracket that it goes past.
function closingBracket(source, open, scan) {
  if (scan.close[open] !== UNKNOWN) {
    return scan.close[open]
  }

  const opened = []
  for (let i = open; i < source.length; i++) {
    const char = source[i]
    if (char === "\\") {
      i++
    } else if (char === "`") {
      const run = matchAt(TICKS, source, i)[0].length
      const end = closingTicks(source, i + run, run, scan)
      i = end === -1 ? i + run - 1 : end + run - 1
    } else if (char === "[") {
      opened.push(i)
    } else if (char === "]") {
      scan.close[opened.pop()] = i
      if (!opened.length) {
        return i
      }
    }
  }
  for (const index of opened) {
    scan.close[index] = -1
  }

  return -1
}

/**
 * A link or an image that starts at a bracket: `[text](address "title")`.
 *
 * @returns {{text: string, href: string, title: string|null, end: number}|null}
 */
function readLink(source, open, scan) {
  const close = closingBracket(source, open, scan)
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
    let end = i + 1
    while (end < source.length && !"<>\n".includes(source[end])) {
      end++
    }
    if (source[end] !== ">") {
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
      } else if (char === "(" && ++parens > MAX_PARENS) {
        return null
      }
    }
    href = source.slice(start, i)
  }

  let title = null
  const after = skipSpace(i)
  const quote = source[after]
  if (after > i && (quote === '"' || quote === "'" || quote === "(")) {
    const last = quote === "(" ? ")" : quote
    // A search from a place that an earlier search went past ends where that search ended.
    const known = scan.titles[last]
    let end = after + 1
    if (known && after >= known.from && after < known.end) {
      end = known.end
    } else {
      while (end < source.length && source[end] !== last) {
        end += source[end] === "\\" ? 2 : 1
      }
      scan.titles[last] = { from: after, end }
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

// The marks that end a sentence: a bare address does not end with one.
const AFTER_ADDRESS = "?!.,:*_~'\";"

// A bare address ends before the marks that end a sentence, and before a bracket that the
// address did not open.
function trimBare(url) {
  let opens = 0
  let closes = 0
  for (const char of url) {
    opens += Number(char === "(")
    closes += Number(char === ")")
  }

  let end = url.length
  for (;;) {
    while (end > 0 && AFTER_ADDRESS.includes(url[end - 1])) {
      end--
    }
    if (url[end - 1] !== ")" || closes <= opens) {
      break
    }
    end--
    closes--
  }

  return url.slice(0, end)
}

/**
 * The parts of a line of text: words, code, links, and the marks of emphasis, which are not
 * paired yet.
 *
 * @param {string} source
 * @param {boolean} links  False in the text of a link: a link has no link in it.
 * @param {number} [depth]  The number of links and images that this text is in.
 */
function tokenize(source, links, depth = 0) {
  const nodes = []
  const scan = scanOf(source)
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
      const hard = text.endsWith("  ")
      text = text.trimEnd()
      if (hard) {
        put({ type: "break" })
      } else {
        // The text of each line is a part of its own: a long paragraph is not read again at
        // each of its lines.
        text += "\n"
        flush()
      }
      i++
      while (source[i] === " " || source[i] === "\t") {
        i++
      }
    } else if (char === "`") {
      const run = matchAt(TICKS, source, i)[0]
      const close = closingTicks(source, i + run.length, run.length, scan)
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
      links &&
      (matchAt(ANGLE_LINK, source, i) || matchAt(ANGLE_EMAIL, source, i))
    ) {
      const email = matchAt(ANGLE_EMAIL, source, i)
      const found = email ?? matchAt(ANGLE_LINK, source, i)
      const link = { type: "link", href: (email ? "mailto:" : "") + found[1], title: null }
      put({ ...link, children: [{ type: "text", text: found[1] }] })
      i += found[0].length
    } else if (char === "[" || (char === "!" && next === "[")) {
      const image = char === "!"
      const can = (image || links) && depth < MAX_LINKS
      const link = can ? readLink(source, image ? i + 1 : i, scan) : null
      if (!link) {
        text += char
        i++
        continue
      }

      const children = emphasize(tokenize(link.text, false, depth + 1))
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
 *
 * The parts go on a stack, and so do the marks that can open. A mark that closes looks only
 * at the marks that no mark of its kind looked at before, so a text with many marks that
 * pair with nothing takes no more time than its length.
 */
function emphasize(nodes) {
  const out = []
  // The marks on `out` that can open: `{ mark, at }`, with `at` the index of the mark.
  const openers = []
  // By the kind of a mark that closes: the number of openers, from the bottom of the stack,
  // that take no mark of that kind.
  const refused = {}
  const drop = (length) => {
    openers.length = length
    for (const kind of Object.keys(refused)) {
      refused[kind] = Math.min(refused[kind], length)
    }
  }
  // The emphasis on `out` that is deeper than all that is after it: `{ at, deep }`. The
  // first of these after an index says how deep the parts after that index go.
  const peaks = []
  const deepAfter = (at) => peaks.find((peak) => peak.at > at)?.deep ?? 0

  for (const node of nodes) {
    if (node.type !== "mark") {
      out.push(node)
      continue
    }

    const closer = node
    const kind = `${closer.char}${closer.open ? 1 : 0}${closer.size % 3}`
    while (closer.close && closer.count > 0) {
      let found = -1
      for (let j = openers.length - 1; j >= (refused[kind] ?? 0); j--) {
        const opener = openers[j].mark
        if (opener.char !== closer.char) {
          continue
        }

        // A mark that can open and close pairs only when the lengths of the two runs do not
        // add up to a multiple of three.
        const both = opener.close || closer.open
        const odd = (opener.size + closer.size) % 3 === 0
        if (!both || !odd || (opener.size % 3 === 0 && closer.size % 3 === 0)) {
          found = j
          break
        }
      }
      const deep = found === -1 ? 0 : 1 + deepAfter(openers[found].at)
      // With no mark to pair with, or with emphasis that is too deep, the mark stays text.
      if (found === -1 || deep > MAX_EMPHASIS) {
        refused[kind] = openers.length
        break
      }

      const { mark: opener, at } = openers[found]
      const children = out.splice(at + 1)
      const strong = closer.char === "~" || (opener.count >= 2 && closer.count >= 2)
      const used = strong ? 2 : 1
      const type = closer.char === "~" ? "del" : strong ? "strong" : "em"
      opener.count -= used
      closer.count -= used
      // The marks between the two are in the emphasis now. They open nothing more.
      drop(found + 1)
      if (opener.count === 0) {
        out.pop()
        drop(found)
      }
      while (peaks.length && (peaks.at(-1).at > at || peaks.at(-1).deep <= deep)) {
        peaks.pop()
      }
      peaks.push({ at: out.length, deep })
      out.push({ type, children })
    }

    if (closer.count > 0) {
      out.push(closer)
      if (closer.open) {
        openers.push({ mark: closer, at: out.length - 1 })
      }
    }
  }

  return out
}

// The words of the parts as the text of an attribute, with no marks: the text of an image for
// a reader who does not see it.
function plain(nodes) {
  return nodes
    .map((node) => {
      if (node.children) {
        return plain(node.children)
      }
      if (node.type === "mark") {
        return escapeHtml(node.char.repeat(node.count))
      }
      if (node.type === "entity") {
        return node.html
      }

      return node.type === "break" ? " " : escapeHtml(node.text ?? "")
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
          const alt = plain(node.children)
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
  if (!lines[i].includes("|") || i + 1 >= lines.length || indentOf(lines[i + 1]) > 3) {
    return false
  }

  const marks = cells(lines[i + 1])

  return marks.every((cell) => DELIMITER_CELL.test(cell)) && cells(lines[i]).length === marks.length
}

function startsBlock(line) {
  return (
    HEADING.test(line) ||
    Boolean(fenceOf(line)) ||
    QUOTE.test(line) ||
    RULE.test(line) ||
    ITEM.test(line)
  )
}

// A list ends a paragraph only when it is clear that it is a list: its first item has text,
// and a list with numbers starts at 1.
function interrupts(line) {
  if (HEADING.test(line) || fenceOf(line) || QUOTE.test(line) || RULE.test(line)) {
    return true
  }

  const item = ITEM.exec(line)

  return Boolean(item && item[4].trim() && (!/\d/.test(item[2]) || item[2].slice(0, -1) === "1"))
}

const indentOf = (line) => line.length - line.trimStart().length

// The pattern of the line that ends a block of code.
const fenceEnd = (marks) => new RegExp(`^ {0,3}${marks[0]}{${marks.length},}[ \\t]*$`)

/**
 * The text of a line after the marks of the quotes and of the items that it is in.
 *
 * @param {string} line
 * @returns {{text: string, quotes: number, items: number}}  With the count of the marks of
 *   each kind that the line had.
 */
function unmarked(line) {
  let text = line
  let quotes = 0
  let items = 0
  while (quotes + items < MAX_DEPTH && !RULE.test(text)) {
    const item = ITEM.exec(text)
    if (item) {
      text = item[4]
      items++
    } else if (QUOTE.test(text)) {
      text = text.replace(QUOTE, "")
      quotes++
    } else {
      break
    }
  }

  return { text, quotes, items }
}

/**
 * Follows the lines of a quote or of an item of a list. A line with no mark before it can go
 * on with a paragraph of the quote or of the item, and with nothing else: not with a heading,
 * and not with a block of code.
 */
function follower() {
  /** @type {RegExp|null} */
  let closes = null
  // The marks that the line which opened the block of code had.
  let open = { quotes: 0, items: 0 }
  const state = {
    // True when the last line is the text of a paragraph.
    paragraph: false,
    push(line) {
      if (closes) {
        // A line of the code can start as a quote or as an item does. Only the marks of the
        // quotes that the block is in are no part of the code: each line of a quote has its
        // mark again. A line of an item has spaces in the place of the mark.
        let text = open.items ? line.trimStart() : line
        for (let k = 0; k < open.quotes && QUOTE.test(text); k++) {
          text = text.replace(QUOTE, "")
        }
        closes = closes.test(open.items ? text.trimStart() : text) ? null : closes
        state.paragraph = false
        return
      }

      const { text, ...marks } = unmarked(line)
      const fence = fenceOf(text)
      closes = fence ? fenceEnd(fence.marks) : null
      open = marks
      state.paragraph =
        !fence &&
        Boolean(text.trim()) &&
        !HEADING.test(text) &&
        !RULE.test(text) &&
        !UNDERLINE.test(text)
    },
  }

  return state
}
// The kind of a list: its bullet, or the mark after its numbers. Another kind is another list.
const listKind = (marker) => marker.at(-1)

function readTable(lines, start) {
  const align = cells(lines[start + 1]).map((cell) => {
    const left = cell.startsWith(":")
    const right = cell.endsWith(":")

    return left && right ? "center" : right ? "right" : left ? "left" : null
  })
  // A row with fewer cells than the heading gets empty cells, as many as the table has
  // cells to spare: a few rows of one cell below a heading of thousands would give a table
  // far larger than its text.
  let spare = MAX_PADDING
  const row = (line, tag) => {
    const given = cells(line).slice(0, align.length)
    spare += given.length
    const count = Math.min(align.length, given.length + spare)
    spare -= count - given.length
    const list = align.slice(0, count).map((side, k) => {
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
  // The caller saw that the line starts an item.
  const first = /** @type {RegExpExecArray} */ (ITEM.exec(lines[start]))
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
    const last = follower()
    last.push(body[0])
    for (i++; i < lines.length; i++) {
      const line = lines[i]
      if (!line.trim()) {
        body.push("")
      } else if (indentOf(line) >= offset) {
        body.push(line.slice(offset))
      } else if (last.paragraph && !startsBlock(line) && !isTable(lines, i)) {
        // A line of the paragraph above that has no spaces before it.
        body.push(line.trimStart())
      } else {
        break
      }
      last.push(body.at(-1))
    }

    let gap = false
    while (body.length > 1 && body.at(-1) === "") {
      body.pop()
      gap = true
    }
    const next = i < lines.length ? ITEM.exec(lines[i]) : null
    // A blank line between two items makes the items paragraphs.
    loose ||= gap && next !== null && listKind(next[2]) === kind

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
 * @returns {Array<{kind: "p"|"block", html: string, start: number, open?: boolean}>}  `start`
 *   is the index of the first line of the block. `open`: a fence with no end.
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

    const fence = fenceOf(line)
    if (fence) {
      const { indent, marks, language } = fence
      const close = fenceEnd(marks)
      const body = []
      for (i++; i < lines.length && !close.test(lines[i]); i++) {
        body.push(lines[i].replace(new RegExp(`^ {0,${indent.length}}`), ""))
      }
      // A fence with no end takes all the lines that are left, also the ones with no text.
      const open = i >= lines.length
      i++
      const name = LANGUAGE.test(language) ? ` class="language-${escapeHtml(language)}"` : ""
      const code = body.map((row) => escapeHtml(row) + "\n").join("")
      nodes.push({ kind: "block", start, open, html: `<pre><code${name}>${code}</code></pre>` })
      continue
    }

    const heading = HEADING.exec(line)
    if (heading) {
      const level = heading[1].length
      const text = headingText(heading[2])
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
      const last = follower()
      for (; i < lines.length; i++) {
        const current = lines[i]
        if (QUOTE.test(current)) {
          body.push(current.replace(QUOTE, ""))
        } else if (
          current.trim() &&
          last.paragraph &&
          !startsBlock(current) &&
          !isTable(lines, i)
        ) {
          // A line of the paragraph above that has no mark before it.
          body.push(current)
        } else {
          break
        }
        last.push(body.at(-1))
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

  return renderBlocks(parseBlocks(linesOf(text), 0))
}

function linesOf(text) {
  const lines = String(text).replace(/\r\n?/g, "\n").replaceAll("\0", "\uFFFD").split("\n")
  // The end of the last line starts no line: a fence with no end would have it for a line of
  // its code.
  if (lines.length > 1 && lines.at(-1) === "") {
    lines.pop()
  }

  // A tab before the text of a line is four spaces.
  return lines.map((line) => line.replace(/^[ \t]+/, (space) => space.replace(/\t/g, "    ")))
}

/**
 * The parts of a Markdown text: each block that is not in another block, with each character
 * as the text has it. An editor can change one block and keep the text of the others. The
 * parts together, in their order, are the text.
 *
 * @param {*} text
 * @returns {{lead: string, blocks: Array<{text: string, gap: string}>}}  `lead`: what the
 *   text has before its first block. `gap`: what it has between the block and the next block,
 *   or the end of the text.
 */
export function markdownBlocks(text) {
  if (text === null || text === undefined) {
    return { lead: "", blocks: [] }
  }

  const source = String(text)
  // Where each line starts in the text, and where its own characters end.
  const starts = [0]
  const ends = []
  for (const match of source.matchAll(/\r\n?|\n/g)) {
    ends.push(match.index)
    starts.push(match.index + match[0].length)
  }
  ends.push(source.length)

  const lines = linesOf(source)
  const nodes = parseBlocks(lines, 0)
  const blocks = nodes.map((node, i) => {
    const next = nodes[i + 1]?.start ?? lines.length
    let end = next
    while (end > node.start + 1 && !lines[end - 1].trim()) {
      end--
    }

    // The lines with no text after a fence with no end are lines of its code.
    const stop = node.open ? source.length : ends[end - 1]

    return {
      text: source.slice(starts[node.start], stop),
      gap: source.slice(stop, nodes[i + 1] ? starts[next] : source.length),
    }
  })

  return { lead: source.slice(0, nodes.length ? starts[nodes[0].start] : source.length), blocks }
}

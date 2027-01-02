// The text of the visual mode of the editor, as the API keeps it. The user changes the text as
// the reader sees it, and this module writes the Markdown or the HTML of what the user made.
//
// For Markdown, the elements of the page are read into a small model of the text: paragraphs,
// headings, lists, and the marks in their lines. The model is written as Markdown, and the
// Markdown is read back. When the two are not the same, that part is written with fewer marks,
// so the words that the API gets are the words that the user saw.

import { IMAGE_SCHEMES, markdownBlocks, markdownToHtml, safeUrl } from "../core/markdown.js"
import { cleanHtml, keptHtml } from "./rich.js"

/**
 * A part of a line of text.
 *
 * @typedef {{t: "text", text: string}
 *   | {t: "strong"|"em"|"del", children: Inline[]}
 *   | {t: "code", text: string}
 *   | {t: "link", href: string, title: string|null, children: Inline[]}
 *   | {t: "image", src: string, alt: string, title: string|null}
 *   | {t: "break"}} Inline
 */

/**
 * A part of a text that starts on a line of its own.
 *
 * @typedef {{type: "p", inline: Inline[]}
 *   | {type: "heading", level: number, inline: Inline[]}
 *   | {type: "quote", blocks: Block[]}
 *   | {type: "list", ordered: boolean, start: number, loose: boolean, items: Item[]}
 *   | {type: "code", language: string, text: string}
 *   | {type: "rule"}
 *   | {type: "table", align: Array<string|null>, head: Inline[][], rows: Inline[][][]}} Block
 */

/**
 * @typedef {object} Item  An item of a list.
 * @property {boolean|null} task  The state of its box. Null: the item has no box.
 * @property {Block[]} blocks
 */

const BLOCKS = new Set(
  (
    "blockquote caption dd details div dl dt figcaption figure h1 h2 h3 h4 h5 h6 hr li ol p " +
    "pre summary table tbody td tfoot th thead tr ul"
  ).split(" "),
)
const MARKED = {
  strong: "strong",
  b: "strong",
  em: "em",
  i: "em",
  del: "del",
  s: "del",
  strike: "del",
}
const SPACES = /[ \t\n\r\f]+/g
const LANGUAGE = /^language-([\w+#.-]+)$/

const isElement = (node) => node.nodeType === Node.ELEMENT_NODE
const isText = (node) => node.nodeType === Node.TEXT_NODE
const hasMark = (item) => item.t === "strong" || item.t === "em" || item.t === "del"

// One space where the page shows one. A browser can write a space that must not go away as
// a space that does not break: beside a plain space it is a part of that space.
const squeeze = (text) => text.replace(/[ \t\n\r\f\u00a0]*[ \t\n\r\f][ \t\n\r\f\u00a0]*/g, " ")

/**
 * The parts of a line that an element of the page holds, as they come.
 *
 * @param {Node} node
 * @param {Inline[]} out
 * @param {boolean} linked  True in a link: a link has no link in it.
 */
function readInline(node, out, linked) {
  if (isText(node)) {
    out.push({ t: "text", text: /** @type {Text} */ (node).data })
    return
  }
  if (!isElement(node)) {
    return
  }

  const element = /** @type {Element} */ (node)
  const tag = element.localName
  const into = (list, inLink = linked) => {
    for (const child of element.childNodes) {
      readInline(child, list, inLink)
    }
    return list
  }
  if (tag === "br") {
    out.push({ t: "break" })
  } else if (tag === "img") {
    const src = element.getAttribute("src")
    if (src && safeUrl(src, IMAGE_SCHEMES) !== null) {
      const title = element.getAttribute("title") || null
      out.push({ t: "image", src, alt: squeeze(element.getAttribute("alt") ?? ""), title })
    }
  } else if (tag === "code") {
    out.push({ t: "code", text: squeeze(element.textContent) })
  } else if (tag === "input") {
    // The box of a task belongs to its item.
  } else if (MARKED[tag]) {
    out.push({ t: MARKED[tag], children: into([]) })
  } else if (tag === "a" && !linked && safeUrl(element.getAttribute("href")) !== null) {
    const title = element.getAttribute("title") || null
    out.push({ t: "link", href: element.getAttribute("href"), title, children: into([], true) })
  } else if (BLOCKS.has(tag)) {
    // A block in a line: its words are apart from the words beside it.
    out.push({ t: "text", text: " " })
    into(out)
    out.push({ t: "text", text: " " })
  } else {
    // Markdown has no mark for this element: its content stays.
    into(out)
  }
}

/**
 * The parts of a line in one form: each space once, no part with nothing in it, no mark in
 * a mark of its kind, and the spaces at the ends of a mark outside the mark.
 *
 * @param {Inline[]} items
 * @param {string[]} [inside]  The marks that these parts are in.
 * @returns {Inline[]}
 */
function tidy(items, inside = []) {
  /** @type {Inline[]} */
  const out = []
  const put = (item) => {
    const last = out.at(-1)
    if (item.t === "code" && !item.text) {
      return
    }
    if (item.t === "text") {
      if (!item.text) {
        return
      }
      if (last?.t === "text") {
        last.text = squeeze(last.text + item.text)
      } else {
        out.push({ t: "text", text: squeeze(item.text) })
      }
    } else if (hasMark(item) && last?.t === item.t) {
      // Two marks of one kind with nothing between them are one mark.
      const merged = tidy(
        [.../** @type {*} */ (last).children, ...item.children],
        [...inside, item.t],
      )
      out[out.length - 1] = { t: item.t, children: merged }
    } else {
      out.push(item)
    }
  }

  for (const item of items) {
    if (!hasMark(item) && item.t !== "link") {
      put(item)
      continue
    }

    const marked = /** @type {{t: string, children: Inline[]}} */ (item)
    let children = tidy(marked.children, hasMark(item) ? [...inside, item.t] : inside)
    if (inside.includes(item.t)) {
      children.forEach(put)
      continue
    }

    // The spaces at the ends go out of the mark: a mark starts and ends at a word.
    const first = children[0]
    const last = children.at(-1)
    const opens = first?.t === "text" && /^[ \u00a0]/.test(first.text)
    const closes = last?.t === "text" && /[ \u00a0]$/.test(last.text)
    if (opens) {
      first.text = first.text.replace(/^[ \u00a0]+/, "")
    }
    if (closes) {
      last.text = last.text.replace(/[ \u00a0]+$/, "")
    }
    children = children.filter((child) => child.t !== "text" || child.text)
    if (opens) {
      put({ t: "text", text: " " })
    }
    if (children.length) {
      // Bold in italic and italic in bold look the same: one form for the two.
      const only = children.length === 1 ? children[0] : null
      const swap = item.t === "strong" && only?.t === "em"
      put(
        swap
          ? { t: "em", children: [{ t: "strong", children: only.children }] }
          : { ...item, children },
      )
    }
    if (closes) {
      put({ t: "text", text: " " })
    }
  }

  return out
}

/**
 * The parts of a line, with no space and no break at its ends, or beside a break.
 *
 * @param {Inline[]} items  From `readInline`.
 * @param {boolean} [oneLine]  A break is a space: a heading and a cell have one line.
 * @returns {Inline[]}
 */
function finish(items, oneLine = false) {
  const given = oneLine
    ? items.map((item) => (item.t === "break" ? { t: "text", text: " " } : item))
    : items
  const parts = tidy(/** @type {Inline[]} */ (given))
  const out = []
  for (const part of parts) {
    const last = out.at(-1)
    if (part.t === "break") {
      if (last?.t === "text") {
        last.text = last.text.replace(/[ \u00a0]+$/, "")
        if (!last.text) {
          out.pop()
        }
      }
      // A break at the start of the line breaks nothing.
      if (out.length) {
        out.push(part)
      }
    } else if (part.t === "text" && (!last || last.t === "break")) {
      const text = part.text.replace(/^[ \u00a0]+/, "")
      if (text) {
        out.push({ t: "text", text })
      }
    } else {
      out.push(part)
    }
  }
  while (out.length) {
    const last = out.at(-1)
    if (last.t === "break") {
      out.pop()
    } else if (last.t === "text" && !last.text.replace(/[ \u00a0]+$/, "")) {
      out.pop()
    } else {
      if (last.t === "text") {
        last.text = last.text.replace(/[ \u00a0]+$/, "")
      }
      break
    }
  }

  return out
}

/**
 * The text of a block of code, or of a part of it: a browser can write the end of a line as
 * a break.
 *
 * @param {Node} node
 * @returns {string}
 */
export function codeText(node) {
  let text = ""
  for (const child of node.childNodes) {
    if (isText(child)) {
      text += /** @type {Text} */ (child).data
    } else if (isElement(child)) {
      text += /** @type {Element} */ (child).localName === "br" ? "\n" : codeText(child)
    }
  }

  return text
}

// The box of a task, when the item starts with one.
function taskBox(item) {
  for (const child of item.childNodes) {
    if (isText(child) && !(/** @type {Text} */ (child).data.trim())) {
      continue
    }
    if (!isElement(child)) {
      return null
    }

    const element = /** @type {HTMLInputElement} */ (child)
    if (element.localName === "p") {
      return taskBox(element)
    }

    return element.localName === "input" && element.type === "checkbox" ? element : null
  }

  return null
}

function readList(list) {
  /** @type {Item[]} */
  const items = []
  let loose = false
  for (const child of list.children) {
    const blocks = readBlocks(child)
    if (child.localName !== "li") {
      // A browser can put a list in a list with no item around it: it is of the item above.
      const last = items.at(-1)
      if (last) {
        last.blocks.push(...blocks)
      } else if (blocks.length) {
        items.push({ task: null, blocks })
      }
      continue
    }

    const box = blocks[0]?.type === "p" ? taskBox(child) : null
    items.push({ task: box ? box.checked || box.hasAttribute("checked") : null, blocks })
    loose ||= [...child.children].some((part) => part.localName === "p")
  }
  if (!items.length) {
    return null
  }

  // Markdown can put the parts of an item close together only when its text comes first,
  // and is one paragraph.
  loose ||= items.some(({ blocks }) => blocks.some((block, i) => i > 0 && block.type === "p"))
  const start = Number(list.getAttribute("start") ?? 1)
  const ordered = list.localName === "ol"

  return {
    type: "list",
    ordered,
    start: ordered && Number.isInteger(start) && start >= 0 && start < 1e9 ? start : 1,
    loose,
    items,
  }
}

function readTable(table) {
  const rows = [...table.querySelectorAll("tr")].filter((row) => row.closest("table") === table)
  const cellsOf = (row) =>
    [...row.children].filter((cell) => cell.localName === "td" || cell.localName === "th")
  const [first, ...others] = rows.map(cellsOf).filter((cells) => cells.length)
  if (!first) {
    return null
  }

  const line = (cell) => {
    const parts = []
    for (const child of cell.childNodes) {
      readInline(child, parts, false)
    }
    return finish(parts, true)
  }
  const sides = ["left", "center", "right"]
  const align = first.map((cell) => {
    const side = (cell.getAttribute("align") ?? "").toLowerCase()
    return sides.includes(side) ? side : null
  })
  // Each row has the cells of the heading, as Markdown has them.
  const row = (cells) => first.map((_, i) => (cells[i] ? line(cells[i]) : []))

  return { type: "table", align, head: row(first), rows: others.map(row) }
}

/**
 * The blocks of the content of an element.
 *
 * @param {Node} node
 * @returns {Block[]}
 */
function readBlocks(node) {
  /** @type {Block[]} */
  const blocks = []
  /** @type {Inline[]} */
  let line = []
  // Text with no block around it is a paragraph.
  const close = () => {
    const inline = finish(line)
    line = []
    if (inline.length) {
      blocks.push({ type: "p", inline })
    }
  }

  for (const child of node.childNodes) {
    const tag = isElement(child) ? /** @type {Element} */ (child).localName : null
    if (!tag || !BLOCKS.has(tag)) {
      readInline(child, line, false)
      continue
    }

    close()
    const element = /** @type {Element} */ (child)
    if (/^h[1-6]$/.test(tag)) {
      const parts = []
      for (const part of element.childNodes) {
        readInline(part, parts, false)
      }
      const inline = finish(parts, true)
      if (inline.length) {
        blocks.push({ type: "heading", level: Number(tag[1]), inline })
      }
    } else if (tag === "blockquote") {
      const inner = readBlocks(element)
      if (inner.length) {
        blocks.push({ type: "quote", blocks: inner })
      }
    } else if (tag === "ul" || tag === "ol") {
      const list = readList(element)
      if (list) {
        blocks.push(/** @type {Block} */ (list))
      }
    } else if (tag === "pre") {
      const code = [...element.children].find((part) => part.localName === "code")
      const language = LANGUAGE.exec(code?.getAttribute("class") ?? "")?.[1] ?? ""
      blocks.push({ type: "code", language, text: codeText(element).replace(/\n$/, "") })
    } else if (tag === "hr") {
      blocks.push({ type: "rule" })
    } else if (tag === "table") {
      const table = readTable(element)
      if (table) {
        blocks.push(/** @type {Block} */ (table))
      }
    } else {
      // A paragraph, or an element that only holds blocks.
      blocks.push(...readBlocks(element))
    }
  }
  close()

  return blocks
}

/**
 * The model of rich text that is in the page.
 *
 * @param {Node} root  The element that holds the text, or a fragment.
 * @returns {Block[]}
 */
export function modelOf(root) {
  return readBlocks(root)
}

const isSpace = (char) => /\s/.test(char)
const isMark = (char) => /[\p{P}\p{S}]/u.test(char)
const isWord = (char) => char !== undefined && /[\p{L}\p{N}]/u.test(char)

// Whether a mark of emphasis between the two characters can open, and can close, as the
// parser of the panel reads them.
function canOpen(char, before, after) {
  const left = !isSpace(after) && (!isMark(after) || isSpace(before) || isMark(before))
  const right = !isSpace(before) && (!isMark(before) || isSpace(after) || isMark(after))

  return char === "_" ? left && (!right || isMark(before)) : left
}

function canClose(char, before, after) {
  const left = !isSpace(after) && (!isMark(after) || isSpace(before) || isMark(before))
  const right = !isSpace(before) && (!isMark(before) || isSpace(after) || isMark(after))

  return char === "_" ? right && (!left || isMark(after)) : right
}

const MARKS = { strong: ["**", "__"], em: ["_", "*"], del: ["~~"] }
const ENTITY = /^&(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6});/
const PUNCTUATION = /[!-/:-@[-`{-~]/g

/**
 * How the parts of a line are written.
 *
 * @typedef {object} Writing
 * @property {number} level  -1: each mark, and the text as it is. 0: a backslash before each
 *   character of the text that can be a mark. 1: also no emphasis. 2: a backslash before each
 *   character of the text that is not a letter.
 * @property {boolean} [flow]  The parts can have lines of their own: those of a paragraph.
 * @property {boolean} [line]  The first part starts a line.
 * @property {boolean} [heading]  The parts are the text of a heading.
 * @property {boolean} [cell]  The parts are in a cell of a table.
 * @property {string} [before]  The character before the parts.
 * @property {string} [after]  The character after them.
 */

/**
 * Text as Markdown reads it back: a character that Markdown takes for a mark gets a backslash.
 *
 * @param {string} text
 * @param {Writing & {next: string}} how  `next`: the character that comes after the text.
 *   `line`: the text starts a line, where a mark that starts a block is text too.
 */
function escapeText(text, how) {
  if (how.level < 0) {
    return text
  }
  if (how.level >= 2) {
    return text.replace(PUNCTUATION, "\\$&")
  }

  let out = ""
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    const last = text[i - 1]
    const next = text[i + 1]
    if ("\\`*[]<".includes(char)) {
      out += `\\${char}`
    } else if (char === "_") {
      // An underline in a word is part of the word.
      out += isWord(last) && isWord(next) ? "_" : "\\_"
    } else if (char === "~") {
      out += last === "~" || next === "~" ? "\\~" : "~"
    } else if (char === "&") {
      out += ENTITY.test(text.slice(i, i + 40)) ? "\\&" : "&"
    } else if (char === ":" && text.startsWith("//", i + 1) && /https?$/.test(text.slice(0, i))) {
      // A bare address is a link. This one is text.
      out += "\\:"
    } else if (char === "!" && next === undefined && how.next === "[") {
      out += "\\!"
    } else if ((char === "|" && how.cell) || (char === "#" && how.heading)) {
      out += `\\${char}`
    } else {
      out += char
    }
  }
  if (!how.line) {
    return out
  }

  // The marks that start a block: a heading, a quote, an item of a list, a rule, and the
  // line under a heading.
  return out
    .replace(/^(\d{1,9})([.)])(?= |$)/, "$1\\$2")
    .replace(/^#{1,6}(?= |$)/, "\\$&")
    .replace(/^[-+](?=[ -]|$)/, "\\$&")
    .replace(/^=(?==|$)/, "\\=")
    .replace(/^>/, "\\>")
}

// The first character that a part of a line writes, as far as the marks beside it care.
function firstOf(item) {
  switch (item?.t) {
    case undefined:
      return null
    case "text":
      return item.text[0]
    case "code":
      return "`"
    case "link":
      return "["
    case "image":
      return "!"
    case "break":
      return "\\"
    default:
      return MARKS[item.t][0][0]
  }
}

// An address in a link. One with a space, or with brackets that Markdown would count, goes
// between angle brackets.
function address(url) {
  const escaped = url.replace(/\\/g, "\\\\")
  if (/^[^\s<>()]+$/.test(url)) {
    return escaped
  }

  return /[<>\n]/.test(url) ? encodeURI(url).replace(/[()]/g, "\\$&") : `<${escaped}>`
}

const titleOf = (title) => (title ? ` "${squeeze(title).replace(/[\\"]/g, "\\$&")}"` : "")

function codeSpan(text, cell) {
  const runs = text.match(/`+/g) ?? []
  const ticks = "`".repeat(Math.max(0, ...runs.map((run) => run.length)) + 1)
  const edge = text.startsWith("`") || text.endsWith("`")
  const pad = edge || (text.startsWith(" ") && text.endsWith(" ") && text.trim()) ? " " : ""

  return ticks + pad + (cell ? text.replace(/\|/g, "\\|") : text) + pad + ticks
}

/**
 * The parts of a line as Markdown.
 *
 * @param {Inline[]} items
 * @param {Writing} how
 */
function writeInline(items, how) {
  let out = ""
  items.forEach((item, i) => {
    const before = out ? out.at(-1) : (how.before ?? " ")
    const after = firstOf(items[i + 1]) ?? how.after ?? " "
    // A line starts at the start of a paragraph, and after each break in it.
    const line = Boolean(how.flow) && (out ? out.endsWith("\n") : Boolean(how.line))
    const inner = { ...how, line: false }
    switch (item.t) {
      case "text":
        out += escapeText(item.text, { ...how, line, next: after })
        break
      case "code":
        out += codeSpan(item.text, how.cell)
        break
      case "break":
        out += how.heading || how.cell ? " " : "\\\n"
        break
      case "image": {
        const alt = escapeText(item.alt, { ...inner, next: "]" })
        out += `![${alt}](${address(item.src)}${titleOf(item.title)})`
        break
      }
      case "link": {
        const only = item.children.length === 1 ? item.children[0] : null
        const bare = only?.t === "text" && only.text === item.href && !item.title && !how.cell
        if (bare && /^[a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^\s<>]*$/.test(item.href)) {
          out += `<${item.href}>`
          break
        }

        const text = writeInline(item.children, { ...inner, before: "[", after: "]" })
        out += `[${text}](${address(item.href)}${titleOf(item.title)})`
        break
      }
      default: {
        const plain = () => writeInline(item.children, { ...how, line, before, after })
        if (how.level >= 1) {
          out += plain()
          break
        }

        // The first mark that the parser reads as this emphasis, here. With none, the words
        // stay with no emphasis.
        let written = null
        for (const mark of MARKS[item.t]) {
          const char = mark[0]
          const text = writeInline(item.children, { ...inner, before: char, after: char })
          const first = text[0]
          const last = text.at(-1)
          // A mark beside a mark of its kind is one longer mark.
          const alone = ![before, after, first, last].includes(char)
          if (alone && canOpen(char, before, first) && canClose(char, last, after)) {
            written = mark + text + mark
            break
          }
        }
        out += written ?? plain()
      }
    }
  })

  return out
}

const BULLETS = ["-", "+"]
const ORDERS = [".", ")"]
const SIDES = { left: ":--", center: ":-:", right: "--:" }

function writeList(list, level, other) {
  const mark = (list.ordered ? ORDERS : BULLETS)[other ? 1 : 0]
  const items = list.items.map((item, i) => {
    const marker = list.ordered ? `${list.start + i}${mark}` : mark
    const indent = " ".repeat(marker.length + 1)
    const box = item.task === null ? "" : `[${item.task ? "x" : " "}] `
    const lines = (box + writeBlocks(item.blocks, level, list.loose)).split("\n")

    return lines
      .map((line, k) => (k ? (line ? indent + line : "") : `${marker} ${line}`.trimEnd()))
      .join("\n")
  })

  return items.join(list.loose ? "\n\n" : "\n")
}

/**
 * @param {Block} block
 * @param {number} level  See `Writing`.
 * @param {boolean} other  For a list: write the other mark of its kind, because the list
 *   before it has the first. Two lists with one mark are one list.
 */
function writeBlock(block, level, other) {
  switch (block.type) {
    case "p":
      return writeInline(block.inline, { level, flow: true, line: true })
    case "heading":
      return `${"#".repeat(block.level)} ${writeInline(block.inline, { level, heading: true })}`
    case "quote":
      return writeBlocks(block.blocks, level)
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n")
    case "list":
      return writeList(block, level, other)
    case "code": {
      // A fence that is longer than each run of backticks in the code.
      const runs = block.text.match(/`+/g) ?? []
      const fence = "`".repeat(Math.max(2, ...runs.map((run) => run.length)) + 1)

      return `${fence}${block.language}\n${block.text}${block.text ? "\n" : ""}${fence}`
    }
    case "rule":
      // Not `---`: that makes a heading of the line above it, and a rule of `- ---`.
      return "***"
    default: {
      const row = (cells) =>
        `| ${cells.map((cell) => writeInline(cell, { level, cell: true })).join(" | ")} |`
      const marks = block.align.map((side) => SIDES[side] ?? "---")

      return [row(block.head), `| ${marks.join(" | ")} |`, ...block.rows.map(row)].join("\n")
    }
  }
}

/**
 * @param {Block[]} blocks
 * @param {number|number[]} levels  One level for all the blocks, or one for each.
 * @param {boolean} [loose]  A blank line goes between two blocks. False in an item of a list
 *   whose items are close together.
 */
export function writeBlocks(blocks, levels, loose = true) {
  let other = false
  const parts = blocks.map((block, i) => {
    const last = blocks[i - 1]
    const lists = block.type === "list" && last?.type === "list"
    other = lists && /** @type {*} */ (last).ordered === block.ordered ? !other : false

    return writeBlock(block, Array.isArray(levels) ? (levels[i] ?? 0) : levels, other)
  })

  return parts.join(loose ? "\n\n" : "\n")
}

// The model of a Markdown text, as the page would show the text.
const read = (markdown) => modelOf(cleanHtml(markdownToHtml(markdown)))
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// The level of each block that the panel wrote last, by the block. A user changes one block
// at a time, so the others are known.
const LEVELS = 500
const levels = new Map()

// The first level at which the block reads back as it is. The text gets a backslash only
// where the panel would read a mark: a page that reads more of Markdown than the panel does
// (HTML in the text, for one) reads such a text as it did before.
function levelOf(block) {
  const key = JSON.stringify(block)
  let level = levels.get(key)
  if (level === undefined) {
    // With no such level, the block has something that Markdown cannot say. Its marks stay.
    level = [-1, 0, 1, 2].find((one) => same([block], read(writeBlocks([block], one)))) ?? 0
    if (levels.size >= LEVELS) {
      levels.clear()
    }
    levels.set(key, level)
  }

  return level
}

/**
 * Rich text of the page as Markdown.
 *
 * @param {Node} root  The element that holds the text, or a fragment. Its content must be
 *   clean (see `cleanHtml`).
 * @returns {string}
 */
export function htmlToMarkdown(root) {
  const blocks = modelOf(root)

  return writeBlocks(blocks, blocks.map(levelOf))
}

// The model of each block of a Markdown text, by the text of the block.
const KEYS = 2000
const keys = new Map()

function keyOf(text) {
  let key = keys.get(text)
  if (key === undefined) {
    key = JSON.stringify(read(text))
    if (keys.size >= KEYS) {
      keys.clear()
    }
    keys.set(text, key)
  }

  return key
}

/**
 * The Markdown of a model, when a text was there before. A block that the text before has
 * is written as that text has it: what the user did not change stays as it is.
 *
 * @param {Block[]} model
 * @param {string} previous  The text before.
 * @returns {string|null}  Null: the blocks of the text before do not help.
 */
function writeKept(model, previous) {
  const before = markdownBlocks(previous)
  const had = before.map((part) => keyOf(part.text))
  const wanted = model.map((block) => JSON.stringify([block]))
  // The parts that show something: a heading with no text is in no model.
  const shown = had.flatMap((key, i) => (key === "[]" ? [] : [i]))
  if (shown.length === wanted.length && shown.every((at, i) => had[at] === wanted[i])) {
    return previous
  }

  // The part of the text before for each block: -1 for a block that is new. A user changes
  // one place of a text, so most blocks are where they were from the start, or from the end.
  const places = wanted.map(() => -1)
  const most = Math.min(wanted.length, shown.length)
  let head = 0
  while (head < most && had[shown[head]] === wanted[head]) {
    places[head] = shown[head]
    head++
  }
  let tail = 0
  while (tail < most - head && had[shown.at(-1 - tail)] === wanted.at(-1 - tail)) {
    places[wanted.length - 1 - tail] = shown.at(-1 - tail)
    tail++
  }
  for (let i = head, from = head; i < wanted.length - tail; i++) {
    for (let j = from; j < shown.length - tail; j++) {
      if (had[shown[j]] === wanted[i]) {
        places[i] = shown[j]
        from = j + 1
        break
      }
    }
  }
  if (places.every((at) => at === -1)) {
    return null
  }

  let out = ""
  for (let i = 0; i < model.length; i++) {
    const at = places[i]
    const last = i ? places[i - 1] : -1
    if (at !== -1) {
      // Two blocks that were together keep what was between them: the lines with no text,
      // and the parts that show nothing.
      const together = last !== -1 && had.slice(last + 1, at).every((key) => key === "[]")
      const between = together
        ? before
            .slice(last + 1, at)
            .reduce((text, part) => text + part.text + part.gap, before[last].gap)
        : "\n\n"
      out += (i ? between : "") + before[at].text
      continue
    }

    // The new blocks that are together are written together: one can change how the next
    // is written.
    let end = i + 1
    while (end < model.length && places[end] === -1) {
      end++
    }
    const blocks = model.slice(i, end)
    out += (i ? "\n\n" : "") + writeBlocks(blocks, blocks.map(levelOf))
    i = end - 1
  }

  // A block can change how the block after it reads. Then all the blocks are written anew.
  const after = markdownBlocks(out)
    .map((part) => keyOf(part.text))
    .filter((key) => key !== "[]")

  return after.length === wanted.length && after.every((key, i) => key === wanted[i]) ? out : null
}

// Each element, attribute, text and comment of a tree, as one text. `strong` and `b` are one
// element, because the cleaner writes the first for the second.
const RENAMED = { b: "strong", i: "em", strike: "s" }

function outline(node) {
  let out = ""
  for (const child of node.childNodes) {
    if (isText(child)) {
      out += JSON.stringify(/** @type {Text} */ (child).data)
    } else if (isElement(child)) {
      const element = /** @type {Element} */ (child)
      const attributes = [...element.attributes]
        .map(({ name, value }) => `${name}=${JSON.stringify(value)}`)
        .sort()
      const tag = RENAMED[element.localName] ?? element.localName
      out += `<${tag} ${attributes.join(" ")}>${outline(element)}</>`
    } else {
      out += "<!>"
    }
  }

  return out
}

/**
 * Whether the visual mode can change a text and lose nothing of it that the user did not
 * touch. Markdown must read back as it is after the panel writes it. HTML must have only
 * what the cleaner keeps: an attachment of Action Text, a class or a comment is not for this
 * editor.
 *
 * @param {"markdown"|"html"} format
 * @param {string} text
 */
export function keepsText(format, text) {
  if (!text.trim()) {
    return true
  }
  if (format === "markdown") {
    const model = read(text)
    return same(model, read(writeBlocks(model, 0)))
  }

  const parsed = new DOMParser().parseFromString(`<!doctype html><body>${text}`, "text/html")
  const kept = document.createElement("div")
  kept.append(keptHtml(text))

  return outline(parsed.body) === outline(kept)
}

/**
 * Text with no width that holds the cursor in a place that a browser has no cursor for: just
 * after a code, and not in it. It is a tool of the editor and no part of the text, so the
 * panel never writes it.
 */
export const CURSOR_HOLD = "\ufeff"

const inCode = (node) => Boolean(node.parentElement?.closest("pre"))
const isBlock = (node) => isElement(node) && BLOCKS.has(/** @type {Element} */ (node).localName)

/**
 * The HTML of what the user made, in the form that a parser reads as the browser shows it.
 * The page is not changed.
 *
 * @param {Element} root  The element that the user writes in.
 */
function htmlOf(root) {
  const box = /** @type {Element} */ (root.cloneNode(true))
  const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
  const lines = []
  for (let text = texts.nextNode(); text; text = texts.nextNode()) {
    const node = /** @type {Text} */ (text)
    node.data = node.data.replaceAll(CURSOR_HOLD, "")
    if (node.data.includes("\n") && !inCode(node)) {
      lines.push(node)
    }
  }
  // The view keeps the spaces of its text, so the end of a line in the text is a break that
  // the user made. Some browsers write a break that way.
  for (const node of lines) {
    const parts = node.data.split("\n")
    node.replaceWith(
      ...parts.flatMap((part, i) => (i ? [document.createElement("br"), part] : [part])),
    )
  }
  // A browser can put a list in a paragraph, which a parser reads as a list between two
  // empty paragraphs.
  for (const paragraph of [...box.querySelectorAll("p")].reverse()) {
    const children = [...paragraph.childNodes]
    if (!children.some(isBlock)) {
      continue
    }

    let line = null
    for (const child of children) {
      if (isBlock(child)) {
        line = null
        paragraph.before(child)
        continue
      }
      if (!line) {
        line = document.createElement("p")
        paragraph.before(line)
      }
      line.append(child)
    }
    paragraph.remove()
  }
  for (const paragraph of box.querySelectorAll("p")) {
    if (!paragraph.childNodes.length) {
      paragraph.remove()
    }
  }

  return box.innerHTML
}

// The elements that a line of text is in.
const HOLDERS = "p, div, h1, h2, h3, h4, h5, h6, li, td, th, blockquote, pre, dd, dt, summary"

/**
 * The HTML of what the visual mode shows, as the API keeps it: only the elements and the
 * attributes of rich text.
 *
 * @param {Element} root  The element that the user writes in.
 * @returns {string}
 */
export function visualHtml(root) {
  const box = document.createElement("div")
  box.append(keptHtml(htmlOf(root)))

  // A browser ends a line with a break that shows nothing. A line of its own with only a
  // break is an empty line, which stays.
  for (const holder of box.querySelectorAll(HOLDERS)) {
    const last = holder.lastChild
    const isBreak = last && isElement(last) && /** @type {Element} */ (last).localName === "br"
    if (isBreak && last.previousSibling && holder.localName !== "pre") {
      last.remove()
    }
  }

  // Text beside a block gets a paragraph. Text alone stays as it is: a value of one line.
  const children = [...box.childNodes]
  if (children.some(isBlock)) {
    let paragraph = null
    for (const child of children) {
      const blank = isText(child) && !(/** @type {Text} */ (child).data.trim())
      if (isBlock(child) || (blank && !paragraph)) {
        paragraph = null
        continue
      }
      if (!paragraph) {
        paragraph = document.createElement("p")
        child.before(paragraph)
      }
      paragraph.append(child)
    }
  }
  // A text with nothing to see is no text.
  const empty = !box.textContent.trim() && !box.querySelector("img, hr, input, table")

  return empty ? "" : box.innerHTML
}

/**
 * The text of what the visual mode shows, in the format of the field.
 *
 * @param {"markdown"|"html"} format
 * @param {Element} root  The element that the user writes in.
 * @param {string} [previous]  The text of the field before the change. Markdown keeps the
 *   blocks of it that the user did not change as they are written there.
 */
export function visualText(format, root, previous = "") {
  if (format !== "markdown") {
    return visualHtml(root)
  }

  const model = modelOf(cleanHtml(htmlOf(root)))

  return writeKept(model, previous) ?? writeBlocks(model, model.map(levelOf))
}

// A page can say bold and italic with styles only. The field keeps no style, so the marks of
// the text take their place.
function styleMarks(pasted) {
  const { body } = new DOMParser().parseFromString(`<!doctype html><body>${pasted}`, "text/html")
  for (const element of [...body.querySelectorAll("[style]")]) {
    const style = /** @type {HTMLElement} */ (element).style
    const weight = style.fontWeight
    const isBold = element.localName === "b" || element.localName === "strong"
    // Google Docs puts a whole text in a `b` that is not bold.
    if (isBold && (weight === "normal" || (weight && Number(weight) < 600))) {
      element.replaceWith(...element.childNodes)
      continue
    }

    const names = [
      // A heading is bold by itself.
      (weight === "bold" || Number(weight) >= 600) &&
        !/^(?:b|strong|th|h[1-6])$/.test(element.localName) &&
        "strong",
      style.fontStyle === "italic" && "em",
      `${style.textDecorationLine} ${style.textDecoration}`.includes("line-through") && "del",
    ]
    for (const name of names) {
      if (name) {
        const mark = document.createElement(name)
        mark.append(...element.childNodes)
        element.append(mark)
      }
    }
  }

  return body.innerHTML
}

/**
 * The HTML to put at the cursor for HTML that the user pastes: only what the field keeps.
 *
 * @param {"markdown"|"html"} format
 * @param {string} pasted
 */
export function pastedHtml(format, pasted) {
  const html = styleMarks(pasted)
  const box = document.createElement("div")
  box.append(
    format === "markdown"
      ? cleanHtml(markdownToHtml(htmlToMarkdown(cleanHtml(html))))
      : keptHtml(html),
  )
  oneSpace(box)
  // Words of one paragraph go in the line of the cursor.
  const only = box.children.length === 1 && box.firstElementChild.localName === "p"

  return (only ? box.firstElementChild : box).innerHTML
}

/**
 * Write each space of the content as the page shows it: one space between words, and none
 * at the ends of a line. The view keeps the spaces of its text, because a browser writes the
 * spaces that a user types in other text as spaces that do not break.
 *
 * @param {Node} root
 */
function oneSpace(root) {
  /** @type {Text|null} */
  let last = null
  // Nothing is in the line, or the line ends with a space: a space here shows nothing.
  let fresh = true
  const endLine = () => {
    if (last?.data.endsWith(" ")) {
      last.data = last.data.slice(0, -1)
      if (!last.data) {
        last.remove()
      }
    }
    last = null
    fresh = true
  }
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (isText(child)) {
        const text = /** @type {Text} */ (child)
        const data = text.data.replace(SPACES, " ")
        text.data = fresh && data.startsWith(" ") ? data.slice(1) : data
        if (!text.data) {
          text.remove()
          continue
        }
        last = text
        fresh = text.data.endsWith(" ")
        continue
      }
      if (!isElement(child)) {
        continue
      }

      const tag = /** @type {Element} */ (child).localName
      if (tag === "br" || BLOCKS.has(tag)) {
        endLine()
        if (tag !== "pre") {
          walk(child)
        }
        endLine()
      } else if (tag === "img" || tag === "input") {
        last = null
        fresh = false
      } else {
        walk(child)
      }
    }
  }
  walk(root)
  endLine()
}

/**
 * What the visual mode shows for a text of the field: nodes of the page.
 *
 * @param {"markdown"|"html"} format
 * @param {string} text
 * @returns {DocumentFragment}
 */
export function visualContent(format, text) {
  const content = format === "markdown" ? cleanHtml(markdownToHtml(text)) : keptHtml(text)
  oneSpace(content)
  // The end of the last line of a block of code shows nothing, and a browser keeps it when
  // the user takes the block away.
  for (const code of content.querySelectorAll("pre")) {
    const last = (code.lastElementChild?.localName === "code" ? code.lastElementChild : code)
      .lastChild
    if (last && isText(last)) {
      ;/** @type {Text} */ (last).data = /** @type {Text} */ (last).data.replace(/\n$/, "")
    }
  }
  // The user can set and clear the box of a task.
  for (const box of content.querySelectorAll("input[type=checkbox]")) {
    box.removeAttribute("disabled")
  }
  // A browser puts the cursor in a line. With no text there is no line.
  if (!content.childNodes.length) {
    const paragraph = document.createElement("p")
    paragraph.append(document.createElement("br"))
    content.append(paragraph)
  }

  return content
}

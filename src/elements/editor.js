// The editor of the panel for rich text. It shows the text as the API stores it (Markdown, or
// HTML), with a bar of buttons that put the marks in. In that mode the panel never writes the
// text again: what the user did not touch stays as it is.
//
// The visual mode shows the text as the reader sees it, and the user changes it there. The
// panel then writes the whole text, so the mode is only for a text that it can write with
// nothing lost (see `keepsText`). Another text shows there, but does not change.

import { escapeHtml, safeUrl } from "../core/markdown.js"
import { html, nothing, ref } from "../lit.js"
import { richContent } from "./rich.js"
import {
  CURSOR_HOLD,
  codeText,
  holdsCursor,
  keepsText,
  pastedHtml,
  visualContent,
  visualText,
} from "./visual.js"

/**
 * A change of the text of a text box: the text between `from` and `to` becomes `text`, then
 * the selection goes from `start` to `end`.
 *
 * @typedef {{from: number, to: number, text: string, start: number, end: number}} Edit
 */

/**
 * The text of a text box, and its selection.
 *
 * @typedef {{value: string, start: number, end: number}} Selected
 */

/**
 * Put marks around the selection. With the marks there, take them away.
 *
 * @param {Selected} state
 * @param {string} before
 * @param {string} after
 * @returns {Edit}
 */
export function wrapSelection({ value, start, end }, before, after) {
  const selected = value.slice(start, end)
  const outside =
    value.slice(start - before.length, start) === before &&
    value.slice(end, end + after.length) === after
  if (outside) {
    const from = start - before.length

    return {
      from,
      to: end + after.length,
      text: selected,
      start: from,
      end: from + selected.length,
    }
  }

  const inside =
    selected.length >= before.length + after.length &&
    selected.startsWith(before) &&
    selected.endsWith(after)
  if (inside) {
    const text = selected.slice(before.length, selected.length - after.length)

    return { from: start, to: end, text, start, end: start + text.length }
  }

  return {
    from: start,
    to: end,
    text: before + selected + after,
    start: start + before.length,
    end: end + before.length,
  }
}

// The lines that the selection touches, whole.
function selectedLines({ value, start, end }) {
  const from = value.lastIndexOf("\n", start - 1) + 1
  // A selection that ends at the start of a line does not take that line.
  const last = end > start && value[end - 1] === "\n" ? end - 1 : end
  const next = value.indexOf("\n", last)
  const to = next === -1 ? value.length : next

  return { from, to, lines: value.slice(from, to).split("\n") }
}

/**
 * Put a mark before each line of the selection. When each line has the mark, take it away.
 *
 * @param {Selected} state
 * @param {RegExp} mark  The mark at the start of a line that has it.
 * @param {(index: number) => string} prefix  The mark to put before the line at the index.
 * @param {RegExp} [other]  A mark that the new mark takes the place of: the mark of the other
 *   kind of list.
 * @returns {Edit}
 */
export function prefixLines(state, mark, prefix, other) {
  const { from, to, lines } = selectedLines(state)
  const written = lines.filter((line) => line.trim())
  const every = (pattern) => written.length > 0 && written.every((line) => pattern.test(line))
  const marked = every(mark)
  const change = !marked && other && every(other)
  let count = 0
  const text = lines
    .map((line) => {
      if (marked) {
        return line.replace(mark, "")
      }

      const rest = change ? line.replace(other, "") : line
      // A blank line between two paragraphs stays blank. A line alone takes the mark.
      return line.trim() || lines.length === 1 ? prefix(count++) + rest : line
    })
    .join("\n")

  return { from, to, text, start: from, end: from + text.length }
}

/**
 * What the Enter key does at the end of an item of a Markdown list: the next item starts. On
 * an item with no text, the list ends.
 *
 * @param {Selected} state
 * @returns {Edit|null}  Null: the key does what it does in a text box.
 */
export function continueList({ value, start, end }) {
  if (start !== end) {
    return null
  }

  const from = value.lastIndexOf("\n", start - 1) + 1
  const match = /^(\s*)(?:([-*+])|(\d{1,9})([.)]))( \[[ xX]\])? (.*)$/.exec(
    value.slice(from, start),
  )
  if (!match) {
    return null
  }

  const [, indent, bullet, number, mark, box, rest] = match
  if (!rest.trim()) {
    return { from, to: start, text: "", start: from, end: from }
  }

  const marker = bullet ?? `${Number(number) + 1}${mark}`
  const text = `\n${indent}${marker}${box ? " [ ]" : ""} `

  return { from: start, to: start, text, start: start + text.length, end: start + text.length }
}

const escapeAttribute = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;")
const isAddress = (text) => /^(?:https?:\/\/|mailto:|tel:)\S+$/.test(text)

const ITEM = /^\s*<li>(.*)<\/li>\s*$/

// Make the lines of the selection the items of a list in HTML. When they are such a list, take
// the list away, and when they are the other kind of list, change its kind.
function listLines(state, tag) {
  const { from, to, lines } = selectedLines(state)
  const inner = lines.slice(1, -1)
  const is = (name) =>
    lines.length > 2 &&
    lines[0].trim() === `<${name}>` &&
    lines.at(-1).trim() === `</${name}>` &&
    inner.every((line) => ITEM.test(line))
  let list = lines.map((line) => `  <li>${line}</li>`)
  if (is(tag)) {
    list = inner.map((line) => ITEM.exec(line)[1])
  } else if (is(tag === "ul" ? "ol" : "ul")) {
    list = inner
  }
  const text = is(tag) ? list.join("\n") : `<${tag}>\n${list.join("\n")}\n</${tag}>`

  return { from, to, text, start: from, end: from + text.length }
}

// The mark of an item of a Markdown list.
const BULLET = /^[-*+] /
const NUMBER = /^\d{1,9}[.)] /

/**
 * What each button of the bar does to the text, by the format of the text.
 *
 * @type {Record<"markdown"|"html", Record<string, (state: Selected) => Edit>>}
 */
export const MARKS = {
  markdown: {
    bold: (state) => wrapSelection(state, "**", "**"),
    italic: (state) => wrapSelection(state, "_", "_"),
    heading: (state) => prefixLines(state, /^#{1,6} /, () => "## "),
    link: (state) => {
      const selected = state.value.slice(state.start, state.end)
      const { start, end } = state
      // The text is the address: the words of the link are still to write.
      if (isAddress(selected)) {
        return { from: start, to: end, text: `[](${selected})`, start: start + 1, end: start + 1 }
      }

      const text = `[${selected}](https://)`
      const at = start + selected.length + 3

      return { from: start, to: end, text, start: at, end: at + "https://".length }
    },
    bullets: (state) => prefixLines(state, BULLET, () => "- ", NUMBER),
    numbers: (state) => prefixLines(state, NUMBER, (index) => `${index + 1}. `, BULLET),
    quote: (state) => prefixLines(state, /^> ?/, () => "> "),
    code: (state) =>
      state.value.slice(state.start, state.end).includes("\n")
        ? wrapSelection(state, "```\n", "\n```")
        : wrapSelection(state, "`", "`"),
  },
  html: {
    bold: (state) => wrapSelection(state, "<strong>", "</strong>"),
    italic: (state) => wrapSelection(state, "<em>", "</em>"),
    heading: (state) => wrapSelection(state, "<h2>", "</h2>"),
    link: (state) => {
      const selected = state.value.slice(state.start, state.end)
      const { start, end } = state
      if (isAddress(selected)) {
        const open = `<a href="${escapeAttribute(selected)}">`

        return {
          from: start,
          to: end,
          text: `${open}${selected}</a>`,
          start: start + open.length,
          end: start + open.length + selected.length,
        }
      }

      const at = start + '<a href="'.length

      return {
        from: start,
        to: end,
        text: `<a href="https://">${selected}</a>`,
        start: at,
        end: at + "https://".length,
      }
    },
    bullets: (state) => listLines(state, "ul"),
    numbers: (state) => listLines(state, "ol"),
    quote: (state) => wrapSelection(state, "<blockquote>", "</blockquote>"),
    code: (state) =>
      state.value.slice(state.start, state.end).includes("\n")
        ? wrapSelection(state, "<pre><code>", "</code></pre>")
        : wrapSelection(state, "<code>", "</code>"),
  },
}

// The keys that do what a button does, with Ctrl or with the Command key.
const KEYS = { b: "bold", i: "italic", k: "link" }

/**
 * Make a change in a text box, and tell the form.
 *
 * @param {HTMLTextAreaElement} input
 * @param {Edit} edit
 */
export function applyEdit(input, edit) {
  input.focus()
  input.setSelectionRange(edit.from, edit.to)
  // Only a command of the browser keeps the change in what Ctrl+Z takes back. Not each
  // browser has the command for a text box.
  let done = false
  if (edit.text || edit.from !== edit.to) {
    try {
      done = edit.text
        ? document.execCommand("insertText", false, edit.text)
        : document.execCommand("delete")
    } catch {
      done = false
    }
  }
  if (!done) {
    input.setRangeText(edit.text, edit.from, edit.to, "end")
    input.dispatchEvent(new Event("input", { bubbles: true }))
  }
  input.setSelectionRange(edit.start, edit.end)
}

const editorOf = (node) => /** @type {HTMLElement} */ (node.closest(".dp-editor"))
const inputOf = (node) =>
  /** @type {HTMLTextAreaElement} */ (editorOf(node).querySelector(".dp-editor-input"))
const viewOf = (node) =>
  /** @type {HTMLElement} */ (editorOf(node).querySelector(".dp-editor-preview"))
const toggleOf = (node) =>
  /** @type {HTMLElement} */ (editorOf(node).querySelector(".dp-editor-toggle"))
const noteOf = (node) =>
  /** @type {HTMLElement} */ (editorOf(node).querySelector(".dp-editor-note"))
// The buttons that change the text.
const markButtons = (node) =>
  /** @type {NodeListOf<HTMLButtonElement>} */ (
    editorOf(node).querySelectorAll('.dp-editor-bar button[data-action^="mark-"]')
  )
const formatOf = (node) => /** @type {"markdown"|"html"} */ (editorOf(node).dataset.format)
// True while the user changes the text as the reader sees it.
const isVisual = (node) => editorOf(node).dataset.mode === "visual"
// A text box that the page locks, by itself or by a group of fields around it.
const isLocked = (input) => input.readOnly || input.matches(":disabled")

function mark(input, name) {
  const { value, selectionStart: start, selectionEnd: end } = input
  applyEdit(input, MARKS[formatOf(input)][name]({ value, start, end }))
}

// What each view shows: the text, and what decides how it shows.
const shown = new WeakMap()
const stateOf = (view) =>
  [
    formatOf(view),
    toggleOf(view).dataset.action,
    inputOf(view).readOnly,
    inputOf(view).matches(":disabled"),
    inputOf(view).value,
  ].join("\0")

/**
 * The text that each view was made of, and for HTML the text that the panel writes for the
 * view as it was made. The text of a view that is as it was made is the text that it was
 * made of, each character of it.
 *
 * `holds`: what `holdsCursor` said of the view then.
 *
 * @type {WeakMap<HTMLElement, {source: string, base: string|null, holds: boolean}>}
 */
const made = new WeakMap()

// The place of the cursor in each view. Some browsers take the selection away when the focus
// leaves the view, and a button of the bar is for the place where the cursor was.
const ranges = new WeakMap()

// The buttons that change the text do nothing for a text that does not change.
function setButtons(editor) {
  const locked = isLocked(inputOf(editor))
  const off = locked || (!viewOf(editor).hidden && !isVisual(editor))
  let stop = null
  for (const button of markButtons(editor)) {
    button.disabled = off
    stop ??= button.tabIndex === 0 ? button : null
  }
  // A button that does nothing is no stop of the Tab key.
  if (off && stop) {
    stopAt(toggleOf(editor))
  }
}

function setAttribute(element, name, value) {
  if (value) {
    element.setAttribute(name, value)
  } else {
    element.removeAttribute(name)
  }
}

// The view says of the field what the text box says: that the value is wrong, and where the
// reason is.
function describe(view) {
  if (!view.hasAttribute("role")) {
    return
  }

  const input = inputOf(view)
  const note = noteOf(view)
  const reasons = [input.getAttribute("aria-describedby"), note.hidden ? null : note.id]
  setAttribute(view, "aria-invalid", input.getAttribute("aria-invalid"))
  setAttribute(view, "aria-describedby", reasons.filter(Boolean).join(" "))
  setAttribute(view, "aria-required", input.required ? "true" : null)
}

/**
 * Show the text of the text box as the page will show it, when the view does not show it. In
 * the visual mode the user can change it there, when the text is one that the mode can keep.
 */
function fillView(view) {
  const editor = editorOf(view)
  const input = inputOf(view)
  const toggle = toggleOf(view)
  const format = formatOf(view)
  const state = stateOf(view)
  if (view.hidden || shown.get(view) === state) {
    return
  }

  const textbox = toggle.dataset.action === "visual"
  const visual = textbox && !isLocked(input)
  const edits = visual && keepsText(format, input.value)
  // The row of a link is for a place in the text that goes away.
  closeLink(editor)
  editor.dataset.mode = edits ? "visual" : "preview"
  shown.set(view, state)
  view.replaceChildren(
    edits ? visualContent(format, input.value) : richContent(format, input.value),
  )
  const holds = holdsCursor(view)
  made.set(view, {
    source: input.value,
    base: edits && format === "html" ? visualText(format, view, input.value, holds) : null,
    holds,
  })
  ranges.delete(view)
  if (!edits) {
    // The view can have the focus: it is no editor now, and the browser does not say so.
    // Some browsers take a setting only with the focus in an editor, so this is first.
    giveSettings(view)
  }
  view.contentEditable = String(edits)
  // A text box that does not change still takes the focus, as a text box of the browser
  // does. One that is off takes none, and none for a click.
  const disabled = input.matches(":disabled")
  const stop = textbox ? "0" : "-1"
  setAttribute(view, "tabindex", disabled ? null : stop)
  setAttribute(view, "aria-readonly", textbox && !disabled ? String(!edits) : null)
  setAttribute(view, "aria-disabled", textbox && disabled ? "true" : null)
  if (disabled) {
    // A link in a text box that is off is no stop of the Tab key.
    view.querySelectorAll("a[href]").forEach((link) => link.setAttribute("tabindex", "-1"))
  }
  noteOf(view).hidden = !visual || edits
  setButtons(editor)
  describe(view)
}

// The one button of the bar that the Tab key stops at.
function stopAt(button) {
  for (const other of button.closest(".dp-editor-bar").querySelectorAll("button")) {
    other.tabIndex = other === button ? 0 : -1
  }
}

// Show the text as the page will show it, or go back to the text box.
function toggleView(button) {
  const editor = editorOf(button)
  const input = inputOf(button)
  const view = viewOf(button)
  const on = button.getAttribute("aria-pressed") !== "true"
  // The editor keeps its height: what is below it does not move. A text box that is not
  // shown yet, in a dialog that is not open, has no height to keep.
  const height = input.offsetHeight

  button.setAttribute("aria-pressed", String(on))
  view.style.minHeight = on && height ? `${height}px` : ""
  closeLink(editor)
  input.hidden = on
  view.hidden = !on
  if (on) {
    fillView(view)
  } else {
    // No browser tells a view that it lost the focus when the view goes away.
    giveSettings(view)
    shown.delete(view)
    made.delete(view)
    ranges.delete(view)
    view.replaceChildren()
    view.contentEditable = "false"
    editor.dataset.mode = "text"
    noteOf(view).hidden = true
    setButtons(editor)
  }
  // In a view that does not change, the other buttons do nothing, so this one is the stop of
  // the Tab key.
  stopAt(button)
}

// What the browser does to the text at the cursor. Only a command of the browser stays in
// what Ctrl+Z takes back.
function command(name, value = null) {
  try {
    return document.execCommand(name, false, value)
  } catch {
    return false
  }
}

// The element with one of the names that a node is in, inside the view: the nearest.
function holderAt(view, node, names) {
  if (!node || !view.contains(node)) {
    return null
  }
  for (; node && node !== view; node = node.parentNode) {
    if (names.includes(/** @type {Element} */ (node).localName)) {
      return /** @type {HTMLElement} */ (node)
    }
  }

  return null
}

// The element that the cursor is in, and the elements that the two ends of a selection are
// in.
const holderOf = (view, names) => holderAt(view, document.getSelection()?.anchorNode, names)
const holdersOf = (view, names) => {
  const { anchorNode, focusNode } = document.getSelection() ?? {}

  return [holderAt(view, anchorNode, names), holderAt(view, focusNode, names)]
}

// True when the selection is in the view, from its start to its end.
function selects(view) {
  const { anchorNode, focusNode } = document.getSelection() ?? {}

  return Boolean(anchorNode && focusNode && view.contains(anchorNode) && view.contains(focusNode))
}

// True when the selection is in an element of the view, or has a part of one in it.
function touches(view, selector) {
  const selection = document.getSelection()
  if (!selection?.rangeCount) {
    return false
  }

  const range = selection.getRangeAt(0)

  return [...view.querySelectorAll(selector)].some((element) => range.intersectsNode(element))
}

// True when the selection has one end in the view, and the other end out of it.
function straddles(view) {
  const { anchorNode, focusNode } = document.getSelection() ?? {}

  return Boolean(anchorNode && focusNode) && view.contains(anchorNode) !== view.contains(focusNode)
}

const inView = (view, range) =>
  Boolean(range) && view.contains(range.startContainer) && view.contains(range.endContainer)

// Give the focus to the view, with the selection where it was. With none there, the cursor
// goes to the end of the text.
function enter(view) {
  const selection = document.getSelection()
  // A browser can take the selection away when the focus leaves the view, and also when
  // the view gets the focus again.
  const range = selects(view) ? selection.getRangeAt(0).cloneRange() : ranges.get(view)
  view.focus()
  if (!inView(view, range)) {
    selection.selectAllChildren(view)
    selection.collapseToEnd()
    return
  }

  const now = selection.rangeCount ? selection.getRangeAt(0) : null
  const same =
    now &&
    now.compareBoundaryPoints(Range.START_TO_START, range) === 0 &&
    now.compareBoundaryPoints(Range.END_TO_END, range) === 0
  if (!same) {
    selection.removeAllRanges()
    selection.addRange(range)
  }
}

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"]
// The elements that hold a line of text. Text with none of them around it is bare.
const LINES = ["p", "li", "pre", "td", "th", ...HEADINGS]

/**
 * The place of the cursor in the text of the view, as a count of characters: the elements
 * around the text can change, and the place stays.
 */
function cursorAt(view) {
  const selection = document.getSelection()
  const { anchorNode, anchorOffset } = selection
  const inText = anchorNode?.nodeType === Node.TEXT_NODE && view.contains(anchorNode)
  if (!selection.isCollapsed || !inText) {
    return null
  }

  const range = document.createRange()
  range.selectNodeContents(view)
  range.setEnd(anchorNode, anchorOffset)

  // The end of a line and the start of the next line have the same count.
  return { count: range.toString().length, start: anchorOffset === 0 }
}

function putCursor(view, at) {
  if (!at) {
    return
  }

  const texts = document.createTreeWalker(view, NodeFilter.SHOW_TEXT)
  let { count } = at
  for (let text = texts.nextNode(); text; text = texts.nextNode()) {
    const { length } = /** @type {Text} */ (text)
    if (count < length || (count === length && !at.start)) {
      document.getSelection().collapse(text, count)
      return
    }
    count -= length
  }
}

// The item of a list that a place of the selection is in.
const itemOf = (view, node) => {
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement
  const item = element?.closest("li") ?? null

  return item && view.contains(item) ? item : null
}

// True when nothing is before a node in its line.
function startsLine(node) {
  let before = node.previousSibling
  while (before?.nodeType === Node.TEXT_NODE && !before.data) {
    before = before.previousSibling
  }

  return !before || before.nodeName === "BR"
}

// The boxes of the view that start a line, and are in no item of a list. The box of a task
// starts its item, and a browser can make one paragraph of the items, with a break between
// them. A box with text before it is of the writer of the text.
const looseBoxes = (view) =>
  [...view.querySelectorAll("input[type=checkbox]")].filter(
    (box) => !box.closest("li") && startsLine(box),
  )

// The box of a task is of an item of a list. It goes away with its item, and so does the
// space after it.
function dropBoxes(view, boxes, at) {
  for (const box of boxes) {
    const next = box.nextSibling
    if (next?.nodeType === Node.TEXT_NODE && next.data.startsWith(" ")) {
      const before = document.createRange()
      before.selectNodeContents(view)
      before.setEnd(next, 0)
      const count = before.toString().length
      if (at && count < at.count) {
        at.count--
        // The cursor was after the space: it is at the start of the line now.
        at.start = at.count === count
      }
      next.data = next.data.slice(1)
    }
    box.remove()
  }
}

// Make a list of the line, or make the item of such a list a paragraph again.
function list(view, name, tag) {
  const selection = document.getSelection()
  const items = [itemOf(view, selection.anchorNode), itemOf(view, selection.focusNode)]
  // No browser has a sound command for an item of a list that is in an item of a list.
  if (items.some((item) => item && itemOf(view, item.parentElement))) {
    return
  }

  // Chrome puts the cursor at the start of the item.
  const at = cursorAt(view)
  const off = items.every((item) => item?.parentElement.localName === tag)
  const loose = new Set(off ? looseBoxes(view) : [])
  command(name)
  if (off) {
    // The browser leaves the text of the item with no element around it.
    command("formatBlock", "p")
    // The boxes that are in no item now, and were in one. A browser can make a new element
    // of each, so the ones that were in no item before are the ones to keep.
    dropBoxes(
      view,
      looseBoxes(view).filter((box) => !loose.has(box)),
      at,
    )
  }
  putCursor(view, at)
}

// The browsers have no command that takes a code away, and they keep text that a command
// puts in place of a code in the code. So these two changes are not in what Ctrl+Z takes
// back.
function codeToText(span) {
  const text = document.createTextNode(span.textContent)
  span.replaceWith(text)
  document.getSelection().collapse(text, text.length)
}

function codeToParagraph(block) {
  const paragraph = document.createElement("p")
  const lines = codeText(block).replace(/\n$/, "").split("\n")
  paragraph.append(
    ...lines.flatMap((line, i) => (i ? [document.createElement("br"), line] : [line])),
  )
  if (!paragraph.textContent) {
    paragraph.replaceChildren(document.createElement("br"))
  }
  block.replaceWith(paragraph)
  document.getSelection().selectAllChildren(paragraph)
  document.getSelection().collapseToEnd()
}

// Put the content of an element in its place, with the selection as it was.
function unwrap(element) {
  const selection = document.getSelection()
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection
  element.replaceWith(...element.childNodes)
  if (anchorNode?.isConnected && focusNode?.isConnected) {
    selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)
  }
}

// True when the button for code makes a block: with no text selected, or with lines.
function wantsBlock() {
  const selection = document.getSelection()

  return selection.isCollapsed || selection.toString().includes("\n")
}

// True when the editor can put the text that holds the cursor in the view.
const holds = (view) => made.get(view)?.holds ?? false
const holdOf = (view) => (holds(view) ? CURSOR_HOLD : "")

/** What each button of the bar does in the visual mode. */
const COMMANDS = {
  // A heading is bold: the browser would write a style for words of it that are not.
  bold: (view) => holderOf(view, HEADINGS) || command("bold"),
  italic: () => command("italic"),
  heading: (view) => command("formatBlock", holderOf(view, HEADINGS) ? "p" : "h2"),
  bullets: (view) => list(view, "insertUnorderedList", "ul"),
  numbers: (view) => list(view, "insertOrderedList", "ol"),
  quote: (view) => {
    const quote = holderOf(view, ["blockquote"])
    const item = holderOf(view, ["li"])
    if (quote && item && quote.contains(item)) {
      // For a list in a quote, some browsers take the item out of its list for the command
      // that takes a block out of a quote. So this change is not in what Ctrl+Z takes back.
      unwrap(quote)
    } else if (quote) {
      command("outdent")
      // The browser can leave the text of the quote with no element around it. A heading
      // that was in the quote stays a heading.
      if (!holderOf(view, LINES)) {
        command("formatBlock", "p")
      }
    } else if (item) {
      command("formatBlock", "blockquote")
    } else {
      // This command puts the paragraph in the quote, so the next paragraph is in it too.
      command("indent")
    }
  },
  code: (view) => {
    const selection = document.getSelection()
    const block = holderOf(view, ["pre"])
    const span = block ? null : holderOf(view, ["code"])
    if (block) {
      codeToParagraph(block)
    } else if (span) {
      codeToText(span)
    } else if (wantsBlock()) {
      command("formatBlock", "pre")
    } else {
      command("insertHTML", `<code>${escapeHtml(selection.toString())}</code>${holdOf(view)}`)
    }
  },
  link: (view) => openLink(view),
}

// The buttons that make a block of the line.
const BLOCK_MARKS = ["heading", "bullets", "numbers", "quote"]

/**
 * Whether a button does its work at the cursor. Markdown has no mark in a code, and no block
 * in a cell of a table: there a command would show what the text cannot say.
 */
function permits(view, name) {
  // A selection that goes out of the view is not for its bar.
  if (!selects(view)) {
    return false
  }
  if (formatOf(view) !== "markdown") {
    return true
  }

  // A block of code: only the button that takes it away, for a selection that is all in it.
  if (touches(view, "pre")) {
    const [from, to] = holdersOf(view, ["pre"])

    return name === "code" && Boolean(from) && from === to
  }

  const block = BLOCK_MARKS.includes(name)
  const cell = touches(view, "td, th")
  const [from, to] = holdersOf(view, ["code"])
  if (from || to) {
    // A code: the button that takes it away, and the blocks around its line.
    return name === "code" ? from === to : block && !cell
  }

  if (cell && name === "code") {
    // A code is of one line, so of one cell.
    const [start, end] = holdersOf(view, ["td", "th"])

    return Boolean(start) && start === end && !wantsBlock()
  }

  return !cell || !block
}

// What a button of the bar does in the view, and its key.
function run(view, name) {
  if (!permits(view, name)) {
    return
  }

  COMMANDS[name](view)
  dropStyles(view)
  readView(view)
}

// The place in the text that each row for a link is for.
const linked = new WeakMap()

const linkRow = (node) =>
  /** @type {HTMLElement} */ (editorOf(node).querySelector(".dp-editor-link"))

// Ask for the address of the link at the cursor, or of a new link.
function openLink(view) {
  const row = linkRow(view)
  const field = row.querySelector("input")
  const selection = document.getSelection()
  linked.set(row, selects(view) ? selection.getRangeAt(0).cloneRange() : null)
  field.value = holderOf(view, ["a"])?.getAttribute("href") ?? ""
  field.removeAttribute("aria-invalid")
  row.hidden = false
  // The input of a row that is not shown is no input that a form starts at.
  field.hidden = false
  field.focus()
  field.select()
}

// Take the row away. The cursor goes back to its place in the text.
function closeLink(editor, back = false) {
  const row = linkRow(editor)
  if (!row || row.hidden) {
    return
  }

  const range = linked.get(row)
  const field = row.querySelector("input")
  row.hidden = true
  field.hidden = true
  field.value = ""
  linked.delete(row)
  if (!back) {
    return
  }

  const view = viewOf(editor)
  view.focus()
  if (inView(view, range)) {
    const selection = document.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  }
}

// The endings of the names of files. A name that ends so is a page of this site.
const FILE = new RegExp(
  "\\.(?:html?|php|aspx?|jsp|pdf|png|jpe?g|gif|svg|webp|avif|ico|bmp|txt|md|rtf|js|mjs|ts|" +
    "css|json|xml|ya?ml|csv|tsv|zip|gz|tgz|tar|rar|7z|docx?|xlsx?|pptx?|od[tsp]|mp[34]|" +
    "m4[av]|mov|avi|webm|wav|ogg|exe|dmg|apk|iso|log|sql|bak)$",
  "i",
)
// The name of a site: words with dots between them, and the last word is of letters.
const SITE = /^(?:[\p{L}\p{M}\p{N}-]+\.)+[\p{L}\p{M}]{2,}(?=[:/?#]|$)/u
// A computer with no such name: this one, or the four numbers of its address.
const LOCAL = /^(?:localhost|\d{1,3}(?:\.\d{1,3}){3})(?=[:/?#]|$)/i

// The address that the user wrote, as the address of a link. The name of a site with
// nothing before it gets `https://`: `example.com/page`. Not `docs/intro` and not
// `intro.html`, which are pages of this site.
function addressOf(given) {
  if (LOCAL.test(given)) {
    return `http://${given}`
  }

  const name = SITE.exec(given)?.[0]

  return name && !FILE.test(name) ? `https://${given}` : given
}

// Make the link, change its address, or with no address take the link away.
function saveLink(editor) {
  const row = linkRow(editor)
  const field = row.querySelector("input")
  const view = viewOf(editor)
  const given = field.value.trim()
  const url = addressOf(given)
  if (url && safeUrl(url) === null) {
    field.setAttribute("aria-invalid", "true")
    field.focus()
    return
  }

  closeLink(editor, true)
  const selection = document.getSelection()
  const link = holderOf(view, ["a"])
  if (link && given === (link.getAttribute("href") ?? "").trim()) {
    // The address is as it was, and so is the link.
    return
  }

  if (link && url) {
    // Firefox puts a link in the link for the command that makes one.
    link.setAttribute("href", url)
  } else if (link) {
    selection.selectAllChildren(link)
    command("unlink")
  } else if (!url) {
    command("unlink")
  } else if (selection.isCollapsed) {
    // The address is the text of the link. The next words are not of the link.
    const address = escapeHtml(url)
    command("insertHTML", `<a href="${address}">${address}</a>${holdOf(view)}`)
  } else {
    command("createLink", url)
  }
  dropStyles(view)
  readView(view)
}

function onLinkKey(event) {
  // A key that writes a character of more than one key is not for the row.
  if (event.isComposing) {
    return
  }
  if (event.key === "Enter" && event.target.localName === "input") {
    // Not the form: the address is not a value of the record.
    event.preventDefault()
    saveLink(editorOf(event.currentTarget))
  } else if (event.key === "Escape") {
    event.preventDefault()
    event.stopPropagation()
    closeLink(editorOf(event.currentTarget), true)
  }
}

function onLinkClick(event) {
  const button = event.target.closest("button")
  if (button?.dataset.action === "link-save") {
    saveLink(editorOf(button))
  } else if (button) {
    closeLink(editorOf(button), true)
  }
}

// The address is no value of the record: the form must not take it for a change.
function onLinkInput(event) {
  event.stopPropagation()
  event.target.removeAttribute("aria-invalid")
}

function onBarClick(event) {
  const button = event.target.closest("button")
  if (!button || button.disabled) {
    return
  }

  const { action } = button.dataset
  if (action === "preview" || action === "visual") {
    toggleView(button)
    return
  }

  stopAt(button)
  const name = action.replace("mark-", "")
  if (isVisual(button)) {
    const view = viewOf(button)
    // A selection that goes out of the view is not for its bar.
    if (!straddles(view)) {
      enter(view)
      run(view, name)
    }
  } else {
    mark(inputOf(button), name)
  }
}

// A press on a button must not take the cursor out of the text that the button is for.
function onBarPress(event) {
  if (isVisual(event.currentTarget) && event.target.closest("button[data-action^=mark-]")) {
    event.preventDefault()
  }
}

// The browser cannot show what is wrong with a text box that the view hides.
function onInvalid(event) {
  const input = event.currentTarget
  if (input.hidden) {
    toggleView(toggleOf(input))
  }
}

// A click on the label of the field is a click on the text box. The view is in its place.
function onInputClick(event) {
  const input = event.currentTarget
  if (input.hidden) {
    enter(viewOf(input))
  }
}

// The bar is one stop of the Tab key: the arrow keys go from button to button.
function onBarKey(event) {
  const buttons = [...event.currentTarget.querySelectorAll("button:not(:disabled)")]
  const at = buttons.indexOf(event.target)
  const back =
    getComputedStyle(event.currentTarget).direction === "rtl" ? "ArrowRight" : "ArrowLeft"
  const forth = back === "ArrowLeft" ? "ArrowRight" : "ArrowLeft"
  const to = {
    [back]: at - 1,
    [forth]: at + 1,
    Home: 0,
    End: buttons.length - 1,
  }[event.key]
  if (at === -1 || to === undefined) {
    return
  }

  event.preventDefault()
  const next = buttons[(to + buttons.length) % buttons.length]
  for (const button of event.currentTarget.querySelectorAll("button")) {
    button.tabIndex = button === next ? 0 : -1
  }
  next.focus()
}

function onInputKey(event) {
  const input = event.currentTarget
  const format = formatOf(input)
  const { value, selectionStart: start, selectionEnd: end } = input
  const command = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
  const name = command ? KEYS[event.key.toLowerCase()] : null
  if (name) {
    event.preventDefault()
    if (!isLocked(input)) {
      mark(input, name)
    }
    return
  }

  const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
  if (event.key !== "Enter" || !plain || event.isComposing || format !== "markdown") {
    return
  }

  const edit = continueList({ value, start, end })
  if (edit && !isLocked(input)) {
    event.preventDefault()
    applyEdit(input, edit)
  }
}

// A browser writes the look of what it joins as styles. The text of the field has none, so
// the view must not show them.
function dropStyles(view) {
  const styled = view.querySelectorAll("[style], span, font")
  if (!styled.length) {
    return
  }

  const selection = document.getSelection()
  let { anchorNode, anchorOffset, focusNode, focusOffset } = selection
  // A place in an element that goes away is the same place in the element around it.
  const moved = (node, offset, element) =>
    node === element
      ? [element.parentNode, [...element.parentNode.childNodes].indexOf(element) + offset]
      : [node, offset]
  for (const element of styled) {
    element.removeAttribute("style")
    if (element.localName !== "span" && element.localName !== "font") {
      continue
    }
    ;[anchorNode, anchorOffset] = moved(anchorNode, anchorOffset, element)
    ;[focusNode, focusOffset] = moved(focusNode, focusOffset, element)
    element.replaceWith(...element.childNodes)
  }
  // The text that the cursor is in moved, and the cursor with it.
  if (anchorNode?.isConnected && focusNode?.isConnected && view.contains(anchorNode)) {
    selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)
  }
}

// True while the editor does more than one command for one change of the user. The text of
// the field is read at the end.
let busy = false

function together(act) {
  busy = true
  try {
    act()
  } finally {
    busy = false
  }
}

// With no text left, the line is a paragraph again: not the heading, the quote or the code
// that the text started with.
function resetEmpty(view) {
  // A space is text: the first spaces of a line of code, for one.
  const text = view.textContent.replaceAll(CURSOR_HOLD, "")
  if (text || view.querySelector("img, hr, input, table, li")) {
    return
  }

  together(() => {
    const selection = document.getSelection()
    // A quote in a quote: one step out for each.
    for (let depth = 0; depth < 16 && holderOf(view, ["blockquote"]); depth++) {
      command("outdent")
    }
    if (!holderOf(view, ["p"])) {
      command("formatBlock", "p")
    }
    // A browser can leave the element of a code or of a mark around the empty line, and the
    // next text would be in it. It can also leave a paragraph with no line in it.
    if (view.querySelector(":not(p, br), p:empty")) {
      selection.selectAllChildren(view)
      command("delete")
      command("formatBlock", "p")
    }
    // The browser keeps the look of the text that was there for the next text. A cursor
    // that is put in its place again has no such look.
    if (selection.anchorNode) {
      selection.collapse(selection.anchorNode, selection.anchorOffset)
    }
  })
}

// Give the text of the view to the text box, which is the input of the form.
function readView(view) {
  const input = inputOf(view)
  const { source, base, holds } = made.get(view)
  const written = visualText(formatOf(view), view, source, holds)
  // The HTML of a view that is as it was made is the text that the view was made of.
  const text = written === base ? source : written
  if (text === input.value) {
    return
  }

  input.value = text
  shown.set(view, stateOf(view))
  input.dispatchEvent(new Event("input", { bubbles: true }))
}

function onViewInput(event) {
  const view = event.currentTarget
  if (!isVisual(view)) {
    return
  }

  // The form hears of the change from its input, not from the view.
  event.stopPropagation()
  // The text of a character that the user still composes is no text of the field yet, and a
  // change of the elements would end the composition.
  if (busy || event.isComposing) {
    return
  }

  const box = event.target
  if (box !== view && box.localName === "input") {
    // The HTML of the view has the state of the box of a task only as an attribute.
    box.toggleAttribute("checked", box.checked)
  } else {
    dropStyles(view)
    if (event.inputType?.startsWith("delete")) {
      resetEmpty(view)
    }
  }
  readView(view)
}

// Some browsers tell of no change after the last character that the user composed.
function onViewComposed(event) {
  const view = event.currentTarget
  if (isVisual(view)) {
    dropStyles(view)
    readView(view)
  }
}

// The text of a block of code before the cursor, and after it.
function aroundCursor(block) {
  const selection = document.getSelection()
  const range = selection.getRangeAt(0)
  const before = document.createRange()
  before.selectNodeContents(block)
  before.setEnd(range.startContainer, range.startOffset)
  const after = document.createRange()
  after.selectNodeContents(block)
  after.setStart(range.endContainer, range.endOffset)

  return [codeText(before.cloneContents()), codeText(after.cloneContents())]
}

// A paragraph after the block of code, with the cursor in it.
function leaveCode(block) {
  const pre = block.closest("pre")
  // The empty lines at the end of the block go away, with the element of each.
  for (let last = block.lastChild; last; last = block.lastChild) {
    const text = last.nodeType === Node.TEXT_NODE ? /** @type {Text} */ (last) : null
    if (text) {
      let end = text.data.length
      while (end && text.data[end - 1] === "\n") {
        end--
      }
      if (end) {
        text.data = text.data.slice(0, end)
        break
      }
    }
    if (text || /** @type {Element} */ (last).localName === "br") {
      last.remove()
      continue
    }
    // The last line is in an element: the `code` of a block from Markdown.
    block = /** @type {HTMLElement} */ (last)
  }

  const paragraph = document.createElement("p")
  paragraph.append(document.createElement("br"))
  // A block with no line left is no block: the paragraph takes its place.
  if (codeText(pre)) {
    pre.after(paragraph)
  } else {
    pre.replaceWith(paragraph)
  }
  document.getSelection().collapse(paragraph, 0)
}

// The way that each key goes in the text. An arrow goes by what the user sees: in a text
// from right to left, the left arrow goes on.
const WAYS = { Backspace: "backward", Delete: "forward", ArrowLeft: "left", ArrowRight: "right" }

/**
 * The text that holds the cursor has no width: a key that goes over it does nothing that the
 * user sees. So the cursor goes past that text first, and the key then does its work.
 */
function passHold(view, key) {
  const selection = document.getSelection()
  const way = WAYS[key]
  const held = way && holds(view) && selection.isCollapsed && typeof selection.modify === "function"
  if (!held || !view.textContent.includes(CURSOR_HOLD)) {
    return
  }

  // The browser knows which character is beside the cursor, also in another element.
  const { anchorNode, anchorOffset } = selection
  selection.modify("extend", way, "character")
  if (selection.toString() === CURSOR_HOLD) {
    selection.collapse(selection.focusNode, selection.focusOffset)
  } else {
    selection.collapse(anchorNode, anchorOffset)
  }
}

function onViewKey(event) {
  const view = event.currentTarget
  if (!isVisual(view) || event.isComposing) {
    return
  }

  const modified = event.ctrlKey || event.metaKey || event.altKey
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
    // The keys of the bar, which are the keys of the text box too.
    const name = KEYS[event.key.toLowerCase()]
    if (name) {
      event.preventDefault()
      run(view, name)
    }
    return
  }
  if (!modified) {
    passHold(view, event.key)
  }

  // A selection that is not all in one block of code is for the browser.
  const [from, to] = event.key === "Enter" && !modified ? holdersOf(view, ["pre"]) : []
  const block = from && from === to ? from : null
  if (!block) {
    return
  }

  // A block of code has lines, not paragraphs. An empty line at its end is the end of the
  // block: the key then makes a paragraph below it.
  event.preventDefault()
  const [before, after] = aroundCursor(block)
  // The end of the last line shows nothing: a cursor after it is at the end of that line.
  const line = !after && before.endsWith("\n") ? before.slice(0, -1) : before
  // The last line: nothing is after the cursor but the end of that line.
  const last = after === "" || after === "\n"
  const leaves = document.getSelection().isCollapsed && !event.shiftKey
  if (leaves && last && (line === "" || line.endsWith("\n"))) {
    leaveCode(block)
  } else {
    command("insertLineBreak")
  }
  readView(view)
}

// Text with lines, at the cursor in a block of code. For text with the end of a line in it,
// some browsers make two blocks of the block.
function insertLines(text) {
  together(() => {
    text
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .forEach((line, i) => {
        if (i) {
          command("insertLineBreak")
        }
        if (line) {
          command("insertText", line)
        }
      })
  })
}

// Text as one line. Of text with lines, the spaces around each line are no part: a browser
// puts spaces before each item of a list that the user copies.
function oneLine(text) {
  const lines = text.split(/\r\n?|\n/)
  const parts = lines.length > 1 ? lines.map((line) => line.trim()).filter(Boolean) : lines

  return parts.join(" ").replace(/\s+/g, " ")
}

// What the user pastes comes with the look of its page. Only what the field keeps goes in.
function onViewPaste(event) {
  const view = event.currentTarget
  const data = event.clipboardData
  if (!isVisual(view) || !data || !selects(view)) {
    return
  }

  // What the user pastes goes to the start of the selection.
  const start = document.getSelection().getRangeAt(0).startContainer
  const block = Boolean(holderAt(view, start, ["pre"]))
  // In a Markdown text, a code and a cell of a table have one line, and no blocks.
  const line =
    !block && formatOf(view) === "markdown" && Boolean(holderAt(view, start, ["code", "td", "th"]))
  const pasted = block || line ? "" : data.getData("text/html")
  if (block) {
    // Code is text only, with its lines and its spaces as they are.
    insertLines(data.getData("text/plain"))
  } else if (line) {
    command("insertText", oneLine(data.getData("text/plain")))
  } else if (pasted) {
    command("insertHTML", pastedHtml(formatOf(view), pasted))
  } else {
    return
  }

  event.preventDefault()
  dropStyles(view)
  readView(view)
}

// The text that holds the cursor is no text for another page.
function onViewCopy(event) {
  const view = event.currentTarget
  const selection = document.getSelection()
  const data = event.clipboardData
  const text = selection.toString()
  if (!data || !isVisual(view) || !holds(view) || !text.includes(CURSOR_HOLD)) {
    return
  }

  const box = document.createElement("div")
  box.append(selection.getRangeAt(0).cloneContents())
  data.setData("text/html", box.innerHTML.replaceAll(CURSOR_HOLD, ""))
  data.setData("text/plain", text.replaceAll(CURSOR_HOLD, ""))
  event.preventDefault()
  if (event.type === "cut") {
    command("delete")
  }
}

/**
 * The settings of the browser that the view with the focus changed, as they were. A new line
 * of the view is a paragraph, and the look of text is an element and not a style. The
 * browser has one setting of each for the whole page, so they go back when the user leaves
 * the view: another editor can need its own.
 *
 * @type {{view: HTMLElement, separator: string, styled: boolean}|null}
 */
let settings = null

function settingOf(read) {
  try {
    return read()
  } catch {
    return null
  }
}

function onSelection() {
  const view = settings?.view
  const selection = document.getSelection()
  const { anchorNode, focusNode } = selection ?? {}
  if (view && selection.rangeCount && view.contains(anchorNode) && view.contains(focusNode)) {
    ranges.set(view, selection.getRangeAt(0).cloneRange())
  }
}

function takeSettings(view) {
  if (settings && settings.view !== view) {
    // No browser tells a view that it lost the focus when the view goes away.
    giveSettings(settings.view)
  }
  if (!settings) {
    settings = {
      view,
      separator: settingOf(() => document.queryCommandValue("defaultParagraphSeparator")) || "div",
      styled: settingOf(() => document.queryCommandState("styleWithCSS")) === true,
    }
    document.addEventListener("selectionchange", onSelection)
  }
  // Each time: another editor can change them while the focus is not in the view.
  command("defaultParagraphSeparator", "p")
  command("styleWithCSS", "false")
}

function giveSettings(view) {
  if (settings?.view !== view) {
    return
  }

  command("defaultParagraphSeparator", settings.separator)
  command("styleWithCSS", String(settings.styled))
  document.removeEventListener("selectionchange", onSelection)
  settings = null
}

function onViewFocus(event) {
  if (isVisual(event.currentTarget)) {
    takeSettings(event.currentTarget)
  }
}

function onViewBlur(event) {
  const view = event.currentTarget
  giveSettings(view)
  // A browser can end the text that the user composes here with no other word of it.
  if (isVisual(view)) {
    readView(view)
  }
}

// The editors that started in the visual mode.
const started = new WeakSet()

/**
 * The editor of the panel for a field of rich text.
 *
 * @param {import("./data-panel.js").DataPanel} panel
 * @param {import("../core/resource.js").Field} field
 * @param {string} id
 * @param {string} value
 * @param {*} extra  The attributes of the input (see `renderControl`).
 */
export function renderEditor(panel, field, id, value, extra) {
  const buttons = [
    { name: "bold", label: panel._t("Bold") },
    { name: "italic", label: panel._t("Italic") },
    { name: "heading", label: panel._t("Heading") },
    { name: "link", label: panel._t("Link") },
    { name: "bullets", label: panel._t("Bulleted list") },
    { name: "numbers", label: panel._t("Numbered list") },
    { name: "quote", label: panel._t("Quote") },
    { name: "code", label: panel._t("Code") },
  ]
  const visual = field.visual !== false
  // The last part of the template: the parts before it have their values.
  const ready = (view) => {
    if (!view) {
      // The view can go out of the page with the focus in it, and no browser tells it so.
      queueMicrotask(() => {
        if (settings && !settings.view.isConnected) {
          giveSettings(settings.view)
        }
      })
      return
    }
    // The form opens in the visual mode, when the page says so.
    if (field.visual === "first" && !started.has(view)) {
      started.add(view)
      toggleView(toggleOf(view))
    }
    // The record can change under a form that the user did not touch, and so can what the
    // page says of the field.
    fillView(view)
    setButtons(editorOf(view))
    describe(view)
  }

  return html`<div
    class="dp-editor"
    data-format=${field.type === "html" ? "html" : "markdown"}
    data-mode="text"
  >
    <div
      class="dp-editor-bar"
      role="toolbar"
      aria-label=${panel._t("Formatting")}
      aria-controls=${visual ? `${id} ${id}-visual` : id}
      @click=${onBarClick}
      @mousedown=${onBarPress}
      @keydown=${onBarKey}
    >
      ${buttons.map(({ name, label }, i) =>
        // Only the first button is a stop of the Tab key, until the arrow keys choose another.
        panel._button({
          label,
          icon: name,
          iconOnly: true,
          action: `mark-${name}`,
          tabindex: i ? "-1" : "0",
        }),
      )}
      <button
        type="button"
        class="dp-btn dp-editor-toggle"
        data-action=${visual ? "visual" : "preview"}
        aria-pressed="false"
        tabindex="-1"
      >
        ${visual ? panel._t("Visual") : panel._t("Preview")}
      </button>
    </div>
    ${
      visual
        ? html`<div
            class="dp-editor-link"
            hidden
            @keydown=${onLinkKey}
            @click=${onLinkClick}
            @input=${onLinkInput}
            @change=${onLinkInput}
          >
            <input
              type="text"
              inputmode="url"
              dir="ltr"
              class="dp-control"
              placeholder="https://"
              aria-label=${panel._t("Address of the link")}
              hidden
            />
            ${panel._button({
              label: panel._t("Save"),
              icon: "check",
              iconOnly: true,
              action: "link-save",
            })}
            ${panel._button({
              label: panel._t("Cancel"),
              icon: "close",
              iconOnly: true,
              action: "link-cancel",
            })}
          </div>`
        : nothing
    }
    <p class="dp-editor-note dp-muted" id="${id}-note" hidden>
      ${panel._t("This text has parts that the visual editor cannot keep. Change it as text.")}
    </p>
    <textarea
      rows="8"
      class="dp-control dp-editor-input"
      id=${id}
      name=${field.name}
      .defaultValue=${value}
      @keydown=${onInputKey}
      @invalid=${onInvalid}
      @click=${onInputClick}
      ${extra}
    ></textarea>
    <div
      class="dp-editor-preview dp-rich"
      id="${id}-visual"
      role=${visual ? "textbox" : nothing}
      aria-multiline=${visual ? "true" : nothing}
      aria-label=${visual ? panel._labelText(field) : nothing}
      hidden
      @input=${onViewInput}
      @compositionend=${onViewComposed}
      @keydown=${onViewKey}
      @paste=${onViewPaste}
      @copy=${onViewCopy}
      @cut=${onViewCopy}
      @focus=${onViewFocus}
      @blur=${onViewBlur}
      ${ref(ready)}
    ></div>
  </div>`
}

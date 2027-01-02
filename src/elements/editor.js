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

function mark(input, name) {
  const { value, selectionStart: start, selectionEnd: end } = input
  applyEdit(input, MARKS[formatOf(input)][name]({ value, start, end }))
}

// The text that each view shows.
const shown = new WeakMap()

/**
 * Show the text of the text box as the page will show it, when the view does not show it. In
 * the visual mode the user can change it there, when the text is one that the mode can keep.
 */
function fillView(view) {
  const editor = editorOf(view)
  const input = inputOf(view)
  const toggle = toggleOf(view)
  if (view.hidden || shown.get(view) === input.value) {
    return
  }

  const locked = input.readOnly || input.disabled
  const visual = toggle.dataset.action === "visual" && !locked
  const edits = visual && keepsText(formatOf(view), input.value)
  editor.dataset.mode = edits ? "visual" : "preview"
  shown.set(view, input.value)
  view.replaceChildren(
    edits ? visualContent(formatOf(view), input.value) : richContent(formatOf(view), input.value),
  )
  view.contentEditable = String(edits)
  view.tabIndex = edits ? 0 : -1
  if (toggle.dataset.action === "visual") {
    view.setAttribute("aria-readonly", String(!edits))
  }
  noteOf(view).hidden = !visual || edits
  for (const other of markButtons(view)) {
    other.disabled = !edits
  }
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

  button.setAttribute("aria-pressed", String(on))
  // The editor keeps its height: what is below it does not move.
  view.style.minHeight = on ? `${input.offsetHeight}px` : ""
  closeLink(editor)
  input.hidden = on
  view.hidden = !on
  if (on) {
    fillView(view)
  } else {
    shown.delete(view)
    view.replaceChildren()
    view.contentEditable = "false"
    editor.dataset.mode = "text"
    noteOf(view).hidden = true
    for (const other of markButtons(view)) {
      other.disabled = false
    }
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

// The element with one of the names that the cursor is in, inside the view.
function holderOf(view, names) {
  const selection = document.getSelection()
  let node = selection?.anchorNode ?? null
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

// Give the focus to the view, with the cursor where it was. With no cursor there, it goes
// to the end of the text.
function enter(view) {
  const selection = document.getSelection()
  view.focus()
  if (selection && !(selection.anchorNode && view.contains(selection.anchorNode))) {
    selection.selectAllChildren(view)
    selection.collapseToEnd()
  }
}

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"]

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

// Make a list of the line, or make the item of such a list a paragraph again.
function list(view, name, tag) {
  // Chrome puts the cursor at the start of the item.
  const at = cursorAt(view)
  const off = holderOf(view, ["li"])?.parentElement.localName === tag
  command(name)
  if (off) {
    // The browser leaves the text of the item with no element around it.
    command("formatBlock", "p")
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

/** What each button of the bar does in the visual mode. */
const COMMANDS = {
  // A heading is bold: the browser would write a style for words of it that are not.
  bold: (view) => holderOf(view, HEADINGS) || command("bold"),
  italic: () => command("italic"),
  heading: (view) => command("formatBlock", holderOf(view, HEADINGS) ? "p" : "h2"),
  bullets: (view) => list(view, "insertUnorderedList", "ul"),
  numbers: (view) => list(view, "insertOrderedList", "ol"),
  quote: (view) => {
    if (holderOf(view, ["blockquote"])) {
      command("outdent")
      command("formatBlock", "p")
    } else if (holderOf(view, ["li"])) {
      command("formatBlock", "blockquote")
    } else {
      // This command puts the paragraph in the quote, so the next paragraph is in it too.
      command("indent")
      dropStyles(view)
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
    } else if (selection.isCollapsed || selection.toString().includes("\n")) {
      command("formatBlock", "pre")
    } else {
      command("insertHTML", `<code>${escapeHtml(selection.toString())}</code>${CURSOR_HOLD}`)
    }
  },
  link: (view) => openLink(view),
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
  const inside = selection?.anchorNode && view.contains(selection.anchorNode)
  linked.set(row, inside && selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null)
  field.value = holderOf(view, ["a"])?.getAttribute("href") ?? ""
  field.removeAttribute("aria-invalid")
  row.hidden = false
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
  row.hidden = true
  row.querySelector("input").value = ""
  linked.delete(row)
  if (!back) {
    return
  }

  const view = viewOf(editor)
  view.focus()
  if (range && view.contains(range.startContainer)) {
    const selection = document.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  }
}

// Make the link, change its address, or with no address take the link away.
function saveLink(editor) {
  const row = linkRow(editor)
  const field = row.querySelector("input")
  const given = field.value.trim()
  // A name of a site with nothing before it is not a page of this site.
  const bare = given && !/^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|[/#?.])/.test(given)
  const url = bare ? `https://${given}` : given
  if (url && safeUrl(url) === null) {
    field.setAttribute("aria-invalid", "true")
    return
  }

  const view = viewOf(editor)
  closeLink(editor, true)
  const selection = document.getSelection()
  const link = holderOf(view, ["a"])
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
    command("insertHTML", `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>${CURSOR_HOLD}`)
  } else {
    command("createLink", url)
  }
  readView(view)
}

function onLinkKey(event) {
  if (event.key === "Enter") {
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
    enter(view)
    COMMANDS[name](view)
    readView(view)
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
    toggleView(editorOf(input).querySelector(".dp-editor-toggle"))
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
    mark(input, name)
    return
  }

  const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
  if (event.key !== "Enter" || !plain || event.isComposing || format !== "markdown") {
    return
  }

  const edit = continueList({ value, start, end })
  if (edit) {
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
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection
  for (const element of styled) {
    element.removeAttribute("style")
    if (element.localName !== "span" && element.localName !== "font") {
      continue
    }
    element.replaceWith(...element.childNodes)
  }
  // The text that the cursor is in moved, and the cursor with it.
  if (anchorNode?.isConnected && focusNode?.isConnected && view.contains(anchorNode)) {
    selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)
  }
}

// With no text left, the line is a paragraph again: not the heading, the quote or the code
// that the text started with.
function resetEmpty(view) {
  const text = view.textContent.replaceAll(CURSOR_HOLD, "").trim()
  if (text || view.querySelector("img, hr, input, table, li")) {
    return
  }

  if (holderOf(view, ["blockquote"])) {
    command("outdent")
  }
  if (!holderOf(view, ["p"])) {
    command("formatBlock", "p")
    // The browser keeps the look of the text that was there for the next text. A cursor
    // that is put in its place again has no such look.
    const selection = document.getSelection()
    selection.collapse(selection.anchorNode, selection.anchorOffset)
  }
}

// Give the text of the view to the text box, which is the input of the form.
function readView(view) {
  const input = inputOf(view)
  const text = visualText(formatOf(view), view, input.value)
  if (text === input.value) {
    return
  }

  input.value = text
  shown.set(view, text)
  input.dispatchEvent(new Event("input", { bubbles: true }))
}

function onViewInput(event) {
  const view = event.currentTarget
  if (!isVisual(view)) {
    return
  }

  // The form hears of the change from its input, not from the view.
  event.stopPropagation()
  const box = event.target
  if (box !== view && box.localName === "input") {
    // The HTML of the view has the state of the box of a task only as an attribute.
    box.toggleAttribute("checked", box.checked)
  } else if (!event.isComposing) {
    // A change of the elements while the user composes a character ends the composition.
    dropStyles(view)
    if (event.inputType?.startsWith("delete")) {
      resetEmpty(view)
    }
  }
  readView(view)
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
  for (let last = block.lastChild; last; last = block.lastChild) {
    const text = last.nodeType === Node.TEXT_NODE ? /** @type {Text} */ (last) : null
    const kept = text ? text.data.replace(/\n+$/, "") : null
    if (kept) {
      text.data = kept
      break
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
  block.closest("pre").after(paragraph)
  document.getSelection().collapse(paragraph, 0)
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
      COMMANDS[name](view)
      readView(view)
    }
    return
  }

  const block = event.key === "Enter" && !modified ? holderOf(view, ["pre"]) : null
  if (!block || !document.getSelection().isCollapsed) {
    return
  }

  // A block of code has lines, not paragraphs. An empty line at its end is the end of the
  // block: the key then makes a paragraph below it.
  event.preventDefault()
  const [before, after] = aroundCursor(block)
  if (!event.shiftKey && /\n$/.test(before) && !after.trim()) {
    leaveCode(block)
  } else {
    command("insertLineBreak")
  }
  readView(view)
}

// What the user pastes comes with the look of its page. Only what the field keeps goes in.
function onViewPaste(event) {
  const view = event.currentTarget
  const pasted = isVisual(view) ? event.clipboardData?.getData("text/html") : ""
  if (!pasted) {
    return
  }

  event.preventDefault()
  command("insertHTML", pastedHtml(formatOf(view), pasted))
  readView(view)
}

// A new line of the view is a paragraph. The browser has one setting for the whole page, so
// the setting goes back when the user leaves the view: another editor can need its own.
let separator = null

function onViewFocus(event) {
  if (separator === null && isVisual(event.currentTarget)) {
    try {
      separator = document.queryCommandValue("defaultParagraphSeparator") || "div"
    } catch {
      separator = "div"
    }
    command("defaultParagraphSeparator", "p")
  }
}

function onViewBlur() {
  if (separator !== null) {
    command("defaultParagraphSeparator", separator)
    separator = null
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
      return
    }
    // The form opens in the visual mode, when the page says so.
    if (field.visual === "first" && !started.has(view)) {
      started.add(view)
      toggleView(editorOf(view).querySelector(".dp-editor-toggle"))
    }
    // The record can change under a form that the user did not touch.
    fillView(view)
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
      aria-controls=${id}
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
        ? html`<div class="dp-editor-link" hidden @keydown=${onLinkKey} @click=${onLinkClick}>
            <input
              type="text"
              inputmode="url"
              class="dp-control"
              placeholder="https://"
              aria-label=${panel._t("Address of the link")}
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
    <p class="dp-editor-note dp-muted" hidden>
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
      ${extra}
    ></textarea>
    <div
      class="dp-editor-preview dp-rich"
      role=${visual ? "textbox" : nothing}
      aria-multiline=${visual ? "true" : nothing}
      aria-label=${visual ? panel._labelText(field) : nothing}
      hidden
      @input=${onViewInput}
      @keydown=${onViewKey}
      @paste=${onViewPaste}
      @focus=${onViewFocus}
      @blur=${onViewBlur}
      ${ref(ready)}
    ></div>
  </div>`
}

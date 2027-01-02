// The editor of the panel for rich text. It shows the text as the API stores it (Markdown, or
// HTML), with a bar of buttons that put the marks in, and a preview. The text is never
// written again by the panel: what the user did not touch stays as it is.

import { html, ref } from "../lit.js"
import { richContent } from "./rich.js"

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

const inputOf = (node) =>
  /** @type {HTMLTextAreaElement} */ (node.closest(".dp-editor").querySelector(".dp-editor-input"))

function mark(input, name) {
  const format = /** @type {"markdown"|"html"} */ (input.closest(".dp-editor").dataset.format)
  const { value, selectionStart: start, selectionEnd: end } = input
  applyEdit(input, MARKS[format][name]({ value, start, end }))
}

// The text that each preview shows.
const previewed = new WeakMap()

// Show the text of the text box in the preview, when the preview does not show it.
function fillPreview(preview) {
  const editor = preview.closest(".dp-editor")
  const { value } = inputOf(preview)
  if (!preview.hidden && previewed.get(preview) !== value) {
    previewed.set(preview, value)
    preview.replaceChildren(richContent(editor.dataset.format, value))
  }
}

// The one button of the bar that the Tab key stops at.
function stopAt(button) {
  for (const other of button.closest(".dp-editor-bar").querySelectorAll("button")) {
    other.tabIndex = other === button ? 0 : -1
  }
}

// Show the text as the page will show it, or go back to the text box.
function togglePreview(button) {
  const editor = button.closest(".dp-editor")
  const input = inputOf(button)
  const preview = editor.querySelector(".dp-editor-preview")
  const on = button.getAttribute("aria-pressed") !== "true"

  button.setAttribute("aria-pressed", String(on))
  // The editor keeps its height: what is below it does not move.
  preview.style.minHeight = on ? `${input.offsetHeight}px` : ""
  input.hidden = on
  preview.hidden = !on
  if (on) {
    fillPreview(preview)
  } else {
    previewed.delete(preview)
    preview.replaceChildren()
  }
  for (const other of editor.querySelectorAll('.dp-editor-bar button[data-action^="mark-"]')) {
    other.disabled = on
  }
  // The other buttons do nothing in the preview, so this one is the stop of the Tab key.
  stopAt(button)
}

function onBarClick(event) {
  const button = event.target.closest("button")
  if (!button || button.disabled) {
    return
  }

  const { action } = button.dataset
  if (action === "preview") {
    togglePreview(button)
  } else {
    stopAt(button)
    mark(inputOf(button), action.replace("mark-", ""))
  }
}

// The browser cannot show what is wrong with a text box that the preview hides.
function onInvalid(event) {
  const input = event.currentTarget
  if (input.hidden) {
    togglePreview(input.closest(".dp-editor").querySelector("[data-action=preview]"))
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
  const format = input.closest(".dp-editor").dataset.format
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
  return html`<div class="dp-editor" data-format=${field.type === "html" ? "html" : "markdown"}>
    <div
      class="dp-editor-bar"
      role="toolbar"
      aria-label=${panel._t("Formatting")}
      aria-controls=${id}
      @click=${onBarClick}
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
        data-action="preview"
        aria-pressed="false"
        tabindex="-1"
      >
        ${panel._t("Preview")}
      </button>
    </div>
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
      hidden
      ${
        // The record can change under a form that the user did not touch.
        ref((preview) => preview && fillPreview(preview))
      }
    ></div>
  </div>`
}

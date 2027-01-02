// The input of the panel for rich text: a text box with the text as the API stores it
// (Markdown, or HTML), and a button that shows the text as the page will show it.
//
// The panel changes no text by itself, and it has no editor that shows the text as the reader
// sees it. A page that wants one gives an editor of another project (see `editors.js`).

import { html, nothing, ref } from "../lit.js"
import { isRich, richContent } from "./rich.js"

// The template of `renderEditor` has each of these parts.
/** @param {Element} node */
const editorOf = (node) => /** @type {HTMLElement} */ (node.closest(".dp-editor"))
/** @param {Element} editor */
const inputOf = (editor) =>
  /** @type {HTMLTextAreaElement} */ (editor.querySelector(":scope > .dp-editor-input"))
/** @param {Element} editor */
const viewOf = (editor) =>
  /** @type {HTMLElement} */ (editor.querySelector(":scope > .dp-editor-preview"))

// The text that each view shows.
const shown = new WeakMap()

/**
 * Show the text of the text box as the page will show it, when the view does not show it.
 *
 * @param {HTMLElement} editor
 * @param {*} markdown  The `markdown` option.
 */
function fill(editor, markdown) {
  const input = inputOf(editor)
  const view = viewOf(editor)
  const format = /** @type {"markdown"|"html"} */ (editor.dataset.format)
  if (view.hidden || shown.get(view) === input.value) {
    return
  }

  shown.set(view, input.value)
  view.replaceChildren(richContent(format, input.value, markdown))
  // A link must not take the page away from a form that the user did not save.
  for (const link of view.querySelectorAll("a[href]")) {
    link.setAttribute("target", "_blank")
  }
}

/**
 * Show the text as the page will show it, or the text box.
 *
 * @param {HTMLElement} editor
 * @param {boolean} on  True for the view.
 * @param {*} markdown  The `markdown` option.
 */
function preview(editor, on, markdown) {
  const input = inputOf(editor)
  const view = viewOf(editor)
  // The editor keeps its height: what is below it does not move. A text box that is not
  // shown yet, in a dialog that is not open, has no height to keep.
  const height = input.offsetHeight

  editor.querySelector(".dp-editor-toggle")?.setAttribute("aria-pressed", String(on))
  view.style.minHeight = on && height ? `${height}px` : ""
  input.hidden = on
  view.hidden = !on
  if (on) {
    fill(editor, markdown)
  } else {
    shown.delete(view)
    view.replaceChildren()
  }
}

/**
 * The input of the panel for a field of Markdown or of HTML. Markdown that the page has no
 * parser for has the text box only.
 *
 * @param {import("./data-panel.js").DataPanel} panel
 * @param {import("../core/resource.js").Field} field
 * @param {string} id
 * @param {string} value
 * @param {*} extra  The attributes of the input (see `renderControl`).
 * @param {*} markdown  The `markdown` option of the resource of the field.
 */
export function renderEditor(panel, field, id, value, extra, markdown) {
  const rich = isRich(field, markdown)
  const onToggle = (/** @type {Event} */ event) => {
    const editor = editorOf(/** @type {Element} */ (event.currentTarget))
    preview(editor, viewOf(editor).hidden === true, markdown)
  }
  // The browser cannot show what is wrong with a text box that the view hides.
  const onInvalid = (/** @type {Event} */ event) => {
    const input = /** @type {HTMLElement} */ (event.currentTarget)
    if (input.hidden) {
      preview(editorOf(input), false, markdown)
    }
  }
  // A click on the label of the field is a click on the text box: the user wants to write.
  const onInputClick = (/** @type {Event} */ event) => {
    const input = /** @type {HTMLElement} */ (event.currentTarget)
    if (input.hidden) {
      preview(editorOf(input), false, markdown)
      input.focus()
    }
  }
  // The last part of the template: the parts before it have their values.
  const ready = (/** @type {Element|undefined} */ node) => {
    const view = /** @type {HTMLElement|undefined} */ (node)
    if (!view) {
      return
    }

    const editor = editorOf(view)
    if (!rich && !view.hidden) {
      // The page took its parser away.
      preview(editor, false, markdown)
    }
    // The record can change under a form that shows the view.
    fill(editor, markdown)
  }

  // One text box with and with no parser: a page can load its parser after the user started
  // to write, and the text of the user stays.
  return html`<div
    class="dp-editor ${rich ? "" : "dp-editor-plain"}"
    data-format=${field.type === "html" ? "html" : "markdown"}
  >
    ${
      rich
        ? html`<div class="dp-editor-bar">
            <button
              type="button"
              class="dp-btn dp-editor-toggle"
              aria-pressed="false"
              aria-controls="${id}-preview"
              @click=${onToggle}
            >
              ${panel._t("Preview")}
            </button>
          </div>`
        : nothing
    }
    <textarea
      rows="8"
      class="dp-control dp-editor-input"
      id=${id}
      name=${field.name}
      .defaultValue=${value}
      @invalid=${onInvalid}
      @click=${onInputClick}
      ${extra}
    ></textarea>
    <div
      class="dp-editor-preview dp-rich"
      id="${id}-preview"
      role="group"
      aria-label=${panel._t("Preview")}
      hidden
      ${ref(ready)}
    ></div>
  </div>`
}

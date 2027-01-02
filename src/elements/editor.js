// The editor of the panel for rich text: a text box with the text as the API stores it
// (Markdown, or HTML), and a button that shows the text as the page will show it.
//
// The panel changes no text by itself, and it has no editor that shows the text as the reader
// sees it. A page that wants one gives an editor of another project (see `editors.js`).

import { html, ref } from "../lit.js"
import { richContent } from "./rich.js"

const editorOf = (node) => node.closest(".dp-editor")
const inputOf = (node) => editorOf(node).querySelector(".dp-editor-input")
const viewOf = (node) => editorOf(node).querySelector(".dp-editor-preview")
const toggleOf = (node) => editorOf(node).querySelector(".dp-editor-toggle")

// What each view shows: the text, and what read it.
const shown = new WeakMap()

/**
 * Show the text of the text box as the page will show it, when the view does not show it.
 *
 * @param {HTMLElement} view
 * @param {*} markdown  The `markdown` option.
 */
function fillView(view, markdown) {
  const input = inputOf(view)
  const format = editorOf(view).dataset.format
  const last = shown.get(view)
  if (view.hidden || (last?.text === input.value && last.markdown === markdown)) {
    return
  }

  shown.set(view, { text: input.value, markdown })
  view.replaceChildren(richContent(format, input.value, markdown))
}

// Show the text as the page will show it, or go back to the text box.
function toggle(button, markdown) {
  const input = inputOf(button)
  const view = viewOf(button)
  const on = button.getAttribute("aria-pressed") !== "true"
  // The editor keeps its height: what is below it does not move. A text box that is not
  // shown yet, in a dialog that is not open, has no height to keep.
  const height = input.offsetHeight

  button.setAttribute("aria-pressed", String(on))
  view.style.minHeight = on && height ? `${height}px` : ""
  input.hidden = on
  view.hidden = !on
  if (on) {
    fillView(view, markdown)
  } else {
    shown.delete(view)
    view.replaceChildren()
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
  const markdown = panel.resource?.markdown
  const onToggle = (event) => toggle(event.currentTarget, markdown)
  // The browser cannot show what is wrong with a text box that the view hides.
  const onInvalid = (event) => {
    if (event.currentTarget.hidden) {
      toggle(toggleOf(event.currentTarget), markdown)
    }
  }
  // A click on the label of the field is a click on the text box: the user wants to write.
  const onInputClick = (event) => {
    const input = event.currentTarget
    if (input.hidden) {
      toggle(toggleOf(input), markdown)
      input.focus()
    }
  }
  // The last part of the template: the parts before it have their values. The record can
  // change under a form that shows the view.
  const ready = (view) => {
    if (view) {
      fillView(view, markdown)
    }
  }

  return html`<div class="dp-editor" data-format=${field.type === "html" ? "html" : "markdown"}>
    <div class="dp-editor-bar">
      <button
        type="button"
        class="dp-btn dp-editor-toggle"
        aria-pressed="false"
        aria-controls="${id}-preview"
        @click=${onToggle}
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

// Read and drive a panel in a test. These need a DOM, and a `settle` function that waits until
// the panel has done its work. The tests with the mock API and the live tests of the harnesses
// share them.

import assert from "node:assert/strict"

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export const text = (node) => node.textContent.replace(/\s+/g, " ").trim()

// The rows, and the other parts, of this panel only: a panel can hold nested panels.
export const rows = (panel) => [
  ...panel.querySelectorAll(":scope > .dp-body > .dp-table-wrapper > table > tbody > tr.dp-record"),
]
export const cells = (row) => [...row.querySelectorAll(":scope > td")].map(text)
export const header = (panel) => panel.querySelector(":scope > .dp-header")
export const footer = (panel) => panel.querySelector(":scope > .dp-body > .dp-footer")
export const count = (panel) => text(footer(panel).querySelector(".dp-count"))
export const button = (root, label) =>
  [...root.querySelectorAll("button")].find((item) => text(item) === label)

export function fill(form, name, value) {
  const control = form.querySelector(`[name="${name}"]`)
  assert.ok(control, `no "${name}" input`)
  if (control.type === "checkbox") {
    control.checked = value
  } else {
    control.value = value
  }
}

/** Choose files in the input of a field, as the user does in the dialog of the browser. */
export function choose(form, name, ...files) {
  const control = form.querySelector(`input[type=file][name="${name}"]`)
  assert.ok(control, `no "${name}" file input`)
  control.files.length = 0
  control.files.push(...files)
}

// A browser selects the option that has the `selected` attribute. The emulator does not.
export function syncSelects(panel) {
  for (const select of panel.querySelectorAll("select:not([data-synced])")) {
    select.dataset.synced = ""
    const option = select.querySelector("option[selected]")
    if (option) {
      option.selected = true
    }
  }
}

/**
 * The actions of a user.
 *
 * @param {(panel: HTMLElement) => Promise<void>} settle
 */
export function userActions(settle) {
  async function click(panel, root, label) {
    const found = button(root, label)
    assert.ok(found, `no "${label}" button`)
    found.click()
    await settle(panel)
  }

  /** Open the filters, and add the filter of the field with this label. */
  async function addFilter(panel, label) {
    if (!panel.querySelector(":scope > .dp-body > .dp-filters")) {
      await click(panel, panel.querySelector(":scope > .dp-header"), "Filters")
    }
    const box = panel.querySelector(":scope > .dp-body > .dp-filters > .dp-filter-add")
    if (!box.querySelector("[role=listbox]")) {
      box.querySelector("input").click()
      await settle(panel)
    }
    await click(panel, box, label)
  }

  /** Set the value of an input, and tell the page, as a browser does when the user leaves it. */
  async function change(panel, control, value, type = "change") {
    assert.ok(control, "no control to change")
    if (control.type === "checkbox") {
      control.checked = value
    } else {
      control.value = value
    }
    control.dispatchEvent(new Event(type, { bubbles: true }))
    await settle(panel)
  }

  async function submit(panel, form) {
    assert.ok(form, "no form to submit")
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    await settle(panel)
  }

  return { click, change, submit, addFilter }
}

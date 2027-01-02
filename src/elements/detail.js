// The detail view of one record: its values in sections, a side panel beside them, and a tab
// for each panel of associated records that the page gives a tab.

import { html, nothing, repeat } from "../lit.js"
import { nestedConfig, recordPermits } from "../core/resource.js"

/**
 * @typedef {import("./data-panel.js").DataPanel} DataPanel
 * @typedef {import("../core/resource.js").Resource} Resource
 * @typedef {import("../core/resource.js").Field} Field
 * @typedef {import("../core/resource.js").ShowSection} ShowSection
 */

/**
 * @typedef {object} Box  A part of the detail view, with a border around it.
 * @property {string|null} title
 * @property {*} content
 */

/**
 * @typedef {object} Detail  What the boxes of one detail view have in common.
 * @property {DataPanel} panel
 * @property {Resource} resource
 * @property {Record<string, *>} record
 * @property {*} key  The key of the row, or the key of the panel.
 * @property {Set<string>} editable  The fields that the user can change in place.
 */

/**
 * The values of some fields, each with its label.
 *
 * @param {Detail} detail
 * @param {Field[]} fields
 */
function renderRows({ panel, resource, record, key, editable }, fields) {
  return html`<dl>
    ${fields.map((field) => {
      const can = editable.has(field.name)
      const part = panel._inlinePart(resource, field, record, key, "detail", can)

      return html`<dt>${field.label}</dt>
        <dd
          class=${part.classes ?? nothing}
          data-inline=${part.name ?? nothing}
          tabindex=${part.tabindex ?? nothing}
          @pointerdown=${part.press}
          @click=${part.click}
          @keydown=${part.keydown}
        >
          ${part.content}
        </dd>`
    })}
  </dl>`
}

/**
 * @param {Field} field  A field with a nested panel.
 * @param {Record<string, *>} config  See `nestedConfig`.
 */
function panelTitle(field, config) {
  return typeof config.title === "string" && config.title ? config.title : field.label
}

/**
 * The boxes of some sections. The values of a section are in one box. Each nested panel has a
 * box of its own, with the title of the panel.
 *
 * @param {Detail} detail
 * @param {ShowSection[]} sections
 * @param {string|null} untitled  The title of a section that has none.
 * @returns {Box[]}
 */
function boxesOf(detail, sections, untitled) {
  const { panel, resource, record } = detail
  /** @type {Box[]} */
  const boxes = []
  for (const section of sections) {
    const title = section.title ?? untitled
    const fields = section.fields.map((name) => resource.fields[name])
    const values = fields.filter((field) => !field.association?.panel)
    const nested = fields
      .filter((field) => field.association?.panel)
      .map((field) => ({ field, config: nestedConfig(resource, field, record) }))
    if (values.length) {
      boxes.push({ title, content: renderRows(detail, values) })
    }
    for (const { field, config } of nested) {
      if (!config) {
        continue
      }
      // A section that is one panel gives its title to the panel.
      const own = !values.length && nested.length === 1 ? section.title : null
      boxes.push({
        title: own ?? panelTitle(field, config),
        // The box has the title.
        content: panel._renderNested(resource, field, { ...config, title: false }),
      })
    }
  }

  return boxes
}

/**
 * @param {Box[]} boxes
 * @param {string} id  The start of the id of each title.
 */
function renderBoxes(boxes, id) {
  return boxes.map((box, i) =>
    box.title
      ? html`<div class="dp-section" role="group" aria-labelledby="${id}-${i}">
          <div class="dp-section-title" id="${id}-${i}">${box.title}</div>
          ${box.content}
        </div>`
      : html`<div class="dp-section">${box.content}</div>`,
  )
}

// The keys that move the focus from one tab to another.
const STEPS = /** @type {Record<string, (at: number, count: number) => number>} */ ({
  ArrowRight: (at, count) => (at + 1) % count,
  ArrowLeft: (at, count) => (at + count - 1) % count,
  Home: () => 0,
  End: (at, count) => count - 1,
})
const TURNED = /** @type {Record<string, string>} */ ({
  ArrowRight: "ArrowLeft",
  ArrowLeft: "ArrowRight",
})

/**
 * The detail view of a record.
 *
 * @param {DataPanel} panel
 * @param {Resource} resource
 * @param {Record<string, *>} record
 * @param {*} key  The key of the row, or the key of the panel.
 */
export function renderDetail(panel, resource, record, key) {
  const names = panel._inlineNames(resource)
  const can =
    names.size > 0 && panel._reachable(record) && recordPermits(resource, record, "update")
  /** @type {Detail} */
  const detail = { panel, resource, record, key, editable: can ? names : new Set() }
  const id = `${panel._idOf(key)}-detail`

  const side = boxesOf(detail, resource.showSide, panel._t("Meta"))
  const body = html`<div class="dp-detail-body ${side.length ? "dp-detail-sided" : ""}">
    <div class="dp-detail-main">
      ${renderBoxes(boxesOf(detail, resource.showSections, null), `${id}-main`)}
    </div>
    ${
      side.length
        ? html`<div class="dp-detail-side">${renderBoxes(side, `${id}-side`)}</div>`
        : nothing
    }
  </div>`

  const tabs = resource.showTabs
    .map((name) => resource.fields[name])
    .map((field) => ({ field, config: nestedConfig(resource, field, record) }))
    .filter(({ config }) => config)
  if (!tabs.length) {
    return html`<div class="dp-detail">${body}</div>`
  }

  const state = panel._tabOf(key)
  const active = tabs.some(({ field }) => field.name === state.active) ? state.active : null
  // The first tab has the values of the record. Its name is the empty text.
  const items = [
    { name: "", label: panel._t("Details") },
    ...tabs.map(({ field, config }) => ({
      name: field.name,
      label: panelTitle(field, /** @type {Record<string, *>} */ (config)),
    })),
  ]
  const at = items.findIndex((item) => item.name === (active ?? ""))
  const show = (/** @type {string} */ name) => panel._showTab(key, name || null)
  const onKey = (/** @type {KeyboardEvent} */ event) => {
    const list = /** @type {HTMLElement} */ (event.currentTarget)
    // In a text from right to left, the next tab is on the left.
    const rtl = getComputedStyle(list).direction === "rtl"
    const step = STEPS[(rtl && TURNED[event.key]) || event.key]
    if (!step) {
      return
    }

    event.preventDefault()
    const to = step(at, items.length)
    ;/** @type {HTMLElement} */ (list.children[to]).focus()
    show(items[to].name)
  }

  return html`<div class="dp-detail">
    <div class="dp-tabs" role="tablist" aria-label=${panel._t("Section")} @keydown=${onKey}>
      ${items.map(
        (item, i) =>
          html`<button
            type="button"
            role="tab"
            class="dp-tab"
            id="${id}-tab-${i}"
            aria-selected=${i === at ? "true" : "false"}
            aria-controls="${id}-tabpanel-${i}"
            tabindex=${i === at ? "0" : "-1"}
            data-tab=${item.name}
            @click=${() => show(item.name)}
          >
            ${item.label}
          </button>`,
      )}
    </div>
    <select
      class="dp-control dp-tabs-select"
      aria-label=${panel._t("Section")}
      @change=${(/** @type {Event} */ event) =>
        show(/** @type {HTMLSelectElement} */ (event.target).value)}
    >
      ${items.map(
        (item, i) => html`<option value=${item.name} .selected=${i === at}>${item.label}</option>`,
      )}
    </select>
    <div
      class="dp-tabpanel"
      role="tabpanel"
      id="${id}-tabpanel-0"
      aria-labelledby="${id}-tab-0"
      ?hidden=${at !== 0}
    >
      ${body}
    </div>
    ${repeat(
      tabs,
      ({ field }) => field.name,
      ({ field, config }, i) =>
        html`<div
          class="dp-tabpanel"
          role="tabpanel"
          id="${id}-tabpanel-${i + 1}"
          aria-labelledby="${id}-tab-${i + 1}"
          ?hidden=${at !== i + 1}
        >
          ${
            // A panel asks the API for its records when it is in the page: so only a tab that
            // the user opened has its panel. The panel then stays, with its page and filters.
            state.seen.has(field.name) || at === i + 1
              ? panel._renderNested(resource, field, { ...config, title: false })
              : nothing
          }
        </div>`,
    )}
  </div>`
}

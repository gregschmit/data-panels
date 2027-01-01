// Templates for field values and for form inputs.

import { html, nothing, ref } from "../vendor/lit-all.min.js"
import { booleanText, formatValue, summarize } from "../core/format.js"
import { toInput } from "../core/form.js"

/** @typedef {import("../core/resource.js").Field} Field */
/** @typedef {import("../core/resource.js").Resource} Resource */

// How many associated records to name in a table cell.
const LIST_LIMIT = 3

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

/**
 * What a custom renderer gets, after the record.
 *
 * @typedef {object} RenderContext
 * @property {Field} field
 * @property {object|null} record
 * @property {*} value  The field's value in the record.
 * @property {HTMLElement} panel
 * @property {typeof html} html  To build content: `html\`<b>${value}</b>\``.
 */

/** @returns {RenderContext} */
function context(panel, field, record) {
  return { field, record, value: record?.[field.name], panel, html }
}

function renderBoolean(field, value) {
  const style = field.format?.style
  if (style === "text") {
    return booleanText(field, value)
  }
  if (style === "badge") {
    const kind = value === null || value === undefined ? "warning" : value ? "success" : "error"
    return html`<span class="dp-badge dp-badge-${kind}">${booleanText(field, value)}</span>`
  }

  return html`<input
    type="checkbox"
    disabled
    aria-label=${field.label}
    .checked=${Boolean(value)}
  />`
}

// Name the first few associated records, then count the rest.
function renderList(field, list, record, detail) {
  const shown = detail ? list : list.slice(0, LIST_LIMIT)
  const text = shown
    .map((item) => summarize(field, item))
    .filter(Boolean)
    .join(", ")

  // Rails REST Framework limits the list, and sends the full count beside it.
  const count = record?.[`${field.name}.count`] ?? list.length
  const more = count - shown.length

  return more > 0 ? `${text}${text ? " " : ""}+${more} more` : text
}

/**
 * The content of a field in the table, or in the detail view. A renderer can return text, a
 * template or a DOM node. Text is never read as HTML.
 *
 * @param {HTMLElement} panel
 * @param {Resource} resource
 * @param {Field} field
 * @param {object} record
 * @param {boolean} [detail]  True for the detail view.
 */
export function renderValue(panel, resource, field, record, detail = false) {
  const ctx = context(panel, field, record)

  const custom = (detail && field.renderShow) || field.render
  if (custom) {
    return custom(record, ctx)
  }

  const byType = resource.renderers[field.type]
  if (byType) {
    return byType(ctx.value, ctx)
  }

  const value = ctx.value
  if (field.type === "boolean" && !field.options) {
    return renderBoolean(field, value)
  }
  if (field.type === "array" && Array.isArray(value)) {
    return renderList(field, value, record, detail)
  }
  if (detail && field.type === "json" && value !== null && value !== undefined) {
    return html`<pre>${JSON.stringify(value, null, 2)}</pre>`
  }

  return formatValue(field, value)
}

function applyAttributes(element, attributes) {
  for (const [name, value] of Object.entries(attributes || {})) {
    element?.setAttribute(name, String(value))
  }
}

function renderControl(field, id, value) {
  const extra = ref((element) => applyAttributes(element, field.inputOptions))

  if (field.options) {
    return html`<select id=${id} name=${field.name} ${extra}>
      <option value=""></option>
      ${field.options.map(
        (option, i) =>
          html`<option value=${i} ?selected=${String(i) === value}>${option.label}</option>`,
      )}
    </select>`
  }

  switch (field.type) {
    case "date":
      return html`<input type="date" id=${id} name=${field.name} value=${value} ${extra} />`
    case "time":
      return html`<input type="time" id=${id} name=${field.name} value=${value} ${extra} />`
    case "datetime":
      return html`<input
        type="datetime-local"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
    case "integer":
      return html`<input
        type="number"
        step="1"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
    case "number":
    case "decimal":
      return html`<input
        type="number"
        step="any"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
    case "text":
    case "json":
    case "object":
    case "array":
      // `defaultValue` keeps what the user typed when the record changes under the form.
      return html`<textarea
        rows="4"
        id=${id}
        name=${field.name}
        .defaultValue=${value}
        ${extra}
      ></textarea>`
    default:
      return html`<input type="text" id=${id} name=${field.name} value=${value} ${extra} />`
  }
}

/**
 * What a custom input renderer gets. The content must hold a control named after the field.
 *
 * @typedef {RenderContext & {
 *   id: string,
 *   inputValue: string|boolean,
 *   errors: string[]|null,
 * }} InputContext
 */

function renderField(panel, field, options) {
  const { record, idPrefix } = options
  const errors = options.errors[field.name] || null
  const id = `${idPrefix}-${field.name}`
  const value = toInput(field, record ? record[field.name] : field.default)

  if (field.renderInput) {
    return field.renderInput({ ...context(panel, field, record), id, inputValue: value, errors })
  }

  const kind = field.options ? "select" : field.type
  const control =
    kind === "boolean"
      ? html`<label>
          <input type="checkbox" id=${id} name=${field.name} ?checked=${value} />
          <span>${field.label}?</span>
        </label>`
      : html`<label for=${id}>${field.label}</label>${renderControl(field, id, value)}`

  return html`<div class="dp-field dp-field-${kind} ${errors ? "dp-invalid" : ""}">
    ${control} ${(errors || []).map((error) => html`<div class="dp-invalid-text">${error}</div>`)}
  </div>`
}

/**
 * The inputs of a form.
 *
 * @param {HTMLElement} panel
 * @param {Resource} resource
 * @param {import("../core/resource.js").FieldList} list
 * @param {{record: object|null, errors: Record<string, string[]>, idPrefix: string}} options
 * @param {string|null} [groupName]
 */
export function renderFields(panel, resource, list, options, groupName = null) {
  return html`<div class=${groupName ? "dp-group" : "dp-fields"}>
    ${groupName ? html`<span class="dp-group-name">${groupName}</span>` : nothing}
    ${list.map((item) => {
      if (isObject(item)) {
        return Object.entries(item).map(([name, sublist]) =>
          renderFields(panel, resource, sublist, options, name),
        )
      }

      const field = resource.fields[item]
      return field && !field.readonly ? renderField(panel, field, options) : nothing
    })}
  </div>`
}

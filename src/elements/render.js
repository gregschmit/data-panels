// Templates for field values and for form inputs.

import { html, nothing, ref, repeat } from "../vendor/lit-all.min.js"
import { booleanText, formatValue, summarize } from "../core/format.js"
import { toInput } from "../core/form.js"

/** @typedef {import("../core/resource.js").Field} Field */
/** @typedef {import("../core/resource.js").Resource} Resource */

// How many associated records to name in a table cell.
const LIST_LIMIT = 3

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function isBlank(value) {
  return value === null || value === undefined || value === ""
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
function renderList(panel, field, list, record, detail) {
  const shown = detail ? list : list.slice(0, LIST_LIMIT)
  // An API can send the associated records, or only their primary keys.
  const text = shown
    .map((item) => (isObject(item) ? summarize(field, item) : panel._optionLabel(field, item)))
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
  if (Array.isArray(value) && !field.options && (field.type === "array" || field.association)) {
    return renderList(panel, field, value, record, detail)
  }
  if (field.association && !isBlank(value) && !isObject(value)) {
    return panel._optionLabel(field, value)
  }
  if (detail && field.type === "json" && value !== null && value !== undefined) {
    return html`<pre>${JSON.stringify(value, null, 2)}</pre>`
  }

  return formatValue(field, value)
}

// The form finds its inputs by these, so the configuration cannot change them.
const KEPT_ATTRIBUTES = ["id", "name", "form", "formaction"]

// An input of one of these types is a button.
const BUTTON_TYPES = ["button", "image", "reset", "submit"]

// Attributes from the configuration. The configuration can be JSON from an HTML attribute, so an
// event handler is never taken from it.
function applyAttributes(element, attributes) {
  for (const [key, value] of Object.entries(attributes)) {
    const name = key.toLowerCase()
    if (/^on/.test(name) || KEPT_ATTRIBUTES.includes(name)) {
      continue
    }
    if (name === "type" && BUTTON_TYPES.includes(String(value).toLowerCase())) {
      continue
    }

    if (value === false || value === null || value === undefined) {
      element.removeAttribute(name)
    } else {
      element.setAttribute(name, value === true ? "" : String(value))
    }
  }
}

// The input of an association: the records to choose from, and a button to make a new one.
function renderPicker(panel, field, id, value, extra, record) {
  const association = field.association
  const state = panel._pickerState(field, id, record)
  const note = (event) => panel._notePick(id, event.target)

  const search = state.searchable
    ? html`<input
        type="search"
        class="dp-control dp-picker-search"
        placeholder="Search"
        aria-label=${`Search ${field.label}`}
        .value=${state.text}
        @input=${(event) => panel._searchPicker(id, event.target.value)}
      />`
    : nothing
  const create = association.create ? panel._renderCreateButton(field, id) : nothing

  if (!association.many) {
    return html`<div class="dp-picker">
      ${search}
      <select class="dp-control" id=${id} name=${field.name} @change=${note} ${extra}>
        <option value=""></option>
        ${repeat(
          state.items,
          (item) => item.value,
          (item) =>
            html`<option value=${item.value} ?selected=${item.value === value}>
              ${item.label}
            </option>`,
        )}
      </select>
      ${create}
    </div>`
  }

  const chosen = new Set(JSON.parse(value).map((item) => JSON.stringify(item)))

  return html`<div class="dp-picker">
    ${search} ${create}
    <div
      class="dp-checklist"
      id=${id}
      role="group"
      aria-label=${field.label}
      data-dp-set=${field.name}
      @change=${note}
      ${extra}
    >
      ${repeat(
        state.items,
        (item) => item.value,
        (item) =>
          html`<label>
            <input type="checkbox" value=${item.value} ?checked=${chosen.has(item.value)} />
            <span>${item.label}</span>
          </label>`,
      )}
      ${
        state.items.length
          ? nothing
          : html`<span class="dp-muted">${state.loading ? "Loading…" : "No records."}</span>`
      }
    </div>
  </div>`
}

function renderControl(panel, field, id, value, invalid, record, options) {
  const { labelled } = options
  if (field.association?.input === "form") {
    return panel._renderSubform(field, id, record, options.errors)
  }

  const attributes = {
    ...(labelled ? { "aria-label": field.label } : {}),
    ...field.inputOptions,
    "aria-invalid": invalid ? "true" : false,
    "aria-describedby": invalid ? `${id}-errors` : false,
  }
  const extra = ref((element) => element && applyAttributes(element, attributes))

  if (field.association) {
    return renderPicker(panel, field, id, value, extra, record)
  }

  if (field.options && field.multiple) {
    const chosen = new Set(JSON.parse(value).map(String))
    return html`<div
      class="dp-checklist"
      id=${id}
      role="group"
      aria-label=${field.label}
      data-dp-set=${field.name}
      ${extra}
    >
      ${field.options.map(
        (option, i) =>
          html`<label>
            <input type="checkbox" value=${i} ?checked=${chosen.has(String(i))} />
            <span>${option.label}</span>
          </label>`,
      )}
    </div>`
  }

  if (field.options) {
    return html`<select class="dp-control" id=${id} name=${field.name} ${extra}>
      <option value=""></option>
      ${field.options.map(
        (option, i) =>
          html`<option value=${i} ?selected=${String(i) === value}>${option.label}</option>`,
      )}
    </select>`
  }

  switch (field.type) {
    case "boolean":
      return html`<input type="checkbox" id=${id} name=${field.name} ?checked=${value} ${extra} />`
    case "date":
      return html`<input
        type="date"
        class="dp-control"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
    case "time":
      return html`<input
        type="time"
        class="dp-control"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
    case "datetime":
      return html`<input
        type="datetime-local"
        class="dp-control"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
    case "integer":
      return html`<input
        type="number"
        step="1"
        class="dp-control"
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
        class="dp-control"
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
        class="dp-control"
        id=${id}
        name=${field.name}
        .defaultValue=${value}
        ${extra}
      ></textarea>`
    default:
      return html`<input
        type="text"
        class="dp-control"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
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

/**
 * @typedef {object} FormOptions
 * @property {object|null} record  The record under edit, or null for a new one.
 * @property {Record<string, string[]>} errors  By field name, or by the key of an association.
 * @property {string} idPrefix
 * @property {boolean} [labelled]  Give the input its own accessible name, for a place where it
 *   has no `label` element.
 */

/**
 * The input of one field, with no label, and its errors.
 *
 * @param {HTMLElement} panel
 * @param {Field} field
 * @param {FormOptions} options
 */
export function renderInput(panel, field, options) {
  const { record, idPrefix } = options
  const errors = options.errors[field.name] || options.errors[field.association?.param] || null
  const id = `${idPrefix}-${field.name}`
  const value = toInput(field, record ? record[field.name] : field.default)

  const control = field.renderInput
    ? field.renderInput({ ...context(panel, field, record), id, inputValue: value, errors })
    : renderControl(panel, field, id, value, Boolean(errors), record, options)

  return {
    id,
    invalid: Boolean(errors),
    control,
    errors: errors
      ? html`<div class="dp-invalid-text" id="${id}-errors">
          ${errors.map((error) => html`<div>${error}</div>`)}
        </div>`
      : nothing,
  }
}

function renderField(panel, field, options) {
  const { id, invalid, control, errors } = renderInput(panel, field, options)
  if (field.renderInput) {
    return control
  }

  const kind = field.association ? "association" : field.options ? "select" : field.type
  const checkbox = kind === "boolean"
  // A group of checkboxes has no single control for a `label` element to point at.
  const group = field.multiple || field.association?.many || field.association?.input
  const required = field.required ? "dp-required" : ""

  let label = html`<label for=${id} class=${required}>${field.label}</label>`
  if (checkbox) {
    label = nothing
  } else if (group) {
    label = html`<span class="dp-field-label ${required}">${field.label}</span>`
  }

  return html`<div class="dp-field dp-field-${kind} ${invalid ? "dp-invalid" : ""}">
    ${label} ${checkbox ? html`<label>${control}<span>${field.label}?</span></label>` : control}
    ${errors}
  </div>`
}

// A new record gets some values from the panel, not from the user (`createValues`).
function isFixed(resource, field, record) {
  if (record) {
    return false
  }

  const fixed = resource.createValues
  return field.name in fixed || (field.association?.param ?? field.name) in fixed
}

/**
 * The inputs of a form.
 *
 * @param {HTMLElement} panel
 * @param {Resource} resource
 * @param {import("../core/resource.js").FieldList} list
 * @param {FormOptions} options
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
      if (!field || field.readonly || isFixed(resource, field, options.record)) {
        return nothing
      }

      return renderField(panel, field, options)
    })}
  </div>`
}

/**
 * The input of a filter: a list for a field with choices, else a text box.
 *
 * @param {Field} field
 * @param {string} id
 * @param {string} raw  What the input holds now.
 * @param {(raw: string, typing: boolean) => void} onChange  `typing` is true while the user
 *   types, and false when the value is complete.
 */
export function renderFilter(field, id, raw, onChange) {
  const changed = (event) => onChange(event.target.value, false)

  let choices = null
  if (field.options) {
    choices = field.options.map((option, i) => ({ value: String(i), label: option.label }))
  } else if (field.type === "boolean") {
    choices = [
      { value: "true", label: booleanText(field, true) },
      { value: "false", label: booleanText(field, false) },
    ]
  }

  const control = choices
    ? html`<select class="dp-control" id=${id} @change=${changed}>
        <option value="" ?selected=${raw === ""} .selected=${raw === ""}>Any</option>
        ${choices.map(
          (choice) =>
            // The attribute is the choice at the start. After the user chooses, only the property
            // changes what the list shows.
            html`<option
              value=${choice.value}
              ?selected=${choice.value === raw}
              .selected=${choice.value === raw}
            >
              ${choice.label}
            </option>`,
        )}
      </select>`
    : html`<input
        type=${field.type === "date" ? "date" : "search"}
        class="dp-control"
        id=${id}
        .value=${raw}
        @input=${(event) => onChange(event.target.value, true)}
        @change=${changed}
      />`

  return html`<div class="dp-filter"><label for=${id}>${field.label}</label>${control}</div>`
}

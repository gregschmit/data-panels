// Move values between records and form inputs, and read the errors of a rejected write.

import { optionIndex } from "./format.js"

/** @typedef {import("./resource.js").Field} Field */

function pad(number) {
  return String(number).padStart(2, "0")
}

/**
 * The value to put into a field's input. It is a boolean for a checkbox, else a string.
 *
 * @param {Field} field
 * @param {*} value
 * @returns {string|boolean}
 */
export function toInput(field, value) {
  if (field.options) {
    const index = optionIndex(field, value)
    return index === -1 ? "" : String(index)
  }

  if (field.type === "boolean") {
    return Boolean(value)
  }

  if (value === null || value === undefined) {
    return ""
  }

  switch (field.type) {
    case "date":
      return String(value).slice(0, 10)
    case "time": {
      if (/^\d{2}:\d{2}/.test(value)) {
        return String(value).slice(0, 5)
      }
      // Rails sends a time of day as a UTC timestamp on 2000-01-01.
      const date = new Date(value)
      return Number.isNaN(date.getTime())
        ? ""
        : `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`
    }
    case "datetime": {
      // A `datetime-local` input works in local time.
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) {
        return ""
      }
      const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
      return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`
    }
    case "json":
    case "object":
    case "array":
      return JSON.stringify(value, null, 2)
    default:
      return String(value)
  }
}

/**
 * The value to send for what the user put into a field's input.
 *
 * @param {Field} field
 * @param {string|boolean} raw
 * @returns {{value: *} | {error: string}}
 */
export function fromInput(field, raw) {
  if (field.options) {
    return { value: raw === "" ? null : (field.options[Number(raw)]?.value ?? null) }
  }

  if (field.type === "boolean") {
    return { value: Boolean(raw) }
  }

  // A blank string is a real value for text, and "no value" for the other types.
  if (field.type === "string" || field.type === "text") {
    return { value: raw }
  }
  if (raw === "") {
    return { value: null }
  }

  switch (field.type) {
    case "integer": {
      const number = Number(raw)
      return Number.isInteger(number) ? { value: number } : { error: "must be a whole number" }
    }
    case "number": {
      const number = Number(raw)
      return Number.isNaN(number) ? { error: "must be a number" } : { value: number }
    }
    case "datetime": {
      const date = new Date(raw)
      return Number.isNaN(date.getTime())
        ? { error: "must be a date and time" }
        : { value: date.toISOString() }
    }
    case "json":
    case "object":
    case "array":
      try {
        return { value: JSON.parse(raw) }
      } catch {
        return { error: "must be valid JSON" }
      }
    default:
      // A decimal stays a string, to keep its precision.
      return { value: raw }
  }
}

/**
 * Build the body of a write from a form. Only the inputs that the user changed are sent, so that
 * the server keeps its defaults on create, and so that an update does not undo the changes of
 * other users.
 *
 * @param {Field[]} fields  The editable fields of the form.
 * @param {Record<string, string|boolean>} inputs  The current input values, by field name.
 * @param {object|null} record  The record under edit, or null for a new one.
 * @param {boolean} [all]  Send the unchanged inputs too, for an API that replaces the record.
 * @returns {{body: object, errors: Record<string, string[]>}}
 */
export function readForm(fields, inputs, record, all = false) {
  const body = {}
  const errors = {}

  for (const field of fields) {
    if (!(field.name in inputs)) {
      continue
    }

    const raw = inputs[field.name]
    if (!all && raw === toInput(field, record ? record[field.name] : field.default)) {
      continue
    }

    const result = fromInput(field, raw)
    if ("error" in result) {
      errors[field.name] = [result.error]
    } else {
      body[field.name] = result.value
    }
  }

  return { body, errors }
}

/**
 * The errors of a rejected write.
 *
 * @typedef {object} FormErrors
 * @property {string[]} base  Errors that belong to no field.
 * @property {Record<string, string[]>} fields
 */

function messages(value) {
  return [].concat(value ?? []).filter((item) => typeof item === "string" && item)
}

/**
 * Read the field errors of an error response. Rails REST Framework sends
 * `{ message, errors: { field: [...] } }`. Django REST Framework sends `{ field: [...] }`.
 *
 * @param {*} data  The body of the response.
 * @param {string[]} baseKeys  The keys that hold errors for no field.
 * @returns {FormErrors}
 */
export function parseErrors(data, baseKeys = []) {
  const result = { base: [], fields: {} }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return result
  }

  const nested = data.errors && typeof data.errors === "object" && !Array.isArray(data.errors)
  const source = nested ? data.errors : data

  for (const [key, value] of Object.entries(source)) {
    // At the top level these keys hold the message, which the caller shows already.
    if (!nested && ["message", "detail", "error", "errors", "exception"].includes(key)) {
      continue
    }

    const list = messages(value)
    if (!list.length) {
      continue
    }

    if (baseKeys.includes(key)) {
      result.base.push(...list)
    } else {
      result.fields[key] = list
    }
  }

  return result
}

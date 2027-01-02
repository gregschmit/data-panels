// Move values between records and form inputs, and read the errors of a rejected write.

import { fileRefs, isBlank, optionIndex } from "./format.js"
import { phrase } from "./words.js"

/** @typedef {import("./resource.js").Field} Field */

/** @param {number} number */
function pad(number) {
  return String(number).padStart(2, "0")
}

/**
 * The primary keys of the records that an association field holds. An API can send the records
 * themselves, or only their keys.
 *
 * @param {Field} field
 * @param {*} value  The field's value in a record.
 * @returns {Array<string|number>}
 */
export function associationIds(field, value) {
  const { pk, many } = /** @type {import("./resource.js").Association} */ (field.association)
  const list = many ? (Array.isArray(value) ? value : []) : [value]

  return list
    .map((item) => (item !== null && typeof item === "object" ? item[pk] : item))
    .filter((id) => !isBlank(id))
}

/**
 * One text for a set of choices, whatever their order: the input value of a field that takes
 * several. Each item is the JSON of a choice.
 *
 * @param {string[]} items
 */
export function setInput(items) {
  return `[${[...items].sort().join(",")}]`
}

/**
 * The value to put into a field's input. It is a boolean for a checkbox, else a string.
 *
 * @param {Field} field
 * @param {*} value
 * @returns {string|boolean}
 */
export function toInput(field, value) {
  if (field.association) {
    const ids = associationIds(field, value).map((id) => JSON.stringify(id))
    return field.association.many ? setInput(ids) : (ids[0] ?? "")
  }

  if (field.options && field.multiple) {
    const indexes = [].concat(value ?? []).map((item) => optionIndex(field, item))
    return setInput(indexes.filter((index) => index !== -1).map(String))
  }

  if (field.options) {
    const index = optionIndex(field, value)
    if (index !== -1) {
      return String(index)
    }
    // No value is the blank choice, when the options have one.
    const blank = isBlank(value) ? field.options.findIndex((option) => isBlank(option.value)) : -1
    return blank === -1 ? "" : String(blank)
  }

  if (field.type === "boolean") {
    return Boolean(value)
  }

  // The input of a file has no text (see `FileInput`).
  if (value === null || value === undefined || field.type === "file") {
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
 * @param {import("./words.js").Words} [words]  The `words` of the panel, for the error.
 * @returns {{value: *} | {error: string}}
 */
export function fromInput(field, raw, words) {
  if (field.association) {
    return { value: raw === "" ? null : JSON.parse(String(raw)) }
  }

  const { options } = field
  if (options && field.multiple) {
    return {
      value: JSON.parse(String(raw || "[]")).map(
        (/** @type {number} */ index) => options[index]?.value,
      ),
    }
  }

  if (field.options) {
    return { value: raw === "" ? null : (field.options[Number(raw)]?.value ?? null) }
  }

  if (field.type === "boolean") {
    return { value: Boolean(raw) }
  }

  // A blank string is a real value for text, and "no value" for the other types.
  if (["string", "text", "markdown", "html"].includes(field.type)) {
    return { value: raw }
  }
  if (raw === "") {
    return { value: null }
  }

  switch (field.type) {
    case "integer": {
      const number = Number(raw)
      if (!Number.isInteger(number)) {
        return { error: phrase(words, "must be a whole number") }
      }
      // A larger number would change on its way through JavaScript.
      return Number.isSafeInteger(number)
        ? { value: number }
        : { error: phrase(words, "is too large") }
    }
    case "number": {
      const number = Number(raw)
      return Number.isNaN(number) ? { error: phrase(words, "must be a number") } : { value: number }
    }
    case "datetime": {
      const date = new Date(String(raw))
      return Number.isNaN(date.getTime())
        ? { error: phrase(words, "must be a date and time") }
        : { value: date.toISOString() }
    }
    case "json":
    case "object":
    case "array":
      try {
        return { value: JSON.parse(String(raw)) }
      } catch {
        return { error: phrase(words, "must be valid JSON") }
      }
    default:
      // A decimal stays a string, to keep its precision.
      return { value: raw }
  }
}

/**
 * What the input of a file holds.
 *
 * @typedef {object} FileInput
 * @property {File[]} files  The files that the user chose.
 * @property {string[]} removed  The files of the record that the user removed, by their place
 *   in the list of the record.
 */

/**
 * The value of a write for the files of a field, or undefined when the write leaves them as
 * they are. A file that the user chose stays a `File`: `encodeUploads` gives it the form that
 * the API takes.
 *
 * @param {Field} field
 * @param {FileInput} input
 * @param {*} before  The value in the record.
 * @param {boolean} all  The write replaces the record.
 */
function fileValue(field, input, before, all) {
  const { files = [], removed = [] } = input || {}
  const old = fileRefs(before)
  // An API that replaces the record takes a file again by what it knows the file by.
  const known = old.length > 0 && old.every((file) => file.id !== null)

  if (!field.multiple) {
    if (files.length) {
      return files[0]
    }
    if (old.length && removed.length) {
      return null
    }

    return all && known ? old[0].id : undefined
  }

  const kept = old.filter((file, i) => !removed.includes(String(i)))
  if (!files.length && kept.length === old.length && !(all && known)) {
    return undefined
  }

  return [...kept.filter((file) => file.id !== null).map((file) => file.id), ...files]
}

/**
 * Build the body of a write from a form. Only the inputs that the user changed are sent, so that
 * the server keeps its defaults on create, and so that an update does not undo the changes of
 * other users.
 *
 * @param {Field[]} fields  The editable fields of the form.
 * @param {Record<string, string|boolean|FileInput>} inputs  The current input values, by
 *   field name.
 * @param {Record<string, *>|null} record  The record under edit, or null for a new one.
 * @param {boolean} [all]  Send the unchanged values too, for an API that replaces the record.
 * @param {import("./words.js").Words} [words]  The `words` of the panel, for the errors.
 * @returns {{body: object, errors: Record<string, string[]>}}
 */
export function readForm(fields, inputs, record, all = false, words = undefined) {
  /** @type {Record<string, *>} */
  const body = {}
  /** @type {Record<string, string[]>} */
  const errors = {}

  for (const field of fields) {
    if (!(field.name in inputs)) {
      continue
    }

    const raw = inputs[field.name]
    const key = field.association?.param ?? field.name
    // A new record starts from what the server does by itself, which can differ from what the
    // form shows first.
    const before = record ? record[field.name] : field.serverDefault
    if (field.type === "file") {
      const value = fileValue(field, /** @type {FileInput} */ (raw), before, Boolean(record) && all)
      if (value !== undefined) {
        body[key] = value
      }
      continue
    }

    const changed = raw !== toInput(field, before)

    // An input can hold less than the value (a time with no seconds, a list with no order), so
    // a value that the user left alone goes back as it came.
    if (!changed && record && all) {
      if (field.association) {
        const ids = associationIds(field, before)
        body[key] = field.association.many ? ids : (ids[0] ?? null)
      } else {
        body[key] = before
      }
      continue
    }

    // With no known default, send what the checkbox shows.
    const shown = !record && field.type === "boolean" && field.serverDefault === undefined
    if (!changed && !shown) {
      continue
    }

    const result = fromInput(field, /** @type {string|boolean} */ (raw), words)
    if ("error" in result) {
      errors[field.name] = [result.error]
    } else {
      body[key] = result.value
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

/**
 * @param {*} value
 * @returns {string[]}
 */
function messages(value) {
  return [].concat(value ?? []).filter((item) => typeof item === "string" && item)
}

/**
 * The errors under a key. An object, or a list of objects, holds the errors of nested records:
 * Django REST Framework answers that way. Their keys get the path, such as `emails.1.email`.
 *
 * @param {string} key
 * @param {*} value
 * @param {Record<string, string[]>} found
 */
function collect(key, value, found) {
  const list = messages(value)
  if (list.length) {
    found[key] = list
  }

  if (Array.isArray(value)) {
    value.forEach((item, i) => {
      if (item && typeof item === "object") {
        collect(`${key}.${i}`, item, found)
      }
    })
  } else if (value && typeof value === "object") {
    for (const [name, item] of Object.entries(value)) {
      collect(`${key}.${name}`, item, found)
    }
  }
}

/**
 * Read the field errors of an error response. Rails REST Framework sends
 * `{ message, errors: { field: [...] } }`. Django REST Framework sends `{ field: [...] }`.
 *
 * @param {*} data  The body of the response.
 * @param {string[]} baseKeys  The keys that hold errors for no field.
 * @param {string} [errorsKey]  The key that holds the errors by field, when the body has one.
 * @returns {FormErrors}
 */
export function parseErrors(data, baseKeys = [], errorsKey = "errors") {
  /** @type {FormErrors} */
  const result = { base: [], fields: {} }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return result
  }

  const inner = data[errorsKey]
  const nested = Boolean(inner) && typeof inner === "object" && !Array.isArray(inner)
  const source = nested ? inner : data

  for (const [key, value] of Object.entries(source)) {
    // At the top level these keys can hold the message, which the caller shows already. A field
    // can have the same name: its errors are a list.
    const reserved = ["message", "detail", "description", "error", "title", "exception"].includes(
      key,
    )
    if (!nested && reserved && typeof value === "string") {
      continue
    }

    const found = {}
    collect(key, value, found)
    if (baseKeys.includes(key) || (!nested && key === errorsKey)) {
      result.base.push(...Object.values(found).flat())
    } else {
      Object.assign(result.fields, found)
    }
  }

  return result
}

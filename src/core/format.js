// Turn field values into text for display. The functions use the browser's locale, and return an
// empty string for a missing value.

/** @typedef {import("./resource.js").Field} Field */

export function isBlank(value) {
  return value === null || value === undefined || value === ""
}

function isValidDate(date) {
  return !Number.isNaN(date.getTime())
}

/**
 * @param {string|number|Date} value  A date such as `2026-08-12`, or a full timestamp.
 * @param {Intl.DateTimeFormatOptions} [options]
 */
export function formatDate(value, options) {
  if (isBlank(value)) {
    return ""
  }

  const date = new Date(value)
  if (!isValidDate(date)) {
    return String(value)
  }

  // A date with no time is parsed as midnight UTC. Show that day, not the local day before it.
  const dateOnly = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)

  return date.toLocaleDateString(undefined, {
    ...(dateOnly ? { timeZone: "UTC" } : {}),
    ...options,
  })
}

/**
 * @param {string} value  A time of day such as `08:30:00`. Rails sends `2000-01-01T08:30:00.000Z`.
 * @param {Intl.DateTimeFormatOptions} [options]
 */
export function formatTime(value, options) {
  if (isBlank(value)) {
    return ""
  }

  const date = new Date(/^\d{2}:\d{2}/.test(value) ? `2000-01-01T${value}Z` : value)
  if (!isValidDate(date)) {
    return String(value)
  }

  // A time of day has no zone, so show the clock value as it is.
  return date.toLocaleTimeString(undefined, { timeZone: "UTC", ...options })
}

/**
 * @param {string|number|Date} value
 * @param {Intl.DateTimeFormatOptions|"utc"} [options]
 */
export function formatDateTime(value, options) {
  if (isBlank(value)) {
    return ""
  }

  const date = new Date(value)
  if (!isValidDate(date)) {
    return String(value)
  }

  if (options === "utc") {
    return date.toUTCString()
  }

  return date.toLocaleString(undefined, options || undefined)
}

/**
 * @param {number|string} value
 * @param {Intl.NumberFormatOptions} [options]
 */
export function formatNumber(value, options) {
  if (isBlank(value)) {
    return ""
  }

  const number = Number(value)
  if (Number.isNaN(number)) {
    return String(value)
  }

  return number.toLocaleString(undefined, options || undefined)
}

/**
 * The option that a value selects. A server can send the option's value or its label (Rails
 * sends the name of an enum, but lists the numbers as the values).
 *
 * @param {Field} field
 * @param {*} value
 * @returns {number}  The index in `field.options`, or -1.
 */
export function optionIndex(field, value) {
  const options = field.options || []
  const byValue = options.findIndex((option) => option.value === value)
  if (byValue !== -1 || isBlank(value)) {
    return byValue
  }

  return options.findIndex((option) => option.label === value)
}

/** @param {Field} field */
export function booleanText(field, value) {
  const format = field.format || {}
  if (value === null || value === undefined) {
    return format.null || "Null"
  }

  return value ? format.true || "True" : format.false || "False"
}

/**
 * Words for a name from an API: `last_reviewed_on` and `lastReviewedOn` become
 * "Last Reviewed On".
 *
 * @param {string} name
 */
export function humanize(name) {
  const words = String(name)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_.-]+/)
    .filter(Boolean)
  if (!words.length) {
    return String(name)
  }

  return words
    .map((word) => (word.toLowerCase() === "id" ? "ID" : word[0].toUpperCase() + word.slice(1)))
    .join(" ")
}

/**
 * Describe an associated record in a few words.
 *
 * @param {Field} field
 * @param {*} record  The associated record. A bare value is shown as it is.
 */
export function summarize(field, record) {
  if (isBlank(record)) {
    return ""
  }
  if (typeof record !== "object") {
    return String(record)
  }

  // The primary key says little, so show it only when there is nothing else.
  const words = summaryFields(field, record).filter(
    (name) => name !== "id" && !isBlank(record[name]),
  )
  if (words.length) {
    return words.map((name) => String(record[name])).join(" ")
  }

  return isBlank(record.id) ? "" : `#${record.id}`
}

// The usual names of the field that names a record.
const NAME_FIELDS = ["name", "title", "label", "display_name", "login", "username", "email"]

function summaryFields(field, record) {
  if (field.displayFields) {
    return field.displayFields
  }

  // A whole record is too much to show. Its name is enough, else its first values.
  const names = Object.keys(record).filter((name) => !isBlank(record[name]))
  const known = NAME_FIELDS.find((name) => names.includes(name))

  return known
    ? [known]
    : names.filter((name) => name !== "id" && typeof record[name] !== "object").slice(0, 2)
}

/**
 * The plain text of a field's value.
 *
 * @param {Field} field
 * @param {*} value
 */
export function formatValue(field, value) {
  if (field.options && Array.isArray(value)) {
    return value.map((item) => formatValue(field, item)).join(", ")
  }
  if (field.options) {
    const index = optionIndex(field, value)
    if (index !== -1) {
      return field.options[index].label
    }
  }

  switch (field.type) {
    case "boolean":
      return booleanText(field, value)
    case "date":
      return formatDate(value, field.format)
    case "time":
      return formatTime(value, field.format)
    case "datetime":
      return formatDateTime(value, field.format)
    case "integer":
    case "number":
    case "decimal":
      return formatNumber(value, field.format)
    case "object":
      return summarize(field, value)
    case "array":
      return Array.isArray(value) ? value.map((item) => summarize(field, item)).join(", ") : ""
    case "json":
      return isBlank(value) ? "" : JSON.stringify(value)
    default:
      if (Array.isArray(value)) {
        return value.map((item) => summarize(field, item)).join(", ")
      }
      if (typeof value === "object" && value !== null) {
        return summarize(field, value)
      }
      return isBlank(value) ? "" : String(value)
  }
}

// The records of a list as a CSV file (RFC 4180), for a spreadsheet.

import { formatValue, humanize, isBlank } from "./format.js"

// A spreadsheet reads a cell that starts with one of these as a formula, also after spaces that
// it takes away. The text of an API must not run there, so it gets a quote before it. A number
// stays a number.
const FORMULA = /^[\t\r]|^[\s\u0000-\u001f]*[=+\-@]/

/**
 * The text of one cell: the value as the API gave it, so that a spreadsheet can count with a
 * number and sort a date. A choice gives its label, and an associated record gives its name.
 *
 * @param {import("./resource.js").Field|null} field  Null: the value is plain text.
 * @param {*} value
 * @returns {string}
 */
export function csvCell(field, value) {
  // A choice can have a label for the blank value.
  if (isBlank(value) && !field?.options) {
    return ""
  }

  const plain = !field?.options && typeof value !== "object"
  // With no field, a value that is no text has the form of JSON.
  const text = plain ? String(value) : field ? formatValue(field, value) : JSON.stringify(value)
  const safe = FORMULA.test(text) && Number.isNaN(Number(text)) ? `'${text}` : text

  return /[",\r\n]|^\s|\s$/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/**
 * @param {import("./resource.js").Resource} resource
 * @param {Record<string, *>[]} records
 * @param {string[]} [names]  The fields, in order. Default: those of the list that have a value
 *   in the record.
 * @returns {string}
 */
export function toCsv(resource, records, names = resource.exportFields ?? resource.listFields) {
  const fields = names
    .map((name) => resource.fields[name])
    .filter((field) => field && field.type !== "virtual")
  // A label can be a template of the page, which has no text.
  const head = fields.map((field) =>
    csvCell(
      null,
      typeof field.label === "string" ? field.label : humanize(field.name, resource.inflections),
    ),
  )
  const rows = records.map((record) => fields.map((field) => csvCell(field, record[field.name])))

  return [head, ...rows].map((row) => row.join(",")).join("\r\n") + "\r\n"
}

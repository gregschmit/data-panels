// The summary of a list: rows at the foot of the table, with a value below a column, such as
// a sum. A value comes from the records, from the response of the list, or from an endpoint.

import { formatNumber, formatValue, isBlank } from "./format.js"

/** @typedef {import("./resource.js").Field} Field */

/**
 * A calculation of the panel, from the values of one column.
 * `"count"` counts the values that are not blank, not false and not an empty list.
 *
 * @typedef {"sum"|"average"|"min"|"max"|"count"} SummaryCalc
 */

/**
 * What a function of a summary cell gets.
 *
 * @typedef {object} SummaryContext
 * @property {Record<string, *>[]} records  The records of the row: those of the page, or with
 *   `all` those of the whole list.
 * @property {*} data  What `key` reads: the answer of the `src` of the row, or else the
 *   response of the list. Null: it is not there.
 * @property {Field} field  The field of the column.
 * @property {HTMLElement} panel
 * @property {Function} html  To build content: `html\`<b>${value}</b>\``.
 */

/**
 * One cell of a summary row, in full. The short forms: the name of a calculation, `true` for
 * the key that has the name of the field, or a function that gives the content of the cell.
 *
 * @typedef {object} SummaryCellConfig
 * @property {SummaryCalc|((values: *[], context: SummaryContext) => *)} [calc]  The value,
 *   from the values of the column in the records.
 * @property {string} [key]  The value is in the response, at this key. The key can be a path,
 *   such as `totals.balance`. It goes before `calc`.
 * @property {string|false} [label]  Words before the value. False: none. Default: the name of
 *   the calculation, in a row that has no label.
 * @property {Intl.NumberFormatOptions|Intl.DateTimeFormatOptions|false} [format]  How the
 *   value shows. False: as it is. Default: as the field shows its values.
 * @property {(value: *, context: SummaryContext) => *} [render]  The content of the cell, from
 *   the value.
 */

/**
 * @typedef {SummaryCalc|true|((context: SummaryContext) => *)|SummaryCellConfig} SummaryCellGiven
 */

/**
 * A row at the foot of the table.
 *
 * @typedef {object} SummaryRowConfig
 * @property {Record<string, SummaryCellGiven>} fields  The cells, by the field of their column.
 * @property {string} [label]  Shows at the start of the row.
 * @property {string} [src]  An endpoint that answers with values for all records of the list.
 *   It gets the search, the filters and the scopes of the list, and `key` reads its answer.
 * @property {boolean} [all]  With `clientSide`: the calculations are of every record of the
 *   list, not only of those of the page.
 */

/**
 * @typedef {object} SummaryCell
 * @property {SummaryCalc|Function|null} calc
 * @property {string|null} key
 * @property {string|false|null} label
 * @property {Record<string, *>|false|null} format
 * @property {Function|null} render
 * @property {Function|null} content  Gives the content of the cell by itself.
 */

/**
 * @typedef {object} SummaryRow
 * @property {string} label
 * @property {string|null} src
 * @property {boolean} all
 * @property {Record<string, SummaryCell>} cells
 */

/** @param {*} value */
function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

/**
 * A number of a record, or NaN. A text can be a number: APIs send decimals that way. A text
 * of spaces is no zero, and a number with no end is none to calculate with.
 *
 * @param {*} value
 */
function toNumber(value) {
  if (isBlank(value) || typeof value === "object" || String(value).trim() === "") {
    return NaN
  }

  const number = Number(value)
  return Number.isFinite(number) ? number : NaN
}

/** @param {*[]} values */
function numbers(values) {
  return values.map(toNumber).filter((number) => !Number.isNaN(number))
}

/**
 * Amounts such as 0.1 and 0.2 do not add up to 0.3 in binary. A number of JavaScript is good
 * for 15 digits.
 *
 * @param {number} number
 */
function round(number) {
  return Number(number.toPrecision(15))
}

const TIMES = ["date", "datetime", "time"]

/**
 * The place of a value in the order of its column: a number, or a moment.
 *
 * @param {Field} field
 * @param {*} value
 */
function rank(field, value) {
  if (!TIMES.includes(field.type)) {
    return toNumber(value)
  }

  // A time of day has no date, and most have no zone.
  const zone = /(Z|[-+]\d{2}(:?\d{2})?)$/i.test(value) ? "" : "Z"
  const text = /^\d{2}:\d{2}/.test(value) ? `2000-01-01T${value}${zone}` : value
  return new Date(text).getTime()
}

/**
 * The least value (`sign` -1), or the greatest. A moment stays as the API gave it, so that it
 * shows as the values of its column do.
 *
 * @param {*[]} values
 * @param {Field} field
 * @param {number} sign
 */
function extreme(values, field, sign) {
  let best = null
  let bestRank = NaN
  for (const value of values) {
    const own = isBlank(value) ? NaN : rank(field, value)
    if (!Number.isNaN(own) && (best === null || (own - bestRank) * sign > 0)) {
      best = TIMES.includes(field.type) ? value : own
      bestRank = own
    }
  }

  return best
}

/** @type {Record<SummaryCalc, (values: *[], field: Field) => *>} */
const CALCS = {
  sum: (values) => round(numbers(values).reduce((sum, number) => sum + number, 0)),
  average: (values) => {
    const list = numbers(values)
    // Step by step, so that large numbers do not add up to more than a number can hold.
    const mean = list.reduce((before, number, i) => before + (number - before) / (i + 1), 0)

    return list.length ? round(mean) : null
  },
  min: (values, field) => extreme(values, field, -1),
  max: (values, field) => extreme(values, field, 1),
  count: (values) =>
    values.filter(
      (value) => !isBlank(value) && value !== false && !(Array.isArray(value) && !value.length),
    ).length,
}

/**
 * @param {string} name
 * @param {*} given  As the page gave it.
 * @returns {SummaryCell|null}
 */
function buildCell(name, given) {
  const cell = { calc: null, key: null, label: null, format: null, render: null, content: null }
  if (given === true) {
    return { ...cell, key: name }
  }
  if (typeof given === "function") {
    return { ...cell, content: given }
  }
  if (typeof given === "string") {
    if (!Object.hasOwn(CALCS, given)) {
      console.warn(`data-panels: "${given}" is no calculation of a summary`)
      return null
    }

    return { ...cell, calc: /** @type {SummaryCalc} */ (given) }
  }
  if (!isObject(given)) {
    return null
  }

  const named = typeof given.calc === "string" && Object.hasOwn(CALCS, given.calc)
  const built = {
    ...cell,
    calc: named || typeof given.calc === "function" ? given.calc : null,
    key: typeof given.key === "string" && given.key ? given.key : null,
    label: typeof given.label === "string" || given.label === false ? given.label : null,
    format: given.format === false || isObject(given.format) ? given.format : null,
    render: typeof given.render === "function" ? given.render : null,
  }

  // A cell with nothing to show leaves its column to the label of the row.
  return built.calc || built.key || built.render ? built : null
}

/**
 * The rows of the `summary` option. A row with no cell is no row.
 *
 * @param {*} given  One row, or a list of rows.
 * @returns {SummaryRow[]}
 */
export function buildSummary(given) {
  const rows = Array.isArray(given) ? given : [given]

  return rows
    .filter((row) => isObject(row) && isObject(row.fields))
    .map((row) => ({
      label: typeof row.label === "string" ? row.label : "",
      src: typeof row.src === "string" && row.src ? row.src : null,
      all: Boolean(row.all),
      cells: Object.fromEntries(
        Object.entries(row.fields)
          .map(([name, cell]) => [name, buildCell(name, cell)])
          .filter(([, cell]) => cell),
      ),
    }))
    .filter((row) => Object.keys(row.cells).length > 0)
}

/**
 * Read a key of a response. The key can be a path, such as `totals.balance`. Only what the
 * response itself has counts, not a name that every object has.
 *
 * @param {*} data
 * @param {string} path
 * @returns {*}  Undefined: the response has no such key.
 */
export function readKey(data, path) {
  if (data === null || typeof data !== "object") {
    return undefined
  }
  if (Object.hasOwn(data, path)) {
    return data[path]
  }

  return path
    .split(".")
    .reduce(
      (parent, key) =>
        parent !== null && typeof parent === "object" && Object.hasOwn(parent, key)
          ? parent[key]
          : undefined,
      data,
    )
}

/**
 * The value of a cell that has no `content` of its own.
 *
 * @param {SummaryCell} cell
 * @param {SummaryContext} context
 * @returns {*}  Null: nothing to show.
 */
export function summaryValue(cell, context) {
  if (cell.key !== null) {
    return isObject(context.data) ? (readKey(context.data, cell.key) ?? null) : null
  }

  const values = context.records.map((record) => record?.[context.field.name])
  if (typeof cell.calc === "function") {
    return cell.calc(values, context) ?? null
  }

  return cell.calc ? CALCS[cell.calc](values, context.field) : null
}

const NUMBERS = ["integer", "number", "decimal"]
// A number that an API sends as text, as it does for a decimal.
const NUMERIC = /^-?(\d+|\d*\.\d+)([eE][-+]?\d+)?$/

/**
 * The text of a value of a summary cell.
 *
 * @param {SummaryCell} cell
 * @param {Field} field  The field of the column.
 * @param {*} value
 * @param {{locale?: string, words?: import("./words.js").Words}} [resource]
 * @returns {string}
 */
export function summaryText(cell, field, value, resource) {
  if (isBlank(value)) {
    return ""
  }
  if (cell.format === false) {
    return String(value)
  }

  // The first or the last moment of a column is a moment, also when the API counts its time.
  const moment = TIMES.includes(field.type) && (cell.calc === "min" || cell.calc === "max")
  const numeric = typeof value === "number" || (typeof value === "string" && NUMERIC.test(value))
  if (numeric && !moment && (typeof value === "number" || !TIMES.includes(field.type))) {
    // The format of the field is for its amounts: a count of dollars is no dollars, and a
    // number below a column of names has no format of that column.
    const amount = cell.calc !== "count" && NUMBERS.includes(field.type)
    const fraction = cell.calc === "average" ? { maximumFractionDigits: 2 } : null

    return formatNumber(
      value,
      cell.format ?? (amount ? field.format : null) ?? fraction,
      resource?.locale,
    )
  }
  // The field shows a value of its own type: an amount, a moment, a box that is on or off, a
  // record. Other words below the column show as they are.
  const own =
    NUMBERS.includes(field.type) ||
    TIMES.includes(field.type) ||
    typeof value === "object" ||
    (field.type === "boolean" && typeof value === "boolean")
  if (!own) {
    return String(value)
  }

  return formatValue(
    { ...field, options: null, format: cell.format ?? field.format },
    value,
    resource,
  )
}

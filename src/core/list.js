// Sorting, searching, filtering, paging, and reading a list response.

import { formatValue, isBlank, optionIndex } from "./format.js"
import { phrase } from "./words.js"

/** @typedef {import("./resource.js").Field} Field */

/**
 * One column of the sort order.
 *
 * @typedef {object} SortKey
 * @property {string} field
 * @property {boolean} desc
 */

/**
 * @param {string} string  E.g. `name,-created_at`.
 * @returns {SortKey[]}
 */
export function parseSort(string) {
  return (string || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) =>
      part.startsWith("-") ? { field: part.slice(1), desc: true } : { field: part, desc: false },
    )
}

/** @param {SortKey[]} keys */
export function formatSort(keys) {
  return keys.map((key) => (key.desc ? "-" : "") + key.field).join(",")
}

/**
 * A click on a column header: unsorted becomes ascending, then descending, then unsorted.
 *
 * @param {SortKey[]} keys
 * @param {string} field
 * @returns {SortKey[]}
 */
export function cycleSort(keys, field) {
  const current = keys.find((key) => key.field === field)
  if (!current) {
    return [...keys, { field, desc: false }]
  }
  if (!current.desc) {
    return keys.map((key) => (key === current ? { field, desc: true } : key))
  }

  return keys.filter((key) => key !== current)
}

/**
 * What the panel wants to see.
 *
 * @typedef {object} ListState
 * @property {SortKey[]} sort
 * @property {number|null} page
 * @property {number|null} pageSize
 * @property {string} [search]
 * @property {Record<string, string>} [filters]  What the user put into each filter input, by
 *   field name.
 * @property {number|null} [seenPageSize]  The size of a full page in an earlier response.
 */

/**
 * The value that a filter input stands for. The input of a field with options holds the index
 * of an option.
 *
 * @param {Field} field
 * @param {string} raw
 */
export function filterValue(field, raw) {
  return field.options ? (field.options[Number(raw)]?.value ?? raw) : raw
}

// Put lists of query parameters together. A later list replaces the keys that it sets.
function mergePairs(...lists) {
  let result = []
  for (const list of lists) {
    const present = list.filter(([, value]) => !isBlank(value))
    const keys = new Set(present.map(([key]) => key))
    result = result.filter(([key]) => !keys.has(key)).concat(present)
  }

  return result
}

/**
 * The query parameters of a list request: those of `src`, then those of the panel's state, then
 * the `query` option. With `clientSide` the state stays in the browser.
 *
 * @param {import("./resource.js").Resource} resource
 * @param {ListState} state
 * @returns {Array<[string, *]>}
 */
export function listQuery(resource, state) {
  const { params } = resource.pagination
  const filters = resource.filterFields
    .filter((name) => !isBlank(state.filters?.[name]))
    .map((name) => {
      const field = resource.fields[name]
      return [field.filterParam ?? name, filterValue(field, state.filters[name])]
    })

  // An API can take the sort order in a form of its own.
  const sort =
    typeof resource.sortParam === "function"
      ? Object.entries(resource.sortParam(state.sort) || {})
      : [[resource.sortParam, formatSort(state.sort)]]

  const own = resource.clientSide
    ? []
    : [
        ...sort,
        [resource.searchParam, resource.searchable ? state.search : ""],
        ...filters,
        [params.page, state.page],
        [params.pageSize, state.pageSize],
      ]

  return mergePairs(resource.baseQuery, own, Object.entries(resource.query))
}

/**
 * Where the panel is in a paged list. A value is null when the server does not say.
 *
 * @typedef {object} PageInfo
 * @property {number|null} count  Records in all pages.
 * @property {number} page
 * @property {number|null} pageSize
 * @property {number|null} totalPages
 * @property {boolean} hasPrevious
 * @property {boolean} hasNext
 */

function toInt(value) {
  const number = parseInt(value, 10)

  return Number.isNaN(number) ? null : number
}

// Read a key of a response. The key can be a path, such as `meta.total`.
function dig(object, path) {
  if (path in object) {
    return object[path]
  }

  return String(path)
    .split(".")
    .reduce((parent, key) => parent?.[key], object)
}

/**
 * Read the body of a list response. It can be an array, a page of records, or (for a singular
 * resource) one record.
 *
 * @param {*} payload
 * @param {import("./resource.js").Resource} resource
 * @param {ListState} state  What was requested.
 * @returns {{records: object[], page: PageInfo|null} | {record: object} | {error: string}}
 */
export function parseList(payload, resource, state) {
  if (payload === null || payload === undefined) {
    return { error: phrase(resource.words, "invalidPayload", { reason: "null" }) }
  }

  if (Array.isArray(payload)) {
    return { records: payload, page: null }
  }

  if (typeof payload !== "object") {
    const reason = "not an array or object"
    return { error: phrase(resource.words, "invalidPayload", { reason }) }
  }

  // The record of a singular resource can have a list under the same key as a page has.
  if (resource.singular === true) {
    return { record: payload }
  }

  const { keys } = resource.pagination
  const records = dig(payload, keys.results)
  if (!Array.isArray(records)) {
    return { record: payload }
  }

  const count = toInt(dig(payload, keys.count))
  const page = toInt(dig(payload, keys.page)) ?? state.page ?? 1

  // Django REST Framework gives only `next` and `previous`, so derive the rest where possible.
  // A page that has a next page is full, so its length is the page size. The server can use a
  // smaller size than the requested one.
  let pageSize = toInt(dig(payload, keys.pageSize))
  if (!pageSize) {
    pageSize = payload.next ? records.length : (state.seenPageSize ?? state.pageSize)
  }

  let totalPages = toInt(dig(payload, keys.totalPages))
  if (totalPages === null && count !== null) {
    if (pageSize) {
      totalPages = Math.max(1, Math.ceil(count / pageSize))
    } else if (count === records.length) {
      totalPages = 1
    }
  }

  return {
    records,
    page: {
      count,
      page,
      pageSize: pageSize || null,
      totalPages,
      hasPrevious: page > 1,
      hasNext: totalPages !== null ? page < totalPages : Boolean(payload.next),
    },
  }
}

// Order two values of a field. Neither is blank.
function compareValues(field, a, b, resource) {
  switch (field.options ? "option" : field.type) {
    case "integer":
    case "number":
    case "decimal":
    case "boolean":
      return Number(a) - Number(b)
    case "date":
    case "datetime":
      return new Date(a).getTime() - new Date(b).getTime()
    default:
      return formatValue(field, a, resource).localeCompare(
        formatValue(field, b, resource),
        resource.locale,
        {
          numeric: true,
          sensitivity: "base",
        },
      )
  }
}

function matchesFilter(field, value, raw, resource) {
  if (field.options) {
    return [].concat(value ?? []).some((item) => optionIndex(field, item) === Number(raw))
  }
  if (field.type === "boolean") {
    return String(Boolean(value)) === raw
  }

  return formatValue(field, value, resource).toLowerCase().includes(raw.toLowerCase())
}

/**
 * Do in the browser what a server does for a list request: search, filter, sort and page.
 *
 * @param {object[]} all  Every record of the resource.
 * @param {import("./resource.js").Resource} resource
 * @param {ListState} state
 * @returns {{records: object[], page: PageInfo|null}}
 */
export function localList(all, resource, state) {
  let records = all

  const search = (state.search || "").trim().toLowerCase()
  if (search) {
    const fields = resource.listFields.map((name) => resource.fields[name])
    records = records.filter((record) =>
      fields.some((field) =>
        formatValue(field, record[field.name], resource).toLowerCase().includes(search),
      ),
    )
  }

  for (const name of resource.filterFields) {
    const raw = state.filters?.[name]
    if (!isBlank(raw)) {
      records = records.filter((record) =>
        matchesFilter(resource.fields[name], record[name], raw, resource),
      )
    }
  }

  const sort = state.sort.filter((key) => resource.fields[key.field])
  if (sort.length) {
    records = [...records].sort((a, b) => {
      for (const key of sort) {
        const [left, right] = [a[key.field], b[key.field]]
        // A missing value goes last, in both directions.
        if (isBlank(left) || isBlank(right)) {
          if (isBlank(left) !== isBlank(right)) {
            return isBlank(left) ? 1 : -1
          }
          continue
        }

        const order = compareValues(resource.fields[key.field], left, right, resource)
        if (order) {
          return key.desc ? -order : order
        }
      }
      return 0
    })
  }

  const count = records.length
  const pageSize = state.pageSize || null
  if (!pageSize) {
    return { records, page: null }
  }

  const totalPages = Math.max(1, Math.ceil(count / pageSize))
  const page = Math.min(Math.max(state.page || 1, 1), totalPages)

  return {
    records: records.slice((page - 1) * pageSize, page * pageSize),
    page: { count, page, pageSize, totalPages, hasPrevious: page > 1, hasNext: page < totalPages },
  }
}

/**
 * The page numbers to link to, with null where pages are left out. For page 6 of 20 and a window
 * of 1: `[1, null, 5, 6, 7, null, 20]`.
 *
 * @param {number} page
 * @param {number} totalPages
 * @param {number} [window]
 * @returns {Array<number|null>}
 */
export function pageWindow(page, totalPages, window = 1) {
  if (!page || !totalPages || totalPages <= 1) {
    return []
  }

  const wanted = new Set()
  for (let i = 0; i < window; i++) {
    wanted.add(1 + i)
    wanted.add(totalPages - i)
  }
  for (let i = page - window; i <= page + window; i++) {
    wanted.add(i)
  }

  const numbers = [...wanted].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b)

  const result = []
  for (const number of numbers) {
    const previous = result[result.length - 1]
    if (previous && number - previous === 2) {
      // A gap of one page is not worth an ellipsis.
      result.push(number - 1)
    } else if (previous && number - previous > 2) {
      result.push(null)
    }
    result.push(number)
  }

  return result
}

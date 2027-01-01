// Sorting, paging, and reading a list response.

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
 */

/**
 * The query parameters of a list request.
 *
 * @param {import("./resource.js").Resource} resource
 * @param {ListState} state
 */
export function listQuery(resource, state) {
  const { params } = resource.pagination

  return {
    ...resource.baseQuery,
    [resource.sortParam]: formatSort(state.sort),
    [params.page]: state.page,
    [params.pageSize]: state.pageSize,
    ...resource.query,
  }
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
    return { error: "Invalid payload (null)" }
  }

  if (Array.isArray(payload)) {
    return { records: payload, page: null }
  }

  if (typeof payload !== "object") {
    return { error: "Invalid payload (not an array or object)" }
  }

  const { params } = resource.pagination
  const records = payload[params.results]
  if (!Array.isArray(records)) {
    return { record: payload }
  }

  const count = toInt(payload[params.count])
  const page = toInt(payload[params.page]) ?? state.page ?? 1

  // Django REST Framework gives only `next` and `previous`, so derive the rest where possible.
  let pageSize = toInt(payload[params.pageSize]) ?? state.pageSize
  if (!pageSize && payload.next) {
    pageSize = records.length
  }

  let totalPages = toInt(payload[params.totalPages])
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

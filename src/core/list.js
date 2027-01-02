// Sorting, searching, filtering, paging, and reading a list response.

import { formatValue, isBlank, optionIndex } from "./format.js"
import { phrase } from "./words.js"

/** @typedef {import("./openapi.js").Option} Option */
/** @typedef {import("./resource.js").Field} Field */
/** @typedef {import("./resource.js").Resource} Resource */
/** @typedef {import("./resource.js").ScopeGroup} ScopeGroup */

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
 * A click on a column header: unsorted becomes ascending, then descending, then unsorted. The
 * column of the click becomes the first key, so that each click shows in the records. The
 * earlier keys then only put records with the same value in order.
 *
 * @param {SortKey[]} keys
 * @param {string} field
 * @returns {SortKey[]}
 */
export function cycleSort(keys, field) {
  const current = keys.find((key) => key.field === field)
  // A sort from the page can name a field two times.
  const others = keys.filter((key) => key.field !== field)
  if (current?.desc) {
    return others
  }

  return [{ field, desc: Boolean(current) }, ...others]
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
 * @property {Record<string, string[]>} [scopes]  The names of the scopes that the user chose,
 *   by the key of their group. A group with no entry has the scopes that it starts with.
 * @property {number|null} [seenPageSize]  The size of a full page in an earlier response.
 * @property {number} [offset]  For an API that pages by an offset: the place of the first
 *   record, when the sizes of the pages before do not give it.
 * @property {string|null} [cursor]  For an API that pages by a cursor: the cursor of the page.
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

/**
 * The value of a filter as the address of the page has it. For a choice it is the value of
 * the choice, not its place in the list: the list can change. A choice with a blank value goes
 * by its label.
 *
 * @param {Field} field
 * @param {string} raw
 * @returns {string}
 */
export function filterToUrl(field, raw) {
  const index = Number(raw)
  const option = field.options && field.filter !== "range" ? field.options[index] : null
  if (!option) {
    return raw
  }
  if (!isBlank(option.value)) {
    return String(option.value)
  }

  return blankText(/** @type {Option[]} */ (field.options), index)
}

/**
 * The text in the address for a choice with a blank value: its label, or `#<index>` when the
 * label is empty or reads as another choice. No two choices get the same text.
 *
 * @param {Option[]} options
 * @param {number} index
 */
function blankText(options, index) {
  /** @param {string} text */
  const taken = (text) =>
    options.some((other, i) =>
      isBlank(other.value)
        ? i !== index && String(other.label ?? "") === text
        : String(other.value) === text,
    )

  const label = String(options[index].label ?? "")
  let text = label && !taken(label) ? label : `#${index}`
  while (taken(text)) {
    text = `#${text}`
  }

  return text
}

/**
 * The value of a filter from the address of the page (see `filterToUrl`). A choice that the
 * field does not have gives no filter.
 *
 * @param {Field} field
 * @param {string} text
 * @param {boolean} [blank]  The list can filter by a choice with a blank value: only a list in
 *   the browser can.
 * @returns {string}
 */
export function filterFromUrl(field, text, blank = false) {
  if (!field.options || field.filter === "range") {
    return text
  }

  const options = field.options
  /**
   * A choice with no name is not in the list of the filter (see `renderFilter`).
   *
   * @param {Option} option
   */
  const offered = (option) => option.label !== ""
  let index = options.findIndex(
    (option) => offered(option) && !isBlank(option.value) && String(option.value) === text,
  )
  if (index < 0 && blank) {
    index = options.findIndex(
      (option, i) => offered(option) && isBlank(option.value) && blankText(options, i) === text,
    )
  }

  return index < 0 ? "" : String(index)
}

/**
 * The two ends of the value of a range filter, which is `from..to`. A value with no `..` is
 * both ends.
 *
 * @param {string} raw
 * @returns {[string, string]}
 */
export function splitRange(raw) {
  const text = String(raw ?? "")
  const at = text.indexOf("..")

  return at < 0 ? [text, text] : [text.slice(0, at), text.slice(at + 2)]
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {string}
 */
export function joinRange(from, to) {
  return from || to ? `${from}..${to}` : ""
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * The first or the last moment of a day of the user's clock.
 *
 * @param {string} day
 * @param {boolean} [last]
 */
function dayEnd(day, last) {
  const parts = DAY.exec(day)
  if (!parts) {
    return new Date(day)
  }

  const [year, month, date] = parts.slice(1).map(Number)
  // The `Date` function reads a year below 100 as one of the 20th century. The day goes in
  // before the time: the clock of that day can differ from that of another year.
  const moment = new Date(0)
  moment.setFullYear(year, month - 1, date)
  if (last) {
    moment.setHours(23, 59, 59, 999)
  } else {
    moment.setHours(0, 0, 0, 0)
  }
  return moment
}

/**
 * A day that the calendar has: not February 30.
 *
 * @param {string} text
 */
function isDay(text) {
  const parts = DAY.exec(text)
  if (!parts) {
    return false
  }

  const [year, month, date] = parts.slice(1).map(Number)
  const moment = new Date(0)
  moment.setUTCFullYear(year, month - 1, date)
  // A date input has no year 0.
  return year > 0 && moment.getUTCMonth() === month - 1 && moment.getUTCDate() === date
}

// What a number input can show: `Number` also takes a space and `0x10`.
const NUMBER = /^-?(\d+|\d*\.\d+)([eE][-+]?\d+)?$/

/**
 * The value of a filter that comes from outside the panel (the address of the page), made safe
 * for its inputs: an end of a range that is no number, or no day, is left out.
 *
 * @param {Field} field
 * @param {string} raw
 * @returns {string}  Empty when nothing is left.
 */
export function cleanFilter(field, raw) {
  if (field.filter !== "range") {
    return raw
  }

  const dated = field.type === "date" || field.type === "datetime"
  const numeric = ["integer", "number", "decimal"].includes(field.type)
  /** @param {string} end */
  const valid = (end) => {
    if (end === "") {
      return false
    }
    if (dated) {
      return isDay(end)
    }
    // The type of a field with no schema is not known before the first record.
    return !numeric || (NUMBER.test(end) && Number.isFinite(Number(end)))
  }

  return joinRange(
    .../** @type {[string, string]} */ (splitRange(raw).map((end) => (valid(end) ? end : ""))),
  )
}

/**
 * The ends of a range as the API takes them. A field with a time stores moments, and the user
 * gives days.
 *
 * @param {Field} field
 * @param {string} raw
 */
function rangeEnds(field, raw) {
  return splitRange(raw).map((end, i) => {
    if (end === "" || field.type !== "datetime") {
      return end
    }

    const moment = dayEnd(end, i === 1)
    return Number.isNaN(moment.getTime()) ? end : moment.toISOString()
  })
}

/**
 * The scopes of a group that are on, in the order of the group.
 *
 * @param {ScopeGroup} group
 * @param {string[]|null|undefined} names  What the state of the list, or the address of the
 *   page, has for the group.
 * @returns {string[]}
 */
export function scopeNames(group, names) {
  if (!Array.isArray(names)) {
    return group.initial
  }

  const on = group.scopes.map((scope) => scope.name).filter((name) => names.includes(name))
  if (group.multiple) {
    return on
  }

  // One scope at a time. A group with no choice for all the records always has one on.
  return on.length || group.all !== null ? on.slice(0, 1) : group.initial
}

/**
 * The value of a scope's filter, as the panel keeps the value of a filter input. Null: the
 * field has no such choice.
 *
 * @param {Field} field
 * @param {*} value  As the page gave it.
 */
function scopeRaw(field, value) {
  if (field.filter === "range") {
    const [from, to] = Array.isArray(value) ? value : splitRange(value)

    return joinRange(String(from ?? ""), String(to ?? ""))
  }
  if (field.options) {
    const index = field.options.findIndex((option) => String(option.value) === String(value))

    return index < 0 ? null : String(index)
  }

  return String(value)
}

/**
 * What the scopes that are on ask for.
 *
 * @param {Resource} resource
 * @param {ListState} state
 * @returns {{filters: Record<string, string>, query: Array<[string, *]>}}  The filters by
 *   field, as the panel keeps the value of a filter input. And the parameters that only the
 *   API can read: the names of the scopes, and the filters that are of no field.
 */
export function scopeParts(resource, state) {
  /** @type {Map<string, string[]>} */
  const named = new Map()
  // One value for each name: the later of two scopes that set one filter wins.
  const values = new Map()
  for (const group of resource.scopes) {
    const names = scopeNames(group, state.scopes?.[group.key])
    for (const scope of group.scopes.filter((scope) => names.includes(scope.name))) {
      if (scope.filters) {
        Object.entries(scope.filters).forEach(([name, value]) => values.set(name, value))
      } else {
        // The scopes of one parameter go together, as `staff,enabled`.
        named.set(group.param, [...(named.get(group.param) ?? []), scope.name])
      }
    }
  }

  /** @type {Record<string, string>} */
  const filters = {}
  /** @type {Array<[string, *]>} */
  const query = [...named].map(([param, names]) => [param, names.join(",")])
  for (const [name, value] of values) {
    // A blank value sets no filter.
    if (isBlank(value)) {
      continue
    }

    // Only a field of the resource: every object has a `toString`.
    const field = Object.hasOwn(resource.fields, name) ? resource.fields[name] : null
    const raw = field ? scopeRaw(field, value) : null
    if (raw !== null) {
      filters[name] = raw
    } else if (!field && Array.isArray(value)) {
      // The two ends of a range, under the names that a field would give them. The first
      // record of a list with no schema can make the name a field: the request stays the same.
      query.push([`${name}_gte`, value[0]], [`${name}_lte`, value[1]])
    } else {
      query.push([field?.filterParam ?? name, value])
    }
  }

  return { filters, query }
}

/**
 * The filters that count: those of the user, then those of the scopes that are on.
 *
 * @param {Resource} resource
 * @param {ListState} state
 * @param {Record<string, string>} scoped
 * @returns {Array<[string, string]>}  The name of a field, and the value of its filter input.
 */
function activeFilters(resource, state, scoped) {
  return /** @type {Array<[string, string]>} */ (
    [
      ...resource.filterFields.map((name) => [name, state.filters?.[name]]),
      ...Object.entries(scoped),
    ].filter(([, raw]) => !isBlank(raw))
  )
}

/**
 * Put lists of query parameters together. A later list replaces the keys that it sets.
 *
 * @param {...Array<[string, *]>} lists
 */
function mergePairs(...lists) {
  /** @type {Array<[string, *]>} */
  let result = []
  for (const list of lists) {
    const present = list.filter(([, value]) => !isBlank(value))
    const keys = new Set(present.map(([key]) => key))
    result = result.filter(([key]) => !keys.has(key)).concat(present)
  }

  return result
}

/**
 * The query parameters of the filters that count.
 *
 * @param {Resource} resource
 * @param {ListState} state
 * @param {Record<string, string>} scoped
 */
function filterPairs(resource, state, scoped) {
  return activeFilters(resource, state, scoped).flatMap(
    /** @returns {Array<[string, *]>} */ ([name, raw]) => {
      const field = resource.fields[name]
      if (field.filter === "range") {
        const ends = rangeEnds(field, raw)
        // A range has a parameter for each of its ends.
        const params = /** @type {string[]} */ (field.filterParam)
        return params.map((param, i) => [param, ends[i]])
      }

      // A filter of one value has one parameter.
      return [[/** @type {string} */ (field.filterParam ?? name), filterValue(field, raw)]]
    },
  )
}

/**
 * The query parameters that say which records are in the list: those of `src`, the search, the
 * filters and the scopes, then the `query` option. They have no order and no page. The
 * endpoint of a summary row gets them, so that its values are of the records of the list.
 *
 * @param {Resource} resource
 * @param {ListState} state
 * @returns {Array<[string, *]>}
 */
export function summaryQuery(resource, state) {
  const scoped = scopeParts(resource, state)
  /** @type {Array<[string, *]>} */
  const own = [
    [resource.searchParam, resource.searchable ? state.search : ""],
    ...filterPairs(resource, state, scoped.filters),
    ...scoped.query,
  ]
  // `src` and the `query` option can set the order and the page too.
  const { page, pageSize, offset, cursor } = resource.pagination.params
  const place = [page, pageSize, offset, cursor, resource.sortParam]

  return mergePairs(resource.baseQuery, own, Object.entries(resource.query)).filter(
    ([name]) => !place.includes(name),
  )
}

/**
 * The query parameters of a list request: those of `src`, then those of the panel's state, then
 * the `query` option. With `clientSide` the state stays in the browser, but for the scopes that
 * only the API can read.
 *
 * @param {Resource} resource
 * @param {ListState} state
 * @returns {Array<[string, *]>}
 */
export function listQuery(resource, state) {
  const { params } = resource.pagination
  const scoped = scopeParts(resource, state)
  const filters = filterPairs(resource, state, scoped.filters)

  // An API can take the sort order in a form of its own.
  /** @type {Array<[string, *]>} */
  const sort =
    typeof resource.sortParam === "function"
      ? Object.entries(resource.sortParam(state.sort) || {})
      : [[resource.sortParam, formatSort(state.sort)]]

  // An API that pages by an offset gets the place of the first record of the page. The API
  // can give smaller pages than the panel asks for, so the size that it used counts first.
  const size = state.seenPageSize ?? state.pageSize
  const offset = state.offset ?? (size ? ((state.page || 1) - 1) * size : 0)
  /** @type {[string, *]} */
  let place = [params.page, state.page]
  if (params.cursor) {
    place = [params.cursor, state.cursor]
  } else if (params.offset) {
    place = [params.offset, offset || null]
  }

  /** @type {Array<[string, *]>} */
  const own = resource.clientSide
    ? scoped.query
    : [
        ...sort,
        [resource.searchParam, resource.searchable ? state.search : ""],
        ...filters,
        ...scoped.query,
        place,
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

/**
 * The cursor of the next page, from the `next` of a response: a link with the cursor in its
 * query, or the cursor itself.
 *
 * @param {*} payload  The response of a list request.
 * @param {string} param  The name of the query parameter of the cursor.
 * @param {string|((payload: *) => *)} [key]  Where the response keeps its `next`. A function
 *   gives the cursor itself: the panel does not read it as a link.
 * @returns {string|null}
 */
export function nextCursor(payload, param, key = "next") {
  if (typeof key === "function") {
    const own = key(payload)

    return own === false || isBlank(own) ? null : String(own)
  }

  const next = nextOf(payload, key)
  if (typeof next === "number") {
    return String(next)
  }
  if (typeof next !== "string" || !next) {
    return null
  }
  if (!next.includes("?")) {
    // A full link with no query has no cursor. All other text is the cursor itself.
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(next) ? null : next
  }

  try {
    return new URL(next, "http://localhost").searchParams.get(param) || null
  } catch {
    return null
  }
}

/**
 * What a page says of the page after it: a link, a cursor, or nothing.
 *
 * @param {*} payload
 * @param {string|((payload: *) => *)} [key]
 */
function nextOf(payload, key) {
  if (payload === null || typeof payload !== "object") {
    return null
  }

  return (typeof key === "function" ? key(payload) : dig(payload, key ?? "next")) ?? null
}

/** @param {*} value */
function toInt(value) {
  const number = parseInt(value, 10)

  return Number.isNaN(number) ? null : number
}

/**
 * Read a key of a response. The key can be a path, such as `meta.total`.
 *
 * @param {Record<string, *>} object
 * @param {string} path
 */
function dig(object, path) {
  if (path in object) {
    return object[path]
  }

  return String(path)
    .split(".")
    .reduce((parent, key) => parent?.[key], object)
}

/**
 * What a list response held: the records and their page, or the one record of a singular
 * resource, or the reason that it is neither.
 *
 * @typedef {object} ListResult
 * @property {object[]} [records]
 * @property {PageInfo|null} [page]
 * @property {object} [record]
 * @property {string} [error]
 */

/**
 * Read the body of a list response. It can be an array, a page of records, or (for a singular
 * resource) one record.
 *
 * @param {*} payload
 * @param {Resource} resource
 * @param {ListState} state  What was requested.
 * @returns {ListResult}
 */
export function parseList(payload, resource, state) {
  if (Array.isArray(payload)) {
    return { records: payload, page: null }
  }

  if (payload === null || typeof payload !== "object") {
    return { error: phrase(resource.words, "The response is not a list and not a record.") }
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
  const next = nextOf(payload, keys.next)
  const more = next !== false && !isBlank(next)

  // Django REST Framework gives only `next` and `previous`, so derive the rest where possible.
  // A page that has a next page is full, so its length is the page size. The server can use a
  // smaller size than the requested one.
  let pageSize = toInt(dig(payload, keys.pageSize))
  if (!pageSize) {
    pageSize = more ? records.length : (state.seenPageSize ?? state.pageSize)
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
      hasNext: totalPages !== null ? page < totalPages : more,
    },
  }
}

/**
 * Order two values of a field. Neither is blank.
 *
 * @param {Field} field
 * @param {*} a
 * @param {*} b
 * @param {Resource} resource
 */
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

/**
 * The place of a value in the order of its field, for a range.
 *
 * @param {Field} field
 * @param {*} value
 * @param {boolean} [last]
 */
function rangeValue(field, value, last) {
  if (field.type === "date") {
    return String(value).slice(0, 10)
  }
  if (field.type === "datetime") {
    return (typeof value === "string" ? dayEnd(value, last) : new Date(value)).getTime()
  }

  return Number(value)
}

/**
 * @param {Field} field
 * @param {*} value
 * @param {string} raw
 */
function inRange(field, value, raw) {
  if (isBlank(value)) {
    return false
  }

  const [from, to] = splitRange(raw)
  const actual = field.type === "datetime" ? new Date(value).getTime() : rangeValue(field, value)
  return (
    (from === "" || actual >= rangeValue(field, from, false)) &&
    (to === "" || actual <= rangeValue(field, to, true))
  )
}

/**
 * @param {Field} field
 * @param {*} value
 * @param {string} raw
 * @param {Resource} resource
 */
function matchesFilter(field, value, raw, resource) {
  if (field.filter === "range") {
    return inRange(field, value, raw)
  }
  // The filter of an association holds the key of a record, when the panel has a list of them.
  if (field.association && !field.options) {
    const { pk } = field.association
    const keys = [].concat(value ?? []).map((item) => String(item?.[pk] ?? item))
    // With a list of the records, the filter is a key: 3 must not find 13.
    if (keys.includes(raw) || (field.association.src && field.association.select)) {
      return keys.includes(raw)
    }
  }
  if (field.options) {
    const index = Number(raw)
    if (!field.options[index]) {
      return false
    }
    // A record with no value is of the choice that has none, in each form that "none" has.
    const blank = isBlank(field.options[index].value)
    const items = Array.isArray(value) ? value : [value]

    return items.some((item) => (blank && isBlank(item)) || optionIndex(field, item) === index)
  }
  if (field.type === "boolean") {
    return String(Boolean(value)) === raw
  }

  return formatValue(field, value, resource).toLowerCase().includes(raw.toLowerCase())
}

/**
 * Do in the browser what a server does for a list request: search, filter, sort and page.
 *
 * @param {Record<string, *>[]} all  Every record of the resource.
 * @param {Resource} resource
 * @param {ListState} state
 * @returns {{records: Record<string, *>[], page: PageInfo|null}}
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

  // The `query` option wins over a filter, as it does in a request: the API already used it.
  /** @param {string} name */
  const fixed = (name) =>
    /** @type {string[]} */ ([])
      .concat(resource.fields[name].filterParam ?? name)
      .some((param) => !isBlank(resource.query[param]))
  for (const [name, raw] of activeFilters(resource, state, scopeParts(resource, state).filters)) {
    if (!fixed(name)) {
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

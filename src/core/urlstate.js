// Keep the page, the order, the search, the filters and the scopes of a panel in the address of
// the page, so that a reload, or a link, shows the same records.

const FILTER = "filter."
// The first group of scopes with no name is `scope`. Another group is `scope.<key>`.
const SCOPE = "scope"

/**
 * What the address says of a panel.
 *
 * @typedef {object} UrlState
 * @property {number|null} page
 * @property {number|null} pageSize
 * @property {string|null} sort  As `name,-age`. An empty string means no order.
 * @property {string|null} search
 * @property {Record<string, string>} filters  By field name.
 * @property {Record<string, string[]>} scopes  The names of the scopes, by the key of their
 *   group. An empty list says that the user took the scopes of the group off.
 */

/**
 * @param {string} search  The query string of the page, as `location.search`.
 * @param {string} prefix  Goes before each name, so that two panels can share a page.
 * @returns {UrlState}  A part that the address does not have is null.
 */
export function readUrlState(search, prefix) {
  const params = new URLSearchParams(search)
  const number = (name) => {
    const value = Number(params.get(prefix + name))

    return Number.isInteger(value) && value >= 1 ? value : null
  }

  const filters = {}
  for (const [name, value] of params) {
    if (name.startsWith(prefix + FILTER) && value !== "") {
      filters[name.slice(prefix.length + FILTER.length)] = value
    }
  }

  const scopes = {}
  for (const [name, value] of params) {
    if (name === prefix + SCOPE || name.startsWith(`${prefix}${SCOPE}.`)) {
      scopes[name.slice(prefix.length + SCOPE.length + 1)] = value.split(",").filter(Boolean)
    }
  }

  return {
    page: number("page"),
    pageSize: number("size"),
    sort: params.get(`${prefix}sort`),
    search: params.get(`${prefix}search`),
    filters,
    scopes,
  }
}

/**
 * @param {string} search  The query string of the page now.
 * @param {string} prefix
 * @param {UrlState} state  A null part leaves the address.
 * @returns {string}  The new query string. The parameters of the page itself stay.
 */
export function writeUrlState(search, prefix, state) {
  const params = new URLSearchParams(search)
  const own = ["page", "size", "sort", "search", SCOPE].map((name) => prefix + name)
  for (const name of [...params.keys()]) {
    const part = [FILTER, `${SCOPE}.`].some((start) => name.startsWith(prefix + start))
    if (own.includes(name) || part) {
      params.delete(name)
    }
  }

  const set = (name, value) => value !== null && params.set(prefix + name, value)
  set("page", state.page)
  set("size", state.pageSize)
  set("sort", state.sort)
  set("search", state.search)
  for (const [name, value] of Object.entries(state.filters)) {
    set(FILTER + name, value)
  }
  for (const [key, names] of Object.entries(state.scopes)) {
    set(key ? `${SCOPE}.${key}` : SCOPE, names.join(","))
  }

  const string = params.toString()

  return string ? `?${string}` : ""
}

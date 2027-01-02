// Keep the page, the order, the search and the filters of a panel in the address of the page, so
// that a reload, or a link, shows the same records.

const FILTER = "filter."

/**
 * What the address says of a panel.
 *
 * @typedef {object} UrlState
 * @property {number|null} page
 * @property {number|null} pageSize
 * @property {string|null} sort  As `name,-age`. An empty string means no order.
 * @property {string|null} search
 * @property {Record<string, string>} filters  By field name.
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

  return {
    page: number("page"),
    pageSize: number("size"),
    sort: params.get(`${prefix}sort`),
    search: params.get(`${prefix}search`),
    filters,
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
  const own = ["page", "size", "sort", "search"].map((name) => prefix + name)
  for (const name of [...params.keys()]) {
    if (own.includes(name) || name.startsWith(prefix + FILTER)) {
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

  const string = params.toString()

  return string ? `?${string}` : ""
}

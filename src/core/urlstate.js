// Keep the page, the order, the search, the filters and the scopes of a panel in the address of
// the page, so that a reload, or a link, shows the same records. The address can also name
// the one record that the panel shows in its dialog.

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
 * @property {Record<string, string[]|null>} [scopes]  The names of the scopes, by the key of
 *   their group. An empty list says that the user took the scopes of the group off.
 * @property {string|null} [show]  The key of the record in the show dialog.
 */

/**
 * @param {string} search  The query string of the page, as `location.search`.
 * @param {string} prefix  Goes before each name, so that two panels can share a page.
 * @returns {UrlState}  A part that the address does not have is null.
 */
export function readUrlState(search, prefix) {
  const params = new URLSearchParams(search)
  /** @param {string} name */
  const number = (name) => {
    const value = Number(params.get(prefix + name))

    return Number.isInteger(value) && value >= 1 ? value : null
  }

  /** @type {Record<string, string>} */
  const filters = {}
  for (const [name, value] of params) {
    if (name.startsWith(prefix + FILTER) && value !== "") {
      filters[name.slice(prefix.length + FILTER.length)] = value
    }
  }

  /** @type {Record<string, string[]>} */
  const scopes = {}
  for (const [name, value] of params) {
    const key = name.slice(prefix.length + SCOPE.length + 1)
    // A list under this name would take the place of what every object has.
    if ((name === prefix + SCOPE || name.startsWith(`${prefix}${SCOPE}.`)) && key !== "__proto__") {
      scopes[key] = value.split(",").filter(Boolean)
    }
  }

  return {
    page: number("page"),
    pageSize: number("size"),
    sort: params.get(`${prefix}sort`),
    search: params.get(`${prefix}search`),
    filters,
    scopes,
    show: params.get(`${prefix}show`) || null,
  }
}

/**
 * @param {string} search  The query string of the page now.
 * @param {string} prefix
 * @param {UrlState} state  A null part leaves the address. Only the groups of scopes that the
 *   state names change: another `scope.` parameter can be that of another panel.
 * @returns {string}  The new query string. The parameters of the page itself stay.
 */
export function writeUrlState(search, prefix, state) {
  const params = new URLSearchParams(search)
  const scopes = Object.entries(state.scopes ?? {}).map(
    /** @returns {[string, string|null]} */ ([key, names]) => [
      key ? `${SCOPE}.${key}` : SCOPE,
      names ? names.join(",") : null,
    ],
  )
  const own = ["page", "size", "sort", "search", "show", ...scopes.map(([name]) => name)].map(
    (name) => prefix + name,
  )
  for (const name of [...params.keys()]) {
    if (own.includes(name) || name.startsWith(prefix + FILTER)) {
      params.delete(name)
    }
  }

  /**
   * @param {string} name
   * @param {string|number|null} value  The address takes a number as its text.
   */
  const set = (name, value) =>
    value !== null && params.set(prefix + name, /** @type {string} */ (value))
  set("page", state.page)
  set("size", state.pageSize)
  set("sort", state.sort)
  set("search", state.search)
  for (const [name, value] of Object.entries(state.filters)) {
    set(FILTER + name, value)
  }
  scopes.forEach(([name, value]) => set(name, value))
  set("show", state.show ?? null)

  const string = params.toString()

  return string ? `?${string}` : ""
}

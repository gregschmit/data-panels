// Every word that a panel shows, in English. The `words` option changes any of them, for
// another language or another style. `{name}` marks a value. An entry can also be a function
// from the values to the text, for a language that needs more than one form.

const records = (count) => (count === 1 ? "1 record" : `${count} records`)

export const WORDS = {
  // The names of things.
  record: "Record",
  records: "Records",
  true: "True",
  false: "False",
  null: "Null",

  // Buttons.
  show: "Show",
  edit: "Edit",
  delete: "Delete",
  new: "New",
  refresh: "Refresh",
  export: "Export",
  filter: "Filters",
  filterOn: "Filters (on)",
  help: "Help",
  pause: "Pause",
  resume: "Resume",
  more: "More",
  actions: "Actions",
  close: "Close",
  cancel: "Cancel",
  save: "Save",
  create: "Create",
  update: "Update",
  clear: "Clear",
  dismiss: "Dismiss",
  undo: "Undo",
  remove: "Remove",
  tryAgain: "Try again",
  previous: "Previous",
  next: "Next",

  // Titles and names of controls.
  newRecord: "New {record}",
  showRecord: "Show {record}",
  editRecord: "Edit {record}",
  editField: "Edit {field}",
  addRecord: "Add {record}",
  removeRecord: "Remove {record}",
  selectRecord: "Select {record} {id}",
  selectRow: "Select row {number}",
  selectAll: "Select all records",
  selectedRecords: "Selected records",
  search: "Search",
  searchField: "Search {field}",
  addFilter: "Add filter",
  removeFilter: "Remove filter {field}",
  noFilter: "No such filter.",
  rangeFrom: "{field} from",
  rangeTo: "{field} to",
  filters: "Filters",
  columns: "Columns",
  moveUp: "Move {field} up",
  moveDown: "Move {field} down",
  resetColumns: "Reset",
  any: "Any",
  page: "Page",
  pageNumber: "Page {number}",
  goToPage: "Go to page",
  perPage: "per Page",
  recordsPerPage: "Records per page",

  // What the panel says of its state.
  loading: "Loading",
  loadingList: "Loading…",
  noRecords: "No records.",
  nothingLoaded: "Nothing loaded.",
  count: "{shown} Total",
  countOf: "{shown} of {count} Total",
  selected: "{count} selected",
  andMore: "+{count} more",
  toBeRemoved: "To be removed when you save.",
  reconnecting: "Reconnecting…",
  connectedAgain: "Connected again.",
  notPermitted: "Some of the selected records do not permit this.",

  // Questions and results.
  deleteQuestion: "Are you sure you want to delete this record?",
  deleteManyQuestion: ({ count }) => `Are you sure you want to delete ${records(count)}?`,
  deleted: ({ count }) => `Deleted ${records(count)}.`,
  deletedSome: ({ done, count, error }) => `Deleted ${done} of ${records(count)}. ${error}`,
  doneSome: ({ done, count, error }) => `Done for ${done} of ${records(count)}. ${error}`,
  recordsChanged: "The records changed, so nothing was done.",
  listChanged: "The list changed during the export. Records can be missing from the file.",
  listMoved: "The list changed while it loaded. Records can be missing. Refresh to load it again.",
  tooMany: "Too many records: only the first {count} are here.",

  // Problems.
  expectedRecord: "Expected one record",
  expectedOne: "Expected one record, but got a list",
  expectedList: "Expected a list of records",
  invalidPayload: "The response is not a list and not a record.",
  requestFailed: "Request failed ({error})",
  badResponse: "Bad response (invalid JSON)",
  mustBeWhole: "must be a whole number",
  mustBeNumber: "must be a number",
  mustBeDateTime: "must be a date and time",
  mustBeJSON: "must be valid JSON",
  tooLarge: "is too large",
}

/**
 * A table of words. An entry is a text, or a function from the values to the text.
 *
 * @typedef {Partial<Record<keyof typeof WORDS, string|((values: *) => string)>>} Words
 */

/**
 * The text of an entry, with its values in place.
 *
 * @param {Words|null|undefined} words  The table of a panel.
 * @param {keyof typeof WORDS} key
 * @param {Record<string, *>} [values]
 * @returns {string}
 */
export function phrase(words, key, values = {}) {
  const own = words?.[key]
  // An entry that is no text and no function is a mistake: the panel's own words are better.
  const entry = ["string", "function"].includes(typeof own) ? own : (WORDS[key] ?? key)
  if (typeof entry === "function") {
    return String(/** @type {Function} */ (entry)(values))
  }

  return String(entry).replace(/\{(\w+)\}/g, (mark, name) =>
    name in values ? String(values[name]) : mark,
  )
}

import { LitElement, guard, html, keyed, live, nothing, repeat, styleMap } from "../lit.js"
import { noAnswer, reasonOf, request } from "../core/http.js"
import { describeOpenAPI, isOpenAPI } from "../core/openapi.js"
import { describeDRF } from "../core/drf.js"
import {
  buildResource,
  collectionUrl,
  defaults,
  formFields,
  inheritedConfig,
  inflectionsOf,
  layerConfig,
  memberUrl,
  mergeConfig,
  nestedConfig,
  panelConfig,
  recordPermits,
  registered,
} from "../core/resource.js"
import {
  cleanFilter,
  cycleSort,
  filterFromUrl,
  filterToUrl,
  formatSort,
  listQuery,
  localList,
  nextCursor,
  pageWindow,
  parseList,
  parseSort,
  scopeNames,
  summaryQuery,
  scopeParts,
} from "../core/list.js"
import { toCsv } from "../core/csv.js"
import { associationIds, parseErrors, readForm, setInput, toInput } from "../core/form.js"
import { formatNumber, humanize, isBlank, summarize } from "../core/format.js"
import { readKey, summaryText, summaryValue } from "../core/summary.js"
import { encodeUploads } from "../core/upload.js"
import { watchLive } from "../core/live.js"
import { readUrlState, writeUrlState } from "../core/urlstate.js"
import { phrase, phraseCount } from "../core/words.js"
import { renderDetail } from "./detail.js"
import { icon } from "./icons.js"
import {
  context,
  find,
  findAll,
  focused,
  renderField,
  renderFields,
  renderFilter,
  renderInput,
  renderSearchPicker,
  renderValue,
} from "./render.js"
import { adoptStyles } from "./styles.js"
import { flashTip, HOLD_MS, placeMenu, watchLongPress } from "./touch.js"

/** @typedef {import("../core/resource.js").Resource} Resource */
/** @typedef {import("../core/resource.js").Merged} Merged */
/** @typedef {import("../core/resource.js").Config} Config */
/** @typedef {import("../core/resource.js").Field} Field */
/** @typedef {import("../core/resource.js").Association} Association */
/** @typedef {import("../core/resource.js").NestedWrite} NestedWrite */
/** @typedef {import("../core/resource.js").Action} Action */
/** @typedef {import("../core/resource.js").ScopeGroup} ScopeGroup */
/** @typedef {import("../core/resource.js").Content} Content */
/** @typedef {import("../core/openapi.js").ResourceSchema} ResourceSchema */
/** @typedef {import("../core/list.js").ListState} ListState */
/** @typedef {import("../core/list.js").PageInfo} PageInfo */
/** @typedef {import("../core/form.js").FileInput} FileInput */

/**
 * What a request gave (see `Result` in `http.js`). One that failed has its reason.
 *
 * @typedef {import("../core/http.js").Result &
 *   ({ok: true, error: null}|{ok: false, error: string})} Answer
 */

/**
 * An open block below the header, or below a row: help, the columns, one record, or a form.
 *
 * @typedef {object} View
 * @property {"help"|"columns"|"new"|"show"|"edit"|"nested"} kind
 * @property {string} [field]  With `nested`: the field whose nested panel shows.
 * @property {boolean} [busy]  A write is in progress.
 * @property {string|null} [message]  Why the last write failed.
 * @property {string[]} [baseErrors]  Errors that belong to no field.
 * @property {Record<string, string[]>} [errors]  Errors by field name.
 */

/**
 * The one field that has its input open out of a form (see `inlineEdit`).
 *
 * @typedef {object} Inline
 * @property {*} key  The key of the row, or `PANEL`.
 * @property {string} field  The name of the field.
 * @property {"cell"|"detail"} place  Where the value is: in the table, or in a detail view.
 * @property {boolean} [busy]  A write is in progress.
 * @property {Record<string, string[]>} [errors]  Errors by field name.
 */

/**
 * What a load of the list gave. `partial`: the list has more pages than the panel takes.
 * `changed`: the list changed between two requests, so records can be missing.
 *
 * `payload`: the response of the list, as the API gave it (that of the first page, for a list
 * of more than one request).
 *
 * The type tells a list of records, one record and a failure apart, which `ListResult` of
 * `list.js` does not.
 *
 * @typedef {({records: Record<string, *>[]}|{record: Record<string, *>, error?: undefined}|
 *   {error: string, record?: undefined}) & {page?: PageInfo|null, partial?: boolean,
 *   changed?: boolean, payload?: *}} Listed
 */

/**
 * Where the records of a subform are.
 *
 * @typedef {object} SubformPlace
 * @property {Resource} resource  The description of those records.
 * @property {string[]} path  The names of the fields from the record of the panel to them:
 *   `["emails"]`, or `["emails", "labels"]` for a subform in a record of a subform.
 */

/**
 * @typedef {object} Alert
 * @property {"info"|"success"|"warning"|"error"} type
 * @property {string} message
 * @property {boolean} [load]  True for a failed load. The next good load removes it.
 */

/**
 * One list of the records that the input of an association offers.
 *
 * @typedef {object} OptionList
 * @property {Record<string, *>[]} records
 * @property {boolean} loading
 * @property {number} failed  The time of a load that failed, else 0.
 */

/**
 * What the API said of the records of one URL (see `_optionsOf`).
 *
 * @typedef {object} Options
 * @property {Map<string, Record<string, *>>} known  Each record, by its primary key.
 * @property {Map<string, OptionList>} lists  The list that each search gave.
 * @property {boolean} long  The API has more records than it sent in one list.
 * @property {Map<string, number>} asked  For each record that the panel asked for by its key:
 *   the time after which a lookup that failed can go again.
 */

/**
 * One record of a subform.
 *
 * @typedef {object} SubformItem
 * @property {number} uid  The number of its form.
 * @property {Record<string, *>|null} record  Null: the user added it.
 * @property {boolean} removed
 */

/**
 * The state of one input of an association (see `_picker`).
 *
 * @typedef {object} Picker
 * @property {string} text  What the search box holds.
 * @property {string} search  The text of the last search.
 * @property {Map<string, string>} picks  The label of each record that the user chose, by the
 *   JSON of its key.
 * @property {OptionList|null} list  The list that the input showed last.
 * @property {string[]|null} chosen  For an input that searches: the keys that the user chose,
 *   as JSON. Null until the user changes the choice.
 * @property {string[]} base  The keys of the record, as JSON.
 * @property {boolean} open  The results show.
 * @property {SubformItem[]|null} items  For a subform: its records.
 * @property {number} count  The count of the numbers that the records of a subform got.
 * @property {ReturnType<typeof setTimeout>} [timer]  The wait for the user to stop typing.
 * @property {(chosen: string[]) => void} [onChange]  Hears each change of the choice.
 * @property {number[]} [sent]  For a subform: the numbers of the records of the last write,
 *   in the order of the write.
 * @property {number[]} [edited]  For a subform: the numbers of the records that the user made,
 *   changed or removed.
 */

/**
 * An event of an element of the panel. The type of the browser does not say what `target` is.
 *
 * @template {Element} T
 * @typedef {Event & {target: T}} EventOf
 */

// The key of the view that belongs to the panel, not to a row.
const PANEL = Symbol("panel")

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"]

// How long to wait for the user to stop typing before a search or a filter is applied.
const TYPING_MS = 300

// The most levels of subforms in a form: a subform, one in its records, and one in theirs.
const SUBFORM_DEPTH = 3

// With `clientSide`: how many pages to ask an API for, when it pages its list anyway.
const MAX_PAGES = 100
// The width in pixels from which a panel has room for the filters beside the records.
const WIDE = 900

// How many searches of one input of an association to keep the results of.
const MAX_SEARCHES = 10
// How long to wait after a message of the `live` connection before the records load.
const LIVE_WAIT_MS = 250
// More changed records than this in one burst: one load of the list is less work.
const LIVE_ONES = 5
// How long the header says that the connection is back.
const LIVE_BACK_MS = 4000
// How long to wait before the panel asks again a server that gave no answer.
const PROBE_MS = 5000
// How long the panel says what a click on the status button did.
const FLASH_MS = 2500
// The most requests for single associated records of one source, to show their names.
const MAX_LOOKUPS = 50
// The most associated records of one source to keep the names of.
const MAX_KNOWN = 1000
// How long to wait before a second request for a list of options that did not come.
const RETRY_MS = 5000

// In a URL, these are not names: they point at the directory, or above it.
const DOTS = [".", ".."]

const CONTROLS =
  "input:not([type=hidden], [hidden]), select, textarea:not([hidden]), .dp-editor-host"
// What does its own work at a click, inside a value that a click can also edit.
const INTERACTIVE =
  "a[href], button, input:not(:disabled), select, textarea, label, summary, audio, video, " +
  "data-panel, [contenteditable], [role=button], [role=link]"
// A pointer that moved this many pixels between its press and its release made a drag.
const DRAG = 5

let nextId = 1

/**
 * @param {*} value
 * @returns {value is Record<string, *>}
 */
function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

// An API can give a record that it wrote an empty set of errors: `{}`, `{ base: [] }` or `false`.
/**
 * @param {*} errors
 * @returns {boolean}
 */
function hasErrors(errors) {
  if (Array.isArray(errors)) {
    return errors.some(hasErrors)
  }
  if (isObject(errors)) {
    return Object.values(errors).some(hasErrors)
  }

  return !isBlank(errors) && errors !== false
}

// The token that a Rails or Django page expects with a write. Other origins never get it.
/**
 * @param {URL} url
 * @returns {Record<string, string>}
 */
function csrfHeaders(url) {
  // An address such as `data:` has no origin, and that is not the origin of the page.
  if (url.origin === "null" || url.origin !== location.origin) {
    return {}
  }

  /** @type {HTMLMetaElement|null} */
  const meta = document.querySelector('meta[name="csrf-token"]')
  if (meta?.content) {
    return { "X-CSRF-Token": meta.content }
  }

  const cookie = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)
  if (cookie) {
    return { "X-CSRFToken": decodeURIComponent(cookie[1]) }
  }

  return {}
}

// The current value of each input of a form, or of one record of a subform, by field name.
/** @param {Element} root */
function readInputs(root) {
  // The inputs of a record of a subform belong to that record, not to the form around it.
  const holder = root.matches("[data-dp-item]") ? root : null
  /** @param {Element} element */
  const own = (element) =>
    /** @type {HTMLElement} */ (element.parentElement).closest("[data-dp-item]") === holder

  /** @type {Record<string, string|boolean|FileInput>} */
  const inputs = {}
  // A select and a text box have a type, a name and a value, as an input has.
  for (const control of /** @type {NodeListOf<HTMLInputElement>} */ (
    root.querySelectorAll("[name]")
  )) {
    // An editor of another project can have inputs of its own, which are not of the form.
    if (!own(control) || control.closest(".dp-editor-host")) {
      continue
    }
    if (control.type === "file") {
      // The boxes beside the files that the record has (see `FileInput`).
      const boxes = findAll(control.closest("[data-dp-files]") ?? control, "[data-dp-remove]")
      inputs[control.name] = {
        files: [...(control.files ?? [])],
        removed: boxes
          .filter((box) => /** @type {HTMLInputElement} */ (box).checked)
          .map((box) => /** @type {string} */ (box.dataset.dpRemove)),
      }
      continue
    }
    inputs[control.name] = control.type === "checkbox" ? control.checked : control.value
  }
  // A group of checkboxes is the input of one field that takes several values.
  for (const group of /** @type {NodeListOf<HTMLElement>} */ (
    root.querySelectorAll("[data-dp-set]")
  )) {
    if (own(group)) {
      const boxes = /** @type {HTMLInputElement[]} */ ([
        ...group.querySelectorAll("input[type=checkbox]"),
      ])
      inputs[/** @type {string} */ (group.dataset.dpSet)] = setInput(
        boxes.filter((box) => box.checked).map((box) => box.value),
      )
    }
  }

  return inputs
}

// What a `GET` action answered, in a form fit for an alert.
/**
 * @param {*} data
 * @returns {string|null}
 */
function describe(data) {
  if (isBlank(data)) {
    return null
  }
  if (typeof data?.message === "string" && data.message) {
    return data.message
  }

  const text = typeof data === "string" ? data : JSON.stringify(data)
  return text.length > 300 ? `${text.slice(0, 300)}…` : text
}

// For each open menu: what stops its watch of the page's scroll.
const menuWatches = new WeakMap()

// The text of a label. A label can be a template of the page, with values and other templates
// in it. A render would move the nodes that the template holds and start its directives, so
// the text comes from the parts of the template.
/**
 * @param {*} label
 * @returns {string}
 */
function labelText(label) {
  // As a render does it: text for a number or a boolean, and the items of a list in a row.
  if (["string", "number", "bigint", "boolean"].includes(typeof label)) {
    return String(label)
  }
  if (!label || typeof label !== "object") {
    return ""
  }
  if (label instanceof Node) {
    return /** @type {string} */ (label.textContent)
  }
  if (Array.isArray(label)) {
    return label.map(labelText).join("")
  }
  if (!Array.isArray(label.strings) || !Array.isArray(label.values)) {
    return ""
  }

  // Each value gets a mark. A mark in a tag or in an attribute is no text, so it drops out.
  const box = document.createElement("template")
  box.innerHTML = label.strings
    .map((/** @type {string} */ part, /** @type {number} */ i) =>
      i < label.values.length ? `${part}\uE000${i}\uE001` : part,
    )
    .join("")

  return box.content.textContent.replace(/\uE000(\d+)\uE001/g, (mark, i) =>
    labelText(label.values[Number(i)]),
  )
}

// The text of the label of each field. A resource makes its fields once.
/** @type {WeakMap<object, string>} */
const labelTexts = new WeakMap()

/**
 * An item of a menu that is not open cannot take the focus. The button of its menu takes it.
 *
 * @param {HTMLElement|null} button
 */
function outside(button) {
  const trigger = button?.closest(".dp-menu-wrap")?.querySelector(":scope > button")

  return /** @type {HTMLElement|null} */ (trigger ?? button)
}

/** @param {ToggleEvent} event */
function onMenuToggle(event) {
  const menu = /** @type {HTMLElement} */ (event.currentTarget)
  const button = /** @type {HTMLElement} */ (menu.previousElementSibling)
  const open = event.newState === "open"

  button.setAttribute("aria-expanded", String(open))
  menuWatches.get(menu)?.abort()
  menuWatches.delete(menu)
  if (!open) {
    return
  }

  placeMenu(menu, button)
  ;/** @type {HTMLElement|null} */ (menu.querySelector("[role=menuitem]"))?.focus()

  // The menu does not follow its button when the page scrolls, so it closes.
  const watch = new AbortController()
  menuWatches.set(menu, watch)
  window.addEventListener(
    "scroll",
    (scroll) => {
      if (menu.contains(/** @type {Node} */ (scroll.target))) {
        return
      }

      watch.abort()
      if (menu.isConnected) {
        menu.hidePopover()
      }
    },
    { capture: true, signal: watch.signal },
  )
}

/** @param {KeyboardEvent & {currentTarget: HTMLElement}} event */
function onMenuKey(event) {
  // The focus leaves the menu, so the menu closes. The browser then moves on from the button.
  if (event.key === "Tab") {
    event.currentTarget.hidePopover?.()
    return
  }

  const items = /** @type {HTMLElement[]} */ ([
    ...event.currentTarget.querySelectorAll("[role=menuitem]"),
  ])
  // With the focus out of the page, no item has it.
  const index = items.indexOf(/** @type {HTMLElement} */ (focused(event.currentTarget)))
  /** @type {Record<string, number>} */
  const moves = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 }
  if (!(event.key in moves) || !items.length) {
    return
  }

  event.preventDefault()
  items[(moves[event.key] + items.length) % items.length].focus()
}

/**
 * A panel to list, show, create, update and delete the records of one REST resource.
 *
 *     <data-panel src="/api/users"></data-panel>
 *
 * The events bubble, so a listener on a panel also hears the panels nested in it. Look at
 * `event.target`.
 *
 * @fires dp-load  After each good load. Detail: `{ records, page }`.
 * @fires dp-change  After a write. Detail: `{ action, record }`. An extra action also gives
 *   `records`: every record that it ran on.
 * @fires dp-error  After a failed load. Detail: `{ error }`.
 * @fires dp-cancel  With `mode: "create"`: the user pressed Cancel.
 */
export class DataPanel extends LitElement {
  static properties = {
    /** The URL of the resource. */
    src: { type: String },
    /** The resource is one record, not a list. */
    singular: { type: Boolean },
    /** Options (see `DEFAULTS`). As an attribute, this is JSON. */
    config: { type: Object },

    _resource: { state: true },
    _records: { state: true },
    _page: { state: true },
    _sort: { state: true },
    _search: { state: true },
    _filters: { state: true },
    _filtersOpen: { state: true },
    _scopes: { state: true },
    _columns: { state: true },
    _narrow: { state: true },
    _compact: { state: true },
    _dragged: { state: true },
    _inline: { state: true },
    _addedFilters: { state: true },
    _filterAdd: { state: true },
    _selected: { state: true },
    _busy: { state: true },
    _exporting: { state: true },
    _alert: { state: true },
    _view: { state: true },
    _rowViews: { state: true },
    _summaryData: { state: true },
    _scopeCounts: { state: true },
    _scopeCountData: { state: true },
    _paused: { state: true },
    _down: { state: true },
    _said: { state: true },
    _liveState: { state: true },
    _liveBack: { state: true },
    _dialog: { state: true },
    _question: { state: true },
  }

  constructor() {
    super()
    /**
     * The URL of the resource.
     *
     * @type {string}
     */
    this.src = ""
    /**
     * The resource is one record, not a list.
     *
     * @type {boolean}
     */
    this.singular = false
    /**
     * Options (see `DEFAULTS`). As an attribute, this is JSON.
     *
     * @type {import("../core/resource.js").Config}
     */
    this.config = {}

    this._uid = `dp${nextId++}`
    /** @type {Merged|null} */
    this._config = null
    /** @type {ResourceSchema|null} */
    this._schema = null
    this._sampled = false
    /** @type {Resource|null} */
    this._resource = null
    /** @type {Record<string, *>[]|null} The records on screen. Null until the first good
     * load. */
    this._records = null
    /** @type {Record<string, *>[]|null} With `clientSide`: every record. */
    this._all = null
    /** @type {string|null} What the scopes asked of the API for the list of `_all` (see
     * `_allFresh`). */
    this._allScopes = null
    this._isSingular = false
    /** @type {import("../core/list.js").PageInfo|null} */
    this._page = null
    /** @type {*} The response of the list, as the API gave it. A summary row can read its
     * keys. */
    this._payload = null
    /** @type {Record<string, *>[]|null} With `clientSide`, for a summary row of the whole
     * list: the records of every page. */
    this._listRecords = null
    /** @type {Map<number, {data?: *, error?: string}>} What the `src` of each summary row
     * answered, by the place of the row. */
    this._summaryData = new Map()
    /** @type {string|null} The query of those answers, and the number of the last request
     * for them. */
    this._summaryQuery = null
    this._summaryId = 0
    /** A request for those answers is on its way. */
    this._summaryBusy = false
    /** @type {Map<string, number|null>} With `scopeCounts: true`: the count of the records of
     * a list, by the query that says which records are in it (see `_scopeKey`). */
    this._scopeCounts = new Map()
    /** @type {*} With an endpoint for the counts of the scopes: its answer, and the query of
     * it. */
    this._scopeCountData = null
    /** @type {string|null} */
    this._scopeCountQuery = null
    /** The number of the last request for the counts of the scopes. */
    this._scopeCountId = 0
    /** @type {string|null} Which records the list that shows has (see `_scopeKey`). It is not
     * the list that the user asked for while that one loads, or after its load failed. */
    this._shownKey = null
    /** @type {import("../core/list.js").SortKey[]} */
    this._sort = []
    this._search = ""
    /** @type {Record<string, string>} What each filter input holds, by field name. */
    this._filters = {}
    this._heldFilters = {}
    this._filtersOpen = false
    /** @type {Record<string, string[]>} The scopes that the user chose, by the key of their
     * group. A group with no entry has the scopes that it starts with. */
    this._scopes = {}
    /** @type {string[]} The filters that the user added, by field name. */
    this._addedFilters = []
    /** @type {string[]} The filters that the user adds often (see the `frequentFilters` option). */
    this._frequentFilters = []
    /** @type {{order: string[], hidden: string[], shown: string[]}} The columns as the user
     * arranged them: their order, those that the user hid, and those that the user shows at
     * every width (see the `hideBelow` option). */
    this._columns = { order: [], hidden: [], shown: [] }
    /** @type {string[]} The columns that the panel is too narrow for now (see the `hideBelow`
     * option). */
    this._narrow = []
    /** The panel is narrow: icons in place of words, and one menu for the actions of a row. */
    this._compact = false
    /** The box that adds a filter: its text, and if its list shows. */
    this._filterAdd = { text: "", open: false }
    /** @type {number|null} */
    this._wantPage = null
    /** @type {number|null} */
    this._wantPageSize = null
    /** @type {number|null} */
    this._seenPageSize = null
    /** For an API that pages by a cursor: the cursor of each page that the panel knows, by the
     * number of the page, and the list (its order, search and filters) that they belong to. */
    this._cursors = new Map()
    /** @type {string|null} */
    this._cursorList = null
    /** @type {Set<*>} The keys of the selected rows. */
    this._selected = new Set()

    this._busy = false
    this._exporting = false
    /** @type {Alert|null} */
    this._alert = null
    /** @type {View|null} */
    this._view = null
    /** @type {Map<*, View>} By row key. */
    this._rowViews = new Map()
    /** @type {*} The key of the record in the show dialog (see `showModal`). Undefined: the
     * dialog is not open. */
    this._opened = undefined
    /** @type {string|null} The record that the address of the page names, until the list is
     * there. */
    this._wantRecord = null
    /** @type {Map<*, {active: string|null, seen: Set<string>}>} The tabs of each detail view,
     * by row key: the one that shows, and those that the user opened. */
    this._tabs = new Map()
    this._paused = false
    /** The server gave no answer to the last request. Only a panel that loads its records by
     * itself follows this (see `_heard`). */
    this._down = false
    /** @type {ReturnType<typeof setTimeout>|null} */
    this._probeTimer = null
    /** The count of the requests to the API, and the number of the newest one that told the
     * state of the server. */
    this._sent = 0
    this._told = 0
    /** The server gave no answer when the panel asked for the schema. */
    this._schemaLost = false
    /** @type {Promise<void>|null} */
    this._schemaAgain = null
    /** What the last click on the status button did, for a moment. */
    this._said = ""
    /** @type {ReturnType<typeof setTimeout>|null} */
    this._saidTimer = null
    /** @type {{field: Field, inputId: string, config: import("../core/resource.js").Config}|null}
     * The form of a new associated record, over the page. */
    this._dialog = null
    /** @type {{message: string, label: string, danger: boolean, inside: boolean,
     *   resolve: (yes: boolean) => void}|null} What the panel asks the user now:
     * `{ message, label, danger, resolve }`. */
    this._question = null

    /** @type {Map<string, Options>} What the API said of the records that the inputs of
     * associations offer, by URL. */
    this._options = new Map()
    /** @type {Map<string, Picker>} The state of each such input, by the input's id. */
    this._pickers = new Map()
    /** A number for each row key. See `_idOf`. */
    this._rowIds = new Map()
    /** The description of the records of each subform, by field name. */
    this._subResources = new Map()
    /** With `fetchRecord`: what the API said of the record of each open row, by row key. */
    this._full = new Map()

    this._setupId = 0
    this._ready = false
    this._resume = false
    /** What the panel owes when it returns to the page: a load of the list, and the start of a
     * search that waited for the user to pause. */
    this._reload = { load: false, query: false }
    /** How many times the panel left the page. Work that the panel stops when it leaves keeps
     * the number of its start. */
    this._leaves = 0
    /** The count of the numbers that the rows got. See `_idOf`. */
    this._rowCount = 0
    this._requestId = 0
    this._formKey = 0
    /** @type {ReturnType<typeof setTimeout>|null} */
    this._timer = null
    /** @type {ReturnType<typeof setTimeout>|null} */
    this._typingTimer = null
    /** @type {ReturnType<typeof watchLive>|null} The connection of the `live` option, and
     * whether it is `open` or `lost`. */
    this._live = null
    /** @type {"open"|"lost"|null} */
    this._liveState = null
    /** @type {ReturnType<typeof setTimeout>|null} */
    this._liveTimer = null
    /** A change came while the panel could not load: paused, hidden, or in a load. */
    this._liveMissed = false
    /** The changes that wait: of the list as a whole, and of single records by their key. */
    this._liveWhole = false
    this._liveOnes = new Map()
    /** The loads of one record that are in progress, by the key of the record. */
    this._liveLoads = new Map()
    this._liveStarts = 0
    /** The connection came back a moment ago. */
    this._liveBack = false
    /** @type {ReturnType<typeof setTimeout>|null} */
    this._liveBackTimer = null
    /** A load of the list is in progress, and those that wait for its end. */
    this._loading = false
    /** @type {Array<(value?: unknown) => void>} */
    this._loadWaiters = []
    /** @type {{changed: boolean, partial: boolean}|null} With `clientSide`: what the load said
     * of the records that the panel keeps. */
    this._allState = null
    /** The number of the last question. */
    this._askId = 0
    this._onOnline = () => this._live?.retry()
    this._onNetwork = () => this._tryNow()
    this._onVisible = () => !document.hidden && this._liveMissed && this._liveChange()
    /** @type {string|null} The id of the input that gets the focus after the next render. */
    this._focusId = null
    /** @type {ResizeObserver|null} */
    this._observer = null
    /** @type {(() => void)|null} */
    this._stopLongPress = null
    /** @type {string|null} The field of the column that the user drags in the Columns view. */
    this._dragged = null
    /** @type {(() => void)|null} */
    this._stopDrag = null
    /** @type {Inline|null} */
    this._inline = null
    /** The user changed something in the input of `_inline`. */
    this._inlineDirty = false
    /** @type {{holder: EventTarget|null, x: number, y: number, time: number}|null} Where the
     * pointer went down on a value that a click can edit. */
    this._press = null
  }

  /**
   * The normalized description of the resource, or null before `src` is set.
   *
   * @returns {Resource|null}
   */
  get resource() {
    return this._resource
  }

  /**
   * The records on screen.
   *
   * @returns {Record<string, *>[]}
   */
  get records() {
    return this._records || []
  }

  /**
   * The records that the user selected (see the `selectable` option).
   *
   * @returns {Record<string, *>[]}
   */
  get selected() {
    return this.records.filter((record, i) => this._selected.has(this._keyOf(record, i)))
  }

  // Render into the page, so that the page's styles apply. See `styles.js`.
  createRenderRoot() {
    return this
  }

  connectedCallback() {
    super.connectedCallback()
    adoptStyles(/** @type {Document|ShadowRoot} */ (this.getRootNode()))
    this._stopLongPress = watchLongPress(this)
    this._watchWidth()

    // A dialog that left the page with the panel is open, but no longer above the page.
    for (const dialog of this.querySelectorAll(":scope > dialog.dp-dialog[open]")) {
      dialog.removeAttribute("open")
      this.requestUpdate()
    }

    // A change of the source that waits for the next update of the element starts a setup by
    // itself. So the panel looks at what it owes after that update.
    const setupId = this._setupId
    const leaves = this._leaves
    const back = () => {
      // The panel can leave and return again before this runs: the last return does the work.
      if (this._gone(setupId, leaves)) {
        return
      }
      if (this._resume) {
        this._setup()
        return
      }

      this._startTimer()
      this._startLive()
      this._probe()
      // The panel left the page with a load on its way, or with a search that waited for a
      // pause. A new search starts at the first page.
      const { load, query } = this._reload
      this._reload = { load: false, query: false }
      if (query && !load) {
        this._listChanged()
      } else if (load) {
        if (query && this._wantPage) {
          this._wantPage = 1
        }
        this.refresh()
      } else {
        // An answer for a summary row, or for the count of a scope, that was on its way is lost.
        this._loadSummary(false)
        this._loadScopeCounts(false)
      }
    }
    this.updateComplete.then(back, back)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    // A panel that is not in the page loads nothing. It loads again when it returns, if a load
    // was on its way, or a search waited for the user to pause.
    this._leaves++
    if (this._ready) {
      this._reload = {
        load: this._reload.load || this._loading,
        query: this._reload.query || this._typingTimer !== null,
      }
      this._requestId++
      if (this._loading) {
        this._busy = false
      }
    }
    // The answer for a summary row must not come to a panel that is out of the page. The
    // panel asks again when it returns.
    if (this._summaryBusy) {
      this._summaryBusy = false
      this._summaryId++
      this._summaryQuery = null
    }
    this._scopeCountId++
    this._scopeCountQuery = null
    this._endLoad()
    // An export stops with the leave (see `_export`).
    this._exporting = false
    this._stopTimer()
    this._stopProbe()
    this._stopLive()
    this._stopTyping()
    this._observer?.disconnect()
    this._observer = null
    this._stopLongPress?.()
    this._stopDrag?.()
    // The watch of an open menu holds the menu from the window.
    for (const menu of this.querySelectorAll("[popover]")) {
      menuWatches.get(menu)?.abort()
      menuWatches.delete(menu)
    }
    // No answer can come now, and a later one must not count.
    this._answer(false)
    this._askId++

    // A setup that is not complete stops here, and starts again when the panel returns.
    if (!this._ready && this._config?.src) {
      this._setupId++
      this._resume = true
    }
  }

  /** @param {import("../lit.js").PropertyValues} changed */
  willUpdate(changed) {
    // An attribute that the page removed leaves null.
    this.src ??= ""
    this.config ??= {}
    if (changed.has("src") || changed.has("config") || changed.has("singular")) {
      this._setup()
    }

    // A record can refuse its update from one load to the next. Its input then has no place,
    // and what the user typed there must not keep the other values closed.
    const inline = this._inline
    if (inline && !inline.busy && this._resource && !this._inlinePermits(inline)) {
      const inside = this.contains(focused(this))
      this._dropInlinePickers(inline.key)
      this._inline = null
      this._inlineDirty = false
      this._keepFocus(inside)
    }
  }

  // A dialog can open, and an input can take the focus, only when it is in the page.
  updated() {
    /** @type {NodeListOf<HTMLDialogElement>} */
    const dialogs = this.querySelectorAll(":scope > dialog.dp-dialog")
    for (const dialog of dialogs) {
      if (!dialog.open && this.isConnected) {
        dialog.showModal?.()
        find(dialog, ":scope > .dp-confirm-actions [autofocus]")?.focus()
      }
    }

    if (this._focusId) {
      const id = this._focusId
      this._focusId = null
      const found = findAll(this, "form.dp-inline [id]").find((item) => item.id === id)
      // An editor of another project takes the focus through the element that holds it. That
      // element is there before the editor is.
      const hosts = found ? [] : findAll(this, "form.dp-inline .dp-editor-host")
      const host =
        found?.closest(".dp-editor-host") ?? hosts.find((item) => item.dataset.for === id) ?? null
      // A group of checkboxes has the id, and its first box takes the focus. An editor that
      // shows its preview hides its text box: the button of the preview takes the focus.
      const control = found?.matches(CONTROLS)
        ? found
        : (find(found, CONTROLS) ?? find(found?.closest(".dp-editor"), ".dp-editor-toggle"))
      const target = /** @type {HTMLElement|null} */ (host ?? control)
      target?.focus()
    }
  }

  // Read the configuration, ask the API to describe itself, then load the records.
  async _setup() {
    const setupId = ++this._setupId
    this._resume = false
    this._reload = { load: false, query: false }
    this._stopTimer()
    this._stopProbe()
    this._stopLive()
    this._stopTyping()
    this._ready = false
    this._endLoad()

    const config = panelConfig(
      [defaults],
      layerConfig(this.config, {
        src: this.src || undefined,
        singular: this.singular || undefined,
      }),
    )
    this._config = config
    this._schema = null
    this._sampled = false
    this._records = null
    this._all = null
    this._page = null
    this._payload = null
    this._listRecords = null
    this._summaryData = new Map()
    this._summaryQuery = null
    this._scopeCounts = new Map()
    this._scopeCountData = null
    this._scopeCountQuery = null
    this._shownKey = null
    this._alert = null
    this._view = null
    this._rowViews = new Map()
    this._opened = undefined
    this._wantRecord = null
    this._tabs = new Map()
    this._selected = new Set()
    this._search = ""
    this._filters = {}
    this._heldFilters = {}
    this._filtersOpen = false
    /** @type {Record<string, string[]>} The scopes that the user chose, by the key of their
     * group. A group with no entry has the scopes that it starts with. */
    this._scopes = {}
    /** The filters that the user added, by field name. */
    this._addedFilters = []
    /** The filters that the user adds often (see the `frequentFilters` option). */
    this._frequentFilters = []
    /** The columns as the user arranged them: their order, those that the user hid, and those
     * that the user shows at every width (see the `hideBelow` option). */
    this._columns = { order: [], hidden: [], shown: [] }
    /** The box that adds a filter: its text, and if its list shows. */
    this._filterAdd = { text: "", open: false }
    this._paused = false
    this._down = false
    this._schemaLost = false
    this._said = ""
    this._dialog = null
    this._inline = null
    this._inlineDirty = false
    this._answer(false)
    this._options = new Map()
    this._pickers = new Map()
    this._rowIds = new Map()
    this._subResources = new Map()
    this._full = new Map()
    this._watchWidth()

    if (!config.src) {
      this._resource = null
      return
    }
    if (!this.isConnected) {
      this._resume = true
      return
    }

    this._sort = parseSort(config.initialSort)
    this._wantPage = config.pagination.initialPage
    this._wantPageSize = config.pagination.pageSize[0] ?? null
    this._seenPageSize = null
    this._cursors = new Map()
    this._cursorList = null
    this._resource = buildResource(config)
    this._busy = true
    this._exporting = false
    // The connection starts first, so that no change comes between the load and the connection.
    this._startLive()

    const schema = await this._loadSchema(config, this._resource)
    if (setupId !== this._setupId) {
      return
    }

    this._schema = schema
    this._resource = buildResource(config, schema)
    this._readUrl()
    this._openPinned()

    // A form for a new record needs no records.
    if (config.mode === "create") {
      this._busy = false
      this._records = []
      this._view = { kind: "new" }
      this._ready = true

      // A dialog opens before this form is there, so the dialog itself has the focus.
      await this.updateComplete
      if (this.closest("dialog")?.open && !this.contains(focused(this))) {
        find(this, `form :is(${CONTROLS}):not([disabled])`)?.focus()
      }
      return
    }

    await this.refresh()
    if (setupId !== this._setupId) {
      return
    }
    this._ready = true
    this._startTimer()
  }

  /**
   * A schema is optional: with none, the fields come from the configuration or the first
   * record.
   *
   * @param {Merged} config
   * @param {Resource} resource
   */
  async _loadSchema(config, resource) {
    // The answer of an API can be anything.
    /** @type {*} */
    let doc = config.schema
    if (doc === false) {
      return null
    }

    if (typeof doc === "string" || !doc) {
      const result =
        typeof doc === "string"
          ? await this._request(doc)
          : await this._request(collectionUrl(resource), { method: "OPTIONS" })
      // With no answer, the panel asks again before a later load of the records.
      this._schemaLost = noAnswer(result)
      doc = result.data
    }

    // Django REST Framework answers `OPTIONS` in a format of its own.
    if (!isOpenAPI(doc)) {
      return describeDRF(doc)
    }

    // A word can have a null. The type of `describeOpenAPI` does not say so.
    return describeOpenAPI(
      doc,
      config.src,
      /** @type {Record<string, string>} */ (inflectionsOf(config)),
    )
  }

  // The first try got no answer. The schema gives the fields, so it comes before the records.
  async _retrySchema() {
    const setupId = this._setupId
    const config = /** @type {Merged} */ (this._config)
    const schema = await this._loadSchema(config, /** @type {Resource} */ (this._resource))
    if (setupId !== this._setupId || this._schemaLost) {
      return
    }

    this._schema = schema
    this._resource = buildResource(config, schema)
    this._readUrl()
    this._openPinned()
  }

  /**
   * @param {string} url
   * @param {import("../core/http.js").RequestOptions} [options]
   * @returns {Promise<Answer>}
   */
  _request(url, options = {}) {
    const config = /** @type {Merged} */ (this._config)
    const method = (options.method || "GET").toUpperCase()
    // An option of the page failed: no request goes, and each caller shows the reason.
    /**
     * @param {unknown} error
     * @returns {Promise<Answer>}
     */
    const failed = (error) =>
      Promise.resolve({ ok: false, status: 0, data: null, error: reasonOf(error) })

    let target
    let own
    try {
      target = new URL(url, location.href)
      own = target.origin === new URL(config.src, location.href).origin
    } catch (error) {
      // An address that is no URL.
      return failed(error)
    }

    // The headers can hold a secret, so only the API of this panel gets them.
    /** @type {Record<string, string>|null} */
    let extra = null
    if (own) {
      try {
        extra =
          typeof config.headers === "function"
            ? config.headers({ url: target.href, method })
            : config.headers
      } catch (error) {
        return failed(error)
      }
    }
    const csrf = config.csrf && !SAFE_METHODS.includes(method) ? csrfHeaders(target) : {}

    const answer = /** @type {Promise<Answer>} */ (
      request(url, {
        ...options,
        method,
        headers: { ...csrf, ...extra },
        fetch: config.fetch || undefined,
        words: config.words,
      })
    )
    if (!own) {
      return answer
    }

    const setupId = this._setupId
    const sent = ++this._sent
    return answer.then((result) => {
      // An answer for another configuration tells nothing of this one.
      if (setupId === this._setupId) {
        this._heard(result, sent)
      }
      return result
    })
  }

  // The records load by themselves: at an interval, or when the server tells of a change.
  _automatic() {
    const resource = this._resource

    return Boolean(
      resource && resource.mode !== "create" && (resource.autoRefreshSeconds || resource.live),
    )
  }

  /**
   * An answer of the API tells that the server is there, and a request with no answer tells
   * that it is not. Only a panel that loads its records by itself follows this, because only
   * that panel learns by itself that the server is back.
   *
   * @param {Answer} result
   * @param {number} sent  The number of the request.
   */
  _heard(result, sent) {
    // A request that the panel stopped tells nothing. Nor does one that is older than the
    // request that told the state: its answer can come late, and the server changed after it.
    if (!this._automatic() || (result.status === 0 && !result.lost) || sent < this._told) {
      return
    }

    this._told = sent
    const down = noAnswer(result)
    if (down === this._down) {
      return
    }

    this._down = down
    this._emit("dp-connection", { up: !down })
    if (down) {
      this._stopped()
      this._probe()
      return
    }
    this._stopProbe()
    this._sayBack()
    // The connection for updates waits longer and longer for a server that is down.
    this._live?.retry()
  }

  // The buttons that need the server stop now. An open menu has only such buttons, so it
  // closes. The button that had the focus can be one of them: the focus stays in the panel.
  async _stopped() {
    const inside = this.contains(focused(this))
    for (const menu of findAll(this, ".dp-menu")) {
      // Not the menus of a panel in this one. A menu that is not open stays as it is.
      if (menu.closest("data-panel") === this) {
        menu.hidePopover?.()
      }
    }

    await this.updateComplete
    const now = focused(this)
    if (!inside || (this.contains(now) && !now?.matches(":disabled"))) {
      return
    }

    // The rest of the panel is out of reach behind an open dialog.
    const dialog = findAll(this, ":scope > dialog[open]").at(-1)
    const status = findAll(this, "button.dp-status").find(
      (button) => button.closest("data-panel") === this,
    )
    ;(dialog ? find(dialog, "button:not(:disabled)") : status)?.focus()
  }

  // The server gave no answer: ask again after a moment, until it answers. A pause stops each
  // request that the panel makes by itself, so it stops this too.
  _probe() {
    this._stopProbe()
    if (!this._down || this._paused || !this.isConnected) {
      return
    }

    window.addEventListener("online", this._onNetwork)
    const setupId = this._setupId
    // Not slower than the refresh that the page asked for.
    const seconds = /** @type {Resource} */ (this._resource).autoRefreshSeconds
    this._probeTimer = setTimeout(
      async () => {
        this._probeTimer = null
        if (!document.hidden) {
          await this.refresh({ quiet: true })
        }
        if (setupId === this._setupId) {
          this._probe()
        }
      },
      Math.min(PROBE_MS, (seconds || Infinity) * 1000),
    )
  }

  _stopProbe() {
    clearTimeout(this._probeTimer ?? undefined)
    this._probeTimer = null
    window.removeEventListener("online", this._onNetwork)
  }

  // Ask the server now, and do not wait for the next try.
  async _tryNow() {
    this._live?.retry()
    if (!this._down) {
      return
    }

    this._stopProbe()
    await this.refresh({ quiet: true })
    this._probe()
  }

  // Say for a moment that the server is there again.
  _sayBack() {
    this._liveBack = true
    clearTimeout(this._liveBackTimer ?? undefined)
    this._liveBackTimer = setTimeout(() => (this._liveBack = false), LIVE_BACK_MS)
  }

  /** @returns {"down"|"lost"|"up"}  What the panel knows of its server. */
  _serverState() {
    if (this._down) {
      return "down"
    }

    return this._liveState === "lost" ? "lost" : "up"
  }

  /**
   * The button that had the focus went away with the panel that had no records. The focus
   * goes to the same button of the new panel: in its header, or at the head of its table.
   *
   * @param {string} action
   */
  async _followRefresh(action) {
    await this.updateComplete
    if (this.contains(focused(this))) {
      return
    }

    const place = find(
      this,
      this._isSingular ? ":scope > .dp-header" : ":scope > .dp-body > .dp-table-wrapper thead",
    )
    ;(find(place, `[data-action=${action}]`) ?? find(place, "[data-action=status]"))?.focus()
  }

  // The load of the list ended. A new one can start at once, so those that wait look again.
  _endLoad() {
    this._loading = false
    for (const done of this._loadWaiters.splice(0)) {
      done()
    }
  }

  /**
   * @param {string} name
   * @param {Record<string, *>} detail
   */
  _emit(name, detail) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }))
  }

  /**
   * A text of the panel, in its words (see the `words` option).
   *
   * @param {import("../core/words.js").Text} text  The English text.
   * @param {Record<string, *>} [values]
   */
  _t(text, values) {
    return phrase(this._config?.words, text, values)
  }

  /**
   * A text with a count: English has a form for one and a form for many.
   *
   * @param {string} one
   * @param {import("../core/words.js").Text} many
   * @param {Record<string, *> & {count: number}} values
   */
  _n(one, many, values) {
    return phraseCount(this._config?.words, one, many, values)
  }

  _spinner() {
    return html`<svg
      class="dp-spinner"
      viewBox="25 25 50 50"
      role="img"
      aria-label=${this._t("Loading")}
    >
      <circle cx="50" cy="50" r="20" fill="none" />
    </svg>`
  }

  /**
   * A record with no primary key has only its place in the list to tell it from the others.
   *
   * @param {Record<string, *>} record
   * @param {number} i
   */
  _keyOf(record, i) {
    const pk = record[/** @type {Resource} */ (this._resource).pkField]

    return isBlank(pk) ? `row-${i}` : pk
  }

  _listState() {
    return {
      sort: this._sort,
      search: this._search,
      filters: this._filters,
      scopes: this._scopes,
      page: this._wantPage,
      pageSize: this._wantPageSize,
      seenPageSize: this._seenPageSize,
    }
  }

  /**
   * Load the records again.
   *
   * @param {{quiet?: boolean}} [options]  `quiet` leaves out the spinner.
   * @returns {Promise<void>}
   */
  async refresh({ quiet = false } = {}, retry = true) {
    if (!this._resource || this._resource.mode === "create") {
      return
    }
    // A save can end while the panel is out of the page. The list loads when the panel returns.
    if (!this.isConnected) {
      this._reload.load = true
      return
    }

    const setupId = this._setupId
    const requestId = ++this._requestId
    // A newer request, or a new configuration, makes this response stale.
    const stale = () => requestId !== this._requestId || setupId !== this._setupId
    if (!quiet) {
      this._busy = true
    }
    // This load has every change that the server told of until now.
    clearTimeout(this._liveTimer ?? undefined)
    this._liveTimer = null
    this._liveMissed = false
    this._liveWhole = false
    this._liveOnes = new Map()
    this._loading = true

    // The load of the setup comes right after its own try.
    if (this._schemaLost && this._ready) {
      this._schemaAgain ??= this._retrySchema().finally(() => (this._schemaAgain = null))
      await this._schemaAgain
      if (stale()) {
        return
      }
    }

    const resource = /** @type {Resource} */ (this._resource)
    const state = this._listState()
    /** @type {Listed} */
    let list
    try {
      list = await this._loadList(resource, state, stale)
    } catch (error) {
      // The load must end, whatever went wrong: the spinner and the export wait for it.
      list = { error: reasonOf(error) }
    }
    if (stale()) {
      return
    }
    this._busy = false
    this._endLoad()

    if (resource.singular === true && "records" in list) {
      list = { error: this._t("Expected one record, but got a list") }
    } else if (resource.singular === false && "record" in list) {
      list = { error: this._t("Expected a list of records") }
    }

    if ("error" in list) {
      // The state of the server shows in its own place, and each try would say the same.
      if (!this._down) {
        this._alert = { type: "error", message: /** @type {string} */ (list.error), load: true }
        this._emit("dp-error", { error: list.error })
      }
      return
    }
    if (this._alert?.load) {
      this._alert = null
    }
    // The server answers, so another reason keeps the schema away. The panel goes on with none.
    this._schemaLost = false
    // The first records make the panel new, with its buttons for the refresh.
    const now = this._records === null ? focused(this) : null
    const held = find(this, ":scope > .dp-header")?.contains(now) ? now?.dataset.action : null
    // A load of one record that is still on its way has nothing to add to this list, and must
    // not hold back a later change. After a load that failed, it still counts.
    this._liveLoads = new Map()
    this._payload = list.payload ?? null

    if ("record" in list) {
      this._isSingular = true
      this._all = null
      this._show([list.record], null)
    } else if (resource.clientSide) {
      this._isSingular = false
      this._all = list.records
      this._allScopes = this._scopeQuery(resource, state)
      this._allState = { changed: Boolean(list.changed), partial: Boolean(list.partial) }
      if (list.partial) {
        const message = this._t("Too many records: only the first {count} are here.", {
          count: list.records.length,
        })
        this._alert = { type: "warning", message, load: true }
      } else if (list.changed) {
        this._alert = {
          type: "warning",
          message: this._t(
            "The list changed while it loaded. Records can be missing. Refresh to load it again.",
          ),
          load: true,
        }
      }
      // The sort order can name a field that only the records make known.
      this._sample(list.records)
      // So can the filter of a scope: the API got it, and now the browser has it. The list of
      // the API must then be the one without it.
      if (!this._allFresh()) {
        return this.refresh({ quiet }, retry)
      }
      this._showLocal()
    } else {
      // The last record of the last page is gone: step back, once. An empty page that gives a
      // cursor is not the last: it shows, so that the user can go on.
      const goesOn = resource.pagination.params.cursor && list.page?.hasNext
      if (!list.records.length && list.page && list.page.page > 1 && !goesOn && retry) {
        this._wantPage = list.page.totalPages || list.page.page - 1
        return this.refresh({ quiet }, false)
      }

      // A filter of the address waited for the first record: ask again, with the filter.
      if (this._sample(list.records)) {
        return this.refresh({ quiet }, retry)
      }

      this._isSingular = false
      if (list.page?.hasNext && list.page.pageSize) {
        this._seenPageSize = list.page.pageSize
      }
      this._show(list.records, /** @type {PageInfo|null} */ (list.page))
      this._shownKey = this._scopeKey(/** @type {Resource} */ (this._resource), state)
    }

    if (held === "refresh" || held === "status") {
      this._followRefresh(held)
    }
    this._reloadFull()
    this._openWanted()
    this._saveUrl()
    this._loadSummary()
    this._loadScopeCounts()
    this._emit("dp-load", { records: this._records, page: this._page })
  }

  /**
   * Ask the endpoints of the summary rows for their values. Each gets the search, the filters
   * and the scopes of the list, so that its values are of the same records. The list does not
   * wait for them.
   *
   * @param {boolean} [again]  The records can be others now: ask also for the same query.
   */
  async _loadSummary(again = true) {
    const resource = this._resource
    const rows = [...(resource?.summary ?? []).entries()].filter(([, row]) => row.src)
    // A list with no records shows no summary.
    if (!rows.length || this._isSingular || !this._records?.length) {
      return
    }

    const query = summaryQuery(/** @type {Resource} */ (resource), this._listState())
    const text = JSON.stringify(query)
    if (!again && text === this._summaryQuery) {
      return
    }
    // The answers of another query are of other records: the rows wait for their own.
    if (text !== this._summaryQuery) {
      this._summaryData = new Map()
    }
    this._summaryQuery = text

    const id = ++this._summaryId
    const setupId = this._setupId
    this._summaryBusy = true
    await Promise.all(
      rows.map(async ([place, row]) => {
        const result = await this._request(/** @type {string} */ (row.src), { query })
        // A newer request, a new configuration, or a leave of the page makes this answer stale.
        if (id !== this._summaryId || setupId !== this._setupId) {
          return
        }

        const answer = result.ok ? { data: result.data } : { error: result.error }
        this._summaryData = new Map(this._summaryData).set(place, answer)
        if (!result.ok) {
          this._emit("dp-error", { error: result.error })
        }
      }),
    )
    if (id === this._summaryId) {
      this._summaryBusy = false
    }
  }

  // The response of the list has values that the load of one record does not give: those of
  // a summary row that reads it. A function of a row can read it too.
  _readsList() {
    /** @param {import("../core/summary.js").SummaryCell} cell */
    const reads = (cell) =>
      cell.key !== null || cell.content || cell.render || typeof cell.calc === "function"
    const counts = /** @type {Resource} */ (this._resource).scopeCounts

    return (
      Boolean(counts && !counts.each && !counts.src) ||
      /** @type {Resource} */ (this._resource).summary.some(
        (row) => !row.src && Object.values(row.cells).some(reads),
      )
    )
  }

  /**
   * The scopes of the list as they are when one scope is on.
   *
   * @param {ScopeGroup} group
   * @param {string|null} name  Null: the choice that takes the scopes of the group off.
   */
  _scopesWith(group, name) {
    const on = scopeNames(group, this._scopes[group.key])
    /** @type {string[]} */
    let names = []
    if (name !== null) {
      names = group.multiple ? [...new Set([...on, name])] : [name]
    }

    return { ...this._scopes, [group.key]: names }
  }

  /**
   * What says which records a list has: its search, its filters and its scopes. A count is of
   * one such list.
   *
   * @param {Resource} resource
   * @param {ListState} state
   */
  _scopeKey(resource, state) {
    // A list in the browser filters by the field, and two fields can have one parameter.
    const local = resource.clientSide ? [state.search, state.filters, state.scopes] : []

    return JSON.stringify([summaryQuery(resource, state), ...local])
  }

  /**
   * Learn the count of the records of each scope (see the `scopeCounts` option). The list
   * does not wait for the counts.
   *
   * @param {boolean} [again]  The records can be others now: ask also for a list that has a
   *   count.
   */
  async _loadScopeCounts(again = true) {
    const resource = this._resource
    const counts = resource?.scopeCounts
    if (!counts || (!counts.each && !counts.src) || this._isSingular || this._records === null) {
      return
    }

    // An API that gives no count of the list gives none of the list of a scope.
    if (counts.each && !resource.clientSide && this._page && this._page.count === null) {
      return
    }

    const state = this._listState()
    const setupId = this._setupId
    if (counts.src) {
      const query = summaryQuery(resource, state)
      const text = this._scopeKey(resource, state)
      if (!again && text === this._scopeCountQuery) {
        return
      }
      // The counts of another query are of other records.
      if (text !== this._scopeCountQuery) {
        this._scopeCountData = null
      }
      this._scopeCountQuery = text

      const id = ++this._scopeCountId
      const result = await this._request(counts.src, { query })
      if (id === this._scopeCountId && setupId === this._setupId) {
        this._scopeCountData = result.ok ? result.data : null
      }
      return
    }

    // The scopes that are off: each has the count of the list that a press on it shows. A
    // scope that is on has the count of the list that shows now.
    const lists = resource.scopes.flatMap((group) => {
      const on = scopeNames(group, this._scopes[group.key])
      const all = group.all !== null && on.length ? [null] : []
      const off = group.scopes.map((scope) => scope.name).filter((name) => !on.includes(name))

      return [...all, ...off].map((name) => {
        const scopes = this._scopesWith(group, name)
        return { scopes, key: this._scopeKey(resource, { ...state, scopes }) }
      })
    })
    const known = this._scopeCounts
    const wanted = lists.filter((list) => again || !known.has(list.key))
    const id = ++this._scopeCountId
    const found = await Promise.all(
      wanted.map((list) => this._countOf(resource, state, list.scopes)),
    )
    if (id !== this._scopeCountId || setupId !== this._setupId) {
      return
    }

    // Only the counts of the lists that a press can show now stay.
    const next = new Map()
    for (const list of lists.filter((item) => known.has(item.key))) {
      next.set(list.key, known.get(list.key))
    }
    wanted.forEach((list, i) => next.set(list.key, found[i]))
    this._scopeCounts = next
  }

  /**
   * The count of the records of the list that has the given scopes on.
   *
   * @param {Resource} resource
   * @param {ListState} state
   * @param {Record<string, string[]>} scopes
   * @returns {Promise<number|null>}  Null: the API does not tell.
   */
  async _countOf(resource, state, scopes) {
    const list = { ...state, scopes, page: 1 }
    if (resource.clientSide) {
      // The panel counts the records that it has. A scope that the API must read is of
      // another list, which the panel does not have.
      return this._scopeQuery(resource, list) === this._allScopes
        ? localList(/** @type {Record<string, *>[]} */ (this._all), resource, {
            ...list,
            pageSize: null,
          }).records.length
        : null
    }

    let query
    try {
      // The smallest page: only its count is of use.
      query = listQuery(resource, { ...list, pageSize: 1, seenPageSize: null })
    } catch {
      // The `sortParam` option can be a function of the page.
      return null
    }
    const result = await this._request(collectionUrl(resource), { query })
    const asked = { sort: [], page: 1, pageSize: 1 }
    const page = result.ok ? /** @type {Listed} */ (parseList(result.data, resource, asked)) : null
    if (!page || !("records" in page)) {
      return null
    }

    // An API that does not page gives all the records.
    return page.page ? page.page.count : page.records.length
  }

  /**
   * The count that shows after the label of a scope.
   *
   * @param {Resource} resource
   * @param {ScopeGroup} group
   * @param {string|null} name  Null: the choice that takes the scopes of the group off.
   * @param {boolean} pressed
   * @returns {number|null}
   */
  _scopeCount(resource, group, name, pressed) {
    const counts = resource.scopeCounts
    if (!counts) {
      return null
    }

    const state = this._listState()
    if (counts.each) {
      const scopes = pressed ? state.scopes : this._scopesWith(group, name)
      const key = this._scopeKey(resource, { ...state, scopes })
      // The list that shows can be the one of another scope: the list of a scope that the
      // user pressed is still on its way, or did not come.
      if (key === this._shownKey) {
        return this._page
          ? this._page.count
          : /** @type {Record<string, *>[]} */ (this._records).length
      }

      return this._scopeCounts.get(key) ?? null
    }

    // The counts by the name of the scope, from an endpoint or from the response of the list.
    // They stay while a new list loads, but not after a load that failed: they are of other
    // records then.
    const key = counts.src ? this._scopeCountQuery : this._shownKey
    if (key !== this._scopeKey(resource, state) && !this._loading) {
      return null
    }
    const data = counts.src ? this._scopeCountData : this._payload
    const table = counts.key ? readKey(data, counts.key) : data
    const value = readKey(table, name ?? "all")
    const count = isBlank(value) || typeof value === "boolean" ? NaN : Number(value)

    return Number.isFinite(count) ? count : null
  }

  // The prefix of this panel's parameters in the address of the page. Null: not in the address.
  _urlPrefix() {
    const given = /** @type {Merged} */ (this._config).urlState
    if (!given || /** @type {Merged} */ (this._config).mode === "create") {
      return null
    }

    const name = given === true ? this.id : String(given)
    return name ? `${name}.` : ""
  }

  // Start with the list that the address of the page describes (see the `urlState` option).
  _readUrl() {
    const prefix = this._urlPrefix()
    // The address describes the first source of the panel, not one that it gets later.
    const first =
      this._urlSrc === undefined || this._urlSrc === /** @type {Merged} */ (this._config).src
    this._urlSrc = /** @type {Merged} */ (this._config).src
    if (prefix === null || !first) {
      return
    }

    const resource = /** @type {Resource} */ (this._resource)
    const state = /** @type {Required<import("../core/urlstate.js").UrlState>} */ (
      readUrlState(location.search, prefix)
    )
    this._wantRecord = state.show
    // With no schema, the first record can make a field known (see `_sample`).
    const waits = !this._described()
    if (state.sort !== null) {
      this._sort = parseSort(state.sort).filter((key) => {
        const field = resource.fields[key.field]

        return field ? field.sortable : waits && resource.sortable
      })
    }
    if (state.page) {
      this._wantPage = state.page
    }
    // Only a size that the panel offers: the address must not ask for a page with no end.
    // A null is no size of the list.
    if (resource.pagination.pageSize.includes(/** @type {number} */ (state.pageSize))) {
      this._wantPageSize = state.pageSize
    }
    if (state.search !== null && resource.searchable) {
      this._search = state.search
    }
    this._scopes = Object.fromEntries(
      resource.scopes
        .filter((group) => Object.hasOwn(state.scopes, group.key))
        .map((group) => [group.key, scopeNames(group, state.scopes[group.key])]),
    )
    const filters = Object.entries(state.filters)
    const now = this._cleanFilters(
      filters.filter(([name]) => resource.filterFields.includes(name) && !this._untyped(name)),
      true,
    )
    if (now.length) {
      this._filters = Object.fromEntries(now)
      this._filtersOpen = true
    }
    const configured = waits ? /** @type {Merged} */ (this._config).filterFields || [] : []
    this._heldFilters = Object.fromEntries(
      filters.filter(([name]) => configured.includes(name) && this._untyped(name)),
    )
  }

  // With no schema, the first record tells the type of a field that the page gave no type. A
  // filter of the address waits for it: the type decides what the filter sends.
  /** @param {string} name */
  _untyped(name) {
    const field = /** @type {Resource} */ (this._resource).fields[name]
    const typed = Boolean(/** @type {Merged} */ (this._config).fieldConfig?.[name]?.type)

    return !field || (field.filter === "range" && !typed && !this._described() && !this._sampled)
  }

  /**
   * Filters with values that their inputs can show.
   *
   * @param {Array<[string, string]>} filters
   * @param {boolean} [fromUrl]  The values are as the address has them (see `filterFromUrl`),
   *   not as the panel keeps them.
   */
  _cleanFilters(filters, fromUrl = false) {
    const local = /** @type {Resource} */ (this._resource).clientSide

    return filters
      .map(([name, raw]) => {
        const field = /** @type {Resource} */ (this._resource).fields[name]

        return [name, cleanFilter(field, fromUrl ? filterFromUrl(field, raw, local) : raw)]
      })
      .filter(([, raw]) => !isBlank(raw))
  }

  // Use the filters of the address that had to wait for their fields.
  _takeHeld() {
    const held = this._cleanFilters(
      Object.entries(this._heldFilters).filter(([name]) =>
        /** @type {Resource} */ (this._resource).filterFields.includes(name),
      ),
      true,
    )
    this._heldFilters = {}
    if (!held.length) {
      return false
    }

    this._filters = { ...Object.fromEntries(held), ...this._filters }
    this._filtersOpen = true
    return true
  }

  // Put the list that the panel shows in the address of the page. No entry goes in the history.
  _saveUrl() {
    const prefix = this._urlPrefix()
    if (prefix === null || this._isSingular || !this.isConnected) {
      return
    }

    const config = /** @type {Merged} */ (this._config)
    const sort = formatSort(this._sort)
    const filters = Object.entries(this._filters)
      .filter(([, raw]) => !isBlank(raw))
      .map(([name, raw]) => {
        // A filter can wait for a field that the first record will tell of.
        const field =
          /** @type {Resource} */ (this._resource).fields[name] ?? /** @type {Field} */ ({})

        return [name, filterToUrl(field, raw)]
      })
    const firstPage = config.pagination.initialPage || 1
    // The record of the show dialog, when it has a key that a link can name.
    const opened = this._opened === undefined ? null : this._recordOf(this._opened)
    const pk = /** @type {Resource} */ (this._resource).pkField
    // The record that the address names stays there until the list comes, and the dialog opens.
    const show = this._wantRecord ?? (opened ? opened[pk] : this._opened)
    // A list with cursors has no page that an address can name.
    const search = writeUrlState(location.search, prefix, {
      show: isBlank(show) || (opened && !this._reachable(opened)) ? null : String(show),
      page:
        this._page &&
        this._page.page !== firstPage &&
        !(/** @type {Resource} */ (this._resource).pagination.params.cursor)
          ? this._page.page
          : null,
      pageSize:
        this._wantPageSize && this._wantPageSize !== config.pagination.pageSize[0]
          ? this._wantPageSize
          : null,
      // An empty value says that the user took the first order away.
      sort: sort === formatSort(parseSort(config.initialSort)) ? null : sort,
      search: this._search || null,
      filters: { ...this._heldFilters, ...Object.fromEntries(filters) },
      // Only a choice that is not the one that the group starts with.
      scopes: Object.fromEntries(
        /** @type {Resource} */ (this._resource).scopes.map((group) => {
          const names = scopeNames(group, this._scopes[group.key])

          return [group.key, String(names) === String(group.initial) ? null : names]
        }),
      ),
    })
    if (search !== location.search) {
      history.replaceState(history.state, "", location.pathname + search + location.hash)
    }
  }

  /**
   * Ask the API for the list. With `clientSide`, an API that pages its list anyway gives the
   * other pages in more requests.
   *
   * @param {Resource} resource
   * @param {ListState} state
   * @param {() => boolean} stale  True when nobody waits for the list any more.
   * @returns {Promise<Listed>}
   */
  async _loadList(resource, state, stale) {
    /** @type {Array<[string, *]>} */
    let query
    try {
      query = listQuery(resource, state)
    } catch (error) {
      // The `sortParam` option can be a function of the page.
      return { error: reasonOf(error) }
    }

    if (resource.clientSide) {
      // The page of the state is that of the list in the browser: the API gets its own pages.
      const { page, offset, cursor } = resource.pagination.params
      /**
       * @param {number} number
       * @param {number} received
       * @param {string|null} next
       * @returns {Array<[string, *]>}
       */
      const queryOf = (number, received, next) => {
        if (number === 1) {
          return query
        }
        if (cursor) {
          return [...query, [cursor, next]]
        }

        return [...query, offset ? [offset, received] : [page, number]]
      }
      const list = await this._loadPages(resource, queryOf, stale)

      return "records" in list ? { ...list, page: null } : list
    }

    /**
     * @param {Answer} result
     * @param {ListState} asked
     * @returns {Listed}
     */
    const read = (result, asked) =>
      result.ok
        ? {
            .../** @type {Listed} */ (parseList(result.data, resource, asked)),
            payload: result.data,
          }
        : { error: result.error }

    const { offset, cursor } = resource.pagination.params
    if (cursor) {
      // A cursor is a place in one list: another order, search or filter starts at the first
      // page. So does a page that no page before it gave the cursor of.
      const list = JSON.stringify(listQuery(resource, { ...state, page: 1, cursor: null }))
      if (list !== this._cursorList) {
        this._cursorList = list
        this._cursors = new Map()
      }
      const page = this._cursors.has(state.page) ? state.page : 1
      this._wantPage = page
      state = { ...state, page, cursor: this._cursors.get(page) ?? null }
      query = listQuery(resource, state)
    }

    // The place of a later page is a count of records. The API can give smaller pages than the
    // panel asks for, so only a first page shows their size.
    if (offset && !cursor && (state.page || 1) > 1 && !state.seenPageSize) {
      const start = { ...state, page: 1 }
      const result = await this._request(collectionUrl(resource), {
        query: listQuery(resource, start),
      })
      const first = read(result, start)
      // A request that failed says nothing of the pages: the page that the user wants stays.
      if (stale() || "error" in first) {
        return first
      }
      const size = first.page?.hasNext ? first.page.pageSize : null
      if (!size) {
        // With no later page, the first page is the answer.
        this._wantPage = 1
        return first
      }

      this._seenPageSize = size
      state = { ...state, seenPageSize: size }
      query = listQuery(resource, state)
    }

    const result = await this._request(collectionUrl(resource), { query })
    /** @type {Listed} */
    const list = read(result, state)
    if (cursor && list.page && !stale()) {
      // The page has no number for the API: the user goes on, or back, one page at a time.
      const next = nextCursor(result.data, cursor, resource.pagination.keys.next)
      if (next) {
        this._cursors.set(list.page.page + 1, next)
      } else {
        this._cursors.delete(list.page.page + 1)
      }
      list.page = { ...list.page, totalPages: null, hasNext: Boolean(next) }
    }

    return list
  }

  /**
   * Ask the API for every page of a list.
   *
   * @param {import("../core/resource.js").Resource} resource
   * @param {(number: number, received: number, cursor: string|null) => Array<[string, *]>}
   *   queryOf  The query of a page, from its number, from the count of the records that came
   *   before it, and from the cursor that the page before it gave.
   * @param {() => boolean} stale  True when nobody waits for the list any more.
   * @returns {Promise<Listed>}
   */
  async _loadPages(resource, queryOf, stale) {
    const url = collectionUrl(resource)
    const pk = resource.pkField
    const keys = new Set()
    /** @type {Record<string, *>[]} */
    const records = []
    // The pages of the server start at 1. The first of them shows their size, and the count.
    /** @type {number|null} */
    let size = null
    /** @type {number|null} */
    let count = null
    let received = 0
    let changed = false
    /** @type {string|null} */
    let before = null
    const cursorParam = resource.pagination.params.cursor
    const cursors = new Set()
    /** @type {string|null} */
    let cursor = null
    // The response of the first page: a summary row can read its keys.
    /** @type {*} */
    let payload = null
    const done = (more = {}) => ({ records, changed, payload, ...more })
    for (let number = 1; number <= MAX_PAGES; number++) {
      let query
      try {
        query = queryOf(number, received, cursor)
      } catch (error) {
        return { error: reasonOf(error) }
      }
      const result = await this._request(url, { query })
      if (stale()) {
        return done()
      }
      // The list got shorter between two requests: this page is past its end.
      if (number > 1 && result.status === 404) {
        return done({ changed: true })
      }
      if (!result.ok) {
        return { error: result.error }
      }

      const list = /** @type {Listed} */ (
        parseList(result.data, resource, {
          sort: [],
          page: number,
          pageSize: null,
          seenPageSize: size,
        })
      )
      if (!("records" in list)) {
        // A later page that is no list would give a file with a part of the records.
        return number === 1 ? list : { error: list.error ?? this._t("Expected a list of records") }
      }
      if (number === 1) {
        payload = result.data
      }

      // Only the cursor of the next page leads to it.
      /** @type {string|null} */
      let next = null
      if (cursorParam) {
        try {
          next = nextCursor(result.data, cursorParam, resource.pagination.keys.next)
        } catch (error) {
          // The key of the cursor can be a function of the page.
          return { error: reasonOf(error) }
        }
      }

      const page = list.page
      changed ||= count !== null && page?.count != null && page.count !== count
      count ??= page?.count ?? null
      // A page with no records, but with a cursor, is not the end of the list.
      if (number > 1 && !list.records.length && next === null) {
        // The end came before the count of the first page said so.
        return done({ changed: changed || (count !== null && received < count) })
      }

      const fresh = list.records.filter((record) => {
        const key = isBlank(record?.[pk]) ? null : String(record[pk])
        if (key !== null && keys.has(key)) {
          return false
        }
        keys.add(key)
        return true
      })
      // An API that gives the same records again does not page in the way that the panel
      // asks. Records with no key show this only as an answer that is the same as the last,
      // with its count and its links.
      const text = JSON.stringify(result.data)
      const again = list.records.length > 0 && !fresh.length
      if (number > 1 && (again || text === before)) {
        return done({ partial: true })
      }
      before = text
      // A record that a write moved to a later page comes a second time.
      changed ||= fresh.length < list.records.length
      for (const record of fresh) {
        records.push(record)
      }
      size ??= list.records.length
      received += list.records.length
      // The last page can come with no count of its own.
      const total = page?.count ?? count
      let more = page && (total === null ? page.hasNext : received < total)
      if (cursorParam) {
        // A cursor that comes a second time leads around in a circle.
        if (next !== null && cursors.has(next)) {
          return done({ partial: true })
        }
        cursors.add(next)
        cursor = next
        more = next !== null
      }
      if (!more) {
        return done({ changed: changed || (total !== null && received < total) })
      }
    }

    return done({ partial: true })
  }

  /**
   * Every record of the list with its search, its filters and its order: those of all pages.
   *
   * @param {() => boolean} stale
   */
  _loadAll(stale) {
    const resource = /** @type {Resource} */ (this._resource)
    const state = { ...this._listState(), page: 1 }
    if (resource.clientSide) {
      /** @param {Record<string, *>[]} records */
      const local = (records) => localList(records, resource, { ...state, pageSize: null }).records
      if (this._allFresh()) {
        return { records: local(/** @type {Record<string, *>[]} */ (this._all)), ...this._allState }
      }

      // The list in the browser is not that of the scopes: the load of it failed.
      return this._loadList(resource, state, stale).then((list) =>
        "records" in list ? { ...list, records: local(list.records) } : list,
      )
    }

    // The largest page that the panel offers, for the fewest requests.
    const sizes = resource.pagination.pageSize
    const pageSize = sizes.length ? Math.max(...sizes) : null
    /**
     * @param {number} number
     * @param {number} offset
     * @param {string|null} cursor
     */
    const queryOf = (number, offset, cursor) =>
      listQuery(resource, { ...state, page: number, pageSize, offset, cursor })

    return this._loadPages(resource, queryOf, stale)
  }

  // Give the list to the user as a CSV file.
  async _export() {
    if (this._exporting) {
      return
    }

    const setupId = this._setupId
    const leaves = this._leaves
    const stale = () => setupId !== this._setupId || leaves !== this._leaves
    this._exporting = true
    try {
      // A load in progress can still change the filters (see `_takeHeld`). The file is of the
      // list that the user sees after it.
      const waited = this._loading
      while (this._loading && !stale()) {
        await new Promise((resolve) => this._loadWaiters.push(resolve))
      }
      // The load that failed told the user so. Its records are not those of the list.
      if (stale() || (waited && this._alert?.load && this._alert.type === "error")) {
        return
      }

      const resource = /** @type {Resource} */ (this._resource)
      const list = await this._loadAll(stale)
      if (stale()) {
        return
      }
      if (!("records" in list)) {
        this._alert = {
          type: "error",
          message: list.error ?? this._t("Expected a list of records"),
        }
        return
      }
      // With `clientSide`, the warning is of the records that the panel keeps: the next load
      // takes it away.
      const load = Boolean(resource.clientSide)
      if (list.changed) {
        this._alert = {
          type: "warning",
          message: this._t(
            "The list changed during the export. Records can be missing from the file.",
          ),
          load,
        }
      } else if (list.partial) {
        const message = this._t("Too many records: only the first {count} are here.", {
          count: list.records.length,
        })
        this._alert = { type: "warning", message, load }
      }

      // The mark at the start tells a spreadsheet that the text is UTF-8.
      const file = new Blob(["\uFEFF", toCsv(resource, list.records)], {
        type: "text/csv;charset=utf-8",
      })
      // The title can be a template, as the label of the field of a nested panel can.
      const name = labelText(resource.title)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, "-")
        .replace(/^-|-$/g, "")
      const link = document.createElement("a")
      link.href = URL.createObjectURL(file)
      link.download = `${name || "records"}.csv`
      link.click()
      // The browser has the file by the time that it is idle again.
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      this._emit("dp-export", { records: list.records })
    } catch (error) {
      // An option of the page, such as `headers`, can be a function that fails.
      if (!stale()) {
        this._alert = { type: "error", message: reasonOf(error) }
      }
    } finally {
      // A new setup, or the panel after it came back, can have an export of its own by now.
      if (!stale()) {
        this._exporting = false
      }
    }
  }

  /**
   * What the scopes of the list ask of the API, as a text to compare.
   *
   * @param {Resource} [resource]
   * @param {ListState} [state]
   */
  _scopeQuery(resource = /** @type {Resource} */ (this._resource), state = this._listState()) {
    return JSON.stringify(scopeParts(resource, state).query)
  }

  // The list in the browser (see `clientSide`) is the one that the API gives for the scopes
  // that are on. It is not after a press on a scope that the API must read, until the load ends.
  _allFresh() {
    return Boolean(this._all) && this._allScopes === this._scopeQuery()
  }

  // With `clientSide`, a change of the sort order, the search, a filter or the page needs no
  // request.
  _showLocal() {
    const resource = /** @type {Resource} */ (this._resource)
    const state = this._listState()
    const list = localList(/** @type {Record<string, *>[]} */ (this._all), resource, state)
    // A summary row of the whole list needs the records of every page.
    this._listRecords = resource.summary.some((row) => row.all)
      ? localList(/** @type {Record<string, *>[]} */ (this._all), resource, {
          ...state,
          page: 1,
          pageSize: null,
        }).records
      : null
    this._show(list.records, list.page)
    this._shownKey = this._scopeKey(/** @type {Resource} */ (this._resource), state)
    this._saveUrl()
  }

  _described() {
    return Object.keys(this._schema?.fields || {}).length > 0
  }

  /**
   * With no schema, the first record gives the types (and the fields, if nothing names them).
   *
   * @param {Record<string, *>[]} records
   * @returns {boolean}  The record made a filter of the address known, so the list needs it.
   */
  _sample(records) {
    if (this._described() || this._sampled || !records[0]) {
      return false
    }

    this._sampled = true
    this._resource = buildResource(/** @type {Merged} */ (this._config), this._schema, records[0])
    // The record can make the filter of a field a range: the value must be one of a range then.
    this._filters = Object.fromEntries(
      this._cleanFilters(
        Object.entries(this._filters).filter(
          ([name]) => name in /** @type {Resource} */ (this._resource).fields,
        ),
      ),
    )
    this._openPinned()
    return this._takeHeld()
  }

  // The pinned filters, and those that the user adds often, show from the start.
  _openPinned() {
    this._readFrequent()
    this._readColumns()
    const { pinned, rest } = this._shownFilters(/** @type {Resource} */ (this._resource))
    if (pinned.length || rest.some((name) => this._frequentFilters.includes(name))) {
      this._filtersOpen = true
    }
  }

  /**
   * @param {Record<string, *>[]} records
   * @param {PageInfo|null} page
   */
  _show(records, page) {
    const before = this._records || []
    this._sample(records)

    this._records = records
    this._page = page

    // Close the views, and drop the selection, of the records that are gone. A key that is only
    // a place in the list can now belong to another record.
    const kept = new Set()
    records.forEach((record, i) => {
      const key = this._keyOf(record, i)
      const placed = isBlank(record[/** @type {Resource} */ (this._resource).pkField])
      if (!placed || JSON.stringify(before[i]) === JSON.stringify(record)) {
        kept.add(key)
      }
    })
    // The record of the show dialog stays when the list has it no more: the dialog asks for
    // it. A record with no key cannot be asked for.
    const opened = this._opened
    const was = before.find((record, i) => this._keyOf(record, i) === opened)
    const pinned = opened !== undefined && !(was && !this._reachable(was))
    const stays = (/** @type {*} */ key) => kept.has(key) || (pinned && key === opened)
    // The dialog keeps the record as the list had it, with its form, until the API gives the
    // record again.
    if (pinned && was && !this._full.has(opened) && !this._listed(opened)) {
      this._full.set(opened, { record: was, error: null, pending: false, again: false })
    }
    const gone = [...this._rowViews.keys()].filter((key) => !stays(key))
    if (gone.length) {
      gone.forEach((key) => this._dropPickers(key))
      gone.forEach((key) => this._full.delete(key))
      gone.forEach((key) => this._tabs.delete(key))
      this._rowViews = new Map([...this._rowViews].filter(([key]) => stays(key)))
      if (gone.includes(opened)) {
        this._opened = undefined
      }
    }
    if ([...this._selected].some((key) => !kept.has(key))) {
      this._selected = new Set([...this._selected].filter((key) => kept.has(key)))
    }
    if (this._inline && this._inline.key !== PANEL && !stays(this._inline.key)) {
      this._dropInlinePickers(this._inline.key)
      this._inline = null
      this._inlineDirty = false
    }
    // A list that changes for days must not keep a number for each record that it had.
    const shown = new Set(records.map((record, i) => this._keyOf(record, i)))
    for (const key of [...this._rowIds.keys()]) {
      if (!shown.has(key) && key !== this._opened) {
        this._rowIds.delete(key)
      }
    }
  }

  _startTimer() {
    this._stopTimer()

    const seconds = this._resource?.autoRefreshSeconds
    if (
      !seconds ||
      !this.isConnected ||
      /** @type {Resource} */ (this._resource).mode === "create"
    ) {
      return
    }

    // Wait for each refresh to end before the next wait starts, so that they cannot pile up.
    const setupId = this._setupId
    this._timer = setTimeout(async () => {
      // With no answer from the server, the panel asks at its own interval (see `_probe`).
      if (!this._paused && !document.hidden && !this._down) {
        await this.refresh({ quiet: true })
      }
      // A new setup starts a timer of its own, when it has its records.
      if (setupId === this._setupId) {
        this._startTimer()
      }
    }, seconds * 1000)
  }

  // Listen to the server for changes of the records (see the `live` option).
  _startLive() {
    this._stopLive()

    const live = this._resource?.live
    if (!live || !this.isConnected || /** @type {Resource} */ (this._resource).mode === "create") {
      return
    }

    // The code of the page runs in these handlers, and it can remove the panel. The first
    // connection can also fail at once: all before the watcher is known here.
    const started = ++this._liveStarts
    const current = () => started === this._liveStarts
    const watcher = watchLive(live, {
      message: (data) => {
        const change = live.changed(data, this)
        if (change && current()) {
          this._liveChange(change)
        }
      },
      state: (state) => {
        const back = state === "open" && this._liveState === "lost"
        const lost = state === "lost" && this._liveState !== "lost"
        this._liveState = state
        this._emit("dp-live", { state })
        // The connection can go away with its server, and a panel with no other automatic
        // load would not learn of that. The list also misses the changes from now on. The load
        // waits, as for a change: for a hidden page, a pause, and a write in progress.
        if (lost && current() && this._ready) {
          this._liveChange()
        }
        if (state !== "open" || !current()) {
          return
        }

        // A change can come before the connection is there, and a lost connection loses its
        // messages. So load the records, unless a load starts first.
        this._liveChange()
        if (back) {
          this._sayBack()
        }
      },
    })
    if (!current()) {
      watcher.stop()
      return
    }
    this._live = watcher
    window.addEventListener("online", this._onOnline)
    document.addEventListener("visibilitychange", this._onVisible)
  }

  _stopLive() {
    this._liveStarts++
    this._live?.stop()
    this._live = null
    this._liveState = null
    this._liveMissed = false
    this._liveWhole = false
    this._liveOnes = new Map()
    this._liveLoads = new Map()
    this._liveBack = false
    clearTimeout(this._liveBackTimer ?? undefined)
    clearTimeout(this._liveTimer ?? undefined)
    this._liveTimer = null
    window.removeEventListener("online", this._onOnline)
    document.removeEventListener("visibilitychange", this._onVisible)
  }

  // A write, or a load of the list, is in progress.
  _working() {
    const views = [this._view, ...this._rowViews.values()]

    return this._busy || this._loading || this._inline?.busy || views.some((view) => view?.busy)
  }

  /**
   * The records changed on the server. Changes can come in bursts, so wait a moment, then load
   * the records once.
   *
   * @param {*} [change]  What the `changed` function of the `live` option said. With the key of
   *   one record (`{ id }`), only that record loads (see `_liveOne`).
   */
  _liveChange(change = true) {
    const id = isObject(change) && !isBlank(change.id) ? String(change.id) : null
    const room = this._liveOnes.size < LIVE_ONES || this._liveOnes.has(id)
    // One record is the whole of a singular resource.
    if (id === null || this._isSingular || !room || this._readsList()) {
      this._liveWhole = true
    } else {
      // The parts of a record that came in one burst add up. A message with no record asks for
      // a load, which gives all of the record: null stands for that.
      const part = isObject(change.record) ? change.record : null
      const waits = this._liveOnes.get(id)
      this._liveOnes.set(id, part === null || waits === null ? null : { ...waits, ...part })
    }
    this._liveWait()
  }

  // Look at the changes that wait, after a moment.
  _liveWait() {
    // One load shows all that came, when the updates go on.
    if (this._paused || document.hidden) {
      this._liveMissed = true
      return
    }
    // A new message does not move the time of the load: messages with no end would hold it off.
    if (this._liveTimer) {
      return
    }

    this._liveTimer = setTimeout(() => {
      this._liveTimer = null
      // The user can pause, or hide the page, during the wait. A write loads the records when
      // it ends, and a load that is in progress can be too old to have this change: look again
      // after one more wait.
      if (this._paused || document.hidden || this._working()) {
        this._liveWait()
        return
      }

      const ones = this._liveOnes
      const whole = this._liveWhole
      this._liveOnes = new Map()
      this._liveWhole = false
      if (whole) {
        this.refresh({ quiet: true })
        return
      }
      // The page hears of each record, and it can remove the panel then.
      const started = this._liveStarts
      for (const [id, record] of ones) {
        if (started !== this._liveStarts) {
          return
        }
        this._liveOne(id, record)
      }
    }, LIVE_WAIT_MS)
  }

  /**
   * One record changed on the server. Ask the API for that record only, or take it from the
   * message, and put it in the place of the old one. A record that the panel does not have
   * needs nothing: the message does not say where it belongs in the list.
   *
   * @param {string} id  The key of the record.
   * @param {Record<string, *>|null} given  The record, or the part of it that changed, from
   *   the message.
   */
  async _liveOne(id, given) {
    const resource = /** @type {Resource} */ (this._resource)
    const pk = resource.pkField
    // With `clientSide`, the panel has the records of every page.
    const list = () => (resource.clientSide ? this._all : this._records) || []
    const find = () =>
      list().findIndex((record) => !isBlank(record[pk]) && String(record[pk]) === id)
    const old = list()[find()]
    if (!old || !this._reachable(old)) {
      // The record of the show dialog can be on another page of the list.
      const opened = this._opened
      if (!old && opened !== undefined && String(opened) === id) {
        this._reloadFull(opened)
      }
      return
    }

    // One load of a record at a time. With a load for each message, messages that come faster
    // than the answers would make each answer too old to show. The load that is in progress
    // can be older than this change, so one more load follows it.
    const loading = this._liveLoads.get(id)
    if (loading) {
      loading.again = true
      return
    }

    let record = given
    if (!given) {
      const setupId = this._setupId
      const load = { again: false }
      this._liveLoads.set(id, load)
      const result = await this._request(this._recordUrl(old))
      // The updates stopped during the load, or a list came that has this change, and more.
      if (this._liveLoads.get(id) !== load) {
        return
      }
      this._liveLoads.delete(id)
      if (setupId !== this._setupId) {
        return
      }
      if (load.again) {
        this._liveChange({ id })
      }
      record = result.ok && isObject(result.data) ? result.data : null
    }

    const index = find()
    if (index < 0) {
      return
    }
    // A record with another key is another record.
    if (!record || !(isBlank(record[pk]) || String(record[pk]) === id)) {
      // The record can be gone. The list tells.
      this._liveChange()
      return
    }

    // The fields that only the list gives stay, and so does the key of the row.
    const next = [...list()]
    next[index] = { ...next[index], ...record, [pk]: next[index][pk] }
    if (resource.clientSide) {
      this._all = next
      this._showLocal()
    } else {
      this._show(next, this._page)
    }
    this._reloadFull(next[index][pk])
    this._loadSummary()
    this._loadScopeCounts()
    this._emit("dp-load", { records: this._records, page: this._page })
  }

  _togglePause() {
    this._paused = !this._paused
    if (this._paused) {
      return
    }

    if (this._down) {
      this._tryNow()
      return
    }
    // The records are as old as the pause.
    this.refresh({ quiet: true })
  }

  /**
   * The status button: a click pauses the automatic updates, or lets them go on. With no
   * connection, and no pause, a click asks the server at once.
   *
   * @param {MouseEvent} event
   */
  _statusClick(event) {
    const button = /** @type {HTMLElement} */ (event.currentTarget)
    if (!this._paused && this._serverState() !== "up") {
      this._tryNow()
      this._flash(button, this._t("Trying again…"))
      return
    }

    this._togglePause()
    this._flash(
      button,
      this._paused ? this._t("Automatic updates paused.") : this._t("Automatic updates on."),
    )
  }

  /**
   * Say for a moment what a click did: beside the button, and to a screen reader.
   *
   * @param {HTMLElement} button
   * @param {string} text
   */
  _flash(button, text) {
    this._said = text
    clearTimeout(this._saidTimer ?? undefined)
    this._saidTimer = setTimeout(() => (this._said = ""), FLASH_MS)
    flashTip(this, button, text, FLASH_MS)
  }

  /** @param {"down"|"lost"|"up"} state */
  _statusLabel(state) {
    if (this._paused) {
      return state === "down"
        ? this._t(
            "The server does not answer, and the automatic updates are paused. Click to continue them.",
          )
        : this._t("The automatic updates are paused. Click to continue them.")
    }
    if (state === "down") {
      return this._t("The server does not answer. Click to try again now.")
    }
    if (state === "lost") {
      return this._t("The connection for updates is lost. Click to try again now.")
    }

    return this._t("The server answers. Click to pause the automatic updates.")
  }

  /**
   * The one place for the refresh of the records: a Refresh button, and with automatic updates
   * a button that shows the state of the server and pauses the updates.
   *
   * @param {Resource} resource
   */
  _renderRefresh(resource) {
    const state = this._serverState()
    // A server that is down shows as that, also during a pause.
    const look = this._paused && state !== "down" ? "paused" : state
    // The next automatic load can be far away, so the user can ask again after one that failed.
    const failed = this._automatic() && this._alert?.load && this._alert.type === "error"

    return html`${
      resource.can.refresh || failed
        ? this._button({
            label: this._t("Refresh"),
            icon: "refresh",
            iconOnly: true,
            action: "refresh",
            local: true,
            onClick: () => this.refresh(),
          })
        : nothing
    }
    ${
      this._automatic()
        ? this._button({
            label: this._statusLabel(state),
            icon: { paused: "pause", up: "online", lost: "offline", down: "offline" }[look],
            iconOnly: true,
            action: "status",
            className: `dp-status dp-status-${look}`,
            local: true,
            onClick: (/** @type {MouseEvent} */ event) => this._statusClick(event),
          })
        : nothing
    }`
  }

  _stopTimer() {
    clearTimeout(this._timer ?? undefined)
    this._timer = null
  }

  // A narrow panel shows icons in place of words, and can leave columns out. A wide one has
  // room for the filters beside the records (see the `filterPlace` option).
  _watchWidth() {
    this._observer?.disconnect()
    this._observer = null

    const mode = this._config?.compact ?? "auto"
    const side = this._config?.filterPlace === "side"
    const limit = this._config?.compactWidth ?? 640
    const below = Object.entries(this._config?.hideBelow ?? {}).filter(([, min]) =>
      Number.isFinite(min),
    )
    // What the panel is at a width: compact or not, wide or not, and the columns that it has no
    // room for (see the `hideBelow` option).
    /** @param {number} width */
    const at = (width) => {
      // A panel with no width is not in the layout (a parent hides it): it is not narrow.
      const compact = mode === "auto" ? width > 0 && width < limit : Boolean(mode)

      return {
        compact,
        wide: side && !compact && width >= WIDE,
        narrow: below.filter(([, min]) => width < min).map(([name]) => name),
      }
    }
    /** @param {ReturnType<typeof at>} state */
    const same = (state) =>
      state.compact === this.classList.contains("dp-compact") &&
      state.wide === this.classList.contains("dp-wide") &&
      state.narrow.join() === this._narrow.join()
    /** @param {ReturnType<typeof at>} state */
    const apply = (state) => {
      this.classList.toggle("dp-compact", state.compact)
      const changed = state.compact !== this._compact
      this._compact = state.compact
      // After the change, so that it waits for the update that the change starts.
      if (changed) {
        this._keepFocusAcross()
      }
      this.classList.toggle("dp-wide", state.wide)
      if (state.narrow.join() !== this._narrow.join()) {
        this._narrow = state.narrow
      }
    }

    const measured = this.isConnected && typeof ResizeObserver !== "undefined"
    if (!measured || !(mode === "auto" || side || below.length)) {
      // With no width to go by, every column has room.
      const known = mode === "auto" ? this.classList.contains("dp-compact") : Boolean(mode)
      apply({ compact: known, wide: false, narrow: [] })
      return
    }

    apply(at(this.getBoundingClientRect().width))
    // What the next frame applies: the last width counts, also when it is the width that the
    // panel shows now.
    /** @type {ReturnType<typeof at>|null} */
    let next = null
    const observer = new ResizeObserver(([entry]) => {
      const state = at(entry.contentRect.width)
      if (next) {
        next = state
        return
      }
      if (same(state)) {
        return
      }
      // The change moves the content, so it waits for the next frame. In the same frame, the
      // browser would report a loop of resizes as an error. The panel can have another
      // configuration by then, with an observer of its own, or with none.
      next = state
      requestAnimationFrame(() => {
        const last = next
        next = null
        if (this._observer === observer) {
          apply(/** @type {ReturnType<typeof at>} */ (last))
        }
      })
    })
    this._observer = observer
    observer.observe(this)
  }

  /** @param {*} key  The key of the row, or `PANEL`. */
  _getView(key) {
    return key === PANEL ? this._view : this._rowViews.get(key) || null
  }

  /**
   * @param {NonNullable<unknown>} key  The key of the row, or `PANEL`.
   * @param {View|null} view
   */
  _setView(key, view) {
    // What the user did in the inputs of a form goes away with the form.
    const old = this._getView(key)
    if (old && old.kind !== view?.kind) {
      this._dropPickers(key)
    }
    // The full form takes the place of the input of one field, and that input goes with the
    // detail view that has it.
    const inline = this._inline
    const shows = key === PANEL ? view?.kind !== "edit" : view?.kind === "show"
    if (inline?.key === key && (view?.kind === "edit" || (inline.place === "detail" && !shows))) {
      this._dropInlinePickers(key)
      this._inline = null
    }

    // The tabs of a detail view go with it. A singular resource shows its record when the
    // panel has no view.
    if (key === PANEL ? view?.kind === "edit" : view?.kind !== "show") {
      this._tabs.delete(key)
    }
    if (key === PANEL) {
      this._view = view
      return
    }

    if (!view && this._opened === key) {
      this._opened = undefined
      // The address of the page names the record of the dialog.
      this._saveUrl()
    }
    const views = new Map(this._rowViews)
    if (view) {
      views.set(key, view)
    } else {
      views.delete(key)
    }
    this._rowViews = views
    // A nested panel asks the API itself: it needs only the key of the row. The record of a
    // view before it is not kept, because it would be old when the next view opens.
    if (!view || view.kind === "nested") {
      this._full.delete(key)
    } else if (!this._full.has(key)) {
      this._loadFull(key)
    }
  }

  /**
   * With `fetchRecord`, the list has only some fields of a record. Ask for the record itself.
   * The record of the show dialog can also be on another page of the list, or in none.
   *
   * @param {*} key  The key of the row.
   * @param {boolean} [quiet]  Keep the record that is there until the new one comes.
   */
  async _loadFull(key, quiet = false) {
    const resource = /** @type {Resource} */ (this._resource)
    const pk = resource.pkField
    const found = this._listed(key)
    const needs = found ? resource.fetchRecord && this._reachable(found) : this._opened === key
    if (this._isSingular || !needs) {
      // The list has all of the record now: the one that the dialog asked for is old.
      this._full.delete(key)
      return
    }

    const listed = found ?? { [pk]: key }

    const old = quiet ? this._full.get(key)?.record : null
    /** @type {{record: *, error: string|null, pending: boolean, again: boolean}} */
    const entry = { record: old || null, error: null, pending: true, again: false }
    this._full.set(key, entry)
    this.requestUpdate()

    const result = await this._request(this._recordUrl(listed))
    if (this._full.get(key) !== entry) {
      return
    }
    entry.pending = false
    // The view can be a form by now.
    const view = this._rowViews.get(key)
    if (old && !this._takesNew(key, view)) {
      return
    }

    const record = result.ok && isObject(result.data) ? result.data : null
    // A record with another key is another record. A write would go to its URL.
    const same = record && (isBlank(record[pk]) || String(record[pk]) === String(listed[pk]))
    if (same) {
      // The key of the row stays, also when the record has a blank in its place.
      entry.record = { ...listed, ...record, [pk]: listed[pk] }
    } else if (!old) {
      entry.error = result.ok ? this._t("Expected one record") : result.error
    }
    this.requestUpdate()
    // A link must not open what the row of the record would not.
    if (this._opened === key && entry.record && !recordPermits(resource, entry.record, "show")) {
      this._closeRecord()
      return
    }

    if (entry.again && this._takesNew(key, view)) {
      this._loadFull(key, true)
    }
  }

  /**
   * A detail view takes a newer record. A form keeps its record, because new values would
   * replace what the user typed. So does a detail view with the input of one field.
   *
   * @param {*} key  The key of the row.
   * @param {View|undefined} view
   */
  _takesNew(key, view) {
    return view?.kind === "show" && !this._inlineAt(key, "detail")
  }

  /**
   * @param {NonNullable<unknown>} key  The key of the row, or `PANEL`.
   * @param {Inline["place"]} place
   * @returns {Inline|null}  The input of one field, when it is open at this place.
   */
  _inlineAt(key, place) {
    const inline = this._inline

    return inline?.key === key && inline.place === place ? inline : null
  }

  /**
   * The list came again, so the records of the open detail views can be old too.
   *
   * @param {*} [only]  The key of the one row that changed. Default: every row.
   */
  _reloadFull(only) {
    for (const [key, view] of this._rowViews) {
      const entry = this._full.get(key)
      if (!entry || !this._takesNew(key, view) || (only !== undefined && key !== only)) {
        continue
      }
      // One request at a time for a record, so that many loads of the list do not keep its
      // view waiting.
      if (entry.pending) {
        entry.again = true
      } else {
        this._loadFull(key, true)
      }
    }
  }

  /**
   * Open the view, or close it when it is open already.
   *
   * @param {*} key  The key of the row, or `PANEL`.
   * @param {View["kind"]} kind
   */
  async _toggleView(key, kind) {
    if (this._getView(key)?.kind === kind) {
      this._closeView(key)
      return
    }

    const inside = this.contains(focused(this))
    this._setView(key, { kind })
    // The button that opened the form of the show dialog goes away with the values.
    if (inside && this._opened === key) {
      await this.updateComplete
      this._focusDialog()
    }
  }

  // Close a view, and give the focus back to the button that opened it.
  /** @param {*} key  The key of the row, or `PANEL`. */
  async _closeView(key) {
    const view = this._getView(key)
    if (!view) {
      return
    }

    const inside = this.contains(focused(this))
    // The form of the show dialog gives its place back to the record.
    if (this._opened === key && view.kind === "edit") {
      this._setView(key, { kind: "show" })
      await this.updateComplete
      if (inside && !this.contains(focused(this))) {
        const dialog = find(this, ":scope > dialog.dp-show-dialog")
        ;(find(dialog, '[data-action="edit"]') || find(dialog, '[data-action="close"]'))?.focus()
      }
      return
    }

    this._setView(key, null)
    await this.updateComplete
    if (inside && !this.contains(focused(this))) {
      this._focusAction(
        key,
        view.kind === "nested" ? this._nestedAction(/** @type {string} */ (view.field)) : view.kind,
      )
    }
  }

  /**
   * Show a record in the dialog (see `showModal`). The dialog has one record at a time.
   *
   * @param {*} key  The key of the row. The record can be on another page of the list.
   */
  _openRecord(key) {
    const old = this._opened
    if (old !== undefined && old !== key) {
      this._setView(old, null)
    }
    this._opened = key
    this._setView(key, { kind: "show" })
    this._saveUrl()
  }

  // Close the show dialog, also when it has a form.
  async _closeRecord() {
    const key = this._opened
    if (key === undefined) {
      return
    }

    // The dialog has the focus, or the browser took it away when the dialog closed.
    this._setView(key, null)
    await this.updateComplete
    if (!this.contains(focused(this))) {
      this._focusAction(key, "show")
    }
  }

  // Open the record that the address of the page names. The list is there, so its records
  // tell what a key looks like.
  _openWanted() {
    const want = this._wantRecord
    this._wantRecord = null
    const resource = /** @type {Resource} */ (this._resource)
    if (want === null || !resource.showModal || !resource.can.show || this._isSingular) {
      return
    }
    // A part of a path that is a step to another place is no key.
    if (DOTS.includes(want)) {
      return
    }

    const pk = resource.pkField
    // With `clientSide`, the panel has the records of every page.
    const list = (resource.clientSide && this._all) || this.records
    // A record with no key is not the record that the text "null" names.
    const listed = list.find((record) => !isBlank(record[pk]) && String(record[pk]) === want)
    if (listed) {
      if (recordPermits(resource, listed, "show")) {
        this._openRecord(listed[pk])
      }
      return
    }

    // A record of another page gets the key that the list would give it.
    const sample = list.find((record) => !isBlank(record[pk]))?.[pk]
    const numeric =
      sample === undefined
        ? ["integer", "number"].includes(resource.fields[pk]?.type)
        : typeof sample === "number"
    this._openRecord(numeric && String(Number(want)) === want ? Number(want) : want)
  }

  /**
   * @param {*} key  The key of a row, or of the record of the show dialog.
   * @returns {Record<string, *>|null}  The record, as the list or the dialog has it.
   */
  _recordOf(key) {
    return this._listed(key) ?? this._full.get(key)?.record ?? null
  }

  /**
   * @param {*} key  The key of a row.
   * @returns {Record<string, *>|undefined}  The record as the list has it. With `clientSide`,
   *   the list has the records of every page.
   */
  _listed(key) {
    const found = this.records.find((record, i) => this._keyOf(record, i) === key)
    const resource = this._resource
    if (found || !resource?.clientSide) {
      return found
    }

    const pk = resource.pkField
    return (this._all || []).find((record) => !isBlank(record[pk]) && record[pk] === key)
  }

  /**
   * @param {*} key  The key of the row, or `PANEL`.
   * @returns {{active: string|null, seen: Set<string>}}  The tabs of the detail view.
   */
  _tabOf(key) {
    return this._tabs.get(key) ?? { active: null, seen: new Set() }
  }

  /**
   * Show a tab of a detail view.
   *
   * @param {*} key  The key of the row, or `PANEL`.
   * @param {string|null} name  The field of the tab, or null for the tab of the values.
   */
  _showTab(key, name) {
    const { seen } = this._tabOf(key)
    this._tabs.set(key, { active: name, seen: name === null ? seen : new Set([...seen, name]) })
    this.requestUpdate()
  }

  // The form of a panel that shows only that form is never closed.
  /** @param {*} key  The key of the row, or `PANEL`. */
  _cancelForm(key) {
    if (/** @type {Resource} */ (this._resource).mode === "create") {
      this._emit("dp-cancel", {})
      return
    }

    const opened = this._opened === key
    this._closeView(key)
    // The form kept the record of the show dialog from the loads of the list.
    if (opened) {
      this._reloadFull(key)
    }
  }

  /** @param {*} key  The key of the row. */
  _rowOf(key) {
    const index = this.records.findIndex((record, i) => this._keyOf(record, i) === key)

    return find(
      this,
      `:scope > .dp-body > .dp-table-wrapper > table > tbody > tr.dp-record[data-row="${index}"]`,
    )
  }

  /**
   * @param {*} key  The key of the row, or `PANEL`.
   * @param {string} action
   */
  _focusAction(key, action) {
    const selector = `[data-action="${action}"]`
    // The buttons of the panel are in its header. The Columns button is in the head of the
    // table.
    const button =
      key === PANEL
        ? find(this, `:scope > .dp-header ${selector}`) ||
          find(this, `:scope > .dp-body > .dp-table-wrapper > table > thead ${selector}`)
        : find(this._rowOf(key), selector)
    ;(outside(button) || find(this, ":scope > .dp-header button"))?.focus()
  }

  /**
   * A narrow row has some of its actions in a menu. When the width changes, the button that
   * has the focus can go, and the focus goes to the button that does the same thing.
   */
  async _keepFocusAcross() {
    const now = focused(this)
    const row = now?.closest("tr.dp-record")
    const action = now?.closest("[data-action]")?.getAttribute("data-action")
    if (!row || !action || row.closest("data-panel") !== this) {
      return
    }

    const index = Number(row.getAttribute("data-row"))
    const key = this._keyOf(this.records[index], index)
    await this.updateComplete
    if (this.contains(focused(this))) {
      return
    }

    const place = this._rowOf(key)
    ;(
      outside(find(place, `[data-action="${action}"]`)) ||
      find(place, ":scope > td.dp-row-actions button")
    )?.focus()
  }

  /**
   * Give the focus to a value that the user can change in place: to its pencil, or to the
   * value itself.
   *
   * @param {Inline} inline
   */
  _focusValue({ key, field, place }) {
    const below = () =>
      key === this._opened
        ? find(this, ":scope > dialog.dp-show-dialog > .dp-view.dp-show")
        : find(this._rowOf(key)?.nextElementSibling, ":scope > td > .dp-view.dp-show")
    const view = key === PANEL ? find(this, ":scope > .dp-body > .dp-view.dp-show") : below()
    const holders =
      place === "cell"
        ? findAll(this._rowOf(key), ":scope > td[data-inline]")
        : // Not the values of a panel in this one.
          findAll(view, "dd[data-inline]").filter((item) => item.closest("data-panel") === this)
    const holder = holders.find((item) => item.dataset.inline === field)
    // Not any button: the value of an association can be a link that opens a panel.
    ;(
      find(holder, ":scope > .dp-pencil") ||
      holder ||
      find(this, ":scope > .dp-header button")
    )?.focus()
  }

  // The element that had the focus can go away with a change. Then the focus stays in the panel.
  /** @param {boolean} inside  The focus was in the panel. */
  async _keepFocus(inside) {
    await this.updateComplete
    if (!inside || this.contains(focused(this))) {
      return
    }

    if (this._opened !== undefined) {
      this._focusDialog()
      return
    }

    const first =
      find(this, ":scope > .dp-body > .dp-table-wrapper th.dp-select input:enabled") ||
      find(this, ":scope > .dp-header button")
    first?.focus()
  }

  // The rest of the panel is out of reach behind the show dialog, so the focus goes to the
  // first input of its form, or to its first button.
  _focusDialog() {
    const dialog = find(this, ":scope > dialog.dp-show-dialog")
    const now = focused(this)
    // Some browsers give the focus to the dialog itself when its button goes away.
    if (!dialog || (now !== dialog && dialog.contains(now))) {
      return
    }

    const inputs = ":is(input:not([type=hidden]), select, textarea)"
    const first =
      find(dialog, `:scope > .dp-view > form ${inputs}:not(:disabled)`) ||
      find(dialog, ":scope > .dp-view > .dp-view-head button:not(:disabled)")
    first?.focus()
  }

  _stopTyping() {
    clearTimeout(this._typingTimer ?? undefined)
    this._typingTimer = null
    for (const picker of this._pickers.values()) {
      clearTimeout(picker.timer)
    }
  }

  /**
   * The search, or a filter, has a new value. While the user types, the list waits for a pause.
   * A `change` event (the Enter key, or the focus going away) loads it at once.
   *
   * @param {boolean} changed  The value is not the one that the panel had.
   * @param {boolean} typing
   */
  _queryChanged(changed, typing) {
    if (typing && changed) {
      clearTimeout(this._typingTimer ?? undefined)
      this._typingTimer = setTimeout(() => this._listChanged(), TYPING_MS)
    } else if (!typing && (changed || this._typingTimer !== null)) {
      this._listChanged()
    }
  }

  _listChanged({ keepPage = false } = {}) {
    clearTimeout(this._typingTimer ?? undefined)
    this._typingTimer = null
    if (!keepPage && (this._wantPage || /** @type {Resource} */ (this._resource).clientSide)) {
      this._wantPage = 1
    }

    // With `clientSide`, the records load again only for a scope that the API must read.
    if (/** @type {Resource} */ (this._resource).clientSide && this._allFresh()) {
      this._showLocal()
      // The search and the filters are of the browser here, but the endpoint of a summary row
      // can read them too.
      this._loadSummary(false)
      this._loadScopeCounts(false)
      return Promise.resolve()
    }

    return this.refresh()
  }

  /**
   * A press on a scope: it goes on, or off. In a group for one scope the others go off.
   *
   * @param {import("../core/resource.js").ScopeGroup} group
   * @param {string|null} name  Null: the choice for all the records.
   */
  _chooseScope(group, name) {
    const on = scopeNames(group, this._scopes[group.key])
    const off = name === null || on.includes(name)
    // A group with no choice for all the records keeps one scope on.
    if (off && (!on.length || (!group.multiple && group.all === null))) {
      return
    }

    /** @type {string[]} */
    let names = []
    if (name !== null) {
      names = off ? on.filter((other) => other !== name) : [...(group.multiple ? on : []), name]
    }

    this._scopes = { ...this._scopes, [group.key]: names }
    this._listChanged()
  }

  /** @param {string} name */
  _sortBy(name) {
    this._sort = cycleSort(this._sort, name)
    this._listChanged()
  }

  /** @param {number} page */
  async _setPage(page) {
    const inside = this.contains(focused(this))
    this._wantPage = page
    await this._listChanged({ keepPage: true })
    await this.updateComplete
    // The button of the new page is now the mark of the current page.
    if (inside && !this.contains(focused(this))) {
      find(this, ":scope > .dp-body > .dp-footer [aria-current=page]")?.focus()
    }
  }

  /** @param {number} pageSize */
  _setPageSize(pageSize) {
    this._wantPageSize = pageSize
    this._seenPageSize = null
    this._wantPage = 1
    this._listChanged({ keepPage: true })
  }

  /**
   * @param {string} text
   * @param {boolean} [typing]
   */
  _setSearch(text, typing = false) {
    const changed = text !== this._search
    this._search = text
    this._queryChanged(changed, typing)
  }

  /**
   * @param {string} name
   * @param {string} raw
   * @param {boolean} [typing]
   */
  _setFilter(name, raw, typing = false) {
    const changed = raw !== (this._filters[name] ?? "")
    this._filters = { ...this._filters, [name]: raw }
    // A filter that came with a value must stay when the user makes it empty.
    if (!this._addedFilters.includes(name)) {
      this._addedFilters = [...this._addedFilters, name]
    }
    this._queryChanged(changed, typing)
  }

  /**
   * The filters that show: the pinned ones, then those that the user added and those with a
   * value.
   *
   * @param {Resource} resource
   * @returns {{pinned: string[], rest: string[]}}
   */
  _shownFilters(resource) {
    const all = resource.filterFields
    const pins = resource.pinnedFilters
    const pinned = all.filter(
      (name) => pins === true || (Array.isArray(pins) && pins.includes(name)),
    )
    const free = all.filter((name) => !pinned.includes(name))
    const rest = [...this._frequentFilters, ...this._addedFilters].filter((name) =>
      free.includes(name),
    )
    const valued = free.filter((name) => !isBlank(this._filters[name]))

    return { pinned, rest: [...new Set([...rest, ...valued])] }
  }

  /**
   * The key of this panel in the store of the browser, for one kind of thing that it keeps. The
   * key has the name of the panel, so that two resources do not share what they keep.
   *
   * @param {"filters"|"columns"} kind
   */
  _storeKey(kind) {
    const name =
      typeof (/** @type {Merged} */ (this._config).urlState) === "string"
        ? /** @type {Merged} */ (this._config).urlState
        : this.id
    // The key of a record in the path is no part of the name: each record of a nested resource
    // would have a store of its own.
    const path = /** @type {Resource} */ (this._resource).url.replace(
      /\/(\d+|[\da-f]{8}-[\da-f-]{27})(?=\/|$)/gi,
      "/*",
    )

    return `data-panels:${kind}:${name || path}`
  }

  // The columns as the user arranged them, from the store of the browser.
  _readColumns() {
    this._columns = { order: [], hidden: [], shown: [] }
    if (!(/** @type {Resource} */ (this._resource).chooseColumns)) {
      return
    }

    /**
     * @param {*} list
     * @returns {string[]}
     */
    const names = (list) =>
      Array.isArray(list) ? list.filter((name) => typeof name === "string") : []
    try {
      const stored = JSON.parse(localStorage.getItem(this._storeKey("columns")) ?? "null")
      if (isObject(stored)) {
        this._columns = {
          order: names(stored.order),
          hidden: names(stored.hidden),
          shown: names(stored.shown),
        }
      }
    } catch {
      // No store, or text that is no JSON: the columns are those of the configuration.
    }
  }

  /** @param {{order: string[], hidden: string[], shown: string[]}} columns */
  _writeColumns(columns) {
    this._columns = columns
    // A browser can refuse the store, for example in a private window.
    try {
      const key = this._storeKey("columns")
      if (columns.order.length || columns.hidden.length || columns.shown.length) {
        localStorage.setItem(key, JSON.stringify(columns))
      } else {
        localStorage.removeItem(key)
      }
    } catch {
      // The choice then lasts as long as the panel.
    }
  }

  /**
   * The fields of the list in the order of the user, each with its state. A column is out when
   * the user hid it, or when the panel is too narrow for it and the user did not ask for it.
   *
   * @param {Resource} resource
   * @returns {Array<{field: import("../core/resource.js").Field, hidden: boolean}> &
   *   {all?: boolean}}  `all`: every column was out, so the panel shows them all.
   */
  _columnList(resource) {
    const all = resource.listFields
    const { order, hidden, shown } = this._columns
    const first = order.filter((name) => all.includes(name))
    // A field that came to the list after the user moved the columns goes to the end.
    const names = [...new Set([...first, ...all])]
    /** @param {string} name */
    const out = (name) =>
      hidden.includes(name) || (this._narrow.includes(name) && !shown.includes(name))
    // A list with no column shows nothing: then every column shows.
    const none = names.every(out)
    const list = names.map((name) => ({ field: resource.fields[name], hidden: !none && out(name) }))

    return Object.assign(list, { all: none })
  }

  // The label of a field as text, for a name that must agree with what the user sees.
  /** @param {Field} field */
  _labelText(field) {
    // Each cell of the table asks, and the text of a template is work.
    if (!labelTexts.has(field)) {
      const text = labelText(field.label).trim().replace(/\s+/g, " ")
      labelTexts.set(
        field,
        text || humanize(field.name, /** @type {Resource} */ (this._resource).inflections),
      )
    }

    return /** @type {string} */ (labelTexts.get(field))
  }

  /**
   * How many times the user added each filter, in the store of the browser.
   *
   * @param {((uses: Record<string, number>) => void)|null} [change]
   */
  _filterUses(change = null) {
    const key = this._storeKey("filters")
    // A browser can refuse the store, for example in a private window.
    try {
      let uses = {}
      try {
        const stored = JSON.parse(localStorage.getItem(key) ?? "null")
        uses = isObject(stored) ? stored : {}
      } catch {
        // Text that is no JSON: the next count writes over it.
      }
      if (change) {
        change(uses)
        localStorage.setItem(key, JSON.stringify(uses))
      }
      return uses
    } catch {
      return {}
    }
  }

  // The filters that the user adds often show from the start, as the pinned ones do.
  _readFrequent() {
    const limit = Number(/** @type {Resource} */ (this._resource).frequentFilters)
    this._frequentFilters =
      limit > 0
        ? Object.entries(this._filterUses())
            .filter(([, count]) => Number.isInteger(count) && count >= limit)
            .map(([name]) => name)
        : []
  }

  async _toggleFilters() {
    this._filtersOpen = !this._filtersOpen
    this._filterAdd = { text: "", open: false }
    if (!this._filtersOpen) {
      return
    }

    // With no filter to show, the list of the fields tells the user what there is.
    const { pinned, rest } = this._shownFilters(/** @type {Resource} */ (this._resource))
    if (pinned.length || rest.length) {
      return
    }
    this._filterAdd = { text: "", open: true }
    await this.updateComplete
    this._filterNode()?.focus()
  }

  // The input of a filter. With no name: the box that adds a filter. The two kinds of id
  // cannot be the same for any name of a field.
  _filterNode(/** @type {string|null} */ name = null) {
    const id = name === null ? `${this._uid}-addfilter` : `${this._uid}-filter-${name}`

    // The panel can be in a shadow tree, which the document does not search.
    const root = /** @type {Document|ShadowRoot} */ (this.getRootNode())

    return root.getElementById?.(id) ?? null
  }

  /** @param {string} name */
  async _addFilter(name) {
    this._addedFilters = [...this._addedFilters.filter((item) => item !== name), name]
    this._filterAdd = { text: "", open: false }
    if (Number(/** @type {Resource} */ (this._resource).frequentFilters) > 0) {
      this._filterUses((uses) => (uses[name] = Number.isInteger(uses[name]) ? uses[name] + 1 : 1))
    }
    await this.updateComplete
    this._filterNode(name)?.focus()
  }

  /** @param {string} name */
  async _removeFilter(name) {
    const valued = !isBlank(this._filters[name])
    const added = this._addedFilters.includes(name)
    const { [name]: gone, ...filters } = this._filters
    this._filters = filters
    this._addedFilters = this._addedFilters.filter((item) => item !== name)
    this._dropFilterPickers(name)
    // The user does not want a filter here that showed by itself: the count starts again.
    if (this._frequentFilters.includes(name)) {
      this._frequentFilters = this._frequentFilters.filter((item) => item !== name)
      this._filterUses((uses) => delete uses[name])
    } else if (
      added &&
      !valued &&
      Number(/** @type {Resource} */ (this._resource).frequentFilters) > 0
    ) {
      // A filter that the user added and gave no value was of no use: that add does not count.
      this._filterUses((uses) => {
        if (uses[name] > 1) {
          uses[name]--
        } else {
          delete uses[name]
        }
      })
    }
    // The button goes with its filter.
    await this.updateComplete
    ;(this._filterNode() || this._filterToggle())?.focus()
    if (valued) {
      this._listChanged()
    }
  }

  _filterToggle() {
    return find(this, ":scope > .dp-header [data-action=filter]")
  }

  // Forget what the user typed in the box that searches the records of a filter.
  _dropFilterPickers(/** @type {string|null} */ name = null) {
    const start = `${this._uid}-filter-`
    for (const [id, picker] of [...this._pickers]) {
      if (name === null ? id.startsWith(start) : id === start + name) {
        clearTimeout(picker.timer)
        this._pickers.delete(id)
      }
    }
  }

  async _clearFilters() {
    this._filters = {}
    this._heldFilters = {}
    this._addedFilters = []
    this._dropFilterPickers()
    await this.updateComplete
    ;(this._filterNode() || this._filterToggle())?.focus()
    this._listChanged()
  }

  // A record of a list with no primary key has no URL of its own, so the API cannot change it.
  /** @param {Record<string, *>} record */
  _reachable(record) {
    const pk = record[/** @type {Resource} */ (this._resource).pkField]

    return this._isSingular || (!isBlank(pk) && !DOTS.includes(String(pk)))
  }

  /**
   * The URL of a record, or of an action on it. A singular resource has one URL for everything.
   *
   * @param {Record<string, *>|null} record
   * @param {string} [action]
   */
  _recordUrl(record, action = "") {
    const resource = /** @type {Resource} */ (this._resource)
    if (this._isSingular || !record) {
      return collectionUrl(resource, action)
    }

    return memberUrl(resource, record[resource.pkField], action)
  }

  /**
   * Give the files of a write the form that the API takes. A file can fail to read, and so can
   * the function of the page that sends it to a store.
   *
   * @param {Record<string, *>} body
   * @param {Field[]} fields
   * @param {Record<string, *>|null} record
   * @returns {Promise<{body: Record<string, *>|FormData}|{error: string}>}
   */
  async _encode(body, fields, record) {
    /**
     * The records of a subform can have files of their own, and subforms of their own.
     *
     * @param {Field[]} list
     * @param {SubformPlace|null} place
     * @returns {import("../core/upload.js").Subform[]}
     */
    const subformsOf = (list, place) =>
      list
        .filter((field) => field.association?.input === "form")
        .map((field) => {
          const inner = this._subPlace(field, place)
          const own = Object.values(inner.resource.fields)

          return {
            key: /** @type {Association & {nested: NestedWrite}} */ (field.association).nested
              .param,
            name: field.name,
            pk: /** @type {Association} */ (field.association).pk,
            fields: own,
            subforms: inner.path.length < SUBFORM_DEPTH ? subformsOf(own, inner) : [],
          }
        })

    try {
      const names = /** @type {Resource} */ (this._resource).partNames
      return { body: await encodeUploads(body, fields, record, subformsOf(fields, null), names) }
    } catch (error) {
      return { error: reasonOf(error) }
    }
  }

  /**
   * @param {EventOf<HTMLFormElement>} event
   * @param {Record<string, *>|null} record  Null: the form of a new record.
   * @param {*} key  The key of the row, or `PANEL`.
   */
  async _submit(event, record, key) {
    event.preventDefault()

    const setupId = this._setupId
    const resource = /** @type {Resource} */ (this._resource)
    const view = this._getView(key)
    if (!view || view.busy) {
      return
    }

    const fields = formFields(resource, record ? resource.updateFields : resource.createFields)
    const endpoint = record ? resource.endpoints.update : resource.endpoints.create
    const replace = Boolean(record) && endpoint.method === "PUT"
    const { words } = resource
    const { body, errors } = readForm(fields, readInputs(event.target), record, replace, words)
    const nested = this._readSubforms(event.target, fields, this._idOf(key), null, replace)
    Object.assign(body, nested.body)
    Object.assign(errors, nested.errors)
    if (Object.keys(errors).length) {
      this._setView(key, { kind: view.kind, errors })
      return
    }

    // Nothing to save.
    if (record && !Object.keys(body).length) {
      this._cancelForm(key)
      return
    }

    const busy = { ...view, busy: true }
    this._setView(key, busy)
    const values = record ? body : { ...body, ...resource.createValues }
    const encoded = await this._encode(values, fields, record)
    // The user can close the form while the files are read: then nothing is sent.
    if (setupId !== this._setupId || this._getView(key) !== busy) {
      return
    }
    if ("error" in encoded) {
      this._setView(key, { kind: view.kind, message: encoded.error })
      return
    }

    const url = record
      ? this._recordUrl(record, endpoint.path)
      : collectionUrl(resource, endpoint.path)
    const result = await this._request(url, { method: endpoint.method, body: encoded.body })

    if (setupId !== this._setupId) {
      return
    }
    // The user can close the form, or open it again, while the write is in progress.
    const open = this._getView(key) === busy

    if (!result.ok) {
      if (!open) {
        this._alert = { type: "error", message: result.error }
        return
      }

      const parsed = parseErrors(result.data, resource.nonFieldErrorKeys, resource.errorsKey)
      this._setView(key, {
        kind: view.kind,
        message: result.error,
        baseErrors: parsed.base,
        errors: this._subformErrors(fields, this._idOf(key), parsed.fields),
      })
      return
    }

    if (resource.mode === "create") {
      // Start again with an empty form.
      this._view = { kind: "new" }
      this._formKey++
      this._dropPickers(key)
    } else if (open) {
      // The show dialog has the values of its record again, before the list comes.
      if (this._opened === key) {
        this._takeWritten(key, null, result.data)
      }
      await this._closeView(key)
    }
    this._emit("dp-change", { action: record ? "update" : "create", record: result.data })
    await this.refresh()
  }

  /**
   * The fields that the user can change one at a time, out of the form.
   *
   * @param {Resource} resource
   * @returns {Set<string>}
   */
  _inlineNames(resource) {
    if (!resource.can.update) {
      return new Set()
    }

    return new Set(
      formFields(resource, resource.updateFields)
        // A subform needs the room of the full form.
        .filter((field) => field.inlineEdit && field.association?.input !== "form")
        .map((field) => field.name),
    )
  }

  // The record of an open input still lets the user change the field.
  /** @param {Inline} open */
  _inlinePermits(open) {
    const resource = /** @type {Resource} */ (this._resource)
    const record = this._inlineRecord(open)
    // A detail view keeps its full record while an input is open, so the list can be newer.
    const listed = this._listed(open.key)

    return (
      Boolean(record) &&
      this._inlineNames(resource).has(open.field) &&
      this._reachable(/** @type {Record<string, *>} */ (record)) &&
      recordPermits(resource, record, "update") &&
      recordPermits(resource, listed, "update")
    )
  }

  /**
   * The record of a value that the user changes in place, as the place shows it.
   *
   * @param {Inline} inline
   * @returns {Record<string, *>|null}
   */
  _inlineRecord({ key, place }) {
    const records = this._records || []
    if (key === PANEL) {
      return records[0] ?? null
    }

    const listed = this._listed(key) ?? null
    // A detail view can have more of the record than the list (see `fetchRecord`).
    return (place === "detail" && this._full.get(key)?.record) || listed
  }

  /**
   * Open the input of one field. The panel has one such input at a time. What the user typed in
   * another one stays: that input takes the focus.
   *
   * @param {*} key  The key of the row, or `PANEL`.
   * @param {Field} field
   * @param {Inline["place"]} place
   */
  _startInline(key, field, place) {
    const open = this._inline
    if (open && (open.busy || this._inlineDirty)) {
      this._focusId = `${this._idOf(open.key)}-inline-${open.field}`
      this.requestUpdate()
      return
    }
    if (open) {
      this._dropInlinePickers(open.key)
    }

    this._inlineDirty = false
    this._focusId = `${this._idOf(key)}-inline-${field.name}`
    this._inline = { key, field: field.name, place }
  }

  /** @param {*} key  The key of the row, or `PANEL`. */
  _dropInlinePickers(key) {
    const prefix = `${this._idOf(key)}-inline-`
    for (const id of [...this._pickers.keys()]) {
      if (id.startsWith(prefix)) {
        clearTimeout(/** @type {Picker} */ (this._pickers.get(id)).timer)
        this._pickers.delete(id)
      }
    }
  }

  /**
   * A click on a value that the user can change in place opens its input. A click that does
   * other work does not: a click on a link or a button of the value, and the end of a drag,
   * which selects text.
   *
   * @param {MouseEvent} event
   * @param {() => void} start
   */
  _clickValue(event, start) {
    const holder = /** @type {HTMLElement} */ (event.currentTarget)
    const target = /** @type {Element} */ (event.target)
    const press = this._press
    this._press = null
    // A button of the input can close the input. The value shows again before the click of
    // that button comes here, and that click is not for the value: it would open the input
    // again.
    if (!holder.contains(target)) {
      return
    }
    const inner = target.closest(INTERACTIVE)
    if (event.defaultPrevented || (inner && holder.contains(inner))) {
      return
    }
    const own = press?.holder === holder
    const moved = own && Math.hypot(event.clientX - press.x, event.clientY - press.y)
    // A long press of a finger selects text, and some browsers send a click after it.
    // A false is no move: it compares as zero.
    if (/** @type {number} */ (moved) > DRAG || (own && event.timeStamp - press.time >= HOLD_MS)) {
      return
    }
    const selection = this.ownerDocument.getSelection?.()
    const selected = selection && !selection.isCollapsed && String(selection).trim() !== ""
    if (selected && (selection.containsNode?.(holder, true) ?? true)) {
      return
    }

    start()
  }

  /**
   * Save the one field that the user changed in place.
   *
   * @param {EventOf<HTMLFormElement>} event
   * @param {Record<string, *>} record
   * @param {Field} field
   */
  async _submitInline(event, record, field) {
    event.preventDefault()

    const setupId = this._setupId
    const resource = /** @type {Resource} */ (this._resource)
    const open = this._inline
    if (!open || open.busy || open.field !== field.name) {
      return
    }

    const { key } = open
    const inside = this.contains(focused(this))
    const endpoint = resource.endpoints.update
    const inputs = readInputs(event.target)
    let fields = [field]
    // An API that replaces the record needs the other values too.
    if (endpoint.method === "PUT") {
      // The records of a subform go only with the full form, which has their inputs.
      fields = formFields(resource, resource.updateFields).filter(
        (other) => other.association?.input !== "form",
      )
      for (const other of fields) {
        inputs[other.name] ??= toInput(other, record[other.name])
      }
    }

    const all = endpoint.method === "PUT"
    const { body, errors } = readForm(fields, inputs, record, all, resource.words)
    if (Object.keys(errors).length) {
      this._inline = { ...open, errors }
      return
    }
    const input = inputs[field.name]
    const same =
      field.type === "file"
        ? !(/** @type {FileInput} */ (input)?.files?.length) &&
          !(/** @type {FileInput} */ (input)?.removed?.length)
        : input === toInput(field, record[field.name])
    if (same) {
      this._stopInline()
      return
    }

    const busy = { ...open, busy: true }
    this._inline = busy
    const encoded = await this._encode(body, fields, record)
    // The user can close the input while the files are read: then nothing is sent.
    if (setupId !== this._setupId || this._inline !== busy) {
      return
    }
    if ("error" in encoded) {
      this._inline = { ...open, errors: { [field.name]: [encoded.error] } }
      return
    }

    const result = await this._request(this._recordUrl(record, endpoint.path), {
      method: endpoint.method,
      body: encoded.body,
    })

    if (setupId !== this._setupId) {
      return
    }
    const still = this._inline === busy

    if (!result.ok) {
      // The input can be gone, or go with this render: the record can refuse the update by
      // now. The reason then shows above the list.
      if (!still || !this._inlinePermits(open)) {
        this._alert = { type: "error", message: result.error }
        if (still) {
          this._dropInlinePickers(key)
          this._inline = null
          this._inlineDirty = false
          this._keepFocus(inside)
        }
        return
      }

      const parsed = parseErrors(result.data, resource.nonFieldErrorKeys, resource.errorsKey)
      // A field with no key of its own has no errors under one.
      const own =
        parsed.fields[field.name] ||
        parsed.fields[/** @type {string} */ (field.association?.param)] ||
        []
      this._inline = {
        ...open,
        // The other fields have no input here, so show their errors with this one.
        errors: { [field.name]: own.length ? own : [result.error, ...parsed.base] },
      }
      return
    }

    if (still) {
      this._dropInlinePickers(key)
      this._inline = null
    }
    this._takeWritten(key, field, result.data)
    this._emit("dp-change", { action: "update", record: result.data })
    await this.refresh()
    await this.updateComplete
    if (still && inside && !this.contains(focused(this))) {
      this._focusValue(open)
    }
  }

  /**
   * Show the new value at once, when the answer of the write is the record. The record comes
   * again after the list does.
   *
   * @param {*} key  The key of the row, or `PANEL`.
   * @param {Field|null} field  The one field of the write, or null for the write of a form.
   * @param {*} data  The answer of the write.
   */
  _takeWritten(key, field, data) {
    const pk = /** @type {Resource} */ (this._resource).pkField
    // The answer is the record when it has the field, or the key of a record.
    if (!isObject(data) || !(field ? field.name in data : !isBlank(data[pk]))) {
      return
    }

    /** @param {Record<string, *>} record */
    const same = (record) => isBlank(data[pk]) || String(data[pk]) === String(record[pk])
    // The key of the row stays, also when the answer has a blank in its place.
    /** @param {Record<string, *>} record */
    const taken = (record) => ({
      ...record,
      ...data,
      ...(pk in record ? { [pk]: record[pk] } : {}),
    })
    const full = this._full.get(key)
    if (full?.record && same(full.record)) {
      full.record = taken(full.record)
    }
    this._records = (this._records || []).map((record, i) => {
      const own = key === PANEL ? i === 0 : this._keyOf(record, i) === key
      return own && same(record) ? taken(record) : record
    })
    // With `clientSide`, the record of the show dialog can be on another page of the list.
    if (this._all && key === this._opened) {
      this._all = this._all.map((record) =>
        !isBlank(record[pk]) && record[pk] === key && same(record) ? taken(record) : record,
      )
    }
  }

  /**
   * Close the input of one field, and give the focus back to its value.
   *
   * @param {boolean} [closed]  The dialog of the field closed by itself, for the Escape
   *   key. It had the focus, and the browser took the focus away before it said so.
   */
  async _stopInline(closed = false) {
    const open = this._inline
    if (!open) {
      return
    }

    const inside = closed || this.contains(focused(this))
    this._dropInlinePickers(open.key)
    this._inline = null
    await this.updateComplete
    if (inside && !this.contains(focused(this))) {
      this._focusValue(open)
    }
  }

  /**
   * Ask the user a question with the answers yes and no.
   *
   * @param {string} message
   * @param {object} options
   * @param {string} options.label  The words of the button that says yes.
   * @param {boolean} [options.danger]
   * @param {string} options.action  The name of the action that asks.
   * @param {Record<string, *>[]} options.records  The records of the action.
   * @param {string|null} [options.permit]  The action that each record must still permit.
   * @param {boolean} [options.reach]  Each record must still have a URL.
   * @returns {Promise<Record<string, *>[]|null>}  With a yes: the records as the list has them
   *   now. Null with a no, and when the action can no longer go on.
   */
  async _ask(message, { label, danger = false, action, records, permit = null, reach = true }) {
    const setupId = this._setupId
    const custom = /** @type {Resource} */ (this._resource).confirm
    // One question at a time: a new question is a "no" to the old one.
    this._answer(false)
    const id = ++this._askId
    const current = () => setupId === this._setupId && id === this._askId

    let yes = false
    if (custom) {
      try {
        yes = await custom(message, { action, records, panel: this })
      } catch (error) {
        if (current()) {
          this._alert = { type: "error", message: reasonOf(error) }
        }
      }
    } else {
      const inside = this.contains(focused(this))
      yes = await new Promise((resolve) => {
        this._question = { message, label, danger, inside, resolve }
      })
    }
    // The panel can have another source, or a newer question, by now.
    if (!yes || !current()) {
      return null
    }

    // The list can load again while the user reads the question.
    const now = this._current(records)
    if (!now || (permit && !this._permitsAll(now, permit, reach))) {
      this._alert = {
        type: "warning",
        message: this._t("The records changed, so nothing was done."),
      }
      this._keepFocus(true)
      return null
    }

    return now
  }

  /**
   * The records as the list has them now, or null when one of them is gone.
   *
   * @param {Record<string, *>[]} records
   * @returns {Record<string, *>[]|null}
   */
  _current(records) {
    const pk = /** @type {Resource} */ (this._resource).pkField
    /**
     * @param {Record<string, *>} record
     * @returns {(item: Record<string, *>) => boolean}
     */
    const same = (record) => (item) =>
      isBlank(record[pk])
        ? JSON.stringify(item) === JSON.stringify(record)
        : item[pk] === record[pk]
    // The record of the show dialog can be on another page of the list.
    const away = this._opened === undefined ? null : this._recordOf(this._opened)
    const known = away ? [...this.records, away] : this.records
    const now = records.map((record) =>
      this._isSingular ? this.records[0] : known.find(same(record)),
    )

    return now.every(Boolean) ? /** @type {Record<string, *>[]} */ (now) : null
  }

  /** @param {boolean} yes */
  _answer(yes) {
    const question = this._question
    if (!question) {
      return
    }

    this._question = null
    // The browser gives the focus back to the button that asked. That button can be gone.
    /** @type {HTMLDialogElement|null} */
    const dialog = this.querySelector(":scope > dialog.dp-confirm")
    dialog?.close?.()
    this._keepFocus(question.inside)
    question.resolve(yes)
  }

  /**
   * @param {Record<string, *>} record
   * @param {*} key  The key of the row, or `PANEL`.
   */
  async _delete(record, key) {
    const inside = this.contains(focused(this))
    const setupId = this._setupId
    const leaves = this._leaves
    const sure = await this._ask(this._t("Are you sure you want to delete this record?"), {
      label: this._t("Delete"),
      danger: true,
      action: "delete",
      records: [record],
      permit: "delete",
    })
    if (!sure || this._gone(setupId, leaves)) {
      return
    }

    record = sure[0]
    const endpoint = /** @type {Resource} */ (this._resource).endpoints.delete
    this._busy = true
    const result = await this._request(this._recordUrl(record, endpoint.path), {
      method: endpoint.method,
    })
    if (setupId !== this._setupId) {
      return
    }

    if (!result.ok) {
      this._busy = false
      this._alert = { type: "error", message: result.error }
      return
    }

    this._setView(key, null)
    this._emit("dp-change", { action: "delete", record })
    await this.refresh()
    await this._keepFocus(inside)
  }

  /**
   * @param {Record<string, *>[]} records
   * @param {string} action
   * @param {boolean} [reach]  False for an action with code of its own: it needs no URL.
   */
  _permitsAll(records, action, reach = true) {
    return records.every(
      (record) =>
        (!reach || this._reachable(record)) &&
        recordPermits(/** @type {Resource} */ (this._resource), record, action),
    )
  }

  async _deleteSelected() {
    const selected = this.selected
    if (!selected.length || !this._permitsAll(selected, "delete")) {
      return
    }

    const inside = this.contains(focused(this))
    const setupId = this._setupId
    const leaves = this._leaves
    const question = this._n(
      "Are you sure you want to delete 1 record?",
      "Are you sure you want to delete {count} records?",
      { count: selected.length },
    )
    const records = await this._ask(question, {
      label: this._t("Delete"),
      danger: true,
      action: "delete",
      records: selected,
      permit: "delete",
    })
    if (!records || this._gone(setupId, leaves)) {
      return
    }

    const { delete: endpoint, deleteMany } = /** @type {Resource} */ (this._resource).endpoints
    this._busy = true
    if (deleteMany) {
      return this._deleteMany(deleteMany, records, setupId, leaves, inside)
    }

    let done = 0
    /** @type {string|null} */
    let failure = null
    for (const record of records) {
      const result = await this._request(this._recordUrl(record, endpoint.path), {
        method: endpoint.method,
      })
      if (setupId !== this._setupId) {
        return
      }
      if (!result.ok) {
        failure = result.error
        break
      }
      done++
      this._emit("dp-change", { action: "delete", record })
      if (await this._left(setupId, leaves)) {
        return
      }
    }

    const result = { done, count: records.length, error: failure }
    this._alert = failure
      ? {
          type: "error",
          message: this._n(
            "Deleted {done} of 1 record. {error}",
            "Deleted {done} of {count} records. {error}",
            result,
          ),
        }
      : {
          type: "success",
          message: this._n("Deleted 1 record.", "Deleted {count} records.", { count: done }),
        }
    // With no record deleted, the list is as it was.
    if (!done) {
      this._busy = false
      return
    }
    await this.refresh()
    await this._keepFocus(inside)
  }

  /**
   * Delete the records with one request to the list (see the `deleteMany` endpoint).
   *
   * @param {{method: string, path: string, body: Function|null}} endpoint
   * @param {Record<string, *>[]} records
   * @param {number} setupId
   * @param {number} leaves  The value of `_leaves` before the question.
   * @param {boolean} inside  The focus was in the panel.
   */
  async _deleteMany(endpoint, records, setupId, leaves, inside) {
    const resource = /** @type {Resource} */ (this._resource)
    const pk = resource.pkField
    const keys = records.map((record) => record[pk])
    let body = keys
    try {
      body = endpoint.body ? endpoint.body(keys, records) : keys
    } catch (error) {
      // The `body` function of the page failed. No request went, so the list is as it was.
      this._alert = { type: "error", message: reasonOf(error) }
      this._busy = false
      return
    }

    const url = collectionUrl(resource, endpoint.path)
    const result = await this._request(url, { method: endpoint.method, body })
    if (setupId !== this._setupId) {
      return
    }

    // An API can delete some of the records, and say which it could not: Rails REST Framework
    // gives each of those its errors.
    /** @type {*[]|null} */
    const answered = result.ok && Array.isArray(result.data?.records) ? result.data.records : null
    const failed = (answered || []).filter((item) => isObject(item) && hasErrors(item.errors))
    const gone = records.filter(
      (record) => !failed.some((item) => String(item[pk]) === String(record[pk])),
    )
    if (!result.ok) {
      this._alert = { type: "error", message: result.error }
    } else if (failed.length) {
      const said = parseErrors({ errors: failed[0].errors }, resource.nonFieldErrorKeys)
      const error = [...said.base, ...Object.values(said.fields).flat()].join(" ")
      const counts = { done: gone.length, count: records.length, error }
      this._alert = {
        type: "error",
        message: this._n(
          "Deleted {done} of 1 record. {error}",
          "Deleted {done} of {count} records. {error}",
          counts,
        ),
      }
    } else {
      this._alert = {
        type: "success",
        message: this._n("Deleted 1 record.", "Deleted {count} records.", {
          count: records.length,
        }),
      }
    }

    if (result.ok) {
      gone.forEach((record) => this._emit("dp-change", { action: "delete", record }))
      if (await this._left(setupId, leaves)) {
        return
      }
    }
    // After a refusal, the panel does not know what the API did: the list tells.
    await this.refresh()
    await this._keepFocus(inside)
  }

  /**
   * Did the panel leave the page, or get another source, since the caller read these values? A
   * panel that left and came back counts too: what it began before is over.
   *
   * @param {number} setupId
   * @param {number} leaves  The value of `_leaves` then.
   */
  _gone(setupId, leaves) {
    return setupId !== this._setupId || leaves !== this._leaves || !this.isConnected
  }

  /**
   * After a write of a row of writes: is the panel gone (see `_gone`)? The page can take it
   * away, or give it another source, when it hears of the write. A change of the source counts
   * only at the next update of the element, so this waits for it.
   *
   * @param {number} setupId
   * @param {number} leaves  The value of `_leaves` before the question of the writes.
   */
  async _left(setupId, leaves) {
    await this.updateComplete
    if (!this._gone(setupId, leaves)) {
      return false
    }
    // The rest of the writes does not go. A panel that is still this one is free again, and
    // loads its records: now, or when it returns.
    if (setupId === this._setupId) {
      this._busy = false
      this.refresh()
    }

    return true
  }

  /**
   * @param {Action} action
   * @param {Record<string, *>[]|null} records  The records to act on. Null for an action on the
   *   collection.
   */
  async _runAction(action, records = null) {
    const reach = !action.run
    if (records && !this._permitsAll(records, action.name, reach)) {
      return
    }
    const inside = this.contains(focused(this))
    const setupId = this._setupId
    const leaves = this._leaves
    if (action.confirm) {
      const sure = await this._ask(action.confirm, {
        label:
          action.label ??
          humanize(action.name, /** @type {Resource} */ (this._resource).inflections),
        danger: action.danger,
        action: action.name,
        records: records || [],
        permit: records ? action.name : null,
        reach,
      })
      // The page can take the panel away just after the answer.
      if (!sure || this._gone(setupId, leaves)) {
        return
      }
      records &&= sure
    }

    const method = (action.method || "POST").toUpperCase()
    const record = records?.length === 1 ? records[0] : null
    // A `GET` changes nothing, so the records on screen stay right.
    const changes = action.refresh ?? (Boolean(action.run) || method !== "GET")
    /** @param {Record<string, *>[]} done  The records that the action ran on. */
    const changed = async (done) => {
      this._emit("dp-change", { action: action.name, record, records: done })
      await this.refresh()
      await this._keepFocus(inside)
    }
    this._busy = true

    let message = null
    if (action.run) {
      try {
        message = await action.run({ record, records: records || [], panel: this })
      } catch (error) {
        if (setupId === this._setupId) {
          this._busy = false
          this._alert = { type: "error", message: reasonOf(error) }
        }
        return
      }
    } else {
      const targets = records || [null]
      for (const [i, target] of targets.entries()) {
        // The code of the page ran between two records, in the `fetch` or `headers` option.
        if (i && (await this._left(setupId, leaves))) {
          return
        }
        const url = this._recordUrl(target, action.path ?? action.name)
        const result = await this._request(url, { method })
        if (setupId !== this._setupId) {
          return
        }
        if (!result.ok) {
          const message =
            targets.length > 1
              ? this._n(
                  "Done for {done} of 1 record. {error}",
                  "Done for {done} of {count} records. {error}",
                  { done: i, count: targets.length, error: result.error },
                )
              : result.error
          this._busy = false
          this._alert = { type: "error", message }
          // The records that the action did change are no longer right on screen.
          if (i && changes) {
            await changed(/** @type {Record<string, *>[]} */ (records).slice(0, i))
          }
          return
        }
        message = method === "GET" ? describe(result.data) : result.data?.message
      }
    }
    if (setupId !== this._setupId) {
      return
    }

    this._busy = false
    this._alert =
      typeof message === "string" && message
        ? { type: method === "GET" && !action.run ? "info" : "success", message }
        : null

    if (changes) {
      await changed(records || [])
    }
  }

  // What the API said of the records of one URL: each record by its primary key, and the list
  // that each search gave. Every input and every table cell that uses the URL shares this.
  /** @param {string} src */
  _optionsOf(src) {
    let entry = this._options.get(src)
    if (!entry) {
      entry = { known: new Map(), lists: new Map(), long: false, asked: new Map() }
      this._options.set(src, entry)
    }

    return entry
  }

  /**
   * Load the records that the input of an association offers, once for each search.
   *
   * @param {Field} field
   * @param {string} [search]
   */
  _loadOptions(field, search = "") {
    const { src, pk } = /** @type {Association & {src: string}} */ (field.association)
    const entry = this._optionsOf(src)
    let list = entry.lists.get(search)
    // A list that did not come is asked for again, but not at once: each answer gives a render.
    if (list && !(list.failed && Date.now() - list.failed > RETRY_MS)) {
      return list
    }

    list = { records: [], loading: true, failed: 0 }
    entry.lists.set(search, list)
    const searches = [...entry.lists.keys()].filter(Boolean)
    if (searches.length > MAX_SEARCHES) {
      entry.lists.delete(searches[0])
    }

    const setupId = this._setupId
    const resource = /** @type {Resource} */ (this._resource)
    const state = { sort: [], page: null, pageSize: null }
    this._request(src, { query: { [resource.searchParam]: search } }).then((result) => {
      if (setupId !== this._setupId) {
        return
      }

      const found = result.ok ? parseList(result.data, { ...resource, singular: false }, state) : {}
      list.records = found.records || []
      list.loading = false
      list.failed = result.ok ? 0 : Date.now()
      // The API has more records than it sent, so the input gets a search box.
      entry.long ||= Boolean(found.page?.hasNext)
      for (const record of list.records) {
        entry.known.set(String(record[pk]), record)
      }
      this._trimKnown(entry)
      this.requestUpdate()
      this._keepPickerFocus()
      this._keepFilterFocus()
    })

    return list
  }

  // The records of an association decide the control of its filter: a list, or a box that
  // searches. The new control takes the focus of the one that it replaces.
  async _keepFilterFocus() {
    const active = focused(this)
    /** @type {HTMLElement|null|undefined} */
    const filter = active?.closest?.(".dp-filter")
    if (!filter || filter.closest("data-panel") !== this) {
      return
    }

    await this.updateComplete
    if (!(/** @type {HTMLElement} */ (active).isConnected)) {
      this._filterNode(filter.dataset.filter)?.focus()
    }
  }

  // A page that stays open for days must not keep every record that a search found. The oldest
  // go first, and the panel can ask for one of them again.
  /** @param {Options} entry */
  _trimKnown(entry) {
    // A list that came whole does not grow, and the panel cannot ask for one of its records.
    if (!entry.long) {
      return
    }
    for (const key of entry.known.keys()) {
      if (entry.known.size <= MAX_KNOWN) {
        break
      }
      entry.known.delete(key)
      entry.asked.delete(key)
    }
  }

  // New results can take away the result that has the focus. The search box takes the focus
  // then, with its results open.
  async _keepPickerFocus() {
    const option = focused(this)
    if (!option?.matches?.(".dp-options [role=option]") || option.closest("data-panel") !== this) {
      return
    }

    const search = find(option.closest(".dp-picker"), ".dp-picker-search")
    await this.updateComplete
    if (option.isConnected || !search?.isConnected) {
      return
    }
    search.focus()
    this._openPicker(
      /** @type {string} */ (search.getAttribute("aria-controls")).replace(/-list$/, ""),
      true,
    )
  }

  /**
   * The words for an associated record that the API names only by its primary key.
   *
   * @param {Field} field
   * @param {*} id
   */
  _optionLabel(field, id) {
    const association = field.association
    if (!association?.src) {
      return String(id)
    }

    const list = this._loadOptions(field)
    const entry = this._optionsOf(association.src)
    const record = entry.known.get(String(id))
    if (record) {
      return summarize(field, record)
    }

    // The first page of a long list does not have every record, so ask for this one.
    if (!list.loading && entry.long) {
      this._loadOption(field, id)
    }

    return `#${id}`
  }

  /**
   * Ask the API for one associated record, to show its name in place of its key.
   *
   * @param {Field} field
   * @param {*} id
   */
  _loadOption(field, id) {
    const { src, pk } = /** @type {Association & {src: string}} */ (field.association)
    const entry = this._optionsOf(src)
    const key = String(id)
    // `asked` has the time after which a lookup that failed can go again. With no time, the
    // lookup goes: undefined compares as false.
    const again = entry.asked.get(key)
    if (/** @type {number} */ (again) > Date.now() || DOTS.includes(key)) {
      return
    }
    if (again === undefined && entry.asked.size >= MAX_LOOKUPS) {
      return
    }
    entry.asked.set(key, Infinity)

    const path = src.split("#")[0].split("?")[0]
    const url = memberUrl({ url: path.replace(/\/+$/, ""), trailingSlash: path.endsWith("/") }, id)
    const setupId = this._setupId
    this._request(url).then((result) => {
      if (setupId !== this._setupId) {
        return
      }
      if (!result.ok || !isObject(result.data)) {
        // The server had trouble: a later render asks again. No record is a final answer.
        if (result.status === 0 || result.status >= 500) {
          entry.asked.set(key, Date.now() + RETRY_MS)
        }
        return
      }
      entry.known.set(String(result.data[pk] ?? id), result.data)
      this._trimKnown(entry)
      this.requestUpdate()
    })
  }

  // The state of one input of an association: what the user typed in its search box, what the
  // user chose, and the list that it showed last.
  /** @param {string} id */
  _picker(id) {
    let picker = this._pickers.get(id)
    if (!picker) {
      picker = {
        text: "",
        search: "",
        picks: new Map(),
        list: null,
        // For an input that searches: the keys that the user chose (null until the user
        // changes the choice), the keys of the record, and whether the results show.
        chosen: null,
        base: [],
        open: false,
        // For a subform: its records.
        items: null,
        count: 0,
      }
      this._pickers.set(id, picker)
    }

    return picker
  }

  /**
   * What the input of an association offers: the records that the field holds now, those that
   * the user chose, and those that the API lists.
   *
   * @param {Field} field
   * @param {string} id  The id of the input.
   * @param {Record<string, *>|null} record  The record under edit.
   */
  _pickerState(field, id, record) {
    const association = /** @type {Association} */ (field.association)
    const picker = this._picker(id)
    const selectable = Boolean(association.src && association.select)

    if (selectable) {
      const list = this._loadOptions(field, picker.search)
      // While a search loads, the input keeps the list that it has.
      if (!list.loading || !picker.list) {
        picker.list = list
      }
    }

    const listed = new Map(
      (picker.list?.records || []).map((item) => [
        JSON.stringify(item[association.pk]),
        summarize(field, item),
      ]),
    )

    // A new record starts with the default of the field.
    const current = record ? record[field.name] : field.default

    // The list can be one page, or the result of a search, so the records in use may not be in it.
    const others = new Map()
    for (const item of [].concat(current ?? [])) {
      const pk = isObject(item) ? item[association.pk] : item
      if (!isBlank(pk) && !listed.has(JSON.stringify(pk))) {
        const label = isObject(item) ? summarize(field, item) : this._optionLabel(field, pk)
        others.set(JSON.stringify(pk), label)
      }
    }
    for (const [value, label] of picker.picks) {
      if (!listed.has(value)) {
        others.set(value, label)
      }
    }

    // Until the user changes the choice, it is that of the record: a refresh can change the
    // record under an open form.
    picker.base = associationIds(field, current).map((pk) => JSON.stringify(pk))
    const names = new Map([...others, ...listed])

    return {
      items: [...others, ...listed].map(([value, label]) => ({ value, label })),
      text: picker.text,
      searchable: selectable && this._optionsOf(/** @type {string} */ (association.src)).long,
      loading: Boolean(picker.list?.loading),
      // For an input that searches.
      chosen: (picker.chosen ?? picker.base).map((value) => ({
        value,
        label: names.get(value) ?? this._optionLabel(field, JSON.parse(value)),
      })),
      results: [...listed].map(([value, label]) => ({ value, label })),
      open: picker.open,
    }
  }

  /**
   * An input that searches keeps its choice here, not in the page: the results come and go.
   *
   * @param {Field} field
   * @param {string} id
   * @param {{value: string, label: string}} item
   */
  _choose(field, id, item) {
    const picker = this._picker(id)
    const chosen = picker.chosen ?? picker.base
    picker.picks.set(item.value, item.label)
    if (!(/** @type {Association} */ (field.association).many)) {
      this._setChosen(picker, [item.value])
      picker.open = false
      // The search is over: the next one starts with every record.
      clearTimeout(picker.timer)
      picker.text = ""
      picker.search = ""
    } else if (chosen.includes(item.value)) {
      this._setChosen(
        picker,
        chosen.filter((value) => value !== item.value),
      )
    } else {
      this._setChosen(picker, [...chosen, item.value])
    }
    picker.onChange?.(picker.chosen ?? picker.base)
    this.requestUpdate()
  }

  /**
   * @param {string} id
   * @param {string} value
   */
  _unchoose(id, value) {
    const picker = this._picker(id)
    this._setChosen(
      picker,
      (picker.chosen ?? picker.base).filter((other) => other !== value),
    )
    picker.onChange?.(picker.chosen ?? picker.base)
    this.requestUpdate()
  }

  /**
   * The user who goes back to the choice of the record has no choice of their own: the input
   * follows the record again.
   *
   * @param {Picker} picker
   * @param {string[]} chosen
   */
  _setChosen(picker, chosen) {
    const base = picker.base
    const same = chosen.length === base.length && chosen.every((value) => base.includes(value))
    picker.chosen = same ? null : chosen
  }

  /**
   * @param {string} id
   * @param {boolean} open
   */
  _openPicker(id, open) {
    const picker = this._picker(id)
    if (picker.open !== open) {
      picker.open = open
      this.requestUpdate()
    }
  }

  /**
   * @param {string} id
   * @param {string} text
   */
  _searchPicker(id, text) {
    const picker = this._picker(id)
    picker.text = text
    clearTimeout(picker.timer)
    picker.timer = setTimeout(() => {
      picker.search = text.trim()
      this.requestUpdate()
      this._keepPickerFocus()
    }, TYPING_MS)
  }

  /**
   * Keep what the user chose, so that a search for other records does not remove it.
   *
   * @param {string} id
   * @param {HTMLSelectElement|HTMLInputElement} target  The list, or one of the checkboxes.
   */
  _notePick(id, target) {
    const picks = this._picker(id).picks
    if (target.tagName === "SELECT") {
      picks.clear()
      const option = /** @type {HTMLSelectElement} */ (target).selectedOptions?.[0]
      if (option?.value) {
        picks.set(option.value, option.textContent.trim())
      }
    } else if (target.type === "checkbox" && /** @type {HTMLInputElement} */ (target).checked) {
      picks.set(target.value, target.closest("label")?.textContent.trim() || target.value)
    } else if (target.type === "checkbox") {
      picks.delete(target.value)
    }
  }

  /** @param {*} key  The key of the row, or `PANEL`. */
  _dropPickers(key) {
    const prefix = `${this._idOf(key)}-`
    for (const id of [...this._pickers.keys()]) {
      if (id.startsWith(prefix)) {
        clearTimeout(/** @type {Picker} */ (this._pickers.get(id)).timer)
        this._pickers.delete(id)
      }
    }
  }

  /**
   * @param {Field} field
   * @param {string} id  The id of the input of the field.
   */
  _renderCreateButton(field, id) {
    return this._button({
      label: this._t("New {record}", { record: this._createConfig(field).recordTitle }),
      icon: "plus",
      onClick: () => this._openCreate(field, id),
    })
  }

  // The configuration of the panel that makes a new associated record: what this panel hands
  // down, then what the page registered for the resource, then what the association says.
  /** @param {Field} field */
  _createConfig(field) {
    const association = /** @type {Association & {create: Record<string, *>}} */ (field.association)
    const src = association.create.src ?? association.src

    return layerConfig(
      inheritedConfig(/** @type {Resource} */ (this._resource), src),
      { recordTitle: this._labelText(field) },
      registered(/** @type {Resource} */ (this._resource).resources, src),
      association.create,
      { src, mode: "create" },
    )
  }

  /**
   * Where the records of a subform are: the description of those records, and the names of
   * the fields from the record of the panel to them. A subform can be in a record of another
   * subform.
   *
   * @param {Field} field  The field of the subform.
   * @param {SubformPlace|null} [owner]  The place of the records that have the field. Null:
   *   the records of the panel.
   * @returns {SubformPlace}
   */
  _subPlace(field, owner = null) {
    const path = [...(owner?.path ?? []), field.name]

    return {
      resource: this._subResource(
        field,
        owner?.resource ?? /** @type {Resource} */ (this._resource),
        path,
      ),
      path,
    }
  }

  /**
   * The description of the records that a subform edits: from the configuration, from a record
   * of the association, and from the API when the association has a URL.
   *
   * @param {Field} field  The field of the subform.
   * @param {Resource} owner  The description of the records that have the field.
   * @param {string[]} path  See `SubformPlace`.
   * @returns {Resource}
   */
  _subResource(field, owner, path) {
    const name = path.join("/")
    const cached = this._subResources.get(name)
    if (cached) {
      // A record of the association can come later, with the full record of a row.
      if (!cached.sample && (cached.sample = this._subSample(path))) {
        cached.resource = buildResource(cached.config, cached.schema, cached.sample)
      }
      return cached.resource
    }

    const association = /** @type {Association} */ (field.association)
    const src = association.src ?? owner.src
    const config = mergeConfig(
      defaults,
      inheritedConfig(owner, src),
      { recordTitle: this._labelText(field) },
      // With no URL of its own, only the API of this record says what an associated record has.
      !association.src && association.fields ? { fields: association.fields } : {},
      // The key tells the records apart: the form does not ask for it. The API at a URL of
      // the association can name the key itself.
      association.src && association.pk === "id" ? {} : { pkField: association.pk },
      // What the page registered for the resource of the association.
      association.src ? registered(owner.resources, src) : null,
      association.form || {},
      { src },
    )
    const sample = this._subSample(path)
    const entry = {
      config,
      schema: /** @type {ResourceSchema|null} */ (null),
      sample,
      resource: buildResource(config, null, sample),
    }
    this._subResources.set(name, entry)

    if (association.src && config.schema !== false) {
      const setupId = this._setupId
      this._loadSchema(config, entry.resource).then((schema) => {
        if (schema && setupId === this._setupId) {
          entry.schema = schema
          entry.resource = buildResource(config, schema, entry.sample)
          this.requestUpdate()
        }
      })
    }

    return entry.resource
  }

  /**
   * A record of the association, to tell the types of its fields.
   *
   * @param {string[]} path  See `SubformPlace`.
   * @returns {Record<string, *>|null}
   */
  _subSample(path) {
    const full = [...this._full.values()].map((entry) => entry.record).filter(Boolean)
    let records = [...(this._records || []), ...full]
    for (const name of path) {
      records = records.flatMap((record) => record[name] ?? []).filter(isObject)
    }

    return records[0] ?? null
  }

  /**
   * The inputs of one record of a subform.
   *
   * @param {SubformPlace} place  Where the records of the subform are.
   * @param {Field} field  The field of the subform.
   * @param {Record<string, *>|null} record
   */
  _subFields(place, field, record) {
    const { foreignKey } = /** @type {Association} */ (field.association)
    const sub = place.resource

    return formFields(sub, record ? sub.updateFields : sub.createFields).filter(
      (item) =>
        item.name !== sub.pkField &&
        // The record that holds the subform is the owner, so the subform does not ask for it.
        (!foreignKey || (item.name !== foreignKey && item.association?.param !== foreignKey)) &&
        // A form stays readable with a few levels of subforms, and a resource that has a
        // subform for its own records must end.
        (item.association?.input !== "form" || place.path.length < SUBFORM_DEPTH) &&
        // A record inside a write has a place for a file as a value of JSON (see `upload`).
        // A form of parts has a name for it only with brackets (see `partNames`).
        (item.type !== "file" ||
          item.upload !== "multipart" ||
          /** @type {Resource} */ (this._resource).partNames === "brackets"),
    )
  }

  /**
   * The records of a subform: those of the record under edit, and those that the user added.
   *
   * @param {Field} field
   * @param {string} id
   * @param {Record<string, *>|null} record  The record under edit.
   */
  _subItems(field, id, record) {
    const picker = this._picker(id)
    const { pk } = /** @type {Association} */ (field.association)
    const old = picker.items || []
    const kept = old.filter((item) => item.record)

    // A refresh can change the records under an open form. Each record that is still there
    // keeps what the user did to it. A record that is gone takes its form with it.
    const saved = []
      .concat(record?.[field.name] ?? [])
      .filter(isObject)
      .map((current, i) => {
        const item = isBlank(current[pk])
          ? kept[i]
          : kept.find(
              (other) => /** @type {Record<string, *>} */ (other.record)[pk] === current[pk],
            )
        if (!item) {
          return { uid: ++picker.count, record: current, removed: false }
        }
        item.record = current
        return item
      })
    const added = old.filter((item) => !item.record)
    // One record: the record that the user added takes the place of any that a refresh brings.
    if (!(/** @type {Association} */ (field.association).many) && added.length) {
      saved.forEach((item) => (item.removed = true))
    }
    picker.items = [...saved, ...added]

    return picker.items
  }

  /**
   * A form for each record of an association, in the form of the record that holds them.
   *
   * @param {Field} field
   * @param {string} id
   * @param {Record<string, *>|null} record  The record under edit.
   * @param {Record<string, string[]>} errors  The errors of the form.
   * @param {SubformPlace|null} [owner]  For a subform in a record of another subform: the
   *   place of that record.
   */
  _renderSubform(field, id, record, errors, owner = null) {
    const { nested, many } = /** @type {Association & {nested: NestedWrite}} */ (field.association)
    const place = this._subPlace(field, owner)
    const sub = place.resource
    const picker = this._picker(id)
    const items = this._subItems(field, id, record)
    const title = sub.recordTitle
    const active = items.some((item) => !item.removed)

    /**
     * Change the records, then give the focus to what the change left in its place: the
     * first of the given elements that the user can use. A record that is removed keeps its
     * inputs, out of sight.
     *
     * @param {SubformItem[]} next
     * @param {...string} selectors
     */
    const change = async (next, ...selectors) => {
      picker.items = next
      this.requestUpdate()
      await this.updateComplete
      const root = [...this.querySelectorAll("[data-dp-sub]")].find((item) => item.id === id)
      const found = /** @type {Array<HTMLElement & {disabled?: boolean}>} */ (
        selectors.flatMap((selector) => [...(root?.querySelectorAll(selector) ?? [])])
      )
      /** @param {HTMLElement & {disabled?: boolean}} node */
      const usable = (node) => !node.disabled && !node.closest("[hidden], fieldset[disabled]")
      found.find(usable)?.focus()
    }
    // The first input of a record, else its first button: a record can have only subforms.
    /** @param {number} uid */
    const inputs = (uid) => [
      `:scope > [data-dp-item="${uid}"] :is(${CONTROLS})`,
      `:scope > [data-dp-item="${uid}"] button`,
    ]
    const add = () => {
      const uid = ++picker.count
      change([...items, { uid, record: null, removed: false }], ...inputs(uid))
    }
    /** @param {SubformItem} item */
    const remove = (item) =>
      item.record
        ? change(
            items.map((other) => (other === item ? { ...item, removed: true } : other)),
            `:scope > [data-dp-item="${item.uid}"] button`,
            ":scope > .dp-subform-add button",
          )
        : change(
            items.filter((other) => other !== item),
            ":scope > .dp-subform-add button",
          )
    /** @param {SubformItem} item */
    const restore = (item) =>
      change(
        items.map((other) => (other === item ? { ...item, removed: false } : other)),
        ...inputs(item.uid),
      )

    // The API names the field of a record, but not always the record.
    const loose = Object.entries(errors).filter(([key]) => key.startsWith(`${field.name}.`))
    const problems = loose
      .filter(([key]) => !key.startsWith(`${field.name}.#`))
      .flatMap(([key, messages]) => {
        const where = this._errorLabels(place, key.slice(field.name.length + 1).split("."))
        return messages.map((message) => `${where}: ${message}`)
      })

    return html`<div
      class="dp-subform"
      id=${id}
      role="group"
      aria-label=${this._labelText(field)}
      data-dp-sub=${field.name}
    >
      ${
        problems.length
          ? html`<div class="dp-invalid-text">
              ${problems.map((problem) => html`<div>${problem}</div>`)}
            </div>`
          : nothing
      }
      ${repeat(
        items,
        (item) => item.uid,
        (item) => {
          const name = item.record
            ? summarize(field, item.record) || title
            : this._t("New {record}", { record: title })
          const prefix = `${field.name}.#${item.uid}.`
          const itemErrors = Object.fromEntries(
            loose
              .filter(([key]) => key.startsWith(prefix))
              .map(([key, messages]) => [key.slice(prefix.length), messages]),
          )
          // Without a way to tell the API, a record that the API has cannot go.
          const removable = !item.record || nested.destroyKey || nested.replace
          const subFields = this._subFields(place, field, item.record)
          // An error of the record itself, or of a field that has no input here. A subform of
          // the record shows the errors of its own records.
          const shown = new Set(subFields.flatMap((one) => [one.name, one.association?.param]))
          const inner = subFields
            .filter((one) => one.association?.input === "form")
            .map((one) => `${one.name}.`)
          const others = Object.entries(itemErrors)
            .filter(([key]) => !inner.some((prefix) => key.startsWith(prefix)) || item.removed)
            .filter(([key]) => item.removed || !shown.has(key))
            .flatMap(([key, messages]) =>
              messages.map((message) =>
                sub.fields[key] ? `${this._labelText(sub.fields[key])}: ${message}` : message,
              ),
            )

          return html`<fieldset
            class="dp-subform-item ${item.removed ? "dp-removed" : ""}"
            data-dp-item=${item.uid}
          >
            <legend>${name}</legend>
            ${
              others.length
                ? html`<div class="dp-invalid-text">
                    ${others.map((problem) => html`<div>${problem}</div>`)}
                  </div>`
                : nothing
            }
            ${
              item.removed
                ? html`<div class="dp-subform-note">
                    <span class="dp-muted">${this._t("To be removed when you save.")}</span>
                    ${
                      // One record: the user removes the new record before the old one can return.
                      many || !active
                        ? this._button({
                            label: this._t("Undo"),
                            local: true,
                            ariaLabel: this._t("Undo: {record}", { record: name }),
                            onClick: () => restore(item),
                          })
                        : nothing
                    }
                  </div>`
                : nothing
            }
            <fieldset
              class="dp-subform-fields"
              role="none"
              ?hidden=${item.removed}
              ?disabled=${item.removed}
            >
              ${
                // The inputs stay while the record is removed, so that Undo brings back what
                // the user typed.
                renderFields(
                  this,
                  sub,
                  subFields.map((subField) => subField.name),
                  {
                    record: item.record,
                    errors: itemErrors,
                    idPrefix: `${id}-${item.uid}`,
                    subform: place,
                  },
                )
              }
            </fieldset>
            ${
              removable && !item.removed
                ? this._button({
                    label: this._t("Remove"),
                    local: true,
                    icon: "trash",
                    danger: true,
                    ariaLabel: this._t("Remove {record}", { record: name }),
                    onClick: () => remove(item),
                  })
                : nothing
            }
          </fieldset>`
        },
      )}
      ${
        // A record with no input would go to the API empty.
        (many || !active) && this._subFields(place, field, null).length
          ? html`<span class="dp-subform-add">
              ${this._button({
                label: this._t("Add {record}", { record: title }),
                local: true,
                icon: "plus",
                onClick: add,
              })}
            </span>`
          : nothing
      }
    </div>`
  }

  /**
   * The labels of the fields that an error names, from a record of a subform down. An API can
   * name a field of a record inside that record: `labels.name` is "Labels: Name".
   *
   * @param {SubformPlace} place  The place of the record.
   * @param {string[]} names
   */
  _errorLabels(place, names) {
    /** @type {SubformPlace|null} */
    let at = place
    const labels = []
    for (const name of names) {
      // The place of a record in the write says nothing to the user.
      if (/^\d+$/.test(name)) {
        continue
      }

      // The place of the next name comes from the field of this one: the types say so here,
      // because TypeScript cannot work them out of such a loop.
      /** @type {SubformPlace|null} */
      const from = at
      /** @type {Field[]} */
      const fields = from ? Object.values(from.resource.fields) : []
      const field = fields.find(
        (one) => one.name === name || one.association?.nested?.param === name,
      )
      at = field?.association?.input === "form" ? this._subPlace(field, from) : null
      labels.push(field ? this._labelText(field) : name)
    }

    return labels.join(": ")
  }

  /**
   * The part of a write that comes from the subforms of a form.
   *
   * @param {Element} form  The form, or the record of a subform that has subforms of its own.
   * @param {Field[]} fields  The fields of the form, or of that record.
   * @param {string} idPrefix  The start of the ids of the inputs of those fields.
   * @param {SubformPlace|null} [owner]  The place of that record. Null: the form of the panel.
   * @param {boolean} [whole]  The write has the record of these fields in full. A list that
   *   the API replaces then goes too, also when the user changed nothing in it.
   * @returns {{body: Record<string, *>, errors: Record<string, string[]>, changed: boolean}}
   *   `changed`: the user made, changed or removed a record.
   */
  _readSubforms(form, fields, idPrefix, owner = null, whole = false) {
    /** @type {Record<string, *>} */
    const body = {}
    /** @type {Record<string, string[]>} */
    const errors = {}
    let any = false

    for (const field of fields) {
      const association = field.association
      const id = `${idPrefix}-${field.name}`
      const root = [...form.querySelectorAll("[data-dp-sub]")].find((item) => item.id === id)
      const items = this._pickers.get(id)?.items
      if (association?.input !== "form" || !root || !items) {
        continue
      }

      const { param, destroyKey, replace } = /** @type {NestedWrite} */ (association.nested)
      const place = this._subPlace(field, owner)
      const sub = place.resource
      // The records of the write, each with the number of its form.
      /** @type {Array<{uid: number, data: Record<string, *>}>} */
      const list = []
      /**
       * @param {SubformItem} item
       * @param {Record<string, *>} data
       */
      const add = (item, data) => list.push({ uid: item.uid, data })
      // The records that the user made, changed or removed, by the number of their form.
      const edited = []
      let changed = false

      for (const item of items) {
        const pk = item.record?.[association.pk]
        if (item.removed) {
          changed = true
          edited.push(item.uid)
          if (destroyKey) {
            add(item, { [association.pk]: pk, [destroyKey]: true })
          }
          continue
        }

        const itemRoot = /** @type {Element} */ (
          root.querySelector(`:scope > [data-dp-item="${item.uid}"]`)
        )
        const inputs = readInputs(itemRoot)
        const subFields = this._subFields(place, field, item.record)
        const delta = readForm(subFields, inputs, item.record, false, sub.words)
        // The subforms of this record: their records are a part of the record. A record of
        // a list that the API replaces goes in full.
        const inner = this._readSubforms(itemRoot, subFields, `${id}-${item.uid}`, place, replace)
        for (const [name, messages] of Object.entries({ ...delta.errors, ...inner.errors })) {
          errors[`${field.name}.#${item.uid}.${name}`] = messages
        }

        const touched = !item.record || Object.keys(delta.body).length > 0 || inner.changed
        changed ||= touched
        if (touched) {
          edited.push(item.uid)
        }
        if (!item.record) {
          add(item, { ...delta.body, ...inner.body, ...sub.createValues })
        } else if (replace) {
          add(item, {
            [association.pk]: pk,
            ...readForm(subFields, inputs, item.record, true, sub.words).body,
            ...inner.body,
          })
        } else if (touched) {
          add(item, { [association.pk]: pk, ...delta.body, ...inner.body })
        }
      }

      const picker = /** @type {Picker} */ (this._pickers.get(id))
      picker.sent = []
      picker.edited = []
      any ||= changed
      if (!changed && !(whole && replace)) {
        continue
      }
      // One record: the one that stays, else the one that goes.
      const one = list.find((entry) => !(destroyKey && entry.data[destroyKey])) ?? list[0]
      const sent = association.many ? list : /** @type {typeof list} */ ([]).concat(one ?? [])
      body[param] = association.many ? sent.map((entry) => entry.data) : (one?.data ?? null)
      // The API names a record with an error by its place in the write.
      picker.sent = sent.map((entry) => entry.uid)
      picker.edited = edited
    }

    return { body, errors, changed: any }
  }

  /**
   * Give the errors of the API for the records of a subform to the forms of those records. The
   * API names a record by its place in the write: `emails.0.email`, `emails[0].email` or
   * `emails_attributes.0.email`. The form names it by its own number: `emails.#3.email`.
   *
   * Rails names the field and not the record (`emails.email`), unless the association has
   * `index_errors`. Such an error is of the record that the user made or changed, when that is
   * one record. With more, it stays above the records.
   *
   * A record of a subform can have subforms of its own: `emails.0.labels.1.name` becomes
   * `emails.#3.labels.#2.name`.
   *
   * @param {Field[]} fields  The fields of the form, or of a record of a subform.
   * @param {string} idPrefix  The start of the ids of the inputs of those fields.
   * @param {Record<string, string[]>} errors
   * @param {SubformPlace|null} [owner]  The place of that record. Null: the form of the panel.
   */
  _subformErrors(fields, idPrefix, errors, owner = null) {
    const result = { ...errors }

    for (const field of fields) {
      const association = field.association
      const id = `${idPrefix}-${field.name}`
      const picker = this._pickers.get(id)
      if (association?.input !== "form" || !picker) {
        continue
      }

      const sent = picker.sent || []
      const names = [field.name, /** @type {NestedWrite} */ (association.nested).param]
      for (const [name, messages] of Object.entries(errors)) {
        const prefix = names.find(
          (item) => name.startsWith(`${item}.`) || name.startsWith(`${item}[`),
        )
        if (name !== /** @type {NestedWrite} */ (association.nested).param && !prefix) {
          continue
        }

        const rest = prefix ? name.slice(prefix.length) : ""
        const [, a, b, path] = rest.match(/^(?:\.(\d+)|\[(\d+)\])\.(.+)$/) || []
        const tail = path ?? rest.replace(/^\./, "")
        // One record needs no place. An error of the whole list belongs to no record.
        const edited = picker.edited || []
        const only = association.many ? (edited.length === 1 ? edited[0] : undefined) : sent[0]
        const uid = path ? sent[Number(a ?? b)] : tail ? only : undefined
        const place = [field.name, uid === undefined ? null : `#${uid}`, tail || null]
        const target = place.filter((part) => part !== null).join(".")

        delete result[name]
        result[target] = [...(result[target] || []), ...messages]
      }

      // The errors of each record, for the subforms of that record.
      const place = this._subPlace(field, owner)
      for (const item of picker.items || []) {
        const prefix = `${field.name}.#${item.uid}.`
        const own = Object.entries(result).filter(([name]) => name.startsWith(prefix))
        if (!own.length) {
          continue
        }

        const inner = this._subformErrors(
          this._subFields(place, field, item.record),
          `${id}-${item.uid}`,
          Object.fromEntries(own.map(([name, messages]) => [name.slice(prefix.length), messages])),
          place,
        )
        own.forEach(([name]) => delete result[name])
        for (const [name, messages] of Object.entries(inner)) {
          result[prefix + name] = messages
        }
      }
    }

    return result
  }

  /**
   * Open the form of a new associated record, over the page.
   *
   * @param {Field} field
   * @param {string} inputId
   */
  _openCreate(field, inputId) {
    this._dialog = { field, inputId, config: this._createConfig(field) }
  }

  // The browser gives the focus back to the button that opened the dialog.
  _closeDialog() {
    /** @type {HTMLDialogElement|null} */
    const dialog = this.querySelector(":scope > dialog.dp-create")
    dialog?.close?.()
    this._dialog = null
  }

  // The user made the associated record: choose it in the input that asked for it.
  /** @param {CustomEvent<{action: string, record: *}>} event  Of `dp-change`. */
  async _onAssociatedCreated(event) {
    event.stopPropagation()
    if (event.detail.action !== "create" || !this._dialog) {
      return
    }

    const { field, inputId } = this._dialog
    const association = /** @type {Association} */ (field.association)
    const record = event.detail.record
    const pk = isObject(record) ? record[association.pk] : null
    this._closeDialog()
    if (isBlank(pk)) {
      return
    }

    // The lists that the API gave before do not have the new record.
    if (association.src) {
      const entry = this._optionsOf(association.src)
      entry.known.set(String(pk), record)
      for (const [search, list] of [...entry.lists]) {
        if (search) {
          entry.lists.delete(search)
        } else if (!list.loading) {
          list.records = [...list.records, record]
        }
      }
    }

    const value = JSON.stringify(pk)
    const picker = this._picker(inputId)
    if (!association.many) {
      picker.picks.clear()
    }
    picker.picks.set(value, summarize(field, record))
    this._setChosen(
      picker,
      association.many ? [...new Set([...(picker.chosen ?? picker.base), value])] : [value],
    )
    this.requestUpdate()
    await this.updateComplete

    const input = findAll(this, "[id]").find((element) => element.id === inputId)
    // The new record is a change of the input of one value, as a choice of the user is.
    if (input?.closest("form.dp-inline")) {
      this._inlineDirty = true
    }
    if (input?.tagName === "SELECT") {
      ;/** @type {HTMLSelectElement} */ (input).value = value
      input.focus()
    } else if (input) {
      /** @type {HTMLInputElement[]} */
      const boxes = findAll(input, "input[type=checkbox]")
      const box = boxes.find((item) => item.value === value)
      if (box) {
        box.checked = true
        box.focus()
      }
      // An input that searches shows the new record by itself.
      const search = input.matches(".dp-picker-search") ? input : find(input, ".dp-picker-search")
      if (!box || box.hidden) {
        search?.focus()
      }
    }
  }

  // The start of the ids of a row's elements. A primary key can hold any character, and an id
  // cannot, so each row key gets a number.
  /** @param {*} key  The key of the row, or `PANEL`. */
  _idOf(key) {
    if (key === PANEL) {
      return `${this._uid}-panel`
    }
    if (!this._rowIds.has(key)) {
      // A number is not used again: the row of another record can still have it in the page.
      this._rowIds.set(key, ++this._rowCount)
    }

    return `${this._uid}-row${this._rowIds.get(key)}`
  }

  render() {
    const resource = this._resource
    if (!resource) {
      return nothing
    }

    if (resource.mode === "create") {
      return html`
        <div class="dp-header">
          <span class="dp-title">${this._t("New {record}", { record: resource.recordTitle })}</span>
        </div>
        <div class="dp-body">
          ${this._renderAlert()}
          <div class="dp-view dp-new">
            ${keyed(this._formKey, this._renderForm(resource, null, PANEL))}
          </div>
        </div>
        ${this._renderOverlays()}
      `
    }

    if (this._records === null) {
      // The header stays, so that the user can try again after a failed load.
      return html`
        ${this._renderHeader(resource, nothing)}
        <div class="dp-body">
          ${this._renderTop(resource)}
          ${
            this._busy
              ? html`<div class="dp-loading" role="status">${this._spinner()}</div>`
              : html`<div class="dp-empty">${this._t("Nothing loaded.")}</div>`
          }
        </div>
        <div class="dp-tip" role="tooltip" popover="manual"></div>
      `
    }

    return html`
      ${this._isSingular ? this._renderSingular(resource) : this._renderCollection(resource)}
      ${this._renderOverlays()}
    `
  }

  // The tooltip of a long press, the form of a new associated record, the input of one field,
  // and a question.
  _renderOverlays() {
    const dialog = this._dialog
    const question = this._question

    return html`
      ${this._renderRecordDialog()} ${this._renderInlineDialog()}
      ${
        dialog
          ? html`<dialog
              class="dp-dialog dp-create"
              aria-label=${this._t("New {record}", { record: dialog.config.recordTitle })}
              @close=${() => (this._dialog = null)}
            >
              <data-panel
                .config=${dialog.config}
                @dp-change=${(/** @type {CustomEvent} */ event) => this._onAssociatedCreated(event)}
                @dp-cancel=${(/** @type {Event} */ event) => {
                  // The page did not ask for this form, so it does not hear of it.
                  event.stopPropagation()
                  this._closeDialog()
                }}
              ></data-panel>
            </dialog>`
          : nothing
      }
      ${
        question
          ? html`<dialog
              class="dp-dialog dp-confirm"
              role="alertdialog"
              aria-label=${question.label}
              aria-describedby="${this._uid}-question"
              @close=${
                // The event of an old question can come when the dialog shows a new one.
                (/** @type {EventOf<HTMLDialogElement>} */ event) =>
                  event.target.open || this._answer(false)
              }
            >
              <p id="${this._uid}-question">${question.message}</p>
              <div class="dp-confirm-actions">
                <button
                  type="button"
                  class="dp-button ${question.danger ? "dp-button-danger" : "dp-button-primary"}"
                  data-action="yes"
                  ?autofocus=${!question.danger}
                  ?disabled=${
                    // Each question is for an action that needs the server.
                    this._down
                  }
                  @click=${() => this._answer(true)}
                >
                  ${question.label}
                </button>
                <button
                  type="button"
                  class="dp-button"
                  data-action="no"
                  ?autofocus=${
                    // A slip of the finger does not delete.
                    question.danger
                  }
                  @click=${() => this._answer(false)}
                >
                  ${this._t("Cancel")}
                </button>
              </div>
            </dialog>`
          : nothing
      }
      <div class="dp-tip" role="tooltip" popover="manual"></div>
    `
  }

  _renderAlert() {
    const alert = this._alert
    if (!alert) {
      return nothing
    }

    return html`<div
      class="dp-alert dp-alert-${alert.type}"
      role=${alert.type === "error" ? "alert" : "status"}
    >
      <span>${alert.message}</span>
      ${this._button({
        label: this._t("Dismiss"),
        local: true,
        icon: "close",
        iconOnly: true,
        onClick: async () => {
          this._alert = null
          await this.updateComplete
          const dialog = find(this, ":scope > dialog.dp-show-dialog")
          const next = dialog
            ? find(dialog, ':scope > .dp-view > .dp-view-head [data-action="close"]')
            : find(this, ":scope > .dp-header button")
          next?.focus()
        },
      })}
    </div>`
  }

  /**
   * A button that shows a word. With an icon, a narrow panel shows the icon in place of the
   * word, and a long press shows the word.
   *
   * @param {{label: string, onClick?: ((event: MouseEvent) => *)|null, icon?: string|null,
   *   action?: string|null, [more: string]: *}} options  `local`: the button needs no
   *   server. The other buttons stop while the server gives no answer.
   */
  _button({ label, onClick = null, icon: iconName = null, action = null, ...more }) {
    const classes = [
      "dp-btn",
      iconName ? "dp-iconic" : "",
      more.iconOnly ? "dp-icon-only" : "",
      more.danger ? "dp-danger" : "",
      more.className ?? "",
    ]

    return html`<button
      type="button"
      class=${classes.filter(Boolean).join(" ")}
      data-action=${action ?? nothing}
      data-tip=${iconName ? label : nothing}
      title=${more.title ?? (iconName ? label : nothing)}
      aria-label=${more.ariaLabel ?? nothing}
      aria-pressed=${more.pressed === undefined ? nothing : String(more.pressed)}
      tabindex=${more.tabindex ?? nothing}
      ?disabled=${more.disabled || (this._down && !more.local)}
      @click=${onClick}
    >
      ${iconName ? icon(iconName) : nothing}<span class="dp-label">${label}</span>
    </button>`
  }

  /**
   * A button that opens a list of actions.
   *
   * @param {string} id
   * @param {string} label
   * @param {Array<{name: string, label: string, icon?: string, danger?: boolean,
   *   onClick: Function}>} items
   */
  _menu(id, label, items) {
    if (!items.length) {
      return nothing
    }

    /**
     * @param {MouseEvent} event
     * @param {{onClick: Function}} item
     */
    const choose = (event, item) => {
      const menu = /** @type {HTMLElement|null} */ (
        /** @type {HTMLElement} */ (event.currentTarget).closest(".dp-menu")
      )
      menu?.hidePopover?.()
      // A tap does not focus a button in Safari, so the closed menu gives the focus to the page.
      // The action starts from the button of the menu, as it does after a click elsewhere.
      ;/** @type {HTMLElement|null} */ (menu?.previousElementSibling)?.focus()
      item.onClick()
    }

    return html`<span class="dp-menu-wrap">
      <button
        type="button"
        class="dp-btn dp-iconic"
        data-action="menu"
        data-tip=${label}
        title=${label}
        aria-haspopup="menu"
        aria-expanded="false"
        popovertarget=${id}
        ?disabled=${this._down}
      >
        ${icon("more")}<span class="dp-label">${label}</span>${icon("down", "dp-chevron")}
      </button>
      <div
        class="dp-menu"
        id=${id}
        role="menu"
        aria-label=${label}
        popover
        @toggle=${onMenuToggle}
        @keydown=${onMenuKey}
      >
        ${items.map(
          (item) =>
            html`<button
              type="button"
              role="menuitem"
              class="dp-menu-item ${item.danger ? "dp-danger" : ""}"
              data-action=${item.name}
              ?disabled=${this._down}
              @click=${(/** @type {MouseEvent} */ event) => choose(event, item)}
            >
              ${icon(/** @type {string} */ (item.icon))}<span>${item.label}</span>
            </button>`,
        )}
      </div>
    </span>`
  }

  /**
   * Split the extra actions: those with their own button, and those for the menu.
   *
   * @param {Action[]} actions
   * @param {Record<string, *>[]|null} records  Null for the actions of the collection.
   * @param {boolean} [fold]  All go in the menu.
   */
  _actionParts(actions, records, fold = false) {
    const inline = []
    const items = []
    for (const action of actions) {
      const label =
        action.label ?? humanize(action.name, /** @type {Resource} */ (this._resource).inflections)
      const onClick = () => this._runAction(action, records)
      if (action.inline && !fold) {
        inline.push(
          this._button({
            label,
            icon: action.icon || "bolt",
            action: action.name,
            danger: action.danger,
            onClick,
          }),
        )
      } else {
        items.push({ name: action.name, label, icon: action.icon, danger: action.danger, onClick })
      }
    }

    return { inline, items }
  }

  /**
   * The buttons for a record: the builtin ones that it permits, and the extra ones between
   * them.
   *
   * @param {Resource} resource
   * @param {Record<string, *>} record
   * @param {*} key  The key of the row, or `PANEL`.
   * @param {{show?: boolean, place?: string, fold?: boolean}} [options]  `place`: a part of
   *   the id of the menu, when the page has the buttons of the record in two places. `fold`:
   *   all the actions go in the menu.
   */
  _renderRecordActions(resource, record, key, { show = true, place = "", fold = false } = {}) {
    const reachable = this._reachable(record)
    /** @param {string} action */
    const permits = (action) => recordPermits(resource, record, action)
    const extra = this._actionParts(
      // An action with code of its own needs no URL.
      resource.memberActions.filter((action) => permits(action.name) && (reachable || action.run)),
      [record],
      fold,
    )
    const showing = show && resource.can.show && permits("show")
    const edit = resource.can.update && reachable && permits("update")
    const remove = resource.can.delete && reachable && permits("delete")
    const showButton = showing
      ? this._button({
          label: this._t("Show"),
          icon: "eye",
          action: "show",
          onClick: () =>
            resource.showModal ? this._openRecord(key) : this._toggleView(key, "show"),
        })
      : nothing
    if (fold) {
      // The last column of a narrow table stays in sight, so it is two buttons wide: Show, and
      // a menu with the other actions. Delete is last, away from the others.
      const items = [
        ...(edit
          ? [
              {
                name: "edit",
                label: this._t("Edit"),
                icon: "pencil",
                onClick: () => this._toggleView(key, "edit"),
              },
            ]
          : []),
        ...extra.items,
        ...(remove
          ? [
              {
                name: "delete",
                label: this._t("Delete"),
                icon: "trash",
                danger: true,
                onClick: () => this._delete(record, key),
              },
            ]
          : []),
      ]

      const menu = this._menu(`${this._idOf(key)}${place}-menu`, this._t("More"), items)

      return html`${showButton}${menu}`
    }

    return html`
      ${showButton}
      ${
        edit
          ? this._button({
              label: this._t("Edit"),
              icon: "pencil",
              action: "edit",
              onClick: () => this._toggleView(key, "edit"),
            })
          : nothing
      }
      ${extra.inline}
      ${
        remove
          ? this._button({
              label: this._t("Delete"),
              icon: "trash",
              action: "delete",
              danger: true,
              onClick: () => this._delete(record, key),
            })
          : nothing
      }
      ${this._menu(`${this._idOf(key)}${place}-menu`, this._t("More"), extra.items)}
    `
  }

  _filtered() {
    return Object.values(this._filters).some((raw) => !isBlank(raw))
  }

  /**
   * The title and the buttons of the panel. They are above the box that holds the records.
   *
   * @param {Resource} resource
   * @param {Content} actions  The buttons that only some panels have.
   */
  _renderHeader(resource, actions) {
    const loaded = this._records !== null
    const filtered = this._filtered()
    const busy = this._busy || this._exporting ? this._spinner() : nothing
    // With no words at the start of the header, the search box takes their place.
    const untitled = !resource.title && !resource.description
    const { searchWidth } = resource
    const width = typeof searchWidth === "number" ? `${searchWidth}px` : searchWidth
    const search =
      loaded && resource.searchable && !this._isSingular
        ? html`<input
            type="search"
            class="dp-search"
            style=${
              // The style sheet takes the width from here. A narrow panel does not take it.
              typeof width === "string" && width
                ? styleMap({ "--dp-search-width": width })
                : nothing
            }
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
            enterkeyhint="search"
            placeholder=${this._t("Search")}
            aria-label=${this._t("Search")}
            .value=${this._search}
            @input=${(/** @type {EventOf<HTMLInputElement>} */ event) =>
              this._setSearch(event.target.value, true)}
            @change=${(/** @type {EventOf<HTMLInputElement>} */ event) =>
              this._setSearch(event.target.value)}
          />`
        : nothing

    return html`<div class="dp-header ${untitled ? "dp-untitled" : ""}">
      ${
        untitled
          ? nothing
          : html`<div class="dp-heading">
              ${
                resource.title
                  ? html`<span class="dp-title">${resource.title} ${busy}</span>`
                  : nothing
              }
              ${this._renderDescription(resource.description)}
            </div>`
      }
      <span class="dp-toolbar">
        ${search}
        ${
          // The sign of a load in progress is beside the title. With no title, it is here.
          resource.title ? nothing : html`<span class="dp-title dp-busy">${busy}</span>`
        }
        ${
          // The elements stay, so that a screen reader says each change of their words.
          this._automatic()
            ? html`<span
                  class="dp-status-text dp-muted"
                  role="status"
                  data-state=${this._serverState()}
                  ><span class="dp-status-words">${this._statusText()}</span></span
                ><span class="dp-sr" role="status">${this._said}</span>`
            : nothing
        }
        <span class="dp-buttons">
          ${
            loaded && resource.filterFields.length && !this._isSingular
              ? this._button({
                  label: this._t(filtered ? "Filters (on)" : "Filters"),
                  local: true,
                  icon: "filter",
                  action: "filter",
                  pressed: this._filtersOpen,
                  onClick: () => this._toggleFilters(),
                })
              : nothing
          }
          ${
            resource.help
              ? this._button({
                  label: this._t("Help"),
                  local: true,
                  icon: "help",
                  action: "help",
                  onClick: () => this._toggleView(PANEL, "help"),
                })
              : nothing
          }
          ${
            resource.can.export && loaded && !this._isSingular
              ? this._button({
                  label: this._t("Export"),
                  icon: "download",
                  action: "export",
                  disabled: this._exporting,
                  onClick: () => this._export(),
                })
              : nothing
          }
          ${actions}
          ${
            // The head of the table has these buttons. With no table, the header has them:
            // after a load that failed, the user can try again.
            this._isSingular || this._records === null ? this._renderRefresh(resource) : nothing
          }
        </span>
      </span>
    </div>`
  }

  // What the header says of the server.
  _statusText() {
    const state = this._serverState()
    if (state === "down") {
      return this._t("The server does not answer.")
    }
    if (state === "lost") {
      return this._t("Reconnecting…")
    }

    return this._liveBack ? this._t("Connected again.") : nothing
  }

  // What the API, or the page, says of the resource. A blank line starts a new paragraph, and
  // the other ends of lines are those of the source text only.
  /** @param {Content} description */
  _renderDescription(description) {
    if (!description) {
      return nothing
    }

    const parts =
      typeof description === "string"
        ? description
            .split(/\n\s*\n/)
            .filter((part) => part.trim())
            .map((part) => html`<div>${part.trim()}</div>`)
        : description
    return html`<div class="dp-description">${parts}</div>`
  }

  // The scopes of the list: each group is a row of buttons, and a scope that is on is pressed.
  /** @param {Resource} resource */
  _renderScopes(resource) {
    if (!resource.scopes.length) {
      return nothing
    }

    /**
     * @param {ScopeGroup} group
     * @param {string|null} name  Null: the choice that takes the scopes of the group off.
     * @param {string} label
     * @param {boolean} pressed
     */
    const pill = (group, name, label, pressed) => {
      const count = this._scopeCount(resource, group, name, pressed)

      return html`<button
        type="button"
        class="dp-scope"
        data-action=${name === null ? "all-scopes" : "scope"}
        data-scope=${name ?? nothing}
        aria-pressed=${String(pressed)}
        ?disabled=${this._down}
        @click=${() => this._chooseScope(group, name)}
      >
        ${label}
        ${
          count === null
            ? nothing
            : html`<span class="dp-scope-count"
                >(${formatNumber(count, /** @type {*} */ (null), resource.locale)})</span
              >`
        }
      </button>`
    }

    return html`<div class="dp-scopes">
      ${resource.scopes.map((group) => {
        const on = scopeNames(group, this._scopes[group.key])

        return html`<div
          class="dp-scope-group"
          role="group"
          aria-label=${group.label || this._t("Scopes")}
          data-group=${group.key}
        >
          ${
            group.label
              ? html`<span class="dp-scope-label" aria-hidden="true">${group.label}</span>`
              : nothing
          }
          <span class="dp-scope-bar">
            ${group.all === null ? nothing : pill(group, null, group.all, !on.length)}
            ${group.scopes.map((scope) =>
              pill(group, scope.name, scope.label, on.includes(scope.name)),
            )}
          </span>
        </div>`
      })}
    </div>`
  }

  // The first blocks of the box: the alert, the scopes, the help, and the filters.
  /** @param {Resource} resource */
  _renderTop(resource) {
    return html`${this._opened === undefined ? this._renderAlert() : nothing}
    ${this._records !== null && !this._isSingular ? this._renderScopes(resource) : nothing}
    ${
      this._view?.kind === "help"
        ? html`<div class="dp-view dp-help">
            ${this._renderViewHead(PANEL, this._t("Help"))}
            <div class="dp-help-text">${resource.help}</div>
          </div>`
        : nothing
    }
    ${this._view?.kind === "columns" && !this._isSingular ? this._renderColumns(resource) : nothing}
    ${
      this._filtersOpen && this._records !== null && !this._isSingular
        ? this._renderFilters(resource, this._filtered())
        : nothing
    }`
  }

  /**
   * Move a column with the pointer. The row of the column follows the pointer: it changes
   * places with a row when the pointer goes past the middle of that row.
   *
   * @param {PointerEvent} event  The press on the handle of the row.
   * @param {string} name  The field of the column.
   */
  _dragColumn(event, name) {
    if (event.button !== 0 || this._dragged) {
      return
    }
    // The press selects no text, and a finger on the handle does not scroll the page.
    event.preventDefault()

    const list = /** @type {HTMLElement} */ (event.currentTarget).closest("ul")
    const before = this._columns
    /** @param {HTMLElement} row */
    const middle = (row) => {
      const box = row.getBoundingClientRect()
      return box.top + box.height / 2
    }
    /** @param {PointerEvent} moved */
    const move = (moved) => {
      const rows = /** @type {HTMLElement[]} */ ([
        .../** @type {HTMLUListElement} */ (list).children,
      ])
      const from = rows.findIndex((row) => row.dataset.column === name)
      let to = from
      while (to < rows.length - 1 && moved.clientY > middle(rows[to + 1])) to++
      while (to > 0 && moved.clientY < middle(rows[to - 1])) to--
      if (from < 0 || to === from) {
        return
      }

      const order = rows.map((row) => /** @type {string} */ (row.dataset.column))
      order.splice(from, 1)
      order.splice(to, 0, name)
      this._writeColumns({ ...this._columns, order })
    }
    /** @param {KeyboardEvent} pressed */
    const key = (pressed) => {
      if (pressed.key === "Escape") {
        pressed.preventDefault()
        this._writeColumns(before)
        end()
      }
    }
    const end = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", end)
      window.removeEventListener("pointercancel", end)
      window.removeEventListener("keydown", key, true)
      this._stopDrag = null
      this._dragged = null
    }

    // The window hears the pointer wherever it goes. The row moves in the document, so it
    // cannot keep the pointer for itself.
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", end)
    window.addEventListener("pointercancel", end)
    window.addEventListener("keydown", key, true)
    this._stopDrag = end
    this._dragged = name
  }

  // The view where the user hides, shows and moves the columns of the list.
  /** @param {Resource} resource */
  _renderColumns(resource) {
    const list = this._columnList(resource)
    const names = list.map((column) => column.field.name)
    const shown = list.filter((column) => !column.hidden).length
    const changed = Object.values(this._columns).some((names) => names.length > 0)
    /** @param {string} name */
    const row = (name) =>
      findAll(this, ":scope > .dp-body > .dp-columns li").find(
        (item) => item.dataset.column === name,
      )
    /**
     * @param {string} name
     * @param {boolean} show
     */
    const toggle = (name, show) => {
      /** @param {string[]} list */
      const without = (list) => list.filter((item) => item !== name)
      // A column that the width of the panel takes away shows only when the user asks for it.
      // Any other column shows until the user hides it.
      const narrow = this._narrow.includes(name)
      // The panel shows every column when all of them were out. The first change of the user
      // starts from what the user sees.
      const before = list.all
        ? {
            // A field that the panel does not have now keeps what the user chose for it.
            hidden: this._columns.hidden.filter((item) => !names.includes(item)),
            shown: [
              ...new Set([
                ...this._columns.shown,
                ...this._narrow.filter((item) => names.includes(item)),
              ]),
            ],
          }
        : this._columns
      const hidden = without(before.hidden)
      const shown = without(before.shown)
      this._writeColumns({
        order: this._columns.order,
        hidden: show || narrow ? hidden : [...hidden, name],
        shown: show && narrow ? [...shown, name] : shown,
      })
    }
    /**
     * @param {number} i
     * @param {number} by  -1 moves the column up, and 1 down.
     */
    const move = async (i, by) => {
      const order = [...names]
      const [name] = order.splice(i, 1)
      order.splice(i + by, 0, name)
      this._writeColumns({ ...this._columns, order })

      // The browser takes the focus from a button that moves. At an end of the list the button
      // is off, so its pair gets the focus.
      await this.updateComplete
      /** @type {HTMLButtonElement[]} */
      const all = findAll(row(name), "[data-action]")
      const buttons = all.filter((button) => !button.disabled)
      const same = buttons.find((button) => button.dataset.action === (by < 0 ? "up" : "down"))
      ;(same ?? buttons[0])?.focus()
    }
    const reset = async () => {
      this._writeColumns({ order: [], hidden: [], shown: [] })
      // The button is gone. The box of the only column that shows is off.
      await this.updateComplete
      const view = find(this, ":scope > .dp-body > .dp-columns")
      if (!view) {
        return
      }
      /** @type {HTMLInputElement[]} */
      const boxes = findAll(view, "li input")
      const box = boxes.find((input) => !input.disabled)
      ;(box ?? find(view, "[data-action=close]"))?.focus()
    }

    return html`<div class="dp-view dp-columns">
      ${this._renderViewHead(PANEL, this._t("Columns"))}
      <ul class="dp-column-list">
        ${repeat(
          list,
          (column) => column.field.name,
          ({ field, hidden }, i) =>
            html`<li
              data-column=${field.name}
              class=${this._dragged === field.name ? "dp-dragging" : ""}
            >
              <span
                class="dp-grip"
                aria-hidden="true"
                @pointerdown=${(/** @type {PointerEvent} */ event) =>
                  this._dragColumn(event, field.name)}
                >${icon("grip")}</span
              >
              <label>
                <input
                  type="checkbox"
                  .checked=${
                    // The box follows the column, also when a change of the user has no effect.
                    live(!hidden)
                  }
                  ?disabled=${!hidden && shown === 1}
                  @change=${(/** @type {EventOf<HTMLInputElement>} */ event) =>
                    toggle(field.name, event.target.checked)}
                />
                <span>${field.label}</span>
              </label>
              ${this._button({
                label: this._t("Move {field} up", { field: this._labelText(field) }),
                local: true,
                icon: "up",
                action: "up",
                iconOnly: true,
                disabled: i === 0,
                onClick: () => move(i, -1),
              })}
              ${this._button({
                label: this._t("Move {field} down", { field: this._labelText(field) }),
                local: true,
                icon: "down",
                action: "down",
                iconOnly: true,
                disabled: i === list.length - 1,
                onClick: () => move(i, 1),
              })}
            </li>`,
        )}
      </ul>
      ${
        changed
          ? html`<button type="button" class="dp-button" data-action="reset" @click=${reset}>
              ${this._t("Reset")}
            </button>`
          : nothing
      }
    </div>`
  }

  /**
   * @param {Resource} resource
   * @param {boolean} filtered  A filter has a value.
   */
  _renderFilters(resource, filtered) {
    const { pinned, rest } = this._shownFilters(resource)
    const shown = [...pinned, ...rest]
    const more = resource.filterFields.filter((name) => !shown.includes(name))
    const side = resource.filterPlace === "side"

    return html`<div
      class="dp-view dp-filters ${side ? "dp-filters-side" : ""}"
      role="group"
      aria-label=${this._t("Filters")}
    >
      <span class="dp-view-title dp-filters-title" aria-hidden="true">${this._t("Filters")}</span>
      ${repeat(
        shown,
        (name) => name,
        (name) => {
          const field = resource.fields[name]
          const raw = this._filters[name] ?? ""
          /**
           * @param {string} value
           * @param {boolean} typing
           */
          const change = (value, typing) => this._setFilter(name, value, typing)
          const remove = pinned.includes(name)
            ? nothing
            : html`<button
                type="button"
                class="dp-btn dp-icon-only"
                data-action="remove-filter"
                title=${this._t("Remove")}
                aria-label=${this._t("Remove filter {field}", { field: this._labelText(field) })}
                @click=${() => this._removeFilter(name)}
              >
                ${icon("close")}
              </button>`

          const id = `${this._uid}-filter-${name}`
          const picker = this._filterPicker(field, id, raw)

          return renderFilter(
            field,
            id,
            raw,
            change,
            resource.words,
            remove,
            picker ? null : this._filterChoices(field, raw),
            picker,
            resource.clientSide,
            this._labelText(field),
          )
        },
      )}
      ${more.length ? this._renderFilterAdd(resource, more) : nothing}
      ${
        filtered
          ? html`<div class="dp-filter">
              <span class="dp-filter-gap" aria-hidden="true">&nbsp;</span>
              ${this._button({
                label: this._t("Clear"),
                local: true,
                icon: "close",
                action: "clear-filters",
                onClick: () => this._clearFilters(),
              })}
            </div>`
          : nothing
      }
    </div>`
  }

  /**
   * The records that the filter of an association offers. A list that the API gives in one page
   * is a choice. A longer list keeps the box for the key of a record.
   *
   * @param {Field} field
   * @param {string} raw  What the filter holds now.
   * @returns {Array<{value: string, label: string}>|null}
   */
  _filterChoices(field, raw) {
    const association = field.association
    if (!association?.src || !association.select || field.options || field.filter === "range") {
      return null
    }

    const list = this._loadOptions(field)
    if (list.failed || this._optionsOf(association.src).long) {
      return null
    }

    const choices = list.records.map((item) => ({
      value: String(item[association.pk]),
      label: summarize(field, item),
    }))
    // The choice of the address shows while the list loads.
    if (!isBlank(raw) && !choices.some((choice) => choice.value === raw)) {
      choices.unshift({ value: raw, label: String(this._optionLabel(field, raw) ?? raw) })
    }
    return choices
  }

  /**
   * An association with more records than one page gets a box that searches them.
   *
   * @param {Field} field
   * @param {string} id
   * @param {string} raw  What the filter holds now.
   */
  _filterPicker(field, id, raw) {
    const association = field.association
    if (!association?.src || !association.select || field.options || field.filter === "range") {
      return null
    }

    const entry = this._optionsOf(association.src)
    if (!entry.long || this._loadOptions(field).failed) {
      return null
    }

    const picker = this._picker(id)
    // The filter holds the choice, so the box always follows the filter.
    picker.chosen = null
    picker.onChange = (values) =>
      this._setFilter(field.name, values.length ? String(JSON.parse(values[0])) : "")
    const one = { ...field, association: { ...association, many: false } }
    // The address gives the key as text. The records have it in its own type.
    const key = entry.known.get(raw)?.[association.pk] ?? raw
    const state = this._pickerState(one, id, { [field.name]: isBlank(raw) ? null : key })

    return renderSearchPicker(this, one, id, state)
  }

  /**
   * A box that lists the fields with no filter yet. The user chooses one, or types its name.
   *
   * @param {Resource} resource
   * @param {string[]} names
   */
  _renderFilterAdd(resource, names) {
    const state = this._filterAdd
    const id = `${this._uid}-addfilter`
    const listId = `${id}-list`
    const text = state.text.trim().toLowerCase()
    const matches = names
      .map((name) => resource.fields[name])
      // A label can be a template of the page: then the name of the field is what matches.
      .filter((field) => this._labelText(field).toLowerCase().includes(text))
    const open = (text = state.text) => (this._filterAdd = { text, open: true })
    const close = () => (this._filterAdd = { ...this._filterAdd, open: false })
    /** @param {Event & {currentTarget: HTMLElement}} event */
    const boxOf = (event) =>
      /** @type {HTMLElement} */ (event.currentTarget.closest(".dp-filter-add"))

    /** @param {KeyboardEvent & {currentTarget: HTMLElement}} event */
    const onKey = (event) => {
      const box = boxOf(event)
      if (event.key === "ArrowDown") {
        event.preventDefault()
        open()
        this.updateComplete.then(() =>
          /** @type {HTMLElement|null} */ (box.querySelector("[role=option]"))?.focus(),
        )
      } else if (event.key === "Enter") {
        // The first field that the text names.
        event.preventDefault()
        if (state.open && matches[0]) {
          this._addFilter(matches[0].name)
        } else {
          open()
        }
      } else if (event.key === "Escape" && state.open) {
        // Some browsers also take the text out of a search box: the key only closes the list.
        event.preventDefault()
        event.stopPropagation()
        close()
      }
    }
    /** @param {KeyboardEvent & {currentTarget: HTMLElement}} event */
    const onListKey = (event) => {
      const input = /** @type {HTMLInputElement} */ (boxOf(event).querySelector("input"))
      const options = /** @type {HTMLElement[]} */ ([
        ...event.currentTarget.querySelectorAll("[role=option]"),
      ])
      // With the focus out of the page, no option has it.
      const index = options.indexOf(/** @type {HTMLElement} */ (focused(event.currentTarget)))
      if (event.key === "Escape") {
        event.stopPropagation()
        close()
        input.focus()
      } else if (event.key === "ArrowDown") {
        event.preventDefault()
        options[Math.min(index + 1, options.length - 1)]?.focus()
      } else if (event.key === "ArrowUp") {
        event.preventDefault()
        ;(index <= 0 ? input : options[index - 1]).focus()
      }
    }

    return html`<div
      class="dp-filter dp-filter-add"
      @focusout=${(
        /** @type {FocusEvent & {currentTarget: Node, relatedTarget: Node|null}} */ event,
      ) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          close()
        }
      }}
    >
      <label for=${id}>${this._t("Add filter")}</label>
      <input
        type="search"
        class="dp-control"
        id=${id}
        role="combobox"
        aria-expanded=${String(state.open)}
        aria-controls=${state.open ? listId : nothing}
        aria-autocomplete="list"
        autocomplete="off"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        .value=${state.text}
        @input=${(/** @type {EventOf<HTMLInputElement>} */ event) => open(event.target.value)}
        @click=${() => open()}
        @keydown=${onKey}
      />
      ${
        state.open
          ? html`<div
              class="dp-options"
              id=${listId}
              role="listbox"
              aria-label=${this._t("Filters")}
              @mousedown=${
                // The box keeps the focus, so that the list stays open.
                (/** @type {Event} */ event) => event.preventDefault()
              }
              @keydown=${onListKey}
            >
              ${matches.map(
                (field) =>
                  html`<button
                    type="button"
                    class="dp-menu-item"
                    role="option"
                    aria-selected="false"
                    tabindex="-1"
                    @click=${() => this._addFilter(field.name)}
                  >
                    ${field.label}
                  </button>`,
              )}
              ${
                matches.length
                  ? nothing
                  : html`<span class="dp-muted">${this._t("No such filter.")}</span>`
              }
            </div>`
          : nothing
      }
    </div>`
  }

  /**
   * @param {*} key  The key of the row, or `PANEL`.
   * @param {string} title
   */
  _renderViewHead(key, title) {
    return html`<div class="dp-view-head">
      <span class="dp-view-title">${title}</span>
      ${this._button({
        label: this._t("Close"),
        local: true,
        icon: "close",
        iconOnly: true,
        action: "close",
        onClick: () => this._closeView(key),
      })}
    </div>`
  }

  /**
   * @param {Resource} resource
   * @param {Record<string, *>} record
   * @param {*} key  The key of the row, or `PANEL`.
   */
  _renderDetail(resource, record, key) {
    return renderDetail(this, resource, record, key)
  }

  /**
   * The panel of the records of an association that belong to one record.
   *
   * @param {Resource} resource
   * @param {Field} field
   * @param {Record<string, *>|null} config  See `nestedConfig`.
   */
  _renderNested(resource, field, config) {
    if (!config) {
      return nothing
    }
    // The panel gets a new configuration, and starts again, only when the values that the
    // configuration takes from the record change.
    const values = JSON.stringify([config.src, config.query, config.createValues, config.title])

    return guard(
      [resource, field.name, values],
      () =>
        html`<div class="dp-nested">
          <data-panel
            .config=${config}
            @dp-change=${() => this.refresh({ quiet: true })}
          ></data-panel>
        </div>`,
    )
  }

  // The name of the button that opens the nested panel of a field, below a row.
  /** @param {string} name */
  _nestedAction(name) {
    return `nested-${name}`
  }

  /**
   * Open the nested panel of a field below a row, or close it when it is open.
   *
   * @param {*} key  The key of the row.
   * @param {string} name  The name of the field.
   */
  _toggleNested(key, name) {
    const view = this._rowViews.get(key)
    if (view?.kind === "nested" && view.field === name) {
      this._closeView(key)
    } else {
      this._setView(key, { kind: "nested", field: name })
    }
  }

  /**
   * The value of an association with a nested panel, in a cell of the table: a link that opens
   * the panel below the row.
   *
   * @param {Resource} resource
   * @param {Field} field
   * @param {Record<string, *>} record
   * @param {*} key  The key of the row.
   * @returns {*}  Null: the value is no link.
   */
  _renderNestedLink(resource, field, record, key) {
    if (!field.association?.panel || field.render || !this._reachable(record)) {
      return null
    }
    if (!nestedConfig(resource, field, record)) {
      return null
    }

    const value = record[field.name]
    // The names of the first records and the count of the rest. With no name to show, the
    // count alone. An API that does not give the records has nothing to count: then the link
    // has the name of the field.
    const names = renderValue(this, resource, field, record)
    const count = record[`${field.name}.count`] ?? (Array.isArray(value) ? value.length : null)
    const text = names || (count === null ? field.label : String(count))
    const view = this._rowViews.get(key)

    return html`<button
      type="button"
      class="dp-link"
      data-action=${this._nestedAction(field.name)}
      aria-expanded=${String(view?.kind === "nested" && view.field === field.name)}
      ?disabled=${this._down}
      @click=${() => this._toggleNested(key, field.name)}
    >
      ${text}
    </button>`
  }

  /**
   * A value of the table or of a detail view, for its cell: the value alone, the value with
   * what opens its input, or the input.
   *
   * @param {Resource} resource
   * @param {Field} field
   * @param {Record<string, *>} record
   * @param {*} key  The key of the row, or `PANEL`.
   * @param {Inline["place"]} place
   * @param {boolean} editable  The user can change this value in place.
   */
  _inlinePart(resource, field, record, key, place, editable) {
    const detail = place === "detail"
    const link = detail ? null : this._renderNestedLink(resource, field, record, key)
    const value = link ?? renderValue(this, resource, field, record, detail)
    if (!editable) {
      return { content: value }
    }

    const { name } = field
    const open = this._inlineAt(key, place)
    if (open?.field === name && !field.inlineModal) {
      const form = this._renderInlineForm(resource, record, field, open)

      return { name, classes: "dp-editing", content: form }
    }

    // With no answer from the server, no new input opens. An open one stays.
    if (this._down) {
      return { name, content: value }
    }

    const start = () => this._startInline(key, field, place)
    // With no pencil, the keyboard still needs a way in. A detail view has a pencil that shows
    // only with the focus. In the table, the Edit button of the row is that way.
    const pencil =
      field.inlinePencil || detail
        ? this._button({
            label: this._t("Edit {field}", { field: this._labelText(field) }),
            icon: "pencil",
            iconOnly: true,
            action: `edit-${name}`,
            className: field.inlinePencil ? "dp-pencil" : "dp-pencil dp-pencil-quiet",
            onClick: start,
          })
        : nothing
    const content = html`${value} ${pencil}`
    if (field.inlinePencil) {
      return { name, content }
    }

    return {
      name,
      classes: "dp-editable",
      // The focus comes back here when the input closes.
      tabindex: "-1",
      content,
      press: (/** @type {PointerEvent} */ event) => {
        const { currentTarget: holder, clientX: x, clientY: y, timeStamp: time } = event
        this._press = { holder, x, y, time }
      },
      click: (/** @type {MouseEvent} */ event) => this._clickValue(event, start),
      keydown: (/** @type {KeyboardEvent} */ event) => {
        if (event.target === event.currentTarget && ["Enter", "F2"].includes(event.key)) {
          event.preventDefault()
          start()
        }
      },
    }
  }

  /**
   * The message of the dialog that holds the input of one field.
   *
   * @param {Field} field
   * @param {Record<string, *>} record
   * @param {string} id
   */
  _renderInlineMessage(field, record, id) {
    const { message, alert } = /** @type {import("../core/resource.js").InlineModal} */ (
      field.inlineModal
    )
    const said =
      typeof message === "function" ? message(record, context(this, field, record)) : message
    if (said === null || said === undefined || said === "") {
      return nothing
    }

    return alert
      ? html`<div class="dp-alert dp-alert-${alert}" id=${id}><span>${said}</span></div>`
      : html`<p class="dp-inline-message" id=${id}>${said}</p>`
  }

  // The input of one field in a dialog over the page (see `inlineModal`).
  _renderInlineDialog() {
    const open = this._inline
    const resource = /** @type {Resource} */ (this._resource)
    const field = open ? resource.fields[open.field] : null
    const record = open ? this._inlineRecord(open) : null
    if (!field?.inlineModal || !record) {
      return nothing
    }

    const id = `${this._idOf(open?.key)}-inline`
    const message = this._renderInlineMessage(field, record, `${id}-message`)
    const title = this._t("Edit {field}", { field: this._labelText(field) })

    return html`<dialog
      class="dp-dialog dp-inline-dialog"
      aria-label=${title}
      aria-describedby=${message === nothing ? nothing : `${id}-message`}
      @close=${(/** @type {EventOf<HTMLDialogElement>} */ event) =>
        event.target.open || this._stopInline(true)}
    >
      <form
        class="dp-inline dp-inline-modal"
        @submit=${(/** @type {EventOf<HTMLFormElement>} */ event) =>
          this._submitInline(event, record, field)}
        @input=${() => (this._inlineDirty = true)}
        @change=${() => (this._inlineDirty = true)}
      >
        <div class="dp-view-title">${title}</div>
        ${message} ${renderField(this, field, { record, errors: open?.errors || {}, idPrefix: id })}
        <div class="dp-confirm-actions">
          <button
            type="submit"
            class="dp-button dp-button-primary"
            ?disabled=${open?.busy || this._down}
          >
            ${this._t("Save")}
          </button>
          <button type="button" class="dp-button" @click=${() => this._stopInline()}>
            ${this._t("Cancel")}
          </button>
        </div>
      </form>
    </dialog>`
  }

  /**
   * The input of one field in the place of its value.
   *
   * @param {Resource} resource
   * @param {Record<string, *>} record
   * @param {Field} field
   * @param {Inline} open
   */
  _renderInlineForm(resource, record, field, open) {
    const stop = () => this._stopInline()
    const input = renderInput(this, field, {
      record,
      errors: open.errors || {},
      idPrefix: `${this._idOf(open.key)}-inline`,
      // The input has no `label` element here.
      labelled: true,
    })
    return html`<form
      class="dp-inline ${input.invalid ? "dp-invalid" : ""}"
      aria-label=${this._t("Edit {field}", { field: this._labelText(field) })}
      @submit=${(/** @type {EventOf<HTMLFormElement>} */ event) =>
        this._submitInline(event, record, field)}
      @input=${() => (this._inlineDirty = true)}
      @change=${() => (this._inlineDirty = true)}
      @keydown=${(/** @type {KeyboardEvent} */ event) => {
        if (event.key !== "Escape") {
          return
        }

        // The key closes the input, and not a dialog that the input is in.
        event.preventDefault()
        event.stopPropagation()
        stop()
      }}
    >
      <span class="dp-inline-row">
        ${input.control}
        <button
          type="submit"
          class="dp-btn dp-iconic dp-icon-only"
          title=${this._t("Save")}
          data-tip=${this._t("Save")}
          ?disabled=${open.busy || this._down}
        >
          ${icon("check")}<span class="dp-label">${this._t("Save")}</span>
        </button>
        ${this._button({
          label: this._t("Cancel"),
          local: true,
          icon: "close",
          iconOnly: true,
          onClick: stop,
        })}
      </span>
      ${input.errors}
    </form>`
  }

  /**
   * @param {Resource} resource
   * @param {Record<string, *>|null} record  Null: the form of a new record.
   * @param {*} key  The key of the row, or `PANEL`.
   */
  _renderForm(resource, record, key) {
    /** @type {Partial<View>} */
    const view = this._getView(key) || {}
    const list = record ? resource.updateFields : resource.createFields
    const problems = [view.message, ...(view.baseErrors || [])].filter(Boolean)

    return html`<form
      @submit=${(/** @type {EventOf<HTMLFormElement>} */ event) => this._submit(event, record, key)}
    >
      ${
        problems.length
          ? html`<div class="dp-alert dp-alert-error" role="alert">
              <span>${problems.join(" ")}</span>
            </div>`
          : nothing
      }
      ${renderFields(this, resource, list, {
        record,
        errors: view.errors || {},
        idPrefix: this._idOf(key),
      })}
      <button
        type="submit"
        class="dp-button dp-button-primary"
        ?disabled=${view.busy || this._down}
      >
        ${this._t(record ? "Update" : "Create")}
      </button>
      <button type="button" class="dp-button" @click=${() => this._cancelForm(key)}>
        ${this._t("Cancel")}
      </button>
    </form>`
  }

  /** @param {Resource} resource */
  _renderCollection(resource) {
    // A column with an open input stays until the input closes: it has what the user typed.
    const editing = this._inline?.place === "cell" ? this._inline.field : null
    const columns = this._columnList(resource)
      .filter((column) => !column.hidden || column.field.name === editing)
      .map((column) => column.field)
    const colspan = columns.length + 1 + (resource.selectable ? 1 : 0)
    /**
     * @param {Record<string, *>} record
     * @param {number} i
     */
    const keyOf = (record, i) => this._keyOf(record, i)
    const keys = /** @type {Record<string, *>[]} */ (this._records).map(keyOf)
    const choosable = keys.filter((key, i) =>
      this._reachable(/** @type {Record<string, *>[]} */ (this._records)[i]),
    )
    const chosen = choosable.filter((key) => this._selected.has(key)).length
    const extra = this._actionParts(resource.collectionActions, null)
    // A write that replaces the record needs all of it, and with `fetchRecord` the list has
    // only a part: then the detail view is the place to change one value.
    const partial = resource.fetchRecord && resource.endpoints.update.method === "PUT"
    const inline = partial ? new Set() : this._inlineNames(resource)

    return html`
      ${this._renderHeader(
        resource,
        html`${extra.inline}
        ${
          resource.can.create
            ? this._button({
                label: this._t("New"),
                icon: "plus",
                action: "new",
                onClick: () => this._toggleView(PANEL, "new"),
              })
            : nothing
        }
        ${this._menu(`${this._uid}-menu-panel`, this._t("More"), extra.items)}`,
      )}
      <div
        class="dp-body ${this._filtersOpen && resource.filterPlace === "side" ? "dp-has-side" : ""}"
      >
        ${this._renderTop(resource)}
        ${
          this._view?.kind === "new"
            ? html`<div class="dp-view dp-new">
                ${this._renderViewHead(
                  PANEL,
                  this._t("New {record}", { record: resource.recordTitle }),
                )}
                ${this._renderForm(resource, null, PANEL)}
              </div>`
            : nothing
        }
        ${this._selected.size ? this._renderBatch(resource) : nothing}
        <div class="dp-table-wrapper">
          <table>
            <thead>
              <tr>
                ${
                  resource.selectable
                    ? html`<th class="dp-select">
                        <label>
                          <input
                            type="checkbox"
                            .checked=${choosable.length > 0 && chosen === choosable.length}
                            .indeterminate=${chosen > 0 && chosen < choosable.length}
                            ?disabled=${!choosable.length}
                            @change=${(/** @type {EventOf<HTMLInputElement>} */ event) => {
                              this._selected = new Set(event.target.checked ? choosable : [])
                            }}
                          />
                          <span class="dp-sr">${this._t("Select all records")}</span>
                        </label>
                      </th>`
                    : nothing
                }
                ${columns.map((field) => this._renderColumnHeader(field))}
                <th class="dp-actions-head">
                  <span class="dp-sr">${this._t("Actions")}</span>
                  <span class="dp-head-buttons">
                    ${
                      resource.chooseColumns && resource.listFields.length > 1
                        ? this._button({
                            label: this._t("Columns"),
                            local: true,
                            icon: "columns",
                            iconOnly: true,
                            action: "columns",
                            pressed: this._view?.kind === "columns",
                            onClick: () => this._toggleView(PANEL, "columns"),
                          })
                        : nothing
                    }
                    ${this._renderRefresh(resource)}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              ${repeat(/** @type {Record<string, *>[]} */ (this._records), keyOf, (record, i) =>
                this._renderRow(resource, columns, record, keys[i], i, colspan, inline),
              )}
              ${
                /** @type {Record<string, *>[]} */ (this._records).length
                  ? nothing
                  : html`<tr>
                      <td class="dp-empty" colspan=${colspan}>${this._t("No records.")}</td>
                    </tr>`
              }
            </tbody>
            ${this._renderSummary(resource, columns)}
          </table>
        </div>
        ${this._renderFooter(resource)}
      </div>
    `
  }

  /**
   * The rows of the `summary` option, at the foot of the table. A row shows when one of its
   * cells has a column, and the page has records.
   *
   * @param {Resource} resource
   * @param {Field[]} columns
   */
  _renderSummary(resource, columns) {
    const rows = [...resource.summary.entries()].filter(([, row]) =>
      columns.some((field) => Object.hasOwn(row.cells, field.name)),
    )
    if (!rows.length || !(/** @type {Record<string, *>[]} */ (this._records).length)) {
      return nothing
    }

    return html`<tfoot>
      ${rows.map(([place, row]) => this._renderSummaryRow(resource, row, place, columns))}
    </tfoot>`
  }

  /**
   * @param {Resource} resource
   * @param {import("../core/summary.js").SummaryRow} row
   * @param {number} place  The place of the row in the `summary` option.
   * @param {Field[]} columns
   */
  _renderSummaryRow(resource, row, place, columns) {
    // The columns before the first value are free for the label, and the column of the
    // checkboxes goes with them. That column alone is too narrow for a label.
    const lead = columns.findIndex((field) => Object.hasOwn(row.cells, field.name))
    const boxes = resource.selectable ? 1 : 0
    const name = row.label
      ? html`<span class="dp-summary-label">${row.label}</span>`
      : html`<span class="dp-sr">${this._t("Summary")}</span>`
    let head = boxes ? html`<td></td>` : nothing
    if (lead) {
      head = html`<th scope="row" colspan=${lead + boxes}>${name}</th>`
    }

    const answer = row.src ? this._summaryData.get(place) : null
    if (answer?.error) {
      return html`<tr class="dp-summary" data-summary=${place}>
        ${head}
        <td class="dp-summary-error" colspan=${columns.length - lead + 1}>
          ${lead ? nothing : name} ${answer.error}
        </td>
      </tr>`
    }

    const records = /** @type {Record<string, *>[]} */ (
      (row.all && this._listRecords) || this._records
    )
    const data = row.src ? (answer?.data ?? null) : this._payload
    const cells = columns.slice(lead).map((field, i) => {
      const cell = Object.hasOwn(row.cells, field.name) ? row.cells[field.name] : null
      const content = cell
        ? this._summaryContent(resource, row, cell, { records, data, field, panel: this, html })
        : nothing

      // With no free column, the label goes above the first value.
      return html`<td data-field=${field.name}>${!lead && !i ? name : nothing} ${content}</td>`
    })

    return html`<tr class="dp-summary" data-summary=${place}>
      ${head}${cells}
      <td class="dp-row-actions"></td>
    </tr>`
  }

  /**
   * @param {Resource} resource
   * @param {import("../core/summary.js").SummaryRow} row
   * @param {import("../core/summary.js").SummaryCell} cell
   * @param {import("../core/summary.js").SummaryContext} context
   */
  _summaryContent(resource, row, cell, context) {
    if (cell.content) {
      return cell.content(context)
    }

    const value = summaryValue(cell, context)
    const content = cell.render
      ? cell.render(value, context)
      : summaryText(cell, context.field, value, resource)
    // A cell with nothing to show has no label.
    if (isBlank(content) || content === nothing) {
      return nothing
    }

    // The label of the row says what its values are. With no label, each value says it.
    const named = row.label || typeof cell.calc !== "string" ? null : this._calcName(cell.calc)
    const caption = cell.label ?? named

    return caption ? html`<span class="dp-summary-caption">${caption}</span> ${content}` : content
  }

  // The words of a calculation of the panel.
  /** @param {import("../core/summary.js").SummaryCalc} calc */
  _calcName(calc) {
    switch (calc) {
      case "sum":
        return this._t("sum")
      case "average":
        return this._t("average")
      case "min":
        return this._t("min")
      case "max":
        return this._t("max")
      default:
        return this._t("count")
    }
  }

  /** @param {Resource} resource */
  _renderBatch(resource) {
    const records = this.selected
    const actions = resource.memberActions.filter((action) => action.batch)
    // An action is for all of the selected records, or for none.
    /** @param {string} name */
    const refused = (name) =>
      this._permitsAll(records, name)
        ? {}
        : { disabled: true, title: this._t("Some of the selected records do not permit this.") }

    return html`<div class="dp-batch" role="group" aria-label=${this._t("Selected records")}>
      <span>${this._t("{count} selected", { count: records.length })}</span>
      ${actions.map((action) =>
        this._button({
          label:
            action.label ??
            humanize(action.name, /** @type {Resource} */ (this._resource).inflections),
          icon: action.icon || "bolt",
          action: action.name,
          danger: action.danger,
          onClick: () => this._runAction(action, records),
          ...refused(action.name),
        }),
      )}
      ${
        resource.can.delete
          ? this._button({
              label: this._t("Delete"),
              icon: "trash",
              action: "delete",
              danger: true,
              onClick: () => this._deleteSelected(),
              ...refused("delete"),
            })
          : nothing
      }
      ${this._button({
        label: this._t("Clear"),
        local: true,
        icon: "close",
        action: "clear",
        onClick: () => {
          this._selected = new Set()
          this._keepFocus(true)
        },
      })}
    </div>`
  }

  /** @param {Field} field */
  _renderColumnHeader(field) {
    if (!field.sortable) {
      return html`<th>${field.label}</th>`
    }

    const place = this._sort.findIndex((item) => item.field === field.name)
    const key = this._sort[place]
    const direction = key ? (key.desc ? "descending" : "ascending") : "none"

    // The first key of the sort stands out, and only its heading names the sort to a screen
    // reader: ARIA asks for one such heading in a table. A later key only puts equal records
    // in order.
    return html`<th
      aria-sort=${place > 0 ? "none" : direction}
      data-sort=${direction}
      ?data-sort-later=${place > 0}
    >
      <button
        type="button"
        class="dp-sort"
        ?disabled=${this._down && !this._resource?.clientSide}
        @click=${() => this._sortBy(field.name)}
      >
        ${field.label}<span class="dp-sort-arrows" aria-hidden="true"></span>
      </button>
    </th>`
  }

  /**
   * @param {Resource} resource
   * @param {Field[]} columns
   * @param {Record<string, *>} record
   * @param {*} key  The key of the row.
   * @param {number} i
   * @param {number} colspan
   * @param {Set<string>} inline  The fields that the user can change in place.
   */
  _renderRow(resource, columns, record, key, i, colspan, inline) {
    const view = this._rowViews.get(key)
    // The full form of the row changes the same values, so the two do not show together.
    const open =
      inline.size > 0 &&
      view?.kind !== "edit" &&
      this._reachable(record) &&
      recordPermits(resource, record, "update")
    const can = open ? inline : new Set()
    /** @param {EventOf<HTMLInputElement>} event */
    const toggle = (event) => {
      const selected = new Set(this._selected)
      if (event.target.checked) {
        selected.add(key)
      } else {
        selected.delete(key)
      }
      this._selected = selected
    }

    const pk = record[resource.pkField]
    const select = isBlank(pk)
      ? this._t("Select row {number}", { number: i + 1 })
      : this._t("Select {record} {id}", { record: resource.recordTitle, id: pk })

    return html`<tr class="dp-record ${i % 2 ? "dp-even" : ""}" data-row=${i}>
        ${
          resource.selectable
            ? html`<td class="dp-select">
                <input
                  type="checkbox"
                  aria-label=${select}
                  .checked=${this._selected.has(key)}
                  ?disabled=${!this._reachable(record)}
                  @change=${toggle}
                />
              </td>`
            : nothing
        }
        ${
          // By name: an open input keeps its text when a column before it goes or moves.
          repeat(
            columns,
            (field) => field.name,
            (field) => {
              const editable = can.has(field.name)
              const part = this._inlinePart(resource, field, record, key, "cell", editable)

              return html`<td
                data-label=${this._labelText(field)}
                class=${part.classes ?? nothing}
                data-inline=${part.name ?? nothing}
                tabindex=${part.tabindex ?? nothing}
                @pointerdown=${part.press}
                @click=${part.click}
                @keydown=${part.keydown}
              >
                ${part.content}
              </td>`
            },
          )
        }
        <td class="dp-row-actions">
          ${this._renderRecordActions(resource, record, key, { fold: this._compact })}
        </td>
      </tr>
      ${
        view && key !== this._opened
          ? html`<tr class="dp-view-row">
              <td colspan=${colspan}>
                <div class="dp-view dp-${view.kind}">
                  ${this._renderRowView(resource, record, key, view)}
                </div>
              </td>
            </tr>`
          : nothing
      }`
  }

  /**
   * @param {Resource} resource
   * @param {Record<string, *>} record
   * @param {*} key  The key of the row.
   * @param {View} view
   */
  _renderRowView(resource, record, key, view) {
    if (view.kind === "nested") {
      return this._renderNestedView(resource, record, key, view)
    }

    const full = this._full.get(key)
    const title = this._viewTitle(resource, full ? full.record : record, view)

    return html`${this._renderViewHead(key, title)}
    ${this._renderRecordView(resource, record, key, view)}`
  }

  /**
   * @param {Resource} resource
   * @param {Record<string, *>|null|undefined} record
   * @param {View} view
   * @returns {string}  The title of the detail view, or of the form, of a record.
   */
  _viewTitle(resource, record, view) {
    const { showTitle } = resource
    const given =
      view.kind !== "show" || !record || !showTitle
        ? null
        : typeof showTitle === "function"
          ? showTitle(record)
          : record[showTitle]

    return isBlank(given)
      ? this._t(view.kind === "show" ? "Show {record}" : "Edit {record}", {
          record: resource.recordTitle,
        })
      : String(given)
  }

  /**
   * The detail view or the form of a record, with no heading.
   *
   * @param {Resource} resource
   * @param {Record<string, *>|null|undefined} record  The record as the list has it. The
   *   record of the show dialog can be in no page of the list.
   * @param {*} key  The key of the row.
   * @param {View} view
   */
  _renderRecordView(resource, record, key, view) {
    const full = this._full.get(key)
    if (full?.error && !full.record) {
      return html`<div class="dp-alert dp-alert-error" role="alert">
        <span>${full.error}</span>
        <button type="button" class="dp-button" @click=${() => this._loadFull(key)}>
          ${this._t("Try again")}
        </button>
      </div>`
    }

    const whole = full ? full.record : record
    if (!whole) {
      return html`<div class="dp-loading" role="status">${this._spinner()}</div>`
    }

    return view.kind === "show"
      ? this._renderDetail(resource, whole, key)
      : this._renderForm(resource, whole, key)
  }

  // The record of the show dialog, in a dialog over the page (see `showModal`).
  _renderRecordDialog() {
    const key = this._opened
    const resource = /** @type {Resource} */ (this._resource)
    const view = key === undefined ? null : this._rowViews.get(key)
    if (!view || !resource.showModal) {
      return nothing
    }

    const { width } = resource.showModal
    const listed = this._listed(key)
    const full = this._full.get(key)
    // With `fetchRecord`, the record is there when the API gave all of it.
    const record = full ? full.record : listed
    const editing = view.kind === "edit"
    const title = this._viewTitle(resource, record, view)
    const onCancel = (/** @type {Event} */ event) => {
      // The Escape key closes the form, then the dialog.
      if (editing) {
        event.preventDefault()
        this._cancelForm(key)
      }
    }

    return html`<dialog
      class="dp-dialog dp-show-dialog"
      aria-label=${title}
      style=${width ? styleMap({ "--dp-show-width": width }) : nothing}
      @cancel=${onCancel}
      @close=${(/** @type {Event} */ event) =>
        /** @type {HTMLDialogElement} */ (event.target).open || this._closeRecord()}
    >
      <div class="dp-view dp-${view.kind}">
        <div class="dp-view-head">
          <span class="dp-view-title">${title}</span>
          <span class="dp-show-actions">
            ${
              !editing && record
                ? this._renderRecordActions(resource, record, key, {
                    show: false,
                    // The row of the record has a menu too.
                    place: "-dialog",
                  })
                : nothing
            }
            ${this._button({
              label: this._t("Close"),
              local: true,
              icon: "close",
              iconOnly: true,
              action: "close",
              onClick: () => this._closeRecord(),
            })}
          </span>
        </div>
        ${this._renderAlert()} ${this._renderRecordView(resource, listed, key, view)}
      </div>
    </dialog>`
  }

  /**
   * The nested panel of a field, below the row of its record. The heading of the view is the
   * heading of the panel, so the panel has none of its own.
   *
   * @param {Resource} resource
   * @param {Record<string, *>} record
   * @param {*} key  The key of the row.
   * @param {View} view
   */
  _renderNestedView(resource, record, key, view) {
    const field = resource.fields[/** @type {string} */ (view.field)]
    const config = field ? nestedConfig(resource, field, record) : null
    if (!config) {
      return nothing
    }

    const title = typeof config.title === "string" && config.title ? config.title : field.label

    return html`${this._renderViewHead(key, title)}
    ${this._renderNested(resource, field, { ...config, title: false })}`
  }

  /** @param {Resource} resource */
  _renderFooter(resource) {
    const page = this._page
    const sizes = resource.pagination.pageSize
    const size = page?.pageSize ?? this._wantPageSize

    return html`<div class="dp-footer">
      <span class="dp-count">
        ${
          page?.count != null
            ? this._t("{shown} of {count} total", {
                shown: /** @type {Record<string, *>[]} */ (this._records).length,
                count: page.count,
              })
            : this._t("{shown} total", {
                shown: /** @type {Record<string, *>[]} */ (this._records).length,
              })
        }
      </span>
      <span class="dp-pages">
        ${page ? this._renderPages(resource, page) : nothing}
        ${
          sizes.length > 1
            ? html`<span class="dp-page-size">
                <select
                  aria-label=${this._t("Records per page")}
                  ?disabled=${this._down && !resource.clientSide}
                  @change=${(/** @type {EventOf<HTMLSelectElement>} */ event) =>
                    this._setPageSize(Number(event.target.value))}
                >
                  ${sizes.map(
                    (item) =>
                      html`<option
                        value=${item}
                        ?selected=${item === size}
                        .selected=${item === size}
                      >
                        ${item}
                      </option>`,
                  )}
                </select>
                ${this._t("per page")}
              </span>`
            : nothing
        }
      </span>
    </div>`
  }

  /**
   * @param {Resource} resource
   * @param {PageInfo} page
   */
  _renderPages(resource, page) {
    // With no total, the server can only say whether there are more pages.
    if (page.totalPages === null) {
      if (!page.hasPrevious && !page.hasNext) {
        return nothing
      }

      return html`
        ${
          page.hasPrevious
            ? this._button({
                label: this._t("Previous"),
                icon: "left",
                local: resource.clientSide,
                onClick: () => this._setPage(page.page - 1),
              })
            : nothing
        }
        <span aria-current="page" tabindex="-1">${page.page}</span>
        ${
          page.hasNext
            ? this._button({
                label: this._t("Next"),
                icon: "right",
                local: resource.clientSide,
                onClick: () => this._setPage(page.page + 1),
              })
            : nothing
        }
      `
    }

    const numbers = pageWindow(page.page, page.totalPages, resource.pagination.window)
    /** @param {EventOf<HTMLInputElement>} event */
    const jump = (event) => {
      const number = Number(event.target.value)
      event.target.value = ""
      // The check above does not reach into this function.
      if (
        Number.isInteger(number) &&
        number >= 1 &&
        number <= /** @type {number} */ (page.totalPages)
      ) {
        this._setPage(number)
      }
    }

    return html`${numbers.map((number) => {
      if (number === null) {
        return html`<span>…</span>`
      }
      if (number === page.page) {
        return html`<span aria-current="page" tabindex="-1">${number}</span>`
      }

      return this._button({
        label: String(number),
        ariaLabel: this._t("Page {number}", { number }),
        local: resource.clientSide,
        onClick: () => this._setPage(number),
      })
    })}
    ${
      // Some pages have no link, so let the user name one.
      numbers.includes(null)
        ? html`<input
            type="number"
            inputmode="numeric"
            class="dp-jump"
            min="1"
            max=${page.totalPages}
            placeholder=${this._t("page")}
            aria-label=${this._t("Go to page")}
            ?disabled=${this._down && !resource.clientSide}
            @change=${jump}
          />`
        : nothing
    }`
  }

  /** @param {Resource} resource */
  _renderSingular(resource) {
    const record = /** @type {Record<string, *>[]} */ (this._records)[0]
    const editing = this._view?.kind === "edit"

    return html`
      ${this._renderHeader(
        resource,
        this._renderRecordActions(resource, record, PANEL, { show: false }),
      )}
      <div class="dp-body">
        ${this._renderTop(resource)}
        <div class="dp-view dp-${editing ? "edit" : "show"}">
          ${
            editing
              ? this._renderForm(resource, record, PANEL)
              : this._renderDetail(resource, record, PANEL)
          }
        </div>
      </div>
    `
  }
}

if (!customElements.get("data-panel")) {
  customElements.define("data-panel", DataPanel)
}

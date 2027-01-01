import { LitElement, html, nothing, repeat } from "../vendor/lit-all.min.js"
import { request } from "../core/http.js"
import { describeOpenAPI, isOpenAPI } from "../core/openapi.js"
import {
  buildResource,
  collectionUrl,
  defaults,
  formFields,
  memberUrl,
  mergeConfig,
  recordPermits,
} from "../core/resource.js"
import { cycleSort, listQuery, pageWindow, parseList, parseSort } from "../core/list.js"
import { parseErrors, readForm } from "../core/form.js"
import { renderFields, renderValue } from "./render.js"
import { adoptStyles } from "./styles.js"

/** @typedef {import("../core/resource.js").Resource} Resource */
/** @typedef {import("../core/resource.js").Action} Action */

/**
 * An open block below the header, or below a row: help, one record, or a form.
 *
 * @typedef {object} View
 * @property {"help"|"new"|"show"|"edit"} kind
 * @property {boolean} [busy]  A write is in progress.
 * @property {string|null} [message]  Why the last write failed.
 * @property {string[]} [baseErrors]  Errors that belong to no field.
 * @property {Record<string, string[]>} [errors]  Errors by field name.
 */

/**
 * @typedef {object} Alert
 * @property {"info"|"success"|"warning"|"error"} type
 * @property {string} message
 * @property {boolean} [load]  True for a failed load. The next good load removes it.
 */

// The key of the view that belongs to the panel, not to a row.
const PANEL = Symbol("panel")

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"]

let nextId = 1

const SPINNER = html`<svg class="dp-spinner" viewBox="25 25 50 50" aria-label="Loading">
  <circle cx="50" cy="50" r="20" fill="none" />
</svg>`

// The token that a Rails or Django page expects with a write. Other origins never get it.
function csrfHeaders(url) {
  if (new URL(url, location.href).origin !== location.origin) {
    return {}
  }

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

/**
 * A panel to list, show, create, update and delete the records of one REST resource.
 *
 *     <data-panel src="/api/users"></data-panel>
 *
 * @fires dp-load  After each good load. Detail: `{ records, page }`.
 * @fires dp-change  After a write. Detail: `{ action, record }`.
 * @fires dp-error  After a failed load. Detail: `{ error }`.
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
    _busy: { state: true },
    _alert: { state: true },
    _view: { state: true },
    _rowViews: { state: true },
    _paused: { state: true },
  }

  constructor() {
    super()
    this.src = ""
    this.singular = false
    this.config = {}

    this._uid = `dp${nextId++}`
    this._config = null
    this._schema = null
    this._sampled = false
    /** @type {Resource|null} */
    this._resource = null
    /** @type {object[]|null} Null until the first good load. */
    this._records = null
    this._isSingular = false
    /** @type {import("../core/list.js").PageInfo|null} */
    this._page = null
    /** @type {import("../core/list.js").SortKey[]} */
    this._sort = []
    this._wantPage = null
    this._wantPageSize = null

    this._busy = false
    /** @type {Alert|null} */
    this._alert = null
    /** @type {View|null} */
    this._view = null
    /** @type {Map<*, View>} By primary key. */
    this._rowViews = new Map()
    this._paused = false

    this._setupId = 0
    this._requestId = 0
    this._timer = null
  }

  /** The normalized description of the resource, or null before `src` is set. */
  get resource() {
    return this._resource
  }

  /** The records on screen. */
  get records() {
    return this._records || []
  }

  // Render into the page, so that the page's styles apply. See `styles.js`.
  createRenderRoot() {
    return this
  }

  connectedCallback() {
    super.connectedCallback()
    adoptStyles(this.getRootNode())
    this._startTimer()
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    this._stopTimer()
  }

  willUpdate(changed) {
    if (changed.has("src") || changed.has("config") || changed.has("singular")) {
      this._setup()
    }
  }

  // Read the configuration, ask the API to describe itself, then load the records.
  async _setup() {
    const setupId = ++this._setupId
    this._stopTimer()

    const config = mergeConfig(defaults, this.config, {
      src: this.src || undefined,
      singular: this.singular || undefined,
    })
    this._config = config
    this._schema = null
    this._sampled = false
    this._records = null
    this._page = null
    this._alert = null
    this._view = null
    this._rowViews = new Map()

    if (!config.src) {
      this._resource = null
      return
    }

    this._sort = parseSort(config.initialSort)
    this._wantPage = config.pagination.initialPage
    this._wantPageSize = config.pagination.pageSize[0] ?? null
    this._resource = buildResource(config)
    this._busy = true

    const schema = await this._loadSchema(config, this._resource)
    if (setupId !== this._setupId) {
      return
    }

    this._schema = schema
    this._resource = buildResource(config, schema)
    await this.refresh()
    this._startTimer()
  }

  // A schema is optional: with none, the fields come from the configuration or the first record.
  async _loadSchema(config, resource) {
    let doc = config.schema
    if (doc === false) {
      return null
    }

    if (typeof doc === "string") {
      doc = (await this._request(doc)).data
    } else if (!doc) {
      doc = (await this._request(collectionUrl(resource), { method: "OPTIONS" })).data
    }

    return isOpenAPI(doc) ? describeOpenAPI(doc, config.src) : null
  }

  _request(url, options = {}) {
    const config = this._config
    const method = options.method || "GET"
    const extra = typeof config.headers === "function" ? config.headers() : config.headers
    const csrf = config.csrf && !SAFE_METHODS.includes(method) ? csrfHeaders(url) : {}

    return request(url, {
      ...options,
      headers: { ...csrf, ...extra },
      fetch: config.fetch || undefined,
    })
  }

  _emit(name, detail) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }))
  }

  /**
   * Load the records again.
   *
   * @param {{quiet?: boolean}} [options]  `quiet` leaves out the spinner.
   */
  async refresh({ quiet = false } = {}, retry = true) {
    const resource = this._resource
    if (!resource) {
      return
    }

    const requestId = ++this._requestId
    if (!quiet) {
      this._busy = true
    }

    const state = { sort: this._sort, page: this._wantPage, pageSize: this._wantPageSize }
    const result = await this._request(collectionUrl(resource), {
      query: listQuery(resource, state),
    })

    // A newer request, or a new configuration, makes this response stale.
    if (requestId !== this._requestId || resource !== this._resource) {
      return
    }
    this._busy = false

    let list = result.ok ? parseList(result.data, resource, state) : { error: result.error }
    if (resource.singular === true && "records" in list) {
      list = { error: "Expected one record, but got a list" }
    } else if (resource.singular === false && "record" in list) {
      list = { error: "Expected a list of records" }
    }

    if ("error" in list) {
      this._alert = { type: "error", message: list.error, load: true }
      this._emit("dp-error", { error: list.error })
      return
    }
    if (this._alert?.load) {
      this._alert = null
    }

    // The last record of the last page is gone: step back, once.
    if ("records" in list && !list.records.length && list.page && list.page.page > 1 && retry) {
      this._wantPage = list.page.totalPages || list.page.page - 1
      return this.refresh({ quiet }, false)
    }

    this._isSingular = "record" in list
    this._records = "record" in list ? [list.record] : list.records
    this._page = "record" in list ? null : list.page

    // With no schema, the first record gives the types (and the fields, if nothing names them).
    if (!this._schema && !this._sampled && this._records[0]) {
      this._sampled = true
      this._resource = buildResource(this._config, null, this._records[0])
    }

    this._emit("dp-load", { records: this._records, page: this._page })
  }

  _startTimer() {
    this._stopTimer()

    const seconds = this._resource?.autoRefreshSeconds
    if (!seconds || !this.isConnected) {
      return
    }

    // Wait for each refresh to end before the next wait starts, so that they cannot pile up.
    this._timer = setTimeout(async () => {
      if (!this._paused && !document.hidden) {
        await this.refresh({ quiet: true })
      }
      this._startTimer()
    }, seconds * 1000)
  }

  _stopTimer() {
    clearTimeout(this._timer)
    this._timer = null
  }

  _getView(key) {
    return key === PANEL ? this._view : this._rowViews.get(key) || null
  }

  _setView(key, view) {
    if (key === PANEL) {
      this._view = view
      return
    }

    const views = new Map(this._rowViews)
    if (view) {
      views.set(key, view)
    } else {
      views.delete(key)
    }
    this._rowViews = views
  }

  // Open the view, or close it when it is open already.
  _toggleView(key, kind) {
    this._setView(key, this._getView(key)?.kind === kind ? null : { kind })
  }

  _sortBy(name) {
    this._sort = cycleSort(this._sort, name)
    if (this._wantPage) {
      this._wantPage = 1
    }
    this.refresh()
  }

  _setPage(page) {
    this._wantPage = page
    this.refresh()
  }

  _setPageSize(pageSize) {
    this._wantPageSize = pageSize
    this._wantPage = 1
    this.refresh()
  }

  // The URL of a record, or of an action on it. A singular resource has one URL for everything.
  _recordUrl(record, action = "") {
    const resource = this._resource
    if (this._isSingular || !record) {
      return collectionUrl(resource, action)
    }

    return memberUrl(resource, record[resource.pkField], action)
  }

  async _submit(event, record, key) {
    event.preventDefault()

    const resource = this._resource
    const view = this._getView(key)
    if (!view || view.busy) {
      return
    }

    const fields = formFields(resource, record ? resource.updateFields : resource.createFields)
    const inputs = {}
    for (const control of event.target.querySelectorAll("[name]")) {
      inputs[control.name] = control.type === "checkbox" ? control.checked : control.value
    }

    const replace = Boolean(record) && resource.updateMethod === "PUT"
    const { body, errors } = readForm(fields, inputs, record, replace)
    if (Object.keys(errors).length) {
      this._setView(key, { kind: view.kind, errors })
      return
    }

    // Nothing to save.
    if (record && !Object.keys(body).length) {
      this._setView(key, null)
      return
    }

    this._setView(key, { ...view, busy: true })
    const result = record
      ? await this._request(this._recordUrl(record), { method: resource.updateMethod, body })
      : await this._request(collectionUrl(resource), { method: "POST", body })

    if (!result.ok) {
      const parsed = parseErrors(result.data, resource.nonFieldErrorKeys)
      this._setView(key, {
        kind: view.kind,
        message: result.error,
        baseErrors: parsed.base,
        errors: parsed.fields,
      })
      return
    }

    this._setView(key, null)
    this._emit("dp-change", { action: record ? "update" : "create", record: result.data })
    await this.refresh()
  }

  async _delete(record) {
    if (!confirm("Are you sure you want to delete this record?")) {
      return
    }

    this._busy = true
    const result = await this._request(this._recordUrl(record), { method: "DELETE" })
    if (!result.ok) {
      this._busy = false
      this._alert = { type: "error", message: result.error }
      return
    }

    this._setView(record[this._resource.pkField], null)
    this._emit("dp-change", { action: "delete", record })
    await this.refresh()
  }

  /**
   * @param {Action} action
   * @param {object|null} record  Null for an action on the collection.
   */
  async _runAction(action, record = null) {
    if (action.confirm && !confirm(action.confirm)) {
      return
    }

    this._busy = true
    let message = null
    if (action.run) {
      try {
        message = await action.run({ record, panel: this })
      } catch (error) {
        this._busy = false
        this._alert = { type: "error", message: error.message }
        return
      }
    } else {
      const url = this._recordUrl(record, action.path ?? action.name)
      const result = await this._request(url, { method: action.method || "POST" })
      if (!result.ok) {
        this._busy = false
        this._alert = { type: "error", message: result.error }
        return
      }
      message = result.data?.message
    }

    this._alert = typeof message === "string" && message ? { type: "success", message } : null
    this._emit("dp-change", { action: action.name, record })
    await this.refresh()
  }

  render() {
    const resource = this._resource
    if (!resource) {
      return nothing
    }

    let body = nothing
    if (this._records === null) {
      body = this._alert ? nothing : html`<div class="dp-loading">${SPINNER}</div>`
    } else if (this._isSingular) {
      body = this._renderSingular(resource)
    } else {
      body = this._renderCollection(resource)
    }

    return html`${this._renderAlert()}${body}`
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
      ${this._renderLink("×", () => (this._alert = null), { label: "Dismiss" })}
    </div>`
  }

  _renderLink(text, onClick, { danger = false, label = null } = {}) {
    return html`<button
      type="button"
      class="dp-link ${danger ? "dp-danger" : ""}"
      aria-label=${label ?? nothing}
      @click=${onClick}
    >
      ${text}
    </button>`
  }

  // The links for a record: the builtin ones that it permits, and the custom ones between them.
  _renderRecordActions(resource, record, key, { show = true } = {}) {
    const permits = (action) => recordPermits(resource, record, action)

    return html`
      ${
        show && resource.can.show && permits("show")
          ? this._renderLink("Show", () => this._toggleView(key, "show"))
          : nothing
      }
      ${
        resource.can.update && permits("update")
          ? this._renderLink("Edit", () => this._toggleView(key, "edit"))
          : nothing
      }
      ${resource.memberActions.map((action) =>
        permits(action.name)
          ? this._renderLink(action.label ?? action.name, () => this._runAction(action, record), {
              danger: action.danger,
            })
          : nothing,
      )}
      ${
        resource.can.delete && permits("delete")
          ? this._renderLink("Delete", () => this._delete(record), { danger: true })
          : nothing
      }
    `
  }

  _renderHeader(resource, actions) {
    return html`<div class="dp-header">
        <span class="dp-title">${resource.title} ${this._busy ? SPINNER : nothing}</span>
        <span class="dp-actions">
          ${resource.help ? this._renderLink("Help", () => this._toggleView(PANEL, "help")) : nothing}
          ${
            resource.autoRefreshSeconds
              ? this._renderLink(this._paused ? "Resume" : "Pause", () => {
                  this._paused = !this._paused
                })
              : nothing
          }
          ${resource.can.refresh ? this._renderLink("Refresh", () => this.refresh()) : nothing}
          ${actions}
        </span>
      </div>
      ${
        this._view?.kind === "help"
          ? html`<div class="dp-view dp-help">
              ${this._renderClose(PANEL)}
              <span class="dp-view-title">Help</span>
              <div>${resource.help}</div>
            </div>`
          : nothing
      }`
  }

  _renderClose(key) {
    return html`<button
      type="button"
      class="dp-link dp-close"
      @click=${() => this._setView(key, null)}
    >
      Close
    </button>`
  }

  _renderDetail(resource, record) {
    return html`<dl>
      ${resource.showFields.map((name) => {
        const field = resource.fields[name]
        return html`<dt>${field.label}</dt>
          <dd>${renderValue(this, resource, field, record, true)}</dd>`
      })}
    </dl>`
  }

  _renderForm(resource, record, key) {
    const view = this._getView(key) || {}
    const list = record ? resource.updateFields : resource.createFields
    const problems = [view.message, ...(view.baseErrors || [])].filter(Boolean)
    const scope = key === PANEL ? "form" : key

    return html`<form @submit=${(event) => this._submit(event, record, key)}>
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
        idPrefix: `${this._uid}-${scope}`,
      })}
      <button
        type="submit"
        class="dp-button dp-button-large dp-button-primary"
        ?disabled=${view.busy}
      >
        ${record ? "Update" : "Create"}
      </button>
      <button
        type="button"
        class="dp-button dp-button-large"
        @click=${() => this._setView(key, null)}
      >
        Cancel
      </button>
    </form>`
  }

  _renderCollection(resource) {
    const columns = resource.listFields.map((name) => resource.fields[name])
    const colspan = columns.length + 1
    const keyOf = (record, i) => record[resource.pkField] ?? `row-${i}`

    return html`
      ${this._renderHeader(
        resource,
        html`${resource.collectionActions.map((action) =>
          this._renderLink(action.label ?? action.name, () => this._runAction(action), {
            danger: action.danger,
          }),
        )}
        ${
          resource.can.create
            ? this._renderLink("New", () => this._toggleView(PANEL, "new"))
            : nothing
        }`,
      )}
      ${
        this._view?.kind === "new"
          ? html`<div class="dp-view dp-new">
              ${this._renderClose(PANEL)}
              <span class="dp-view-title">New ${resource.recordTitle}</span>
              ${this._renderForm(resource, null, PANEL)}
            </div>`
          : nothing
      }
      <div class="dp-table-wrapper">
        <table>
          <thead>
            <tr>
              ${columns.map((field) => this._renderColumnHeader(field))}
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${repeat(this._records, keyOf, (record, i) =>
              this._renderRow(resource, columns, record, keyOf(record, i), i),
            )}
            ${
              this._records.length
                ? nothing
                : html`<tr>
                    <td class="dp-empty" colspan=${colspan}>No records.</td>
                  </tr>`
            }
          </tbody>
        </table>
      </div>
      ${this._renderFooter(resource)}
    `
  }

  _renderColumnHeader(field) {
    if (!field.sortable) {
      return html`<th>${field.label}</th>`
    }

    const key = this._sort.find((item) => item.field === field.name)
    const direction = key ? (key.desc ? "descending" : "ascending") : "none"

    return html`<th aria-sort=${direction}>
      <button type="button" class="dp-sort" @click=${() => this._sortBy(field.name)}>
        ${field.label}<span class="dp-sort-arrows"></span>
      </button>
    </th>`
  }

  _renderRow(resource, columns, record, key, i) {
    const view = this._rowViews.get(key)

    return html`<tr class="dp-record ${i % 2 ? "dp-even" : ""}">
        ${columns.map((field) => html`<td>${renderValue(this, resource, field, record)}</td>`)}
        <td>${this._renderRecordActions(resource, record, key)}</td>
      </tr>
      ${
        view
          ? html`<tr class="dp-view dp-${view.kind}">
              <td colspan=${columns.length + 1}>
                ${this._renderClose(key)}
                <span class="dp-view-title">
                  ${view.kind === "show" ? "Show" : "Edit"} ${resource.recordTitle}
                </span>
                ${
                  view.kind === "show"
                    ? this._renderDetail(resource, record)
                    : this._renderForm(resource, record, key)
                }
              </td>
            </tr>`
          : nothing
      }`
  }

  _renderFooter(resource) {
    const page = this._page
    const sizes = resource.pagination.pageSize
    const size = page?.pageSize ?? this._wantPageSize

    return html`<div class="dp-footer">
      <span>
        ${this._records.length} ${page?.count != null ? html`of ${page.count}` : nothing} Total
      </span>
      <span>
        ${page ? this._renderPages(resource, page) : nothing}
        ${
          sizes.length > 1
            ? html`<span class="dp-page-size">
                <select
                  aria-label="Records per page"
                  @change=${(event) => this._setPageSize(Number(event.target.value))}
                >
                  ${sizes.map(
                    (item) =>
                      html`<option value=${item} ?selected=${item === size}>${item}</option>`,
                  )}
                </select>
                per Page
              </span>`
            : nothing
        }
      </span>
    </div>`
  }

  _renderPages(resource, page) {
    // With no total, the server can only say whether there are more pages.
    if (page.totalPages === null) {
      return html`
        ${
          page.hasPrevious
            ? this._renderLink("Previous", () => this._setPage(page.page - 1))
            : nothing
        }
        ${page.page}
        ${page.hasNext ? this._renderLink("Next", () => this._setPage(page.page + 1)) : nothing}
      `
    }

    return pageWindow(page.page, page.totalPages, resource.pagination.window).map((number) => {
      if (number === null) {
        return html`<span>…</span> `
      }
      if (number === page.page) {
        return html`<span aria-current="page">${number}</span> `
      }

      return html`${this._renderLink(number, () => this._setPage(number), {
        label: `Page ${number}`,
      })} `
    })
  }

  _renderSingular(resource) {
    const record = this._records[0]
    const editing = this._view?.kind === "edit"

    return html`
      ${this._renderHeader(
        resource,
        this._renderRecordActions(resource, record, PANEL, { show: false }),
      )}
      <div class="dp-view dp-${editing ? "edit" : "show"}">
        ${
          editing ? this._renderForm(resource, record, PANEL) : this._renderDetail(resource, record)
        }
      </div>
    `
  }
}

if (!customElements.get("data-panel")) {
  customElements.define("data-panel", DataPanel)
}

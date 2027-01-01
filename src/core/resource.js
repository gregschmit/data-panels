// Turn the developer's configuration, plus what the API says about itself, into one normalized
// description of a resource. The element layer renders from that description only.

/** @typedef {import("./openapi.js").FieldType} FieldType */
/** @typedef {import("./openapi.js").Option} Option */
/** @typedef {import("./openapi.js").ResourceSchema} ResourceSchema */

/**
 * One field of a record, ready to render.
 *
 * @typedef {object} Field
 * @property {string} name
 * @property {string} label
 * @property {FieldType} type
 * @property {boolean} readonly  Not shown in forms.
 * @property {boolean} writeOnly  Not shown in the table or the detail view.
 * @property {boolean} required
 * @property {boolean} sortable
 * @property {Option[]|null} options  The permitted values, when the field has a fixed set.
 * @property {*} default
 * @property {*} format  Options for the formatter of the field's type.
 * @property {Record<string, *>|null} inputOptions  Extra attributes for the form input.
 * @property {string[]|null} displayFields  For an association: the sub-fields to show.
 * @property {Function|null} render  `(record, context) => content` for the table and detail view.
 * @property {Function|null} renderShow  Same, for the detail view only.
 * @property {Function|null} renderInput  `(context) => content` for the form.
 */

/**
 * A list of field names for a form. An object makes a named group: `{ Contact: ["email"] }`.
 *
 * @typedef {Array<string|Record<string, FieldList>>} FieldList
 */

/**
 * An action that the developer adds to the panel.
 *
 * @typedef {object} Action
 * @property {string} name
 * @property {string} [label]
 * @property {string} [method]  Default `POST`.
 * @property {string} [path]  Path under the record or collection URL. Default: the name.
 * @property {string} [confirm]  Ask this question first.
 * @property {boolean} [danger]
 * @property {Function} [run]  `({ record, panel }) => message`. Replaces the HTTP request.
 */

/**
 * Everything the developer can set. Unknown keys are reported with a console warning.
 */
export const DEFAULTS = {
  /** URL of the resource. A query string becomes a fixed filter. */
  src: "",
  /** True for a resource that is one record, such as `/api/account`. Null: decide from the API. */
  singular: null,
  /** An OpenAPI document, the URL of one, or false. Default: ask `src` with `OPTIONS`. */
  schema: undefined,
  pkField: null,
  title: null,
  recordTitle: "Record",
  /** Text, or a template, shown by the Help action. */
  help: null,

  fields: null,
  fieldConfig: null,
  listFields: null,
  showFields: null,
  createFields: null,
  updateFields: null,
  /** Renderers by field type: `{ boolean: (value, context) => content }`. */
  renderers: {},

  canShow: true,
  canCreate: true,
  canUpdate: true,
  canDelete: true,
  canRefresh: true,
  /** A record can refuse an action with a false value in this field, e.g. `can_update?`. */
  actionPermissionField: "can_$action?",
  /** @type {Action[]} */
  collectionActions: [],
  /** @type {Action[]} */
  memberActions: [],

  /** Extra query parameters for the list request. */
  query: {},
  /** Extra request headers: an object, or a function that returns one. */
  headers: null,
  /** Send the CSRF token of a Rails or Django page with same-origin writes. */
  csrf: true,
  /** A replacement for `fetch`. */
  fetch: null,
  /** Where an error response keeps errors that belong to no field. */
  nonFieldErrorKeys: ["base", "non_field_errors", "root"],

  sortable: false,
  sortParam: "ordering",
  initialSort: "",

  pagination: {
    /** The names of the query parameters, and of the keys in a page of results. */
    params: {
      count: "count",
      page: "page",
      pageSize: "page_size",
      totalPages: "total_pages",
      results: "results",
    },
    /** One page size, or a list to let the user choose. Null: the server's default. */
    pageSize: null,
    /** How many page links to show on each side of the current page. */
    window: 1,
    initialPage: null,
  },

  autoRefreshSeconds: null,
}

/** Defaults for every panel on the page. Set these before the panels load. */
export const defaults = {}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

/**
 * Lay the given configurations over `DEFAULTS`. Later ones win.
 *
 * @param {...object} configs
 * @returns {typeof DEFAULTS}
 */
export function mergeConfig(...configs) {
  const merged = {
    ...DEFAULTS,
    pagination: { ...DEFAULTS.pagination, params: { ...DEFAULTS.pagination.params } },
  }

  for (const config of configs) {
    for (const [key, value] of Object.entries(config || {})) {
      if (value === undefined) {
        continue
      }

      if (!(key in DEFAULTS)) {
        console.warn(`data-panels: unknown option "${key}"`)
        continue
      }

      if (key === "pagination" && isObject(value)) {
        const { params, ...rest } = value
        Object.assign(merged.pagination, rest)
        Object.assign(merged.pagination.params, params)
      } else {
        merged[key] = value
      }
    }
  }

  const pageSize = merged.pagination.pageSize
  merged.pagination.pageSize = [].concat(pageSize ?? []).filter(Boolean)

  return merged
}

// Guess a field's type from a value, for an API with no schema.
function inferType(value) {
  if (typeof value === "boolean") return "boolean"
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number"
  if (Array.isArray(value)) return "array"
  if (isObject(value)) return "object"
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return "datetime"
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return "date"
  }

  return "string"
}

// The names in a list for a form, with the groups taken apart.
function flatten(list) {
  return list.flatMap((item) => (isObject(item) ? Object.values(item).flatMap(flatten) : [item]))
}

/**
 * The normalized description of a resource: the merged configuration, plus the parts below.
 *
 * @typedef {typeof DEFAULTS & {
 *   url: string,
 *   trailingSlash: boolean,
 *   baseQuery: Record<string, string>,
 *   pkField: string,
 *   title: string,
 *   fields: Record<string, Field>,
 *   listFields: string[],
 *   showFields: string[],
 *   createFields: FieldList,
 *   updateFields: FieldList,
 *   can: {show: boolean, create: boolean, update: boolean, delete: boolean, refresh: boolean},
 *   updateMethod: string,
 * }} Resource
 */

/**
 * @param {typeof DEFAULTS} config  From `mergeConfig`.
 * @param {ResourceSchema|null} [schema]
 * @param {object|null} [sample]  A record, to infer the fields when nothing else names them.
 * @returns {Resource}
 */
export function buildResource(config, schema = null, sample = null) {
  const [path, queryString = ""] = config.src.split("#")[0].split("?")
  const pkField = config.pkField || schema?.pkField || "id"
  const fieldConfig = config.fieldConfig || {}
  const schemaFields = schema?.fields || {}

  let names = config.fields
  if (!names && Object.keys(schemaFields).length) {
    // The configuration can add fields that the schema does not know (virtual ones, mostly).
    names = [...new Set([...Object.keys(schemaFields), ...Object.keys(fieldConfig)])]
  }
  if (!names && Object.keys(fieldConfig).length) {
    names = Object.keys(fieldConfig)
  }
  if (!names && sample) {
    names = Object.keys(sample)
  }
  names = names || []

  const lists = {
    listFields: config.listFields,
    showFields: config.showFields,
    createFields: config.createFields,
    updateFields: config.updateFields,
  }

  // A field that only a list names must still exist.
  const allNames = new Set(names)
  for (const list of Object.values(lists)) {
    flatten(list || []).forEach((name) => allNames.add(name))
  }

  /** @type {Record<string, Field>} */
  const fields = {}
  for (const name of allNames) {
    const fromSchema = schemaFields[name] || {}
    const fromConfig = fieldConfig[name] || {}
    const type = fromConfig.type || fromSchema.type || (sample ? inferType(sample[name]) : "string")
    const computed = type === "virtual"
    const association = type === "object" || type === "array"

    fields[name] = {
      name,
      type,
      label: fromConfig.label ?? fromSchema.label ?? name,
      // The primary key and computed values are never editable.
      readonly:
        name === pkField || computed || (fromConfig.readonly ?? fromSchema.readonly ?? association),
      writeOnly: fromConfig.writeOnly ?? fromSchema.writeOnly ?? false,
      required: fromConfig.required ?? fromSchema.required ?? false,
      sortable: computed || association ? false : (fromConfig.sortable ?? config.sortable),
      options: fromConfig.options ?? fromSchema.options ?? null,
      default: fromConfig.default ?? fromSchema.default,
      format: fromConfig.format ?? null,
      inputOptions: fromConfig.inputOptions ?? null,
      displayFields: fromConfig.displayFields ?? fromSchema.displayFields ?? null,
      render: fromConfig.render ?? null,
      renderShow: fromConfig.renderShow ?? null,
      renderInput: fromConfig.renderInput ?? null,
    }
  }

  const readable = names.filter((name) => !fields[name].writeOnly)
  const can = schema?.can

  return {
    ...config,
    url: path.replace(/\/+$/, ""),
    trailingSlash: path.endsWith("/"),
    baseQuery: Object.fromEntries(new URLSearchParams(queryString)),
    pkField,
    title: config.title ?? schema?.title ?? "Records",
    fields,
    listFields: lists.listFields || readable,
    showFields: lists.showFields || readable,
    createFields: lists.createFields || names,
    updateFields: lists.updateFields || names,
    can: {
      show: config.canShow && (can?.show ?? true),
      create: config.canCreate && (can?.create ?? true),
      update: config.canUpdate && (can?.update ?? true),
      delete: config.canDelete && (can?.delete ?? true),
      refresh: config.canRefresh,
    },
    updateMethod: schema?.updateMethod || "PATCH",
  }
}

/**
 * The editable fields of a form.
 *
 * @param {Resource} resource
 * @param {FieldList} list
 * @returns {Field[]}
 */
export function formFields(resource, list) {
  return flatten(list)
    .map((name) => resource.fields[name])
    .filter((field) => field && !field.readonly)
}

/** The URL of the collection (or of a singular resource), or of an action under it. */
export function collectionUrl(resource, action = "") {
  return [resource.url, action].filter(Boolean).join("/") + (resource.trailingSlash ? "/" : "")
}

/** The URL of one record, or of an action under it. */
export function memberUrl(resource, pk, action = "") {
  const parts = [resource.url, encodeURIComponent(pk)]
  if (action) {
    parts.push(action)
  }

  return parts.join("/") + (resource.trailingSlash ? "/" : "")
}

/** False when the record itself refuses the action (see `actionPermissionField`). */
export function recordPermits(resource, record, action) {
  if (!resource.actionPermissionField || !record) {
    return true
  }

  return record[resource.actionPermissionField.replace("$action", action)] !== false
}

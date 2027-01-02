// Read what Django REST Framework returns from `OPTIONS`: its own metadata format, not OpenAPI.
// The answer describes the fields of the write that the user may do (`POST` on a list).

import { INPUT_OPTIONS } from "./openapi.js"

/** @typedef {import("./openapi.js").FieldType} FieldType */
/** @typedef {import("./openapi.js").ResourceSchema} ResourceSchema */
/** @typedef {import("./openapi.js").SchemaField} SchemaField */

/** @type {Record<string, FieldType>} */
const TYPES = {
  integer: "integer",
  float: "number",
  decimal: "decimal",
  boolean: "boolean",
  date: "date",
  datetime: "datetime",
  time: "time",
  list: "array",
  "multiple choice": "array",
  "nested object": "object",
  "file upload": "file",
  "image upload": "file",
}

/** @param {*} doc */
export function isDRFMetadata(doc) {
  return Boolean(
    doc && typeof doc === "object" && typeof doc.name === "string" && Array.isArray(doc.renders),
  )
}

/**
 * @param {Record<string, *>} info
 * @returns {SchemaField}
 */
function metadataField(info) {
  /** @type {SchemaField} */
  const field = { type: TYPES[info.type] || "string" }

  // A phone shows the keyboard for an address.
  if (info.type === "email" || info.type === "url") {
    field.inputOptions = { ...INPUT_OPTIONS[info.type] }
  }
  if (info.type === "image upload") {
    field.inputOptions = { accept: "image/*" }
  }
  if (info.label) field.label = info.label
  if (info.read_only) field.readonly = true
  if (info.required) field.required = true

  if (Array.isArray(info.choices)) {
    field.options = info.choices.map((choice) => ({
      value: choice.value,
      label: String(choice.display_name ?? choice.value),
    }))
    if (info.type === "multiple choice") field.multiple = true
  }

  return field
}

/**
 * @param {Record<string, *>} doc  The body of the `OPTIONS` response.
 * @returns {ResourceSchema|null}  Null when the answer names no fields (the user may not write).
 */
export function describeDRF(doc) {
  if (!isDRFMetadata(doc)) {
    return null
  }

  const actions = doc.actions || {}
  const described = actions.POST || actions.PUT
  if (!described || typeof described !== "object") {
    return null
  }

  /** @type {Record<string, SchemaField>} */
  const fields = {}
  for (const [name, info] of Object.entries(described)) {
    fields[name] = metadataField(info || {})
  }

  // The name is that of the view, such as "User List". It names one record, so the panel of a
  // list takes its title from the URL.
  const name = doc.name.replace(/ (List|Instance)$/, "") || null

  return {
    title: doc.name.endsWith(" List") ? null : name,
    // The documentation string of the view.
    description:
      typeof doc.description === "string" && doc.description.trim() ? doc.description.trim() : null,
    recordTitle: name,
    pkField: null,
    hasMember: Boolean(actions.POST),
    fields,
    // The answer lists only the writes that the user may do on this URL.
    can: { list: true, create: Boolean(actions.POST), show: true, update: true, delete: true },
    updateMethod: "PATCH",
    extraActions: [],
    queryParams: null,
    anyQuery: false,
  }
}

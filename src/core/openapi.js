// Read an OpenAPI 3 document and describe one resource in it. The document can describe a whole
// API, or only one resource (as Rails REST Framework returns from `OPTIONS`).

import { humanize, INFLECTIONS } from "./format.js"

/**
 * @typedef {"string"|"text"|"markdown"|"html"|"integer"|"number"|"decimal"|"boolean"|"date"|
 *   "time"|"datetime"|"json"|"object"|"array"|"file"|"virtual"} FieldType
 */

/**
 * @typedef {object} Option
 * @property {*} value
 * @property {string} label
 */

/**
 * What a schema says about one field. Each property is optional, because a schema can be vague.
 *
 * @typedef {object} SchemaField
 * @property {FieldType} type
 * @property {string} [label]
 * @property {boolean} [readonly]
 * @property {boolean} [writeOnly]
 * @property {boolean} [required]
 * @property {Option[]} [options]
 * @property {boolean} [multiple]  The value is a list of options, or of files.
 * @property {"multipart"|"base64"|"rrf"} [upload]  For a file: how a write takes it (see
 *   `Field`).
 * @property {*} [default]
 * @property {Record<string, *>} [inputOptions]  Attributes for the form input, such as its type.
 * @property {string[]} [displayFields]  For an association: the sub-fields that identify a record.
 * @property {SchemaAssociation} [association]
 */

/**
 * What a schema says about a field that holds other records.
 *
 * @typedef {object} SchemaAssociation
 * @property {boolean} many
 * @property {string|null} param  The key that takes the primary keys in a write, e.g. `user_id`.
 * @property {string} pk  The primary key of the associated records.
 * @property {{param: string, destroyKey: string|null}|null} nested  Set when a write of the
 *   record can also make, change and remove the associated records (Rails nested attributes).
 * @property {string[]|null} fields  The fields that the API gives for an associated record.
 * @property {string|null} [src]  The URL of the associated resource, when the document has it.
 */

/**
 * An endpoint other than the five CRUD ones, such as `POST /users/{id}/ban`.
 *
 * @typedef {object} ExtraAction
 * @property {string} name  The last path segment.
 * @property {string} label
 * @property {string} method
 * @property {boolean} member  True when the action applies to one record.
 */

/**
 * @typedef {object} ResourceSchema
 * @property {string|null} title
 * @property {string|null} [description]  What the API says of the resource.
 * @property {string|null} [recordTitle]  The name of one record, when the API gives it.
 * @property {string|null} pkField
 * @property {boolean} hasMember  True when there is a path for one record, such as `/users/{id}`.
 * @property {Record<string, SchemaField>} fields  In the order of the document.
 * @property {{list: boolean, create: boolean, show: boolean, update: boolean, delete: boolean}} can
 * @property {"PATCH"|"PUT"} updateMethod
 * @property {"DELETE"|null} [deleteManyMethod]  The method that deletes the records whose keys
 *   the body names, in one request to the list. Null when the API has no such request.
 * @property {{POST: string[]|null, PATCH: string[]|null, PUT: string[]|null}} [writable]  The
 *   fields that each write takes, when the document has a body for it.
 * @property {ExtraAction[]} extraActions
 * @property {string[]|null} queryParams  The query parameters of the list, when the document
 *   names them.
 * @property {boolean} anyQuery  True for an API that sorts, searches and filters by any field
 *   with no declared parameters (Rails REST Framework).
 */

const METHODS = ["get", "post", "put", "patch", "delete"]

/**
 * Types outside of JSON Schema that servers send anyway (Rails column types, for example).
 *
 * @type {Record<string, string>}
 */
const TYPE_ALIASES = {
  bigint: "integer",
  float: "number",
  double: "number",
  jsonb: "json",
  timestamp: "datetime",
}

const FIELD_TYPES = new Set([
  "string",
  "text",
  "markdown",
  "html",
  "integer",
  "number",
  "decimal",
  "boolean",
  "date",
  "time",
  "datetime",
  "json",
  "object",
  "array",
])

/** @type {Record<string, FieldType>} */
const STRING_FORMATS = {
  date: "date",
  "date-time": "datetime",
  time: "time",
  decimal: "decimal",
  markdown: "markdown",
  html: "html",
}

/**
 * A text that says what it holds (`contentMediaType` of JSON Schema).
 *
 * @type {Record<string, FieldType>}
 */
const MEDIA_TYPES = { "text/markdown": "markdown", "text/html": "html" }

// An address is not a sentence, and only the API decides if it is valid: an input of the type
// `email` or `url` keeps the user from saving a record whose old value the browser refuses.
const ADDRESS = { autocapitalize: "off", autocorrect: "off", spellcheck: "false" }

/**
 * The input of a form for a text with one of these formats. A phone shows the keyboard for it,
 * and a password does not show.
 *
 * @type {Record<string, Record<string, string>>}
 */
export const INPUT_OPTIONS = {
  email: { inputmode: "email", ...ADDRESS },
  uri: { inputmode: "url", ...ADDRESS },
  url: { inputmode: "url", ...ADDRESS },
  password: { type: "password", autocomplete: "new-password" },
}

/** @param {*} doc */
export function isOpenAPI(doc) {
  return Boolean(doc && typeof doc === "object" && doc.openapi && doc.paths)
}

/**
 * The path of a URL, with no origin, query or trailing slash.
 *
 * @param {string} url
 */
function pathOf(url) {
  return url
    .replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
}

/**
 * Follow `$ref` pointers within the document.
 *
 * @param {Record<string, *>} doc
 * @param {*} node
 * @param {number} [depth]
 * @returns {*}
 */
function deref(doc, node, depth = 0) {
  if (!node || typeof node.$ref !== "string" || depth > 10) {
    return node
  }

  const target = /** @type {string} */ (node.$ref)
    .replace(/^#\//, "")
    .split("/")
    .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"))
    .reduce((parent, key) => parent?.[key], doc)
  const found = deref(doc, target, depth + 1)

  // OpenAPI 3.1 lets other words stand beside a `$ref`: they add to what the pointer gives.
  const { $ref, ...beside } = node
  const more = Object.keys(beside).length > 0 && found && typeof found === "object"

  return more ? { ...found, ...beside } : found
}

/**
 * The JSON schema of a request body or of a response.
 *
 * @param {Record<string, *>} doc
 * @param {*} holder
 */
function contentSchema(doc, holder) {
  const content = deref(doc, holder)?.content
  if (!content) {
    return null
  }

  const media = content["application/json"]?.schema
    ? content["application/json"]
    : Object.values(content).find((item) => item?.schema)

  return deref(doc, media?.schema) || null
}

/**
 * @param {Record<string, *>} doc
 * @param {*} operation
 */
function successSchema(doc, operation) {
  const responses = operation?.responses || {}
  const code = Object.keys(responses).find((key) => /^2\d\d$/.test(key))

  return code ? contentSchema(doc, responses[code]) : null
}

// The properties that a page of records has beside the records.
const PAGE_KEYS = new Set([
  "count",
  "total",
  "total_count",
  "total_items",
  "total_pages",
  "page",
  "page_size",
  "per_page",
  "next",
  "previous",
  "links",
  "meta",
  "pagination",
])

/**
 * Find the schema of one record. The input can be the record or a list of them. With `paged`
 * (the answer of a list request), it can also be a page of them.
 *
 * @param {Record<string, *>} doc
 * @param {*} schema
 * @param {boolean} [paged]
 * @param {number} [depth]
 * @returns {*}  The schema, or null.
 */
function recordSchema(doc, schema, paged = false, depth = 0) {
  schema = deref(doc, schema)
  if (!schema || depth > 5) {
    return null
  }

  if (Array.isArray(schema.allOf)) {
    /** @type {Record<string, *>[]} */
    const parts = schema.allOf
      .map((/** @type {*} */ part) => recordSchema(doc, part, paged, depth + 1))
      .filter(Boolean)
    return {
      properties: Object.assign({}, ...parts.map((part) => part.properties)),
      required: parts.flatMap((part) => part.required || []),
    }
  }

  if (schema.type === "array") {
    return recordSchema(doc, schema.items, false, depth + 1)
  }

  if (!schema.properties) {
    return null
  }

  // A page of records holds them in one array property. A record can have such a property too
  // (an order has `items`), so the other properties must all be about paging.
  for (const key of paged ? ["results", "data", "items"] : []) {
    const list = deref(doc, schema.properties[key])
    const others = Object.keys(schema.properties).filter((name) => name !== key)
    if (list?.type === "array" && others.every((name) => PAGE_KEYS.has(name))) {
      const item = recordSchema(doc, list.items, false, depth + 1)
      if (item) {
        return item
      }
    }
  }

  return schema
}

/**
 * A schema can keep its type one level down: beside a null in `anyOf` (Pydantic does this for
 * a value that can be null), or alone in `allOf` (the way of OpenAPI 3.0 to add a word to a
 * `$ref`). Give that one schema, with what the outer schema adds to it.
 *
 * @param {Record<string, *>} doc
 * @param {*} node
 */
function unwrap(doc, node) {
  const property = deref(doc, node)
  if (!property || typeof property !== "object" || property.type !== undefined) {
    return property
  }

  for (const key of ["anyOf", "oneOf", "allOf"]) {
    const parts = (Array.isArray(property[key]) ? property[key] : []).map((item) =>
      deref(doc, item),
    )
    const real = parts.filter((part) => part?.type !== "null")
    const alone = key === "allOf" ? parts.length === 1 : real.length === 1
    if (alone && real[0] && typeof real[0] === "object") {
      const { [key]: taken, ...outer } = property

      return { ...real[0], ...outer }
    }
  }

  return property
}

/**
 * @param {Record<string, *>} property
 * @returns {FieldType}
 */
function fieldType(property) {
  /** @type {string[]} */
  const types = [].concat(property.type ?? [])
  let type = types.find((item) => item !== "null") ?? "string"
  type = TYPE_ALIASES[type] || type

  if (type === "string" && Object.hasOwn(STRING_FORMATS, property.format ?? "")) {
    return STRING_FORMATS[property.format]
  }
  // A media type can have parameters: `text/html; charset=utf-8`.
  const media = String(property.contentMediaType ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase()
  if (type === "string" && Object.hasOwn(MEDIA_TYPES, media)) {
    return MEDIA_TYPES[media]
  }

  return FIELD_TYPES.has(type) ? /** @type {FieldType} */ (type) : "string"
}

/**
 * drf-spectacular lists the labels of the choices in the description: "* `online` - Online".
 *
 * @param {string} text
 */
function describedLabels(text) {
  const labels = new Map()
  for (const [, value, label] of text.matchAll(/^\s*\* `([^`]*)` - (.+)$/gm)) {
    labels.set(value, label.trim())
  }

  return labels
}

/**
 * @param {Record<string, *>} doc
 * @param {Record<string, *>} property
 * @returns {Option[]|null}
 */
function fieldOptions(doc, property) {
  const alternatives = [...(property.oneOf || []), ...(property.anyOf || [])]
  /** @param {*} item */
  const constant = (item) => Boolean(item) && typeof item === "object" && "const" in item
  const constants = alternatives.filter(constant)
  // Another alternative, such as any text, lets in a value that is none of the constants.
  const only = alternatives.every((item) => constant(item) || deref(doc, item)?.type === "null")
  if (constants.length && only) {
    return constants.map((item) => ({ value: item.const, label: item.title ?? String(item.const) }))
  }

  // An enum, or alternatives that are all enums: a schema can add the blank choice and the null
  // choice that way.
  const choices = alternatives.map((item) => deref(doc, item) || {})
  const closed = choices.every((item) => Array.isArray(item.enum) || item.type === "null")
  const parts = [
    property,
    ...(property.allOf || []).map((/** @type {*} */ item) => deref(doc, item) || {}),
  ]
  if (closed) {
    parts.push(...choices)
  }
  const enums = parts.filter((part) => Array.isArray(part.enum))
  if (!enums.length) {
    return null
  }

  const labels = describedLabels(parts.map((part) => part.description || "").join("\n"))
  const values = [...new Set(enums.flatMap((part) => part.enum))].filter((value) => value !== null)

  // The blank choice has no label: it shows as an empty choice.
  return values.map((value) => ({ value, label: labels.get(String(value)) ?? String(value) }))
}

/**
 * @param {Record<string, *>} doc
 * @param {string} name
 * @param {*} rawProperty
 * @param {string[]} required
 * @returns {SchemaField}
 */
function schemaField(doc, name, rawProperty, required) {
  // A schema can be `true` or `false` in place of an object: it says nothing about the field.
  const found = deref(doc, rawProperty)
  const property = found && typeof found === "object" ? found : {}
  const typed = unwrap(doc, property)
  /** @type {SchemaField} */
  const field = { type: fieldType(typed) }
  // Rails REST Framework: the rich text of Action Text, which is HTML.
  if (property["x-rrf-rich_text"] && field.type === "string") {
    field.type = "html"
  }

  // The name of a schema one level down is that of a type, not of this field.
  if (property.title) field.label = property.title
  if (typed.readOnly) field.readonly = true
  if (typed.writeOnly) field.writeOnly = true
  if (required.includes(name)) field.required = true
  if ("default" in typed) field.default = typed.default

  const options =
    fieldOptions(doc, property) ?? (typed === property ? null : fieldOptions(doc, typed))
  if (options) field.options = options
  if (field.type === "string" && !options && INPUT_OPTIONS[typed.format]) {
    field.inputOptions = { ...INPUT_OPTIONS[typed.format] }
  }

  // A list of options, such as a multiple choice.
  if (field.type === "array" && !options) {
    const itemOptions = fieldOptions(doc, deref(doc, typed.items) || {})
    if (itemOptions) {
      field.options = itemOptions
      field.multiple = true
    }
  }

  // A file. Rails REST Framework names the attachments of Active Storage. Other documents say
  // that the value is bytes.
  const attachment = property["x-rrf-attachment"]
  const items = unwrap(doc, typed.items) || {}
  if (attachment) {
    field.type = "file"
    field.upload = "rrf"
    if (attachment === "has_many_attached") field.multiple = true
  } else if (typed.format === "binary" && field.type === "string") {
    field.type = "file"
  } else if (field.type === "array" && items.format === "binary" && fieldType(items) === "string") {
    field.type = "file"
    field.multiple = true
  }

  const displayFields = property["x-rrf-association_fields"]
  if (Array.isArray(displayFields)) field.displayFields = displayFields

  if (property["x-rrf-kind"] === "association") {
    const nested = property["x-rrf-nested_attributes_options"]
    field.association = {
      many: field.type === "array",
      param: property["x-rrf-id_field"] || null,
      pk: property["x-rrf-association_pk"] || "id",
      nested: nested?.field
        ? { param: nested.field, destroyKey: nested.allow_destroy ? "_destroy" : null }
        : null,
      fields: Array.isArray(displayFields) ? displayFields : null,
    }
  }

  return field
}

/**
 * The path of one record of the list at `base`, such as `/users/{id}`.
 *
 * @param {string} base
 */
function memberPattern(base) {
  return new RegExp(`^${escapeRegExp(base)}/\\{([^/}]+)\\}/?$`)
}

/**
 * A name with no case and no separators: `user_groups`, `user-groups` and `userGroups` are one.
 *
 * @param {string} name
 */
const plain = (name) => name.replace(/[-_]/g, "").toLowerCase()

/**
 * The kind of key that a schema describes: a whole number, or a UUID. Null for any other value.
 *
 * @param {*} property
 */
function keyKind(property) {
  // A value that can be a number or a text is no key.
  const [type, ...others] = /** @type {string[]} */ ([])
    .concat(property?.type ?? [])
    .filter((item) => item !== "null")
  if (others.length) {
    return null
  }
  if (type === "integer") {
    return "integer"
  }

  return type === "string" && property.format === "uuid" ? "uuid" : null
}

/**
 * The resources of the document: each list that the API gives and that has a path for one
 * record, by the last part of its path. A list inside a record, such as `/users/{id}/emails`,
 * is not one of them.
 *
 * @param {Record<string, *>} doc
 * @returns {Map<string, {key: string, pk: string, kind: string|null}|null>}  Null for a name
 *   that two lists have. `kind`: see `keyKind`.
 */
function resourcesOf(doc) {
  // A path is below the URL of the API. A key that starts as `//host` would be an address of
  // another origin. A browser reads `\` as `/`, and it takes a tab and the end of a line out
  // of an address before it reads it.
  const keys = Object.keys(doc.paths).filter((key) => /^\/(?![/\\])[^\t\n\r]*$/.test(key))
  const found = new Map()
  for (const key of keys) {
    const base = key.replace(/\/+$/, "")
    const name = plain(/** @type {string} */ (base.split("/").at(-1)))
    const memberKey = base.includes("{")
      ? null
      : keys.find((other) => memberPattern(base).test(other))
    // The panel reads the list to show the names of its records.
    const list = deref(doc, doc.paths[key])?.get
    if (!name || !memberKey || !list) {
      continue
    }

    const param = /** @type {RegExpMatchArray} */ (memberKey.match(memberPattern(base)))[1]
    // The answer for one record can leave out the key that the list gives.
    const schemas = [
      recordSchema(doc, successSchema(doc, deref(doc, doc.paths[memberKey])?.get)),
      recordSchema(doc, successSchema(doc, list), true),
    ].map((schema) => schema?.properties || {})
    const pk = schemas.some((properties) => param in properties) ? param : "id"
    const kind = keyKind(unwrap(doc, schemas.find((properties) => pk in properties)?.[pk]))
    found.set(name, found.has(name) ? null : { key, pk, kind })
  }

  return found
}

const LIMITS = ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"]

/**
 * The name of a key with no mark of a key: `team` for `team_id`, and for `team_ids` of a list.
 *
 * @param {string} name
 * @param {boolean} many
 */
const stemOf = (name, many) => name.replace(many ? /(_ids|Ids)$/ : /(_id|Id)$/, "")

/**
 * The names that a list of such records can have.
 *
 * @param {string} stem
 */
const pluralsOf = (stem) => [
  `${stem}s`,
  `${stem}es`,
  ...(stem.endsWith("y") ? [`${stem.slice(0, -1)}ies`] : []),
]

/**
 * The resource whose records a field holds by their keys. A document such as that of
 * drf-spectacular says only that the field is a number, so the name of the field decides:
 * `user` or `user_id` is a record of `/users`, and `teams` or `team_ids` is a list of records of
 * `/teams`. The key of that resource must be of the same kind as the field.
 *
 * @param {Record<string, *>} doc
 * @param {string} name  The name of the field.
 * @param {Record<string, *>} property  The schema of the field.
 * @param {ReturnType<typeof resourcesOf>} resources
 * @returns {{key: string, pk: string, many: boolean}|null}
 */
function keyTarget(doc, name, property, resources) {
  /** @type {string[]} */
  const types = [].concat(property?.type ?? [])
  const many = types.includes("array")
  const key = many ? unwrap(doc, property.items) : property
  const kind = keyKind(key)
  // A number with a limit is a count or a place in a list, not a key. drf-spectacular gives the
  // limits of the column to each number that is no key.
  if (!kind || LIMITS.some((limit) => limit in key)) {
    return null
  }

  const stem = stemOf(name, many)
  const lists = pluralsOf(stem)
  // A list of keys has the name of the list. One number with that name can be a count.
  if (many && stem === name) {
    lists.unshift(name)
  }
  const target = lists.map((list) => resources.get(plain(list))).find(Boolean)

  return target?.kind === kind ? { key: target.key, pk: target.pk, many } : null
}

/**
 * Can a value of this schema be a record of the resource, or a list of them? A schema that
 * names its properties must name the key. A schema that says no more than its type can.
 *
 * @param {Record<string, *>} doc
 * @param {*} property  The schema of the field.
 * @param {boolean} many
 * @param {string} pk  The key of the resource.
 */
function holdsRecords(doc, property, many, pk) {
  const schema = unwrap(doc, property)
  const item = many ? unwrap(doc, schema?.items) : schema
  // A list that does not say what it has.
  if (!item || typeof item !== "object" || !Object.keys(item).length) {
    return many
  }

  /** @type {string[]} */
  const types = [].concat(item.type ?? [])
  const named = item.properties && typeof item.properties === "object"
  // A list of names, as a `StringRelatedField` gives, has no key for the write.
  if (!named && !types.includes("object")) {
    return false
  }

  return !named || pk in item.properties
}

/**
 * The field of a read, as the file that a write says it is.
 *
 * @param {SchemaField} field
 * @param {SchemaField} written
 * @returns {SchemaField}
 */
function asFile(field, written) {
  if (field.type === "file") {
    return field
  }

  const { inputOptions, ...rest } = field
  /** @type {SchemaField} */
  const file = { ...rest, type: "file" }
  if (written.multiple) file.multiple = true
  if (written.upload) file.upload = written.upload

  return file
}

/**
 * Find the collection path of the resource: the longest tail of the URL's path that the document
 * has. A document for one resource uses `/`.
 *
 * @param {Record<string, *>} paths
 * @param {string} src
 */
function collectionPath(paths, src) {
  const normalized = new Map(Object.keys(paths).map((key) => [key.replace(/\/+$/, ""), key]))
  const segments = pathOf(src).split("/").filter(Boolean)

  for (let i = 0; i <= segments.length; i++) {
    const tail = segments.slice(i).join("/")
    const candidate = tail ? `/${tail}` : ""
    if (normalized.has(candidate)) {
      return { key: /** @type {string} */ (normalized.get(candidate)), base: candidate }
    }
  }

  return null
}

/**
 * Describe the resource at `src`.
 *
 * @param {Record<string, *>} doc  An OpenAPI 3 document.
 * @param {string} src  The URL of the resource.
 * @param {Record<string, string>} [inflections]  For a label that comes from a name.
 * @returns {ResourceSchema|null}  Null when the document does not have the resource.
 */
export function describeOpenAPI(doc, src, inflections = INFLECTIONS) {
  if (!isOpenAPI(doc)) {
    return null
  }

  const found = collectionPath(doc.paths, src)
  if (!found) {
    return null
  }

  const collection = deref(doc, doc.paths[found.key]) || {}
  const memberKey = Object.keys(doc.paths).find((key) => memberPattern(found.base).test(key))
  const member = memberKey ? deref(doc, doc.paths[memberKey]) || {} : null
  const memberParam = memberKey
    ? /** @type {RegExpMatchArray} */ (memberKey.match(memberPattern(found.base)))[1]
    : null

  // A singular resource does everything on one path.
  const record = member || collection
  const rrf = Object.keys(doc).some((key) => key.startsWith("x-rrf-"))

  // What the API accepts for a record can differ from what it returns for one, and each write
  // can accept other fields.
  /** @param {*} operation */
  const bodySchema = (operation) => recordSchema(doc, contentSchema(doc, operation?.requestBody))
  /**
   * An API that takes JSON and a form describes each: only the form can say that a value is a
   * file.
   *
   * @param {*} operation
   */
  const formSchema = (operation) => {
    const content = deref(doc, operation?.requestBody)?.content
    return recordSchema(doc, content?.["multipart/form-data"]?.schema)
  }
  const create = bodySchema(collection.post)
  const patch = bodySchema(record.patch)
  const put = bodySchema(record.put)
  const writes = [create, patch, put].filter(Boolean)
  const read =
    (member && recordSchema(doc, successSchema(doc, member.get))) ||
    recordSchema(doc, successSchema(doc, collection.get), true) ||
    writes[0]
  /** @param {*} body */
  const names = (body) => (body ? Object.keys(body.properties || {}) : null)

  const required = (create || read)?.required || []
  /** @type {Record<string, SchemaField>} */
  const fields = {}
  for (const [name, property] of Object.entries(read?.properties || {})) {
    fields[name] = schemaField(doc, name, property, required)
  }

  const writable = new Set(writes.flatMap((write) => Object.keys(write.properties || {})))
  for (const write of writes) {
    for (const [name, property] of Object.entries(write.properties || {})) {
      const written = schemaField(doc, name, property, required)
      // A field that the API takes but never returns, such as a password.
      fields[name] ??= { ...written, writeOnly: true }
      // The read gives the URL of a file, and the write takes the file itself: drf-spectacular
      // says so when it has a schema for each of the two.
      if (written.type === "file") {
        fields[name] = asFile(fields[name], written)
      }
      // The form is for the write, so the input is what the write says when the read is silent.
      if (written.inputOptions && fields[name].type === "string" && !fields[name].options) {
        fields[name].inputOptions ??= written.inputOptions
      }
    }
  }
  const forms = [collection.post, record.patch, record.put].map(formSchema).filter(Boolean)
  for (const form of forms) {
    for (const [name, property] of Object.entries(form.properties || {})) {
      const written = schemaField(doc, name, property, required)
      if (written.type === "file" && fields[name]) {
        fields[name] = asFile(fields[name], written)
      }
    }
  }
  for (const [name, field] of Object.entries(fields)) {
    if (writes.length && !writable.has(name)) {
      field.readonly = true
    }
  }

  let pkField = doc["x-rrf-primary_key"] || null
  if (!pkField && memberParam && memberParam in fields) {
    pkField = memberParam
  }

  // A document of a whole API has the other resources too, so a key can name its resource.
  // The URL of that resource is beside the URL of this one: each path of the document is
  // below the same URL.
  const here = src.replace(/[?#].*$/, "").replace(/\/+$/, "")
  const above = here.endsWith(found.base) ? here.slice(0, here.length - found.base.length) : null
  // A relative `src` can have no `/` at its start, such as `users/`.
  const bare = `/${here}` === found.base
  const resources = above !== null || bare ? resourcesOf(doc) : new Map()
  for (const [name, property] of Object.entries(read?.properties || {})) {
    const field = fields[name]
    // A file is no key, whatever its name and its type in a read.
    if (name === pkField || field.association || field.options || field.type === "file") {
      continue
    }

    const target = keyTarget(doc, name, unwrap(doc, property), resources)
    if (target) {
      field.association = {
        many: target.many,
        // A write takes the keys under the name of the field.
        param: name,
        pk: target.pk,
        nested: null,
        fields: null,
        src: above === null ? target.key.slice(1) : above + target.key,
      }
    }
  }

  // A serializer can give a record and take only its key: a read-only `team` beside a
  // write-only `team_id`. The record is the field that the user knows, so a write changes it
  // through the key.
  for (const [name, key] of Object.entries(fields)) {
    if (!key.writeOnly || key.options || key.type === "file") {
      continue
    }

    const property = [...writes, read].map((body) => body?.properties?.[name]).find(Boolean)
    const target = keyTarget(doc, name, unwrap(doc, property), resources)
    const stem = target ? stemOf(name, target.many) : name
    // A key with no mark in its name has no other field for its record.
    if (!target || stem === name) {
      continue
    }

    const holders = target.many ? pluralsOf(stem) : [stem]
    /** @param {string} other */
    const schemaOf = (other) =>
      [read, ...writes].map((body) => body?.properties?.[other]).find(Boolean)
    const holder = holders
      .filter((other) => holdsRecords(doc, schemaOf(other), target.many, target.pk))
      .map((other) => fields[other])
      .find(
        (field) =>
          field?.readonly &&
          !field.association &&
          field.type === (target.many ? "array" : "object"),
      )
    if (!holder) {
      continue
    }

    holder.association = {
      many: target.many,
      param: name,
      pk: target.pk,
      nested: null,
      fields: null,
      src: above === null ? target.key.slice(1) : above + target.key,
    }
    // The form can change the record now. The input is that of the key, so the key says if
    // the API asks for a value, and which value a new record starts with.
    delete holder.readonly
    delete holder.required
    delete holder.default
    if (key.required) {
      holder.required = true
    }
    if ("default" in key) {
      holder.default = key.default
    }
  }

  // The title of a document for one resource names that resource. A document for a whole API
  // names the API, so the last part of the path is the better name.
  const own = Object.keys(doc.paths).every(
    (key) => key.replace(/\/+$/, "") === found.base || key.startsWith(`${found.base}/`),
  )
  const title = own ? doc.info?.title : humanize(found.base.split("/").at(-1) ?? "", inflections)

  return {
    title: title || null,
    description: description(doc, collection, own),
    pkField,
    hasMember: Boolean(member),
    fields,
    can: {
      list: Boolean(collection.get),
      create: Boolean(collection.post),
      show: Boolean(record.get),
      update: Boolean(record.patch || record.put),
      delete: Boolean(record.delete),
    },
    updateMethod: record.patch || !record.put ? "PATCH" : "PUT",
    // Rails REST Framework with `bulk`: the list deletes the records whose keys the body names.
    // In another API, `DELETE` on a list can mean something else, such as all the records.
    deleteManyMethod: rrf && member && collection.delete ? "DELETE" : null,
    writable: { POST: names(create), PATCH: names(patch), PUT: names(put) },
    extraActions: extraActions(doc, found.base, memberKey, inflections),
    queryParams: queryParams(doc, collection),
    anyQuery: rrf,
  }
}

/**
 * What the document says of the resource. A document for a whole API describes the API in
 * `info`, so the tag of the list, or the list itself, is the better source there.
 *
 * @param {Record<string, *>} doc
 * @param {Record<string, *>} collection  The path of the list.
 * @param {boolean} own
 */
function description(doc, collection, own) {
  const tag = collection.get?.tags?.[0]
  const tagged = (doc.tags || []).find((/** @type {*} */ item) => item?.name === tag)?.description
  const found =
    (own && doc.info?.description) ||
    tagged ||
    collection.description ||
    collection.get?.description

  return typeof found === "string" && found.trim() ? found.trim() : null
}

/**
 * The names of the query parameters that the document declares for the list.
 *
 * @param {Record<string, *>} doc
 * @param {Record<string, *>} collection  The path of the list.
 * @returns {string[]|null}
 */
function queryParams(doc, collection) {
  const names = [...(collection.parameters || []), ...(collection.get?.parameters || [])]
    .map((parameter) => deref(doc, parameter))
    .filter((parameter) => parameter?.in === "query" && parameter.name)
    .map((parameter) => parameter.name)

  return names.length ? names : null
}

/** @param {string} string */
function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * @param {Record<string, *>} doc
 * @param {string} base
 * @param {string|undefined} memberKey
 * @param {Record<string, string>} inflections
 * @returns {ExtraAction[]}
 */
function extraActions(doc, base, memberKey, inflections) {
  const actions = []
  // The member prefix goes first, because the collection prefix also matches member paths.
  const prefixes = [{ prefix: `${base}/`, member: false }]
  if (memberKey) {
    prefixes.unshift({ prefix: `${memberKey.replace(/\/+$/, "")}/`, member: true })
  }

  for (const [key, rawItem] of Object.entries(doc.paths)) {
    const match = prefixes.find(({ prefix }) => key.startsWith(prefix))
    const name = match ? key.slice(match.prefix.length).replace(/\/+$/, "") : ""
    // One more literal segment only: deeper paths belong to nested resources.
    if (!match || !name || name.includes("/") || name.includes("{")) {
      continue
    }

    const item = deref(doc, rawItem) || {}
    for (const method of METHODS) {
      if (item[method]) {
        actions.push({
          name,
          label: item[method].summary || humanize(name, inflections),
          method: method.toUpperCase(),
          member: match.member,
        })
      }
    }
  }

  return actions
}

// Read an OpenAPI 3 document and describe one resource in it. The document can describe a whole
// API, or only one resource (as Rails REST Framework returns from `OPTIONS`).

/**
 * @typedef {"string"|"text"|"integer"|"number"|"decimal"|"boolean"|"date"|"time"|"datetime"|
 *   "json"|"object"|"array"|"virtual"} FieldType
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
 * @property {*} [default]
 * @property {string[]} [displayFields]  For an association: the sub-fields that identify a record.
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
 * @property {string|null} pkField
 * @property {boolean} hasMember  True when there is a path for one record, such as `/users/{id}`.
 * @property {Record<string, SchemaField>} fields  In the order of the document.
 * @property {{list: boolean, create: boolean, show: boolean, update: boolean, delete: boolean}} can
 * @property {"PATCH"|"PUT"} updateMethod
 * @property {ExtraAction[]} extraActions
 */

const METHODS = ["get", "post", "put", "patch", "delete"]

// Types outside of JSON Schema that servers send anyway (Rails column types, for example).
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

const STRING_FORMATS = { date: "date", "date-time": "datetime", time: "time", decimal: "decimal" }

export function isOpenAPI(doc) {
  return Boolean(doc && typeof doc === "object" && doc.openapi && doc.paths)
}

// The path of a URL, with no origin, query or trailing slash.
function pathOf(url) {
  return url
    .replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
}

// Follow `$ref` pointers within the document.
function deref(doc, node, depth = 0) {
  if (!node || typeof node.$ref !== "string" || depth > 10) {
    return node
  }

  const target = node.$ref
    .replace(/^#\//, "")
    .split("/")
    .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"))
    .reduce((parent, key) => parent?.[key], doc)

  return deref(doc, target, depth + 1)
}

// The JSON schema of a request body or of a response.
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

function successSchema(doc, operation) {
  const responses = operation?.responses || {}
  const code = Object.keys(responses).find((key) => /^2\d\d$/.test(key))

  return code ? contentSchema(doc, responses[code]) : null
}

// Find the schema of one record. The input can be the record, a list of them, or a page of them.
function recordSchema(doc, schema, depth = 0) {
  schema = deref(doc, schema)
  if (!schema || depth > 5) {
    return null
  }

  if (Array.isArray(schema.allOf)) {
    const parts = schema.allOf.map((part) => recordSchema(doc, part, depth + 1)).filter(Boolean)
    return {
      properties: Object.assign({}, ...parts.map((part) => part.properties)),
      required: parts.flatMap((part) => part.required || []),
    }
  }

  if (schema.type === "array") {
    return recordSchema(doc, schema.items, depth + 1)
  }

  if (!schema.properties) {
    return null
  }

  // A page of records holds them in one array property.
  for (const key of ["results", "data", "items"]) {
    const list = deref(doc, schema.properties[key])
    if (list?.type === "array") {
      const item = recordSchema(doc, list.items, depth + 1)
      if (item) {
        return item
      }
    }
  }

  return schema
}

function fieldType(property) {
  const types = [].concat(property.type ?? [])
  let type = types.find((item) => item !== "null") ?? "string"
  type = TYPE_ALIASES[type] || type

  if (type === "string" && STRING_FORMATS[property.format]) {
    return STRING_FORMATS[property.format]
  }

  return FIELD_TYPES.has(type) ? type : "string"
}

function fieldOptions(property) {
  if (Array.isArray(property.oneOf)) {
    const options = property.oneOf
      .filter((item) => item && "const" in item)
      .map((item) => ({ value: item.const, label: item.title ?? String(item.const) }))
    if (options.length) {
      return options
    }
  }

  if (Array.isArray(property.enum)) {
    return property.enum.map((value) => ({ value, label: String(value) }))
  }

  return null
}

/** @returns {SchemaField} */
function schemaField(doc, name, rawProperty, required) {
  const property = deref(doc, rawProperty) || {}
  const field = { type: fieldType(property) }

  if (property.title) field.label = property.title
  if (property.readOnly) field.readonly = true
  if (property.writeOnly) field.writeOnly = true
  if (required.includes(name)) field.required = true
  if ("default" in property) field.default = property.default

  const options = fieldOptions(property)
  if (options) field.options = options

  const displayFields = property["x-rrf-association_fields"]
  if (Array.isArray(displayFields)) field.displayFields = displayFields

  return field
}

// Find the collection path of the resource: the longest tail of the URL's path that the document
// has. A document for one resource uses `/`.
function collectionPath(paths, src) {
  const normalized = new Map(Object.keys(paths).map((key) => [key.replace(/\/+$/, ""), key]))
  const segments = pathOf(src).split("/").filter(Boolean)

  for (let i = 0; i <= segments.length; i++) {
    const tail = segments.slice(i).join("/")
    const candidate = tail ? `/${tail}` : ""
    if (normalized.has(candidate)) {
      return { key: normalized.get(candidate), base: candidate }
    }
  }

  return null
}

/**
 * Describe the resource at `src`.
 *
 * @param {object} doc  An OpenAPI 3 document.
 * @param {string} src  The URL of the resource.
 * @returns {ResourceSchema|null}  Null when the document does not have the resource.
 */
export function describeOpenAPI(doc, src) {
  if (!isOpenAPI(doc)) {
    return null
  }

  const found = collectionPath(doc.paths, src)
  if (!found) {
    return null
  }

  const collection = deref(doc, doc.paths[found.key]) || {}
  const memberPattern = new RegExp(`^${escapeRegExp(found.base)}/\\{([^/}]+)\\}/?$`)
  const memberKey = Object.keys(doc.paths).find((key) => memberPattern.test(key))
  const member = memberKey ? deref(doc, doc.paths[memberKey]) || {} : null
  const memberParam = memberKey ? memberKey.match(memberPattern)[1] : null

  // A singular resource does everything on one path.
  const record = member || collection

  const schema =
    recordSchema(doc, successSchema(doc, record.get)) ||
    recordSchema(doc, contentSchema(doc, collection.post?.requestBody)) ||
    recordSchema(doc, successSchema(doc, collection.get)) ||
    recordSchema(doc, contentSchema(doc, (record.patch || record.put)?.requestBody))

  const fields = {}
  for (const [name, property] of Object.entries(schema?.properties || {})) {
    fields[name] = schemaField(doc, name, property, schema.required || [])
  }

  let pkField = doc["x-rrf-primary_key"] || null
  if (!pkField && memberParam && memberParam in fields) {
    pkField = memberParam
  }

  return {
    title: doc.info?.title || null,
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
    extraActions: extraActions(doc, found.base, memberKey),
  }
}

function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** @returns {ExtraAction[]} */
function extraActions(doc, base, memberKey) {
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
    if (!name || name.includes("/") || name.includes("{")) {
      continue
    }

    const item = deref(doc, rawItem) || {}
    for (const method of METHODS) {
      if (item[method]) {
        actions.push({
          name,
          label: item[method].summary || name,
          method: method.toUpperCase(),
          member: match.member,
        })
      }
    }
  }

  return actions
}

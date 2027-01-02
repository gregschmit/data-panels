// Give the files of a write the form that the API takes.

/** @typedef {import("./resource.js").Field} Field */

/**
 * Is this a file that the user chose? It is a `File` of the page. A test, or another realm, can
 * have a class of its own for it, so look at what it can do.
 *
 * @param {*} value
 * @returns {boolean}
 */
export function isFile(value) {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    typeof value.arrayBuffer === "function" &&
    typeof value.size === "number"
  )
}

/**
 * The bytes of a file as base64 text.
 *
 * @param {Blob} file
 */
export async function base64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ""
  // A call takes only so many arguments, so the bytes go in parts.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }

  return btoa(binary)
}

const BINARY = "application/octet-stream"

/**
 * @param {Field} field
 * @param {File} file
 * @param {object|null} record
 */
async function encodeFile(field, file, record) {
  const { upload } = field
  if (typeof upload === "function") {
    return upload(file, { field, record })
  }
  if (upload === "base64") {
    return `data:${file.type || BINARY};base64,${await base64(file)}`
  }
  // Rails REST Framework gives this object to Active Storage.
  if (upload === "rrf") {
    return { io: await base64(file), content_type: file.type || BINARY, filename: file.name }
  }

  return file
}

/**
 * A value that is one part of a form: not a list, and not a record.
 *
 * @param {*} item
 */
const isPlain = (item) => item === null || typeof item !== "object" || isFile(item)

/**
 * The body of a write as the parts of a form (`multipart/form-data`), for a write with a file.
 * A form has no null and no empty list: a blank part stands for each, so that the API sees the
 * change.
 *
 * With plain names, a list repeats its key, and a value that is no text and no file, such as
 * the records of a subform, goes as JSON in one part. With brackets, each value of a record
 * inside the write is a part of its own, with the name that Rails and PHP read it by:
 * `tags[]` for a value of a list, `emails[0][scan]` for a value of a record of a list.
 *
 * @param {Record<string, *>} body
 * @param {"plain"|"brackets"} [names]
 */
export function toFormData(body, names = "plain") {
  const data = new FormData()
  /**
   * @param {string} key
   * @param {*} item
   */
  const put = (key, item) => {
    if (isFile(item)) {
      data.append(key, item, item.name ?? "file")
    } else if (item === null || item === undefined) {
      data.append(key, "")
    } else {
      data.append(key, typeof item === "object" ? JSON.stringify(item) : String(item))
    }
  }
  /**
   * @param {string} key
   * @param {*[]} list
   */
  const values = (key, list) => (list.length ? list : [null]).forEach((item) => put(key, item))
  /**
   * A record with no value has no part: a blank part would be a text in the place of a record.
   *
   * @param {string} key
   * @param {*} value
   */
  const walk = (key, value) => {
    if (isPlain(value)) {
      put(key, value)
    } else if (!Array.isArray(value)) {
      Object.entries(value).forEach(([name, item]) => walk(`${key}[${name}]`, item))
    } else if (value.every(isPlain)) {
      values(`${key}[]`, value)
    } else {
      value.forEach((item, i) => walk(`${key}[${i}]`, item))
    }
  }

  for (const [key, value] of Object.entries(body)) {
    if (names === "brackets") {
      walk(key, value)
    } else if (Array.isArray(value) && value.every(isPlain)) {
      values(key, value)
    } else {
      put(key, value)
    }
  }

  return data
}

/**
 * The records of a subform in the body of a write.
 *
 * @typedef {object} Subform
 * @property {string} key  The name of the records in the body.
 * @property {Field[]} fields  The fields of one record.
 * @property {string} pk  The field that has the key of a record.
 * @property {Record<string, *>[]} [records]  The records that the owner has now. Default: those
 *   that the record of the owner has under `name`.
 * @property {string} [name]  The name of the records in the record of the owner.
 * @property {Subform[]} [subforms]  The records in one of these records that can have files of
 *   their own.
 */

/**
 * Give each file of a set of values the form of its field. A file with no field, such as one
 * of `createValues`, stays a file.
 *
 * @param {Record<string, *>} values
 * @param {Field[]} fields
 * @param {Record<string, *>|null} record
 */
async function encodeFiles(values, fields, record) {
  const result = { ...values }
  for (const [key, value] of Object.entries(result)) {
    if (![].concat(value).some(isFile)) {
      continue
    }

    // A write has the files of a field under the name that `readForm` gives them.
    const field = fields.find(
      (item) => item.type === "file" && (item.association?.param ?? item.name) === key,
    )
    /** @param {*} item */
    const encode = (item) => (field && isFile(item) ? encodeFile(field, item, record) : item)
    result[key] = Array.isArray(value) ? await Promise.all(value.map(encode)) : await encode(value)
  }

  return result
}

/**
 * The values of one record of a write, with the files of its own fields and of the records
 * of its subforms in the form of their fields.
 *
 * @param {Record<string, *>} values
 * @param {Field[]} fields
 * @param {Record<string, *>|null} record
 * @param {Subform[]} subforms
 * @returns {Promise<Record<string, *>>}
 */
async function encodeRecord(values, fields, record, subforms) {
  const result = await encodeFiles(values, fields, record)

  for (const { key, fields: own, pk, records, name, subforms: inner = [] } of subforms) {
    /**
     * An API can give a value that is no record where its records are.
     *
     * @param {*} item
     */
    const isRecord = (item) => Boolean(item) && typeof item === "object" && !Array.isArray(item)
    const list = (records ?? [].concat((name && record?.[name]) ?? [])).filter(isRecord)
    /** @param {*} item */
    const encode = (item) => {
      if (!isRecord(item)) {
        return item
      }

      const id = item[pk]
      const blank = id === null || id === undefined || id === ""
      const old = blank ? null : list.find((one) => String(one[pk]) === String(id))

      return encodeRecord(item, own, old ?? null, inner)
    }
    const value = result[key]
    if (Array.isArray(value)) {
      result[key] = await Promise.all(value.map(encode))
    } else if (value) {
      result[key] = await encode(value)
    }
  }

  return result
}

/**
 * Give each file in the body of a write the form of its field (see `upload` in `Field`). When a
 * file stays a file, the body becomes the parts of a form.
 *
 * @param {Record<string, *>} body  From `readForm`.
 * @param {Field[]} fields  The fields of the form.
 * @param {object|null} [record]  The record under edit, or null for a new one.
 * @param {Subform[]} [subforms]  The records in the body that can have files of their own.
 * @param {"plain"|"brackets"} [names]  The names of the parts of a form (see `toFormData`).
 * @returns {Promise<Record<string, *>|FormData>}
 */
export async function encodeUploads(body, fields, record = null, subforms = [], names = "plain") {
  const result = await encodeRecord(body, fields, record, subforms)

  /**
   * Only the names with brackets have a place for the file of a record inside the write.
   *
   * @param {*} value
   * @returns {boolean}
   */
  const hasFile = (value) =>
    isFile(value) ||
    (names === "brackets" &&
      Boolean(value) &&
      typeof value === "object" &&
      Object.values(value).some(hasFile))
  const files = Object.values(result).some((value) => [].concat(value).some(hasFile))

  return files ? toFormData(result, names) : result
}

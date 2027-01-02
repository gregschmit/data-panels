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
 * The body of a write as the parts of a form (`multipart/form-data`), for a write with a file.
 * A list repeats its key. A form has no null and no empty list: a blank part stands for each,
 * so that the API sees the change. A value that is no text and no file, such as the records of
 * a subform, goes as JSON in one part.
 *
 * @param {Record<string, *>} body
 */
export function toFormData(body) {
  const data = new FormData()
  for (const [key, value] of Object.entries(body)) {
    const plain = (item) => item === null || typeof item !== "object" || isFile(item)
    const list = Array.isArray(value) && value.every(plain)
    for (const item of list ? (value.length ? value : [null]) : [value]) {
      if (isFile(item)) {
        data.append(key, item, item.name ?? "file")
      } else if (item === null || item === undefined) {
        data.append(key, "")
      } else {
        data.append(key, typeof item === "object" ? JSON.stringify(item) : String(item))
      }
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
 * @property {object[]} records  The records that the owner has now.
 */

// Give each file of a set of values the form of its field. A file with no field, such as one
// of `createValues`, stays a file.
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
    const encode = (item) => (field && isFile(item) ? encodeFile(field, item, record) : item)
    result[key] = Array.isArray(value) ? await Promise.all(value.map(encode)) : await encode(value)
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
 * @returns {Promise<Record<string, *>|FormData>}
 */
export async function encodeUploads(body, fields, record = null, subforms = []) {
  const result = await encodeFiles(body, fields, record)

  for (const { key, fields: own, pk, records } of subforms) {
    const encode = (item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return item
      }

      const id = item[pk]
      const blank = id === null || id === undefined || id === ""
      const old = blank ? null : records.find((one) => String(one?.[pk]) === String(id))

      return encodeFiles(item, own, old ?? null)
    }
    const value = result[key]
    if (Array.isArray(value)) {
      result[key] = await Promise.all(value.map(encode))
    } else if (value) {
      result[key] = await encode(value)
    }
  }

  const files = Object.values(result).some((value) => [].concat(value).some(isFile))

  return files ? toFormData(result) : result
}

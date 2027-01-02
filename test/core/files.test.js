// A field that holds a file: what the API says of it, what a record shows, what a form sends,
// and the form that a write gives to the file.

import assert from "node:assert/strict"
import { test } from "node:test"

import { describeDRF } from "../../src/core/drf.js"
import { readForm } from "../../src/core/form.js"
import { fileRefs, formatValue, isImage, linkUrl } from "../../src/core/format.js"
import { request } from "../../src/core/http.js"
import { describeOpenAPI } from "../../src/core/openapi.js"
import { buildResource, mergeConfig } from "../../src/core/resource.js"
import { encodeUploads, isFile, toFormData } from "../../src/core/upload.js"

const file = (text, name, type = "text/plain") => new File([text], name, { type })
// "Hi." in base64.
const HI = "SGku"

function resourceOf(fieldConfig, schema = null) {
  return buildResource(mergeConfig({ src: "/api/documents", fieldConfig }), schema)
}

test("reads the files of a record: an address, or an object with a name", () => {
  assert.deepEqual(fileRefs("http://host/media/documents/The%20manual.txt?x=1"), [
    {
      name: "The manual.txt",
      url: "http://host/media/documents/The%20manual.txt?x=1",
      id: null,
      type: null,
    },
  ])
  // Rails REST Framework, for a file of Active Storage.
  const one = { filename: "one.txt", signed_id: "abc", url: "/files/abc/one.txt" }
  assert.deepEqual(fileRefs(one), [
    { name: "one.txt", url: "/files/abc/one.txt", id: "abc", type: null },
  ])
  assert.deepEqual(
    fileRefs([one, { name: "two.txt", id: 7 }, "/files/three.txt", null, 5, ""]).map(
      ({ name, id }) => [name, id],
    ),
    [
      ["one.txt", "abc"],
      ["two.txt", 7],
      ["three.txt", null],
    ],
  )
  assert.deepEqual(fileRefs(null), [])
  assert.deepEqual(fileRefs({ url: "/files/%E0%A4%A.txt" })[0].name, "%E0%A4%A.txt")

  const { fields } = resourceOf({ pages: { type: "file", multiple: true } })
  assert.equal(formatValue(fields.pages, [one, "/files/three.txt"]), "one.txt, three.txt")
  assert.equal(formatValue(fields.pages, null), "")
})

test("sees no file in a value that names none", () => {
  // An API can give an empty object, or blank texts, for a field with no file.
  assert.deepEqual(fileRefs({}), [])
  assert.deepEqual(fileRefs([{}, [], ["/a.txt"], { filename: "", signed_id: "" }]), [])
  // A blank name does not hide the name that the address has, and a blank key is no key.
  assert.deepEqual(fileRefs({ filename: "", url: "/files/manual.txt", signed_id: "" }), [
    { name: "manual.txt", url: "/files/manual.txt", id: null, type: null },
  ])
  // Zero is a key.
  assert.deepEqual(fileRefs({ id: 0, name: "zero.txt" }), [
    { name: "zero.txt", url: null, id: 0, type: null },
  ])
  // A file with only a key has the key for its name. A key is a number or a text.
  assert.deepEqual(fileRefs({ id: 9 }), [{ name: "9", url: null, id: 9, type: null }])
  assert.deepEqual(fileRefs([{ id: {} }, { id: true }, { signed_id: "  " }]), [])
  assert.equal(fileRefs({ id: [1], signed_id: "abc", name: "a.txt" })[0].id, "abc")

  // So a write that replaces the record does not send a blank key for the file.
  const { fields } = resourceOf({ file: { type: "file" } })
  const blank = { file: { filename: "", url: "/files/manual.txt", signed_id: "" } }
  const input = { files: [], removed: [] }
  assert.deepEqual(readForm([fields.file], { file: input }, blank, true).body, {})
})

test("knows a file that is an image", () => {
  const image = (value) => fileRefs(value).map(isImage)

  // By the end of the name, or of the address with no query.
  assert.deepEqual(image(["/media/a.png", "/media/a.PNG?x=1#top", "/media/a.jpeg", "/a.svg"]), [
    true,
    true,
    true,
    true,
  ])
  assert.deepEqual(image(["/media/a.txt", "/media/png", "/media/a.png.zip", "/a.pdf"]), [
    false,
    false,
    false,
    false,
  ])
  assert.deepEqual(image({ filename: "scan.webp", signed_id: "abc" }), [true])
  assert.deepEqual(image({ filename: "scan", url: "/files/abc/scan.avif" }), [true])
  // The type that the API tells says more than a name.
  assert.deepEqual(image({ filename: "scan", content_type: "image/png" }), [true])
  assert.deepEqual(image({ filename: "a.png", contentType: "application/pdf" }), [false])
  assert.deepEqual(image({ filename: "a.png", content_type: "" }), [true])
  // A type of spaces, or one that is no text, tells nothing.
  assert.deepEqual(image({ filename: "a.png", content_type: "   " }), [true])
  assert.deepEqual(image({ filename: "a", content_type: 42, contentType: "image/png" }), [true])
  assert.equal(fileRefs({ filename: "a", content_type: " image/png " })[0].type, "image/png")
  assert.equal(fileRefs({ filename: "a", content_type: "IMAGE/GIF" })[0].type, "IMAGE/GIF")
  assert.equal(fileRefs({ filename: "a", content_type: 5 })[0].type, null)
  // A type alone names no file.
  assert.deepEqual(fileRefs({ content_type: "image/png" }), [])

  const { fields } = resourceOf({
    file: { type: "file" },
    plain: { type: "file", preview: false },
    title: { preview: true },
  })
  assert.deepEqual(
    [fields.file.preview, fields.plain.preview, fields.title.preview],
    [true, false, false],
  )
})

test("makes a link only from the address of a page or of a file", () => {
  for (const url of [
    "http://host/a.txt",
    "https://host/a.txt",
    "/files/a.txt",
    "a.txt",
    "//host/a",
  ]) {
    assert.equal(linkUrl(url), url)
  }
  // A browser takes the tab and the line end out of an address before it reads the scheme.
  const scripts = [
    "javascript:alert(1)",
    " JavaScript:alert(1)",
    "java\nscript:alert(1)",
    "java\tscript:alert(1)",
  ]
  for (const url of [
    ...scripts,
    "data:text/html,<script>alert(1)</script>",
    "vbscript:x",
    "",
    null,
    5,
  ]) {
    assert.equal(linkUrl(url), null, String(url))
  }
})

test("knows a file from what the API says of the field", () => {
  const json = (schema) => ({ content: { "application/json": { schema } } })
  const properties = {
    id: { type: "integer" },
    avatar: { type: "string", "x-rrf-attachment": "has_one_attached" },
    photos: { type: "string", "x-rrf-attachment": "has_many_attached" },
    scan: { type: "string", format: "binary" },
    scans: { type: "array", items: { type: "string", format: "binary" } },
    site: { type: "string", format: "uri" },
  }
  const doc = {
    openapi: "3.1.0",
    paths: { "/": { get: { responses: { 200: json({ type: "object", properties }) } } } },
  }
  const { fields } = describeOpenAPI(doc, "/api/documents")
  const brief = ({ type, multiple, upload }) => ({ type, multiple, upload })

  assert.deepEqual(brief(fields.avatar), { type: "file", multiple: undefined, upload: "rrf" })
  assert.deepEqual(brief(fields.photos), { type: "file", multiple: true, upload: "rrf" })
  assert.deepEqual(brief(fields.scan), { type: "file", multiple: undefined, upload: undefined })
  assert.deepEqual(brief(fields.scans), { type: "file", multiple: true, upload: undefined })
  assert.equal(fields.site.type, "string")

  // Django REST Framework names the kind of the input.
  const metadata = {
    name: "Document List",
    renders: ["application/json"],
    actions: {
      POST: {
        file: { type: "file upload", required: false, read_only: false, label: "File" },
        photo: { type: "image upload", required: true, read_only: false, label: "Photo" },
      },
    },
  }
  const drf = describeDRF(metadata).fields
  assert.deepEqual(drf.file, { type: "file", label: "File" })
  assert.deepEqual(drf.photo, {
    type: "file",
    inputOptions: { accept: "image/*" },
    label: "Photo",
    required: true,
  })
})

test("takes the file from the write when the read gives its address", () => {
  // drf-spectacular, with `COMPONENT_SPLIT_REQUEST`: one schema for the answer, and one for each
  // write.
  const ref = (name) => ({ $ref: `#/components/schemas/${name}` })
  const body = (name) => ({
    content: {
      "multipart/form-data": { schema: ref(name) },
      "application/json": { schema: ref(name) },
    },
  })
  const ok = { 200: { content: { "application/json": { schema: ref("Document") } } } }
  const written = {
    title: { type: "string", minLength: 1, maxLength: 255 },
    file: { type: "string", format: "binary", nullable: true },
  }
  const doc = {
    openapi: "3.0.3",
    paths: {
      "/api/documents/": {
        get: { responses: ok },
        post: { requestBody: body("DocumentRequest"), responses: ok },
      },
      "/api/documents/{id}/": {
        get: { responses: ok },
        patch: { requestBody: body("PatchedDocumentRequest"), responses: ok },
      },
    },
    components: {
      schemas: {
        Document: {
          type: "object",
          properties: {
            id: { type: "integer", readOnly: true },
            title: { type: "string", maxLength: 255 },
            file: { type: "string", format: "uri", nullable: true },
          },
          required: ["id", "title"],
        },
        DocumentRequest: { type: "object", properties: written, required: ["title"] },
        PatchedDocumentRequest: { type: "object", properties: written },
      },
    },
  }

  const { fields } = describeOpenAPI(doc, "/api/documents/")
  assert.deepEqual(fields.file, { type: "file" })
  assert.equal(fields.title.type, "string")
})

test("knows a list of files whose items can be null", () => {
  const json = (schema) => ({ content: { "application/json": { schema } } })
  const binary = { type: "string", format: "binary" }
  const properties = {
    // OpenAPI 3.1, and the form that Pydantic gives.
    scans: { type: "array", items: { type: ["string", "null"], format: "binary" } },
    pages: { type: "array", items: { anyOf: [binary, { type: "null" }] } },
    names: { type: "array", items: { type: ["string", "null"] } },
  }
  const doc = {
    openapi: "3.1.0",
    paths: { "/": { get: { responses: { 200: json({ type: "object", properties }) } } } },
  }
  const { fields } = describeOpenAPI(doc, "/api/documents")

  assert.deepEqual([fields.scans.type, fields.scans.multiple], ["file", true])
  assert.deepEqual([fields.pages.type, fields.pages.multiple], ["file", true])
  assert.equal(fields.names.type, "array")
})

test("takes the file from the form of a write that also takes JSON", () => {
  // One schema for each kind of body: only the form says that the value is a file.
  const record = (file) => ({
    type: "object",
    properties: { id: { type: "integer" }, title: { type: "string" }, file },
  })
  const address = { type: "string", format: "uri" }
  const ok = { 200: { content: { "application/json": { schema: record(address) } } } }
  const requestBody = {
    content: {
      "application/json": { schema: record(address) },
      "multipart/form-data": {
        schema: record({ type: "string", "x-rrf-attachment": "has_one_attached" }),
      },
    },
  }
  const doc = {
    openapi: "3.1.0",
    paths: {
      "/api/documents": { get: { responses: ok }, post: { requestBody, responses: ok } },
      "/api/documents/{id}": { get: { responses: ok } },
    },
  }

  const { fields } = describeOpenAPI(doc, "/api/documents")
  // The write also says how the API takes the file.
  assert.deepEqual(fields.file, { type: "file", upload: "rrf" })
  assert.equal(fields.title.type, "string")
})

test("takes a file for no key of another resource", () => {
  const json = (schema) => ({ content: { "application/json": { schema } } })
  const list = (properties) => json({ type: "array", items: { type: "object", properties } })
  const one = (properties) => json({ type: "object", properties })
  const id = { type: "integer" }
  const written = { id, file: { type: "string", format: "binary" }, folder: id }
  const doc = {
    openapi: "3.1.0",
    paths: {
      "/api/files": { get: { responses: { 200: list({ id }) } } },
      "/api/files/{id}": { get: { responses: { 200: one({ id }) } } },
      "/api/folders": { get: { responses: { 200: list({ id }) } } },
      "/api/folders/{id}": { get: { responses: { 200: one({ id }) } } },
      "/api/documents": {
        // The read gives the key of the file, and the write takes the file.
        get: { responses: { 200: list({ id, file: id, folder: id }) } },
        post: { requestBody: one(written), responses: { 201: one({ id, file: id, folder: id }) } },
      },
      "/api/documents/{id}": { get: { responses: { 200: one({ id, file: id, folder: id }) } } },
    },
  }

  const { fields } = describeOpenAPI(doc, "/api/documents")
  assert.equal(fields.file.type, "file")
  assert.equal(fields.file.association, undefined)
  // A key is still a key.
  assert.equal(fields.folder.association.src, "/api/folders")
})

test("keeps what the API says of the input of a file", () => {
  // Django REST Framework, for an image.
  const metadata = {
    name: "Document List",
    renders: ["application/json"],
    actions: { POST: { photo: { type: "image upload", label: "Photo" }, site: { type: "url" } } },
  }
  const schema = describeDRF(metadata)
  const config = (fieldConfig) => mergeConfig({ src: "/api/documents", fieldConfig })

  assert.deepEqual(buildResource(config({}), schema).fields.photo.inputOptions, {
    accept: "image/*",
  })
  // The page can say more, and it can say another type: then the words of the schema, which
  // are for its own type, do not go to the input.
  const more = buildResource(config({ photo: { inputOptions: { capture: "user" } } }), schema)
  assert.deepEqual(more.fields.photo.inputOptions, { accept: "image/*", capture: "user" })
  const other = buildResource(config({ site: { type: "file" } }), schema)
  assert.equal(other.fields.site.inputOptions, null)
})

test("describes the field of a file", () => {
  const schema = { queryParams: ["ordering"], fields: { avatar: { type: "file", upload: "rrf" } } }
  const store = async () => "key"
  const { fields } = resourceOf(
    {
      scan: { type: "file" },
      scans: { type: "file", multiple: true, upload: "base64" },
      stored: { type: "file", upload: store },
      name: {},
    },
    schema,
  )

  assert.deepEqual([fields.avatar.upload, fields.avatar.multiple], ["rrf", false])
  assert.deepEqual([fields.scan.upload, fields.scan.multiple], ["multipart", false])
  assert.deepEqual([fields.scans.upload, fields.scans.multiple], ["base64", true])
  assert.equal(fields.stored.upload, store)
  assert.equal(fields.name.upload, null)
  // An API does not sort by a file.
  assert.equal(fields.avatar.sortable, false)
  assert.equal(fields.name.sortable, true)
})

test("sends a file only when the user chose or removed one", () => {
  const { fields } = resourceOf({
    title: {},
    file: { type: "file" },
    pages: { type: "file", multiple: true },
  })
  const list = [fields.title, fields.file, fields.pages]
  const none = { files: [], removed: [] }
  const read = (inputs, record, all = false) =>
    readForm(list, { title: "T", ...inputs }, record, all).body
  const a = file("A.", "a.txt")
  const b = file("B.", "b.txt")
  const kept = (name) => ({ filename: name, signed_id: `key-${name}`, url: `/files/${name}` })

  // A new record.
  assert.deepEqual(read({ file: none, pages: none }, null), { title: "T" })
  assert.deepEqual(
    read({ file: { files: [a], removed: [] }, pages: { files: [a, b], removed: [] } }, null),
    {
      title: "T",
      file: a,
      pages: [a, b],
    },
  )

  // A record with files that the API knows by a key.
  const record = { title: "T", file: kept("old.txt"), pages: [kept("one.txt"), kept("two.txt")] }
  assert.deepEqual(read({ file: none, pages: none }, record), {})
  assert.deepEqual(read({ file: { files: [a], removed: [] }, pages: none }, record), { file: a })
  assert.deepEqual(read({ file: { files: [], removed: ["0"] }, pages: none }, record), {
    file: null,
  })
  // The file that the user chose wins over the box that removes the old one.
  assert.deepEqual(read({ file: { files: [a], removed: ["0"] }, pages: none }, record), { file: a })
  assert.deepEqual(read({ file: none, pages: { files: [b], removed: ["0"] } }, record), {
    pages: ["key-two.txt", b],
  })
  assert.deepEqual(read({ file: none, pages: { files: [], removed: ["0", "1"] } }, record), {
    pages: [],
  })

  // A write that replaces the record names the files that stay.
  assert.deepEqual(read({ file: none, pages: none }, record, true), {
    title: "T",
    file: "key-old.txt",
    pages: ["key-one.txt", "key-two.txt"],
  })
  // The field has no input in this form.
  assert.deepEqual(readForm(list, { title: "T", file: "" }, record, true).body, {
    title: "T",
    file: "key-old.txt",
  })

  // An API that gives only the address of a file takes no address back.
  const plain = { title: "T", file: "/media/old.txt", pages: ["/media/one.txt"] }
  assert.deepEqual(read({ file: none, pages: none }, plain, true), { title: "T" })
  assert.deepEqual(read({ file: { files: [], removed: ["0"] }, pages: none }, plain), {
    file: null,
  })
  assert.deepEqual(read({ file: none, pages: { files: [a], removed: [] } }, plain), { pages: [a] })
})

test("gives a file the form that the API takes", async () => {
  const { fields } = resourceOf({
    title: {},
    parts: { type: "file" },
    text: { type: "file", upload: "base64" },
    rails: { type: "file", multiple: true, upload: "rrf" },
    stored: {
      type: "file",
      upload: async (chosen, { field, record }) => `${field.name}:${chosen.name}:${record?.id}`,
    },
  })
  const list = Object.values(fields)
  const hi = file("Hi.", "hi.txt")
  const bare = new File(["Hi."], "hi.bin")
  assert.equal(isFile(hi), true)
  assert.equal(isFile({ name: "hi.txt" }), false)
  assert.equal(isFile("hi.txt"), false)

  // With no file that stays a file, the body is still JSON.
  const body = { title: "T", text: hi, rails: ["key", hi, bare], stored: hi, parts: null }
  assert.deepEqual(await encodeUploads(body, list, { id: 4 }), {
    title: "T",
    text: `data:text/plain;base64,${HI}`,
    rails: [
      "key",
      { io: HI, content_type: "text/plain", filename: "hi.txt" },
      { io: HI, content_type: "application/octet-stream", filename: "hi.bin" },
    ],
    stored: "stored:hi.txt:4",
    parts: null,
  })
  assert.equal(body.text, hi, "the body of the form is not changed")

  // A file that stays a file makes the body the parts of a form.
  const form = await encodeUploads({ title: "T", parts: hi, text: hi }, list)
  assert.ok(form instanceof FormData)
  assert.deepEqual([...form.keys()], ["title", "parts", "text"])
  assert.equal(form.get("title"), "T")
  assert.equal(form.get("parts").name, "hi.txt")
  assert.equal(await form.get("parts").text(), "Hi.")
  assert.equal(form.get("text"), `data:text/plain;base64,${HI}`)

  // A function of the page that fails stops the write.
  fields.stored.upload = async () => {
    throw new Error("The store is full.")
  }
  await assert.rejects(encodeUploads({ stored: hi }, list), /The store is full/)
})

test("gives its form to a file under the name of the write, and keeps a file with no field", async () => {
  const hi = file("Hi.", "hi.txt")
  const { fields } = resourceOf({
    avatar: { type: "file", upload: "base64", association: { param: "avatar_upload" } },
  })
  const { body } = readForm([fields.avatar], { avatar: { files: [hi], removed: [] } }, null)
  assert.deepEqual(Object.keys(body), ["avatar_upload"])
  assert.deepEqual(await encodeUploads(body, [fields.avatar]), {
    avatar_upload: `data:text/plain;base64,${HI}`,
  })

  // A file that the page gives for a field that the form does not have, as `createValues` can.
  const form = await encodeUploads({ title: "T", logo: hi }, [fields.avatar])
  assert.equal(form instanceof FormData, true)
  assert.equal(form.get("logo").name, "hi.txt")
})

test("gives its form to the file of a record inside the write", async () => {
  const hi = file("Hi.", "hi.txt")
  const seen = []
  const upload = (chosen, { record }) => {
    seen.push(record?.email ?? null)
    return `stored-${chosen.name}`
  }
  const own = Object.values(resourceOf({ scan: { type: "file", upload } }).fields)
  const records = [{ id: 3, email: "bob@example.com" }]
  const emails = { key: "emails_attributes", fields: own, pk: "id", records }

  // Many records: one that the owner has, and a new one.
  const many = { name: "Bob", emails_attributes: [{ id: "3", scan: hi }, { scan: hi }, null] }
  assert.deepEqual(await encodeUploads(many, [], null, [emails]), {
    name: "Bob",
    emails_attributes: [{ id: "3", scan: "stored-hi.txt" }, { scan: "stored-hi.txt" }, null],
  })
  assert.deepEqual(seen, ["bob@example.com", null])

  // A value of the owner that is no record is not the record of a file.
  const odd = { emails: ["3", 3, null, ["3"], { id: 3, email: "the@example.com" }] }
  const named = { key: "emails_attributes", fields: own, pk: "id", name: "emails" }
  seen.length = 0
  await encodeUploads({ emails_attributes: [{ id: 3, scan: hi }] }, [], odd, [named])
  await encodeUploads({ emails_attributes: [{ id: 3, scan: hi }] }, [], { emails: "3" }, [named])
  assert.deepEqual(seen, ["the@example.com", null])

  // One record, and no record.
  const one = { ...emails, key: "email_attributes" }
  assert.deepEqual(await encodeUploads({ email_attributes: { scan: hi } }, [], null, [one]), {
    email_attributes: { scan: "stored-hi.txt" },
  })
  assert.deepEqual(await encodeUploads({ email_attributes: null }, [], null, [one]), {
    email_attributes: null,
  })
  assert.deepEqual(await encodeUploads({ name: "Bob" }, [], null, [one]), { name: "Bob" })

  // A file of the owner that goes as a part makes a form. The records are one part of JSON.
  const { fields } = resourceOf({ avatar: { type: "file" } })
  const body = { avatar: hi, emails_attributes: [{ scan: hi }] }
  const form = await encodeUploads(body, [fields.avatar], null, [emails])
  assert.equal(form instanceof FormData, true)
  assert.equal(form.get("avatar").name, "hi.txt")
  assert.equal(form.get("emails_attributes"), '[{"scan":"stored-hi.txt"}]')
})

test("reads a large file in parts", async () => {
  const { fields } = resourceOf({ text: { type: "file", upload: "base64" } })
  const bytes = new Uint8Array(100_000).map((_, i) => i % 251)
  const large = new File([bytes], "large.bin")

  const { text } = await encodeUploads({ text: large }, [fields.text])
  const [, base64] = text.split(",")
  assert.equal(text.startsWith("data:application/octet-stream;base64,"), true)
  assert.deepEqual(new Uint8Array(Buffer.from(base64, "base64")), bytes)
})

test("writes the parts of a form", async () => {
  const a = file("A.", "a.txt")
  const form = toFormData({
    title: "T",
    count: 3,
    on: false,
    gone: null,
    tags: ["x", "y"],
    pages: ["key", a],
    none: [],
    meta: { a: 1 },
    rows: [{ a: 1 }],
  })

  assert.deepEqual(
    [...form].map(([key, value]) => [key, typeof value === "string" ? value : value.name]),
    [
      ["title", "T"],
      ["count", "3"],
      ["on", "false"],
      // A form has no null.
      ["gone", ""],
      ["tags", "x"],
      ["tags", "y"],
      ["pages", "key"],
      ["pages", "a.txt"],
      // And no empty list: the API must still see that the list changed.
      ["none", ""],
      ["meta", '{"a":1}'],
      ["rows", '[{"a":1}]'],
    ],
  )
})

test("writes the parts of a form with the names that Rails and PHP read", async () => {
  const a = file("A.", "a.txt")
  const form = toFormData(
    {
      title: "T",
      gone: null,
      tags: ["x", "y"],
      pages: ["key", a],
      none: [],
      meta: { a: 1, deep: { b: [2, 3] }, no: null },
      rows: [{ id: 4, scan: a, _destroy: false }, { scan: null, files: [a, a] }, {}],
      mixed: ["text", { a: 1 }],
      empty: {},
    },
    "brackets",
  )

  assert.deepEqual(
    [...form].map(([key, value]) => [key, typeof value === "string" ? value : value.name]),
    [
      ["title", "T"],
      ["gone", ""],
      ["tags[]", "x"],
      ["tags[]", "y"],
      ["pages[]", "key"],
      ["pages[]", "a.txt"],
      ["none[]", ""],
      ["meta[a]", "1"],
      ["meta[deep][b][]", "2"],
      ["meta[deep][b][]", "3"],
      ["meta[no]", ""],
      // A record of a list has its place in the list, so that its values stay together.
      ["rows[0][id]", "4"],
      ["rows[0][scan]", "a.txt"],
      ["rows[0][_destroy]", "false"],
      ["rows[1][scan]", ""],
      ["rows[1][files][]", "a.txt"],
      ["rows[1][files][]", "a.txt"],
      // A record with no value has no part.
      ["mixed[0]", "text"],
      ["mixed[1][a]", "1"],
    ],
  )
})

test("makes a form for the file of a record inside the write only with brackets", async () => {
  const hi = file("Hi.", "hi.txt")
  const own = Object.values(resourceOf({ scan: { type: "file" } }).fields)
  const emails = { key: "emails_attributes", fields: own, pk: "id", records: [] }
  const body = { name: "Bob", emails_attributes: [{ id: 3, scan: hi }, { email: "b@example.com" }] }

  const form = await encodeUploads(body, [], null, [emails], "brackets")
  assert.equal(form instanceof FormData, true)
  assert.deepEqual(
    [...form].map(([key, value]) => [key, typeof value === "string" ? value : value.name]),
    [
      ["name", "Bob"],
      ["emails_attributes[0][id]", "3"],
      ["emails_attributes[0][scan]", "hi.txt"],
      ["emails_attributes[1][email]", "b@example.com"],
    ],
  )
  // One record, with a list of files.
  const one = await encodeUploads({ email_attributes: { scans: [hi] } }, [], null, [], "brackets")
  assert.deepEqual([...one.keys()], ["email_attributes[scans][]"])

  // No file: the write is JSON, as any other.
  const plain = { name: "Bob", emails_attributes: [{ email: "b@example.com" }] }
  assert.deepEqual(await encodeUploads(plain, [], null, [emails], "brackets"), plain)
  // The plain names have no place for such a file.
  assert.equal((await encodeUploads(body, [], null, [emails])) instanceof FormData, false)
  assert.equal(resourceOf({}).partNames, "plain")
})

test("sends a form as it is, with the type that the network gives it", async () => {
  let seen
  const fetch = async (url, init) => {
    seen = init
    return new Response('{"id": 1}', { status: 201 })
  }
  const body = toFormData({ title: "T", file: file("A.", "a.txt") })

  const result = await request("/api/documents", { method: "POST", body, fetch })
  assert.equal(result.ok, true)
  assert.equal(seen.body, body)
  assert.equal(
    Object.keys(seen.headers).some((name) => name.toLowerCase() === "content-type"),
    false,
  )
})

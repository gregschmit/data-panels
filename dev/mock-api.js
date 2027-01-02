// A small in-memory API for the demo page and for the tests. It answers in the formats of Rails
// REST Framework (`/api/users`, `/api/teams`, `/api/emails`, `/api/account`), of Django REST
// Framework (`/api/drf/...`), and of APIs with other conventions (`/api/plain/users`,
// `/api/generic/users`).
//
// It works on Fetch API `Request` and `Response` objects, so that tests can use it as `fetch`.

// Keep the platform's own classes: the DOM emulator in the tests replaces the globals.
const { Response, URL } = globalThis

const FIRST_NAMES = ["Alice", "Bob", "Carol", "Dave", "Erin", "Frank", "Grace", "Heidi", "Ivan"]
const LAST_NAMES = ["Smith", "Jones", "Nguyen", "Garcia", "Kim", "Okafor", "Rossi"]
const STATUSES = ["", "online", "offline", "busy"]
const TEAMS = ["Support", "Sales", "Engineering", "Design"]

// The query parameters that are not filters.
const RESERVED = [
  "search",
  "q",
  "ordering",
  "sort",
  "dir",
  "page",
  "page_size",
  "per_page",
  "scope",
  "totals",
]

// The parts of the users that the API knows by a name: `scope=admins`, or `scope=admins,online`
// for the users that are in both.
const SCOPES = {
  admins: (row) => row.is_admin === true,
  online: (row) => row.status === "online",
  seniors: (row) => row.age >= 50,
  rich: (row) => Number(row.balance) >= 2500,
}

// Records with rich text: a body in Markdown, and notes in HTML, as Action Text keeps them.
const ARTICLES = [
  {
    title: "Welcome",
    body: [
      "# Welcome",
      "",
      "This text is **Markdown**. The panel shows it with its _marks_, and the form has an",
      "editor for it, with no other library.",
      "",
      "- Lists, with [links](https://example.com)",
      "- `code`, and ~~struck~~ text",
      "",
      "> A quote, for what someone else said.",
    ].join("\n"),
    notes:
      "<div>Notes are <strong>HTML</strong>, as <em>Action Text</em> keeps them.</div>" +
      "<ul><li>The API is not the page: the panel cleans the HTML</li>" +
      '<li>A <a href="https://example.com">link</a> stays</li></ul>',
    published: true,
  },
  {
    title: "Release plan",
    body: [
      "## Steps",
      "",
      "1. Run the tests",
      "2. Write the list of changes",
      "3. Publish",
      "",
      "| Step | Owner | Done |",
      "|------|:-----:|-----:|",
      "| Tests | Alice | yes |",
      "| Changes | Bob | no |",
      "",
      "- [x] Tests",
      "- [ ] Changes",
    ].join("\n"),
    notes: "<h2>Risks</h2><p>The date is <strong>not</strong> fixed.</p>",
    published: false,
  },
  {
    title: "Code sample",
    body: [
      "A request for the list:",
      "",
      "```js",
      'const response = await fetch("/api/articles")',
      "const { results } = await response.json()",
      "```",
      "",
      "The address is https://example.com/api, and `fetch` does the work.",
    ].join("\n"),
    notes: "<blockquote>Keep the sample short.</blockquote>",
    published: true,
  },
  {
    title: "Not safe",
    body: 'A script in Markdown is text: <script>alert("markdown")</script>, and a link to\n[a script](javascript:alert(1)) is no link.',
    notes:
      '<p onclick="alert(1)">This HTML came with a handler, a script<script>alert("html")</script>' +
      ' and a <a href="javascript:alert(2)">link that runs one</a>.</p>' +
      '<img src="javascript:alert(3)" onerror="alert(4)" alt="An image with a handler">',
    published: false,
  },
  { title: "Empty", body: "", notes: "", published: false },
]

function seed(count) {
  const teams = TEAMS.map((name, i) => ({ id: i + 1, name }))
  const users = Array.from({ length: count }, (_, i) => {
    const first = FIRST_NAMES[i % FIRST_NAMES.length]
    const last = LAST_NAMES[i % LAST_NAMES.length]
    return {
      id: i + 1,
      login: `${first.toLowerCase()}${i + 1}`,
      name: `${first} ${last}`,
      is_admin: i % 5 === 0,
      age: 20 + ((i * 7) % 50),
      balance: ((i * 137.31) % 5000).toFixed(2),
      status: STATUSES[i % STATUSES.length],
      last_reviewed_on: `2026-${String((i % 12) + 1).padStart(2, "0")}-15`,
      created_at: new Date(Date.UTC(2026, 0, 1 + i, 9, 30)).toISOString(),
      manager_id: i ? 1 : null,
      team_ids: i % 3 === 0 ? [1, 3] : [(i % TEAMS.length) + 1],
    }
  })
  const emails = users.flatMap((user) => [
    { id: user.id * 2 - 1, user_id: user.id, email: `${user.login}@example.com`, is_primary: true },
    { id: user.id * 2, user_id: user.id, email: `${user.login}@work.example`, is_primary: false },
  ])

  return { users, teams, emails }
}

const ref = (name) => ({ $ref: `#/components/schemas/${name}` })

// An operation that takes and returns the given schema.
function operations(name) {
  const body = { content: { "application/json": { schema: ref(name) } } }
  const ok = { responses: { 200: { description: "Success", ...body } } }

  return { ok, write: { ...ok, requestBody: body } }
}

function association(title, type, className, idField, fields) {
  return {
    title,
    type,
    "x-rrf-kind": "association",
    "x-rrf-reflection": { class_name: className },
    "x-rrf-association_pk": "id",
    "x-rrf-association_fields": fields,
    "x-rrf-id_field": idField,
  }
}

const SCHEMAS = {
  User: {
    type: "object",
    required: ["id", "login"],
    properties: {
      id: { title: "ID", type: "integer", readOnly: true },
      login: { title: "Login", type: "string", default: "" },
      name: { title: "Name", type: "string", default: "" },
      is_admin: { title: "Is Admin", type: "boolean" },
      age: { title: "Age", type: "integer" },
      balance: { title: "Balance", type: "decimal" },
      status: {
        title: "Status",
        type: "string",
        default: "",
        oneOf: [
          { const: "", title: "Unknown" },
          { const: "online", title: "Online" },
          { const: "offline", title: "Offline" },
          { const: "busy", title: "Busy" },
        ],
      },
      last_reviewed_on: { title: "Last Reviewed On", type: "date" },
      created_at: { title: "Created At", type: "datetime", readOnly: true },
      manager: association("Manager", "object", "User", "manager_id", ["id", "login"]),
      teams: association("Teams", "array", "Team", "team_ids", ["id", "name"]),
      emails: {
        ...association("Emails", "array", "Email", "email_ids", ["id", "email"]),
        // A write of a user can make, change and remove its emails.
        "x-rrf-nested_attributes_options": { field: "emails_attributes", allow_destroy: true },
      },
    },
  },
  Team: {
    type: "object",
    required: ["id", "name"],
    properties: {
      id: { title: "ID", type: "integer", readOnly: true },
      name: { title: "Name", type: "string", default: "" },
    },
  },
  Document: {
    type: "object",
    required: ["id", "title"],
    properties: {
      id: { title: "ID", type: "integer", readOnly: true },
      title: { title: "Title", type: "string", default: "" },
      // As Rails REST Framework describes the attachments of Active Storage.
      file: { title: "File", type: "string", "x-rrf-attachment": "has_one_attached" },
      pages: { title: "Pages", type: "string", "x-rrf-attachment": "has_many_attached" },
    },
  },
  Article: {
    type: "object",
    required: ["id", "title"],
    properties: {
      id: { title: "ID", type: "integer", readOnly: true },
      title: { title: "Title", type: "string", default: "" },
      body: { title: "Body", type: "string", format: "markdown" },
      // As Rails REST Framework describes the rich text of Action Text.
      notes: { title: "Notes", type: "string", "x-rrf-rich_text": true },
      published: { title: "Published", type: "boolean" },
    },
  },
  Email: {
    type: "object",
    required: ["id", "email"],
    properties: {
      id: { title: "ID", type: "integer", readOnly: true },
      user_id: { title: "User ID", type: "integer" },
      email: { title: "Email", type: "string", format: "email", default: "" },
      is_primary: { title: "Is Primary", type: "boolean" },
    },
  },
}

// The part of the document that Rails REST Framework returns from `OPTIONS`.
function openapi(name, title, { singular = false, bulk = false, extra = {}, description } = {}) {
  const { ok, write } = operations(name)
  const paths = singular
    ? { "/": { get: ok, patch: write, put: write } }
    : {
        // With `bulk`, the list deletes the records whose keys the request names.
        "/": { get: ok, post: write, ...(bulk ? { delete: ok } : {}) },
        "/{id}": { get: ok, patch: write, put: write, delete: ok },
        ...extra,
      }

  return {
    openapi: "3.1.1",
    info: { title, description },
    paths,
    components: { schemas: { [name]: SCHEMAS[name] } },
    "x-rrf-primary_key": "id",
    ...(bulk ? { "x-rrf-bulk-create": true } : {}),
  }
}

// What Django REST Framework returns from `OPTIONS`.
const DRF_METADATA = {
  name: "User List",
  description: "The same people, as Django REST Framework serves them.",
  renders: ["application/json", "text/html"],
  parses: ["application/json"],
  actions: {
    POST: {
      id: { type: "integer", required: false, read_only: true, label: "ID" },
      login: { type: "string", required: true, read_only: false, label: "Login", max_length: 150 },
      name: { type: "string", required: false, read_only: false, label: "Name" },
      is_admin: { type: "boolean", required: false, read_only: false, label: "Is admin" },
      age: { type: "integer", required: false, read_only: false, label: "Age" },
      balance: { type: "decimal", required: false, read_only: false, label: "Balance" },
      status: {
        type: "choice",
        required: false,
        read_only: false,
        label: "Status",
        choices: [
          { value: "", display_name: "Unknown" },
          { value: "online", display_name: "Online" },
          { value: "offline", display_name: "Offline" },
          { value: "busy", display_name: "Busy" },
        ],
      },
      last_reviewed_on: { type: "date", required: false, read_only: false, label: "Reviewed on" },
      created_at: { type: "datetime", required: false, read_only: true, label: "Created at" },
      manager: { type: "field", required: false, read_only: false, label: "Manager" },
      teams: { type: "field", required: false, read_only: false, label: "Teams" },
    },
  },
}

function json(data, status = 200) {
  return new Response(data === null ? null : JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

function compare(a, b) {
  if (typeof a === "string" && typeof b === "string" && Number.isNaN(Number(a))) {
    return a.localeCompare(b)
  }

  return Number(a) - Number(b)
}

// The filter of an association: `manager=1` in both frameworks, `teams=1` in Django REST
// Framework, and `teams.id=1` in Rails REST Framework.
const ASSOCIATIONS = { manager: "manager_id", teams: "team_ids", "teams.id": "team_ids" }

// A number for a value of a range: the number itself, or the time of a date.
function rank(value) {
  const number = Number(value)

  return Number.isNaN(number) ? new Date(value).getTime() : number
}

// Search, filter and sort, as both frameworks do.
function query(rows, params, { searchFields = [], searchParam = "search" } = {}) {
  let list = [...rows]

  const search = (params.get(searchParam) || "").toLowerCase()
  if (search) {
    list = list.filter((row) =>
      searchFields.some((name) => String(row[name]).toLowerCase().includes(search)),
    )
  }

  for (const name of (params.get("scope") || "").split(",").filter(Boolean)) {
    // A name that the API does not know has no records.
    list = list.filter(SCOPES[name] ?? (() => false))
  }

  for (const [key, value] of params) {
    if (RESERVED.includes(key) || !rows[0]) {
      continue
    }
    // An association has the name that each framework takes for it.
    const column = ASSOCIATIONS[key] ?? key
    if (column in rows[0]) {
      list = list.filter((row) =>
        [].concat(row[column] ?? []).some((item) => String(item) === value),
      )
      continue
    }

    // The ends of a range: `age_gte` (Rails REST Framework) or `age__gte` (django-filter).
    const [, name, end] = /^(.+?)__?(gte|lte)$/.exec(key) || []
    if (name in rows[0]) {
      const sign = end === "gte" ? 1 : -1
      list = list.filter((row) => row[name] !== null && sign * (rank(row[name]) - rank(value)) >= 0)
    }
  }

  const ordering = (params.get("ordering") || "").split(",").filter(Boolean).reverse()
  for (const key of ordering) {
    const desc = key.startsWith("-")
    const field = desc ? key.slice(1) : key
    list.sort((a, b) => compare(a[field], b[field]) * (desc ? -1 : 1))
  }

  return list
}

// Values of all the users of a list, for the summary of a panel.
function userTotals(list) {
  const round = (number) => Number(number.toFixed(2))
  const sum = (numbers) => numbers.reduce((total, number) => total + number, 0)
  const ages = list.map((row) => row.age).filter((age) => age !== null)
  const balances = list.filter((row) => row.balance !== null).map((row) => Number(row.balance))

  return {
    count: list.length,
    admins: list.filter((row) => row.is_admin).length,
    age: {
      average: ages.length ? round(sum(ages) / ages.length) : null,
      min: ages.length ? Math.min(...ages) : null,
      max: ages.length ? Math.max(...ages) : null,
    },
    balance: {
      sum: round(sum(balances)),
      average: balances.length ? round(sum(balances) / balances.length) : null,
    },
  }
}

// The count of the users of each scope, with the search and the filters of a request. The
// scopes of the request do not count here: each scope is counted by itself.
function scopeCounts(rows, params, options) {
  const rest = new URLSearchParams(params)
  rest.delete("scope")
  const list = query(rows, rest, options)
  const counts = Object.entries(SCOPES).map(([name, inScope]) => [
    name,
    list.filter(inScope).length,
  ])

  return { all: list.length, ...Object.fromEntries(counts) }
}

// A page in the format of Rails REST Framework.
function rrfPage(list, params) {
  const pageSize = Math.min(Number(params.get("page_size")) || 10, 100)
  const page = Math.max(Number(params.get("page")) || 1, 1)

  return {
    count: list.length,
    page,
    page_size: pageSize,
    total_pages: Math.ceil(list.length / pageSize),
    results: list.slice((page - 1) * pageSize, page * pageSize),
  }
}

// A page in the format of Django REST Framework.
function drfPage(list, url) {
  // Its `CursorPagination` gives no count, and a cursor for the page after and the page
  // before. The tests ask for it with `?paging=cursor`.
  if (url.searchParams.get("paging") === "cursor") {
    const size = Number(url.searchParams.get("page_size")) || 10
    const start = Number((url.searchParams.get("cursor") || "").slice(1)) || 0
    const link = (place) => {
      const other = new URL(url)
      other.searchParams.set("cursor", `o${place}`)
      return other.toString()
    }

    return {
      next: start + size < list.length ? link(start + size) : null,
      previous: start > 0 ? link(Math.max(start - size, 0)) : null,
      results: list.slice(start, start + size),
    }
  }

  // Its `LimitOffsetPagination` takes the place of the first record in place of a page.
  if (url.searchParams.has("limit") || url.searchParams.has("offset")) {
    const limit = Math.min(Number(url.searchParams.get("limit")) || 10, 50)
    const offset = Math.max(Number(url.searchParams.get("offset")) || 0, 0)
    const link = (place) => {
      const other = new URL(url)
      other.searchParams.set("offset", place)
      return other.toString()
    }

    return {
      count: list.length,
      next: offset + limit < list.length ? link(offset + limit) : null,
      previous: offset > 0 ? link(Math.max(offset - limit, 0)) : null,
      results: list.slice(offset, offset + limit),
    }
  }

  const pageSize = Number(url.searchParams.get("page_size")) || 10
  const page = Math.max(Number(url.searchParams.get("page")) || 1, 1)
  const link = (number) => {
    const next = new URL(url)
    next.searchParams.set("page", number)
    return next.toString()
  }

  return {
    count: list.length,
    next: page * pageSize < list.length ? link(page + 1) : null,
    previous: page > 1 ? link(page - 1) : null,
    results: list.slice((page - 1) * pageSize, page * pageSize),
  }
}

const rrfInvalid = (errors) =>
  json({ message: "Validation failed: " + Object.keys(errors).join(", "), errors }, 400)
const drfInvalid = (errors) => json(errors, 400)
const notFound = () => json({ message: "Not found.", detail: "Not found." }, 404)

// The most bytes that the API keeps of one file: the files stay in the memory.
const FILE_LIMIT = 1024 * 1024

const bytesOf = (text) => new TextEncoder().encode(text)

// The bytes of base64 text, or null for text that is not base64.
function fromBase64(text) {
  try {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
  } catch {
    return null
  }
}

const BINARY = "application/octet-stream"
// A type that can go in a header as it is.
const mediaType = (type) => (/^[\w.+-]+\/[\w.+-]+$/.test(type || "") ? type : BINARY)

/**
 * @param {{users?: number, bulk?: boolean, images?: boolean}} [options]  How many users to start
 *   with, and whether the description of the users says that the list deletes many of them in
 *   one request (the `bulk` option of Rails REST Framework). The list does it with and without
 *   these words. `images` adds a document whose files are images.
 * @returns {{handle: (request: Request) => Promise<Response|null>, users: object[],
 *   teams: object[], emails: object[], account: object, documents: object[],
 *   files: Map<string, {filename: string, type: string, bytes: Uint8Array}>}}
 */
export function createMockApi({ users: count = 57, bulk = false, images = false } = {}) {
  const { users, teams, emails } = seed(count)
  const account = { ...users[0], name: "Alice Smith", age: 34, status: "online" }
  delete account.manager_id
  delete account.team_ids
  const articles = ARTICLES.map((article, i) => ({ id: i + 1, ...article }))
  const nextId = {
    users: count + 1,
    teams: teams.length + 1,
    emails: emails.length + 1,
    articles: articles.length + 1,
  }

  // A user as Rails REST Framework sends it: with the associated records.
  function rrfUser(user) {
    const { manager_id, team_ids, ...rest } = user
    const manager = users.find((item) => item.id === manager_id)
    const own = emails.filter((email) => email.user_id === user.id)

    return {
      ...rest,
      manager: manager ? { id: manager.id, login: manager.login } : null,
      teams: teams.filter((team) => team_ids.includes(team.id)),
      "teams.count": team_ids.length,
      emails: own.map(({ id, email, is_primary }) => ({ id, email, is_primary })),
      "emails.count": own.length,
    }
  }

  // A user as Django REST Framework sends it: with the primary keys of the associated records.
  function drfUser(user) {
    const { manager_id, team_ids, ...rest } = user
    return { ...rest, manager: manager_id, teams: team_ids }
  }

  function validateUser(attributes, id = null) {
    const errors = {}
    if ("login" in attributes || id === null) {
      if (!attributes.login) {
        errors.login = ["can't be blank"]
      } else if (users.some((user) => user.login === attributes.login && user.id !== id)) {
        errors.login = ["has already been taken"]
      }
    }
    if (attributes.age !== undefined && attributes.age !== null && attributes.age < 0) {
      errors.age = ["must be greater than or equal to 0"]
    }
    if (attributes.manager_id && !users.some((user) => user.id === attributes.manager_id)) {
      errors.manager_id = ["must exist"]
    }

    return errors
  }

  // The files of the documents, by the key that the API knows each of them by. Rails REST
  // Framework gives a file of Active Storage in the same form, and takes it in the same forms.
  const files = new Map()
  let nextFile = 1
  function keepFile(filename, type, bytes) {
    const key = `file-${nextFile++}`
    files.set(key, { filename, type, bytes })

    return key
  }
  const text = (filename, content) => keepFile(filename, "text/plain", bytesOf(content))
  const documents = [
    {
      id: 1,
      title: "Manual",
      file: text("manual.txt", "The manual.\n"),
      pages: [text("one.txt", "Page one.\n"), text("two.txt", "Page two.\n")],
    },
    { id: 2, title: "Empty", file: null, pages: [] },
  ]
  if (images) {
    const image = (filename, fill) => {
      const shapes = `<rect width="120" height="80" fill="${fill}"/><circle cx="60" cy="40" r="22" fill="#fff"/>`
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80">${shapes}</svg>`

      return keepFile(filename, "image/svg+xml", bytesOf(svg))
    }
    documents.push({
      id: 3,
      title: "Logo",
      file: image("logo.svg", "#2563eb"),
      pages: [
        image("light.svg", "#93c5fd"),
        image("dark.svg", "#1e3a8a"),
        text("notes.txt", "Notes.\n"),
      ],
    })
  }
  let nextDocument = documents.length + 1

  function fileOut(key) {
    const { filename } = files.get(key)

    return { filename, signed_id: key, url: `/api/files/${key}/${encodeURIComponent(filename)}` }
  }
  const documentOut = ({ file, pages, ...rest }) => ({
    ...rest,
    file: file ? fileOut(file) : null,
    pages: pages.map(fileOut),
  })

  // The file that a write gives: the key of a file that the API has, or a new file from the
  // content in base64 with a name, from a `data:` URL, or from a part of a form. Undefined for
  // anything else. The API keeps a new file only when the write is valid.
  async function takeFile(value) {
    const made = (filename, type, bytes) =>
      bytes ? { filename: String(filename || "file"), type: mediaType(type), bytes } : undefined
    if (typeof value === "string") {
      const data = /^data:([^;,]*);base64,(.*)$/s.exec(value)
      if (data) {
        return made("file", data[1], fromBase64(data[2]))
      }

      return files.has(value) ? value : undefined
    }
    if (typeof value?.arrayBuffer === "function") {
      return made(value.name, value.type, new Uint8Array(await value.arrayBuffer()))
    }
    if (value && typeof value.io === "string") {
      return made(value.filename, value.content_type, fromBase64(value.io))
    }

    return undefined
  }
  const keep = (file) =>
    typeof file === "string" ? file : keepFile(file.filename, file.type, file.bytes)

  // The body of a write of a document: JSON, or the parts of a form. Null for a body that is
  // neither.
  async function documentBody(request) {
    try {
      const body = await readDocumentBody(request)
      return body && typeof body === "object" && !Array.isArray(body) ? body : null
    } catch {
      return null
    }
  }

  async function readDocumentBody(request) {
    if (!(request.headers.get("content-type") || "").startsWith("multipart/form-data")) {
      return request.json()
    }

    const form = await request.formData()
    const body = {}
    for (const key of new Set(form.keys())) {
      const values = form.getAll(key)
      body[key] = key === "pages" ? values.filter((value) => value !== "") : values[0]
    }
    // A form has no null: a blank part stands for it.
    if (body.file === "") body.file = null

    return body
  }

  async function saveDocument(document, body) {
    if (!body) {
      return { errors: { base: ["is not a record"] } }
    }

    const errors = {}
    const next = { ...document }
    if ("title" in body || !document.id) {
      next.title = String(body.title ?? "")
      if (!next.title) errors.title = ["can't be blank"]
    }
    if ("file" in body) {
      next.file = body.file === null ? null : await takeFile(body.file)
      if (next.file === undefined) errors.file = ["is not a file"]
    }
    if ("pages" in body) {
      const list = Array.isArray(body.pages) ? body.pages : [body.pages]
      next.pages = await Promise.all(list.map(takeFile))
      if (next.pages.includes(undefined)) errors.pages = ["is not a list of files"]
    }
    for (const name of ["file", "pages"]) {
      const large = [].concat(next[name] ?? []).some((file) => file.bytes?.length > FILE_LIMIT)
      if (large) errors[name] = ["is too large (the demo takes 1 MB)"]
    }
    if (Object.keys(errors).length) {
      return { errors }
    }

    next.file = next.file && keep(next.file)
    next.pages = next.pages.map(keep)

    return { document: next }
  }

  async function documentsApi(request, url, rest) {
    const { method } = request
    const [id] = rest
    if (!id && method === "GET") {
      const list = query(documents, url.searchParams, { searchFields: ["title"] })
      return json(rrfPage(list.map(documentOut), url.searchParams))
    }
    if (!id && method === "POST") {
      const saved = await saveDocument({ file: null, pages: [] }, await documentBody(request))
      if (saved.errors) {
        return rrfInvalid(saved.errors)
      }
      const document = { id: nextDocument++, ...saved.document }
      documents.push(document)
      return json(documentOut(document), 201)
    }

    const document = documents.find((item) => item.id === Number(id))
    if (!document) {
      return notFound()
    }
    if (method === "GET") {
      return json(documentOut(document))
    }
    if (method === "DELETE") {
      documents.splice(documents.indexOf(document), 1)
      return json(null, 204)
    }
    if (method === "PATCH" || method === "PUT") {
      const saved = await saveDocument(document, await documentBody(request))
      if (saved.errors) {
        return rrfInvalid(saved.errors)
      }
      Object.assign(document, saved.document)
      return json(documentOut(document))
    }

    return json({ message: "Method not allowed." }, 405)
  }

  // The content of a file, for the link that the panel shows.
  function serveFile(key) {
    const file = files.get(key)
    if (!file) {
      return notFound()
    }

    return new Response(file.bytes, {
      headers: {
        "Content-Type": file.type,
        // The browser keeps the file, and does not show it as a page of this site.
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      },
    })
  }

  // Rails nested attributes: the emails of a user, in a write of the user.
  function validateEmails(list) {
    const blank = (list || []).some(
      (item) => !item._destroy && ("email" in item ? !item.email : !item.id),
    )

    return blank ? { "emails.email": ["can't be blank"] } : {}
  }

  function saveEmails(user, list) {
    for (const { id, _destroy, ...attributes } of list || []) {
      const found = emails.find((email) => email.id === id && email.user_id === user.id)
      if (found && _destroy) {
        emails.splice(emails.indexOf(found), 1)
      } else if (found) {
        Object.assign(found, attributes)
      } else if (!id) {
        emails.push({ id: nextId.emails++, is_primary: false, ...attributes, user_id: user.id })
      }
    }
  }

  // Each framework has its own names for the keys of the associated records.
  function userAttributes(body, style) {
    const { manager, teams: teamList, manager_id, team_ids, emails_attributes, ...rest } = body
    const attributes = { ...rest }
    if (style === "drf") {
      if (manager !== undefined) attributes.manager_id = manager
      if (teamList !== undefined) attributes.team_ids = teamList
    } else {
      if (manager_id !== undefined) attributes.manager_id = manager_id
      if (team_ids !== undefined) attributes.team_ids = team_ids
    }

    return attributes
  }

  function createUser(attributes) {
    const user = {
      id: nextId.users++,
      login: "",
      name: "",
      is_admin: false,
      age: null,
      balance: null,
      status: "",
      last_reviewed_on: null,
      created_at: new Date().toISOString(),
      manager_id: null,
      team_ids: [],
      ...attributes,
    }
    users.push(user)

    return user
  }

  // The list and the records of users, in the format of one framework.
  async function usersApi(request, url, rest, style) {
    const { method } = request
    const serialize = style === "drf" ? drfUser : rrfUser
    const invalid = style === "drf" ? drfInvalid : rrfInvalid
    const [id, action] = rest

    const searchFields = ["login", "name"]
    // The values of the list that a request gives with its search, its filters and its scopes.
    if (id === "summary" && !action && method === "GET") {
      return json(userTotals(query(users, url.searchParams, { searchFields })))
    }
    if (id === "scope_counts" && !action && method === "GET") {
      return json(scopeCounts(users, url.searchParams, { searchFields }))
    }

    if (!id) {
      if (method === "GET") {
        const list = query(users, url.searchParams, { searchFields })
        const page = style === "drf" ? drfPage(list, url) : rrfPage(list, url.searchParams)
        // The page can have the values of its whole list, and the counts of the scopes, at
        // the top level.
        const totals = url.searchParams.has("totals")
          ? {
              totals: userTotals(list),
              scope_counts: scopeCounts(users, url.searchParams, { searchFields }),
            }
          : {}
        return json({ ...page, ...totals, results: page.results.map(serialize) })
      }
      if (method === "POST") {
        const body = await request.json()
        const attributes = userAttributes(body, style)
        const nested = style === "drf" ? null : body.emails_attributes
        const errors = { ...validateUser(attributes), ...validateEmails(nested) }
        if (Object.keys(errors).length) {
          return invalid(errors)
        }

        const user = createUser(attributes)
        saveEmails(user, nested)
        return json(serialize(user), 201)
      }
      // Rails REST Framework with `bulk`: the body is the list of the keys. All go, or none.
      if (method === "DELETE" && style === "rrf") {
        const keys = await request.json().catch(() => null)
        if (
          !Array.isArray(keys) ||
          !keys.every((key) => ["string", "number"].includes(typeof key))
        ) {
          return json({ message: "Expected an array of primary keys." }, 400)
        }
        const found = users.filter((item) => keys.map(Number).includes(item.id))
        const missing = keys.filter((key) => !found.some((item) => item.id === Number(key)))
        if (missing.length) {
          const message = `Bulk destroy requires all records to exist. Missing id: ${missing.join(", ")}.`
          return json({ message }, 400)
        }
        found.forEach((item) => users.splice(users.indexOf(item), 1))
        return json({ message: "Bulk destroy successful.", records: found.map(serialize) })
      }
      return json({ message: "Method not allowed." }, 405)
    }

    const user = users.find((item) => item.id === Number(id))
    if (!user) {
      return json({ message: `Couldn't find User with 'id'=${id}`, detail: "Not found." }, 404)
    }

    if (action === "promote" && method === "POST") {
      user.is_admin = true
      return json({ message: `${user.login} is now an admin.` })
    }
    if (action) {
      return notFound()
    }

    if (method === "GET") {
      return json(serialize(user))
    }
    if (method === "DELETE") {
      users.splice(users.indexOf(user), 1)
      return json(null, 204)
    }
    if (method === "PATCH" || method === "PUT") {
      const body = await request.json()
      const attributes = userAttributes(body, style)
      const nested = style === "drf" ? null : body.emails_attributes
      const errors = { ...validateUser(attributes, user.id), ...validateEmails(nested) }
      if (Object.keys(errors).length) {
        return invalid(errors)
      }
      Object.assign(user, attributes, { id: user.id })
      saveEmails(user, nested)
      return json(serialize(user))
    }

    return json({ message: "Method not allowed." }, 405)
  }

  // The list and the records of a simple table.
  async function tableApi(request, url, rest, rows, { name, required, searchFields, fixed = {} }) {
    const { method } = request
    const [id] = rest
    const scoped = rows.filter((row) =>
      Object.entries(fixed).every(([key, value]) => row[key] === value),
    )

    if (!id) {
      if (method === "GET") {
        return json(rrfPage(query(scoped, url.searchParams, { searchFields }), url.searchParams))
      }
      if (method === "POST") {
        const body = await request.json()
        if (!body[required]) {
          return rrfInvalid({ [required]: ["can't be blank"] })
        }
        const row = { id: nextId[name]++, ...body, ...fixed }
        rows.push(row)
        return json(row, 201)
      }
      return json({ message: "Method not allowed." }, 405)
    }

    const row = scoped.find((item) => item.id === Number(id))
    if (!row) {
      return notFound()
    }
    if (method === "GET") {
      return json(row)
    }
    if (method === "DELETE") {
      rows.splice(rows.indexOf(row), 1)
      return json(null, 204)
    }
    if (method === "PATCH" || method === "PUT") {
      Object.assign(row, await request.json(), { id: row.id }, fixed)
      return json(row)
    }

    return json({ message: "Method not allowed." }, 405)
  }

  // An API with conventions of its own: other names for the page, the search and the sort, a
  // `PUT` to update, and a `POST` to delete.
  async function genericApi(request, url, rest) {
    const { method } = request
    const params = url.searchParams
    const [id, action] = rest

    if (!id && method === "GET") {
      const list = query(users, params, { searchFields: ["login", "name"], searchParam: "q" })
      const field = params.get("sort")
      if (field) {
        const sign = params.get("dir") === "desc" ? -1 : 1
        list.sort((a, b) => compare(a[field], b[field]) * sign)
      }
      const perPage = Number(params.get("per_page")) || 10
      const page = Math.max(Number(params.get("page")) || 1, 1)
      return json({
        data: list.slice((page - 1) * perPage, page * perPage).map(drfUser),
        meta: { total: list.length, page, per_page: perPage },
      })
    }

    const user = users.find((item) => item.id === Number(id))
    if (!user) {
      return json({ error: "No such user." }, 404)
    }
    if (action === "remove" && method === "POST") {
      users.splice(users.indexOf(user), 1)
      return json({ ok: true })
    }
    if (!action && method === "PUT") {
      const body = await request.json()
      if (!body.login) {
        return json({ error: "Invalid.", fields: { login: ["is required"] } }, 422)
      }
      Object.assign(user, userAttributes(body, "drf"), { id: user.id })
      return json(drfUser(user))
    }

    return json({ error: "Not supported." }, 405)
  }

  async function handle(request) {
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, "")
    const { method } = request
    const at = (prefix) =>
      path === prefix || path.startsWith(`${prefix}/`)
        ? path.slice(prefix.length).split("/").filter(Boolean)
        : null

    let rest = at("/api/users")
    if (rest) {
      const [id, action, ...more] = rest
      if (!id && method === "OPTIONS") {
        return json(
          openapi("User", "Users", {
            bulk,
            description: "The people of the demo, with their teams and their emails.",
            extra: {
              "/ping": { get: { summary: "Ping", responses: {} } },
              "/{id}/promote": { post: { summary: "Promote", responses: {} } },
            },
          }),
        )
      }
      if (id === "ping" && method === "GET") {
        return json({ message: "pong" })
      }
      // The emails of one user, as a nested resource.
      if (action === "emails") {
        const fixed = { user_id: Number(id) }
        if (!more.length && method === "OPTIONS") {
          return json(openapi("Email", "Emails"))
        }
        return tableApi(request, url, more, emails, {
          name: "emails",
          required: "email",
          searchFields: ["email"],
          fixed,
        })
      }
      return usersApi(request, url, rest, "rrf")
    }

    rest = at("/api/teams")
    if (rest) {
      if (!rest.length && method === "OPTIONS") {
        return json(openapi("Team", "Teams"))
      }
      return tableApi(request, url, rest, teams, {
        name: "teams",
        required: "name",
        searchFields: ["name"],
      })
    }

    rest = at("/api/emails")
    if (rest) {
      if (!rest.length && method === "OPTIONS") {
        return json(openapi("Email", "Emails"))
      }
      return tableApi(request, url, rest, emails, {
        name: "emails",
        required: "email",
        searchFields: ["email"],
      })
    }

    rest = at("/api/articles")
    if (rest) {
      if (!rest.length && method === "OPTIONS") {
        const description = "Records with rich text: a body in Markdown, and notes in HTML."
        return json(openapi("Article", "Articles", { description }))
      }
      return tableApi(request, url, rest, articles, {
        name: "articles",
        required: "title",
        searchFields: ["title", "body", "notes"],
      })
    }

    rest = at("/api/documents")
    if (rest) {
      if (!rest.length && method === "OPTIONS") {
        const description = "Records with files: one file, and a list of files."
        return json(openapi("Document", "Documents", { description }))
      }
      return documentsApi(request, url, rest)
    }

    rest = at("/api/files")
    if (rest && method === "GET") {
      return serveFile(rest[0])
    }

    if (path === "/api/account") {
      if (method === "OPTIONS") {
        const doc = openapi("User", "Account", { singular: true })
        const { manager, teams: _teams, emails: _emails, ...properties } = SCHEMAS.User.properties
        doc.components.schemas.User = { ...SCHEMAS.User, properties: { ...properties, manager } }
        return json(doc)
      }
      if (method === "GET") {
        return json({ ...account, manager: null })
      }
      if (method === "PATCH" || method === "PUT") {
        Object.assign(account, await request.json(), { id: 1 })
        return json({ ...account, manager: null })
      }
    }

    rest = at("/api/drf/users")
    if (rest) {
      // The real `OPTIONS` answer is not OpenAPI.
      if (!rest.length && method === "OPTIONS") {
        return json(DRF_METADATA)
      }
      return usersApi(request, url, rest, "drf")
    }

    if (path === "/api/drf/teams" && method === "GET") {
      return json(drfPage(query(teams, url.searchParams, { searchFields: ["name"] }), url))
    }

    if (path === "/api/plain/users" && method === "GET") {
      const limit = Number(url.searchParams.get("limit")) || users.length
      // This API has no search and no filters, but it knows the scopes.
      const scope = new URLSearchParams({ scope: url.searchParams.get("scope") || "" })
      return json(query(users, scope).slice(0, limit).map(drfUser))
    }

    rest = at("/api/generic/users")
    if (rest) {
      return genericApi(request, url, rest)
    }

    return path.startsWith("/api/") ? notFound() : null
  }

  return { handle, users, teams, emails, account, documents, files, articles }
}

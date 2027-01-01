// A small in-memory API for the demo page and for the tests. It answers in the formats of Rails
// REST Framework (`/api/users`, `/api/account`), of Django REST Framework (`/api/drf/users/`), and
// of an API with no conventions at all (`/api/plain/users`).
//
// It works on Fetch API `Request` and `Response` objects, so that tests can use it as `fetch`.

// Keep the platform's own classes: the DOM emulator in the tests replaces the globals.
const { Response, URL } = globalThis

const FIRST_NAMES = ["Alice", "Bob", "Carol", "Dave", "Erin", "Frank", "Grace", "Heidi", "Ivan"]
const LAST_NAMES = ["Smith", "Jones", "Nguyen", "Garcia", "Kim", "Okafor", "Rossi"]
const STATUSES = ["", "online", "offline", "busy"]

function seedUsers(count) {
  return Array.from({ length: count }, (_, i) => {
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
      manager: i ? { id: 1, login: "alice1" } : null,
    }
  })
}

// The part of the document that Rails REST Framework returns from `OPTIONS`.
function openapi(url, { singular = false } = {}) {
  const record = { $ref: "#/components/schemas/User" }
  const json = { content: { "application/json": { schema: record } } }
  const ok = { responses: { 200: { description: "Success", ...json } } }
  const write = { ...ok, requestBody: json }

  const paths = singular
    ? { "/": { get: ok, patch: write, put: write } }
    : {
        "/": { get: ok, post: write },
        "/{id}": { get: ok, patch: write, put: write, delete: ok },
        "/{id}/promote": { post: { ...ok, summary: "Promote" } },
      }

  return {
    openapi: "3.1.1",
    info: { title: singular ? "Account" : "Users" },
    servers: [{ url }],
    paths,
    components: {
      schemas: {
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
            manager: {
              title: "Manager",
              type: "object",
              "x-rrf-association_fields": ["id", "login"],
            },
          },
        },
      },
    },
    "x-rrf-primary_key": "id",
  }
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

// Apply `search` and `ordering`, as both frameworks do.
function query(users, params) {
  let list = [...users]

  const search = (params.get("search") || "").toLowerCase()
  if (search) {
    list = list.filter((user) => `${user.login} ${user.name}`.toLowerCase().includes(search))
  }

  for (const [key, value] of params) {
    if (key === "is_admin") {
      list = list.filter((user) => String(user.is_admin) === value)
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

function validate(users, attributes, id = null) {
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

  return errors
}

/**
 * @param {{users?: number}} [options]  How many users to start with.
 * @returns {{handle: (request: Request) => Promise<Response|null>, users: object[], account: object}}
 */
export function createMockApi({ users: count = 57 } = {}) {
  const users = seedUsers(count)
  const account = { ...users[0], name: "Alice Smith", age: 34, status: "online" }
  let nextId = count + 1

  function create(body) {
    const user = {
      id: nextId++,
      login: "",
      name: "",
      is_admin: false,
      age: null,
      balance: null,
      status: "",
      last_reviewed_on: null,
      created_at: new Date().toISOString(),
      manager: null,
      ...body,
    }
    users.push(user)

    return user
  }

  // CRUD on one user. The two frameworks differ only in how they report a validation error.
  async function member(request, id, invalid) {
    const user = users.find((item) => item.id === id)
    if (!user) {
      return json({ message: `Couldn't find User with 'id'=${id}`, detail: "Not found." }, 404)
    }

    if (request.method === "GET") {
      return json(user)
    }
    if (request.method === "DELETE") {
      users.splice(users.indexOf(user), 1)
      return json(null, 204)
    }
    if (request.method === "PATCH" || request.method === "PUT") {
      const body = await request.json()
      const errors = validate(users, body, id)
      if (Object.keys(errors).length) {
        return invalid(errors)
      }
      Object.assign(user, body, { id })
      return json(user)
    }

    return json({ message: "Method not allowed." }, 405)
  }

  async function handle(request) {
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, "")
    const params = url.searchParams
    const { method } = request

    const rrfInvalid = (errors) =>
      json({ message: "Validation failed: " + Object.keys(errors).join(", "), errors }, 400)

    if (path === "/api/users") {
      if (method === "OPTIONS") {
        return json(openapi(url.origin + path))
      }
      if (method === "POST") {
        const body = await request.json()
        const errors = validate(users, body)
        return Object.keys(errors).length ? rrfInvalid(errors) : json(create(body), 201)
      }
      if (method === "GET") {
        const list = query(users, params)
        const pageSize = Math.min(Number(params.get("page_size")) || 10, 100)
        const page = Math.max(Number(params.get("page")) || 1, 1)
        return json({
          count: list.length,
          page,
          page_size: pageSize,
          total_pages: Math.ceil(list.length / pageSize),
          results: list.slice((page - 1) * pageSize, page * pageSize),
        })
      }
    }

    const promote = path.match(/^\/api\/users\/(\d+)\/promote$/)
    if (promote && method === "POST") {
      const user = users.find((item) => item.id === Number(promote[1]))
      if (!user) {
        return json({ message: "Not found." }, 404)
      }
      user.is_admin = true
      return json({ message: `${user.login} is now an admin.` })
    }

    const rrfMember = path.match(/^\/api\/users\/(\d+)$/)
    if (rrfMember) {
      return member(request, Number(rrfMember[1]), rrfInvalid)
    }

    if (path === "/api/account") {
      if (method === "OPTIONS") {
        return json(openapi(url.origin + path, { singular: true }))
      }
      if (method === "GET") {
        return json(account)
      }
      if (method === "PATCH" || method === "PUT") {
        Object.assign(account, await request.json(), { id: 1 })
        return json(account)
      }
    }

    // Django REST Framework: `count`, `next`, `previous`, `results`, and errors at the top level.
    if (path === "/api/drf/users") {
      if (method === "GET") {
        const list = query(users, params)
        const pageSize = Number(params.get("page_size")) || 10
        const page = Math.max(Number(params.get("page")) || 1, 1)
        const link = (number) => {
          const next = new URL(url)
          next.searchParams.set("page", number)
          return next.toString()
        }
        return json({
          count: list.length,
          next: page * pageSize < list.length ? link(page + 1) : null,
          previous: page > 1 ? link(page - 1) : null,
          results: list.slice((page - 1) * pageSize, page * pageSize),
        })
      }
      if (method === "POST") {
        const body = await request.json()
        const errors = validate(users, body)
        return Object.keys(errors).length ? json(errors, 400) : json(create(body), 201)
      }
      // The real `OPTIONS` answer is not OpenAPI, so the panel must work without it.
      if (method === "OPTIONS") {
        return json({ name: "User List", renders: ["application/json"] })
      }
    }

    const drfMember = path.match(/^\/api\/drf\/users\/(\d+)$/)
    if (drfMember) {
      return member(request, Number(drfMember[1]), (errors) => json(errors, 400))
    }

    if (path === "/api/plain/users" && method === "GET") {
      return json(users.slice(0, 8))
    }

    return path.startsWith("/api/") ? json({ message: "Not found." }, 404) : null
  }

  return { handle, users, account }
}

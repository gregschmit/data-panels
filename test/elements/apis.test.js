import assert from "node:assert/strict"
import { test } from "node:test"

import {
  addFilter,
  button,
  cells,
  change,
  click,
  count,
  createMockApi,
  defaults,
  fetch,
  fill,
  footer,
  header,
  mock,
  mount,
  rows,
  sent,
  settle,
  submit,
  text,
} from "../support/panel.js"

const methods = () => mock.calls.map((call) => call.method)

test("reads what Django REST Framework says about itself", async () => {
  const panel = await mount("/api/drf/users/")

  assert.deepEqual(methods(), ["OPTIONS", "GET"])
  assert.equal(sent(), "GET /api/drf/users/")
  assert.equal(text(panel.querySelector(".dp-title")), "Users")
  assert.equal(panel.resource.recordTitle, "User")
  assert.deepEqual([...panel.querySelectorAll("th")].map(text).slice(0, 4), [
    "ID",
    "Login",
    "Name",
    "Is admin",
  ])
  assert.equal(rows(panel).length, 10)
  assert.equal(count(panel), "10 of 57 total")
  assert.equal(cells(rows(panel)[1])[6], "Online", "a choice shows its name")
  assert.ok(!panel.querySelector("thead button.dp-sort"), "it does not say that it can sort")

  await click(panel, footer(panel), "6")
  assert.equal(sent(), "GET /api/drf/users/?page=6")
  assert.equal(rows(panel).length, 7)
  assert.equal(text(panel.querySelector("[aria-current=page]")), "6", "the last page has links")

  await click(panel, header(panel), "New")
  await submit(panel, panel.querySelector(".dp-new form"))
  assert.equal(text(panel.querySelector(".dp-invalid .dp-invalid-text")), "can't be blank")

  await click(panel, rows(panel)[0], "Edit")
  const form = panel.querySelector(".dp-view-row .dp-edit form")
  fill(form, "age", "99")
  await submit(panel, form)
  assert.equal(sent(-2), "PATCH /api/drf/users/51/")
  assert.deepEqual(mock.calls.at(-2).body, { age: 99 })
})

test("works with Django REST Framework from the configuration only", async () => {
  const panel = await mount("/api/drf/users/", {
    schema: false,
    fields: ["id", "login", "age", "status"],
    fieldConfig: {
      login: { label: "Login", required: true },
      status: {
        options: [
          { value: "online", label: "On" },
          { value: "offline", label: "Off" },
        ],
      },
    },
    sortable: true,
    searchable: true,
    filterFields: ["status"],
  })

  assert.deepEqual(methods(), ["GET"], "no question to the API")
  assert.deepEqual([...panel.querySelectorAll("th")].map(text), [
    "ID",
    "Login",
    "Age",
    "Status",
    "Actions Columns Refresh",
  ])
  assert.equal(panel.resource.fields.age.type, "integer", "the first record gives the types")
  assert.equal(cells(rows(panel)[1])[3], "On")

  await click(panel, panel.querySelector("thead"), "Age")
  assert.equal(sent(), "GET /api/drf/users/?ordering=age")
  await change(panel, panel.querySelector(".dp-search"), "dave")
  assert.equal(sent(), "GET /api/drf/users/?ordering=age&search=dave")

  await addFilter(panel, "Status")
  await change(panel, panel.querySelector(".dp-filters select"), "1")
  assert.equal(sent(), "GET /api/drf/users/?ordering=age&search=dave&status=offline")
})

test("goes on without a schema when the API does not describe itself", async () => {
  const panel = await mount("/api/plain/users?limit=8")

  assert.deepEqual(methods(), ["OPTIONS", "GET"])
  assert.equal(rows(panel).length, 8)
  assert.equal(text(panel.querySelector(".dp-title")), "Users", "from the URL")
  assert.equal(panel.resource.fields.created_at.type, "datetime")
})

test("shows a plain array with the configured fields", async () => {
  const panel = await mount("/api/plain/users?limit=8", { fields: ["id", "login"], schema: false })

  assert.deepEqual(methods(), ["GET"])
  assert.equal(rows(panel).length, 8)
  assert.deepEqual(cells(rows(panel)[0]).slice(0, 2), ["1", "alice1"])
  assert.equal(count(panel), "8 total")
})

test("takes the types from the first record when there is no schema", async () => {
  const panel = await mount("/api/plain/users?limit=8", {
    fields: ["login", "is_admin", "balance"],
    fieldConfig: { balance: { type: "decimal" } },
    schema: false,
  })

  assert.equal(panel.resource.fields.is_admin.type, "boolean")
  assert.ok(rows(panel)[0].querySelector("input[type=checkbox]").checked)
  assert.equal(panel.resource.fields.balance.type, "decimal", "the configuration wins")
})

test("takes a schema from the configuration, or from a URL", async () => {
  const doc = {
    openapi: "3.1.0",
    info: { title: "People" },
    paths: {
      "/api/plain/users": {
        get: {
          parameters: [{ name: "limit", in: "query" }],
          responses: {
            200: {
              content: {
                "application/json": {
                  schema: { type: "array", items: { $ref: "#/components/schemas/Person" } },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        Person: {
          type: "object",
          properties: {
            id: { type: "integer", title: "Number" },
            login: { type: "string", title: "Sign-in" },
          },
        },
      },
    },
  }
  const panel = await mount("/api/plain/users?limit=2", { schema: doc })

  assert.deepEqual(methods(), ["GET"])
  assert.equal(text(panel.querySelector(".dp-title")), "People")
  assert.deepEqual([...panel.querySelectorAll("th")].map(text), [
    "Number",
    "Sign-in",
    "Actions Columns Refresh",
  ])
  // The document has no path for a write.
  assert.equal(button(panel, "New"), undefined)
  assert.equal(button(panel, "Edit"), undefined)
  assert.equal(button(panel, "Delete"), undefined)

  // A URL in place of the document: the panel asks for it first.
  mock.api.handle = ((handle) => (request) =>
    new URL(request.url).pathname === "/openapi.json"
      ? new Response(JSON.stringify(doc), { headers: { "Content-Type": "application/json" } })
      : handle(request))(mock.api.handle)
  const other = await mount("/api/plain/users?limit=2", { schema: "/openapi.json" })
  assert.deepEqual(
    mock.calls.map((call) => `${call.method} ${call.path}`),
    ["GET /openapi.json", "GET /api/plain/users?limit=2"],
  )
  assert.equal(text(other.querySelector(".dp-title")), "People")
})

// An API that has conventions of its own for everything.
test("gives an address the keyboard for it, and leaves the check of it to the API", async () => {
  const json = (schema) => ({ content: { "application/json": { schema } } })
  const person = { $ref: "#/components/schemas/Person" }
  const doc = {
    openapi: "3.1.0",
    info: { title: "People" },
    paths: {
      "/api/plain/users": {
        get: { responses: { 200: json({ type: "array", items: person }) } },
      },
      "/api/plain/users/{id}": {
        get: { responses: { 200: json(person) } },
        patch: {
          requestBody: json({ $ref: "#/components/schemas/PersonWrite" }),
          responses: { 200: json(person) },
        },
      },
    },
    components: {
      schemas: {
        Person: {
          type: "object",
          properties: {
            id: { type: "integer" },
            login: { type: "string", format: "email" },
            name: { type: "string" },
            status: { type: "string", format: "uri" },
          },
        },
        PersonWrite: {
          type: "object",
          properties: {
            login: { type: "string", format: "email" },
            name: { type: "string", format: "password" },
            status: { type: "string", format: "uri" },
          },
        },
      },
    },
  }
  const panel = await mount("/api/plain/users?limit=2", {
    schema: doc,
    // The page says that this address is a switch.
    fieldConfig: { status: { type: "boolean" } },
  })

  await click(panel, rows(panel)[0], "Edit")
  const form = panel.querySelector("form")
  const login = form.querySelector("[name=login]")
  assert.equal(login.type, "text")
  assert.equal(login.getAttribute("inputmode"), "email")
  assert.equal(login.getAttribute("autocapitalize"), "off")
  assert.equal(login.getAttribute("spellcheck"), "false")
  assert.equal(form.querySelector("[name=name]").type, "password", "the write says so")
  const status = form.querySelector("[name=status]")
  assert.equal(status.type, "checkbox")
  assert.equal(status.hasAttribute("inputmode"), false)

  // The login of this record is not an email address. The browser must not stop the save of
  // another field for that.
  assert.ok(!login.value.includes("@"))
  form.querySelector("[name=name]").value = "New name"
  form.requestSubmit()
  await settle(panel)
  assert.equal(sent(), "PATCH /api/plain/users/1")
  assert.deepEqual(mock.calls.at(-1).body, { name: "New name" })
})

const GENERIC = {
  schema: false,
  title: "Generic",
  fields: ["id", "login", "name", "age"],
  canCreate: false,
  sortable: true,
  sortParam: ([key]) => (key ? { sort: key.field, dir: key.desc ? "desc" : "asc" } : {}),
  searchable: true,
  searchParam: "q",
  errorsKey: "fields",
  endpoints: {
    // The name of a method can be in any case.
    update: { method: "put" },
    delete: { method: "POST", path: "remove" },
  },
  pagination: {
    pageSize: 5,
    params: { pageSize: "per_page" },
    keys: { results: "data", count: "meta.total", page: "meta.page", pageSize: "meta.per_page" },
  },
}

test("works with an API that has other names for everything", async () => {
  const panel = await mount("/api/generic/users", GENERIC)

  assert.deepEqual(methods(), ["GET"])
  assert.equal(sent(), "GET /api/generic/users?per_page=5")
  assert.equal(count(panel), "5 of 57 total")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "1")

  await click(panel, panel.querySelector("thead"), "Age")
  await click(panel, panel.querySelector("thead"), "Age")
  assert.equal(sent(), "GET /api/generic/users?sort=age&dir=desc&per_page=5")
  assert.equal(cells(rows(panel)[0])[3], "69")

  await click(panel, footer(panel), "2")
  assert.equal(sent(), "GET /api/generic/users?sort=age&dir=desc&page=2&per_page=5")

  await change(panel, panel.querySelector(".dp-search"), "carol")
  assert.equal(sent(), "GET /api/generic/users?sort=age&dir=desc&q=carol&page=1&per_page=5")
  assert.equal(count(panel), "5 of 7 total")
})

test("replaces a record with PUT, and deletes with the configured request", async () => {
  const panel = await mount("/api/generic/users", GENERIC)

  await click(panel, rows(panel)[1], "Edit")
  let form = panel.querySelector(".dp-edit form")
  fill(form, "login", "")
  await submit(panel, form)
  assert.equal(sent(), "PUT /api/generic/users/2")
  form = panel.querySelector(".dp-edit form")
  assert.equal(text(form.querySelector(".dp-invalid-text")), "is required")
  assert.match(text(form.querySelector(".dp-alert-error")), /422.*Invalid\./)

  fill(form, "login", "robert")
  await submit(panel, form)
  assert.equal(sent(-2), "PUT /api/generic/users/2")
  // The whole record, with the values that the user did not touch.
  assert.deepEqual(mock.calls.at(-2).body, { login: "robert", name: "Bob Jones", age: 27 })
  assert.equal(cells(rows(panel)[1])[1], "robert")

  await click(panel, rows(panel)[0], "Delete")
  assert.equal(sent(-2), "POST /api/generic/users/1/remove")
  assert.equal(mock.calls.at(-2).body, null)
  assert.equal(count(panel), "5 of 56 total")
})

test("shows only the form of a new record when asked", async () => {
  const events = []
  const panel = await mount("/api/teams", { mode: "create", recordTitle: "Team" }, (panel) => {
    for (const name of ["dp-change", "dp-cancel", "dp-load"]) {
      panel.addEventListener(name, (event) => events.push([name, event.detail]))
    }
  })

  assert.deepEqual(methods(), ["OPTIONS"], "the form needs no records")
  assert.equal(text(panel.querySelector(".dp-title")), "New Team")
  assert.equal(panel.querySelector("table"), null)

  let form = panel.querySelector(".dp-new form")
  fill(form, "name", "Legal")
  await submit(panel, form)
  assert.equal(sent(), "POST /api/teams")
  assert.equal(mock.api.teams.at(-1).name, "Legal")
  assert.deepEqual(
    events.map(([name]) => name),
    ["dp-change"],
  )
  assert.equal(events[0][1].record.name, "Legal")

  // The form starts again, empty.
  form = panel.querySelector(".dp-new form")
  assert.equal(form.querySelector("[name=name]").value, "")

  await click(panel, form, "Cancel")
  assert.ok(panel.querySelector(".dp-new form"), "the page decides what Cancel means")
  assert.equal(events.at(-1)[0], "dp-cancel")
})

test("reads the configuration from an attribute", async (t) => {
  // An attribute cannot hold a function, so the page gives every panel its `fetch`.
  defaults.fetch = fetch
  t.after(() => delete defaults.fetch)
  mock.api = createMockApi()
  mock.calls = []

  document.body.innerHTML = `<data-panel src="/api/teams"
    config='{"title": "Crews", "canCreate": false, "pagination": {"pageSize": 2}}'></data-panel>`
  const panel = document.body.querySelector("data-panel")
  await settle(panel)

  assert.equal(sent(), "GET /api/teams?page_size=2")
  assert.equal(text(panel.querySelector(".dp-title")), "Crews")
  assert.equal(rows(panel).length, 2)
  assert.equal(button(panel, "New"), undefined)
})

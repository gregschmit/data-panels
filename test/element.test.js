import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

import { GlobalRegistrator } from "@happy-dom/global-registrator"

// Load the mock API before the DOM emulator replaces `Request` and `Response`.
import { createMockApi } from "../dev/mock-api.js"

const NativeRequest = globalThis.Request

GlobalRegistrator.register({ url: "http://localhost:8080/" })
// The emulator has no dialogs.
globalThis.confirm = () => true
const { html } = await import("../src/index.js")

let api
let calls
let pending = 0

// Send the panel's requests to the mock API, and keep a record of them.
async function fetch(url, init) {
  const request = new NativeRequest(new URL(url, "http://localhost:8080/").href, init)
  const { pathname, search } = new URL(request.url)
  const call = { method: request.method, path: pathname + search, headers: init.headers }
  call.body = init.body ? JSON.parse(init.body) : null
  calls.push(call)

  pending++
  try {
    return await api.handle(request)
  } finally {
    pending--
  }
}

// Wait until the panel has no request in progress and has rendered the result.
async function settle(panel) {
  for (let i = 0; i < 5 || pending; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0))
    await panel.updateComplete
  }

  // A browser selects the option that has the `selected` attribute. The emulator does not.
  for (const select of panel.querySelectorAll("select:not([data-synced])")) {
    select.dataset.synced = ""
    const option = select.querySelector("option[selected]")
    if (option) {
      option.selected = true
    }
  }
}

async function mount(src, config = {}) {
  api ??= createMockApi()
  calls = []

  const panel = document.createElement("data-panel")
  panel.src = src
  panel.config = { fetch, ...config }
  document.body.append(panel)
  await settle(panel)

  return panel
}

const text = (node) => node.textContent.replace(/\s+/g, " ").trim()
const rows = (panel) => [...panel.querySelectorAll("tr.dp-record")]
const cells = (row) => [...row.querySelectorAll("td")].map(text)
const link = (root, label) =>
  [...root.querySelectorAll("button")].find((item) => text(item) === label)

async function click(panel, root, label) {
  const button = link(root, label)
  assert.ok(button, `no "${label}" button`)
  button.click()
  await settle(panel)
}

function fill(form, name, value) {
  const control = form.querySelector(`[name="${name}"]`)
  assert.ok(control, `no "${name}" input`)
  if (control.type === "checkbox") {
    control.checked = value
  } else {
    control.value = value
  }
}

async function submit(panel, form) {
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  await settle(panel)
}

afterEach(() => {
  document.body.replaceChildren()
  document.head.replaceChildren()
  api = null
})

test("builds a panel from the API's own description", async () => {
  const panel = await mount("/api/users")

  assert.deepEqual(
    calls.map((call) => `${call.method} ${call.path}`),
    ["OPTIONS /api/users", "GET /api/users"],
  )
  assert.equal(text(panel.querySelector(".dp-title")), "Users")
  assert.deepEqual([...panel.querySelectorAll("th")].map(text).slice(0, 4), [
    "ID",
    "Login",
    "Name",
    "Is Admin",
  ])
  assert.equal(rows(panel).length, 10)
  assert.equal(text(panel.querySelector(".dp-footer span")), "10 of 57 Total")

  const first = cells(rows(panel)[0])
  assert.equal(first[1], "alice1")
  assert.equal(first[6], "Unknown", "an option shows its label")
  assert.equal(
    first[7],
    new Date(Date.UTC(2026, 0, 15)).toLocaleDateString(undefined, { timeZone: "UTC" }),
  )
  assert.equal(cells(rows(panel)[1])[9], "alice1", "an association shows its display field")
})

test("sorts and pages on the server", async () => {
  const panel = await mount("/api/users", { sortable: true, pagination: { pageSize: [5, 20] } })
  assert.equal(rows(panel).length, 5)

  await click(panel, panel.querySelector("thead"), "Age")
  assert.equal(calls.at(-1).path, "/api/users?ordering=age&page_size=5")
  assert.equal(panel.querySelector("th[aria-sort=ascending]").textContent.trim(), "Age")

  await click(panel, panel.querySelector("thead"), "Age")
  assert.equal(calls.at(-1).path, "/api/users?ordering=-age&page_size=5")
  assert.equal(cells(rows(panel)[0])[4], "69")

  await click(panel, panel.querySelector(".dp-footer"), "2")
  assert.equal(calls.at(-1).path, "/api/users?ordering=-age&page=2&page_size=5")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "2")

  const select = panel.querySelector(".dp-page-size select")
  select.value = "20"
  select.dispatchEvent(new Event("change", { bubbles: true }))
  await settle(panel)
  assert.equal(calls.at(-1).path, "/api/users?ordering=-age&page=1&page_size=20")
  assert.equal(rows(panel).length, 20)
})

test("shows one record below its row", async () => {
  const panel = await mount("/api/users")

  await click(panel, rows(panel)[1], "Show")
  const view = panel.querySelector("tr.dp-show")
  assert.equal(text(view.querySelector(".dp-view-title")), "Show Record")
  assert.equal(text(view.querySelector("dd:nth-of-type(2)")), "bob2")

  await click(panel, view, "Close")
  assert.equal(panel.querySelector("tr.dp-show"), null)
})

test("creates a record, and shows the server's validation errors", async () => {
  const panel = await mount("/api/users")

  await click(panel, panel.querySelector(".dp-header"), "New")
  let form = panel.querySelector(".dp-new form")
  assert.equal(form.querySelector("[name=id]"), null, "a read-only field has no input")

  fill(form, "age", "44")
  await submit(panel, form)
  assert.deepEqual(calls.at(-1).body, { age: 44 })
  form = panel.querySelector(".dp-new form")
  assert.equal(
    text(form.querySelector(".dp-field-string.dp-invalid .dp-invalid-text")),
    "can't be blank",
  )
  assert.match(text(form.querySelector(".dp-alert-error")), /400.*Validation failed/)
  assert.equal(form.querySelector("[name=age]").value, "44", "the input keeps what the user typed")

  fill(form, "login", "zed")
  fill(form, "is_admin", true)
  fill(form, "status", "2")
  await submit(panel, form)
  assert.deepEqual(calls.at(-2).body, { login: "zed", is_admin: true, age: 44, status: "offline" })
  assert.equal(calls.at(-2).method, "POST")
  assert.equal(panel.querySelector(".dp-new"), null, "the form closes")
  assert.equal(api.users.at(-1).login, "zed")
  assert.equal(text(panel.querySelector(".dp-footer span")), "10 of 58 Total")
})

test("updates a record with only the changed fields", async () => {
  const panel = await mount("/api/users")

  await click(panel, rows(panel)[2], "Edit")
  const form = panel.querySelector("tr.dp-edit form")
  assert.equal(form.querySelector("[name=login]").value, "carol3")
  assert.equal(form.querySelector("[name=status] option[selected]").textContent, "Offline")

  fill(form, "name", "Carol N.")
  await submit(panel, form)

  const patch = calls.at(-2)
  assert.equal(`${patch.method} ${patch.path}`, "PATCH /api/users/3")
  assert.deepEqual(patch.body, { name: "Carol N." })
  assert.equal(panel.querySelector("tr.dp-edit"), null)
  assert.equal(cells(rows(panel)[2])[2], "Carol N.")
})

test("deletes a record after a confirmation", async (t) => {
  const panel = await mount("/api/users")
  const confirm = t.mock.method(globalThis, "confirm", () => false)

  await click(panel, rows(panel)[0], "Delete")
  assert.equal(api.users.length, 57, "a refusal deletes nothing")

  confirm.mock.mockImplementation(() => true)
  await click(panel, rows(panel)[0], "Delete")
  assert.equal(calls.at(-2).method, "DELETE")
  assert.equal(calls.at(-2).path, "/api/users/1")
  assert.equal(cells(rows(panel)[0])[1], "bob2")
  assert.equal(text(panel.querySelector(".dp-footer span")), "10 of 56 Total")
})

test("hides the actions that the configuration or the record refuses", async () => {
  api = createMockApi()
  api.users[0]["can_update?"] = false
  const panel = await mount("/api/users", { canDelete: false, canCreate: false })

  assert.equal(link(panel, "New"), undefined)
  assert.equal(link(panel, "Delete"), undefined)
  assert.equal(link(rows(panel)[0], "Edit"), undefined)
  assert.ok(link(rows(panel)[1], "Edit"))
})

test("runs a custom action and shows the server's message", async () => {
  const panel = await mount("/api/users", {
    memberActions: [{ name: "promote", label: "Promote" }],
    collectionActions: [
      { name: "count", label: "Count", run: ({ panel }) => `${panel.records.length} shown` },
    ],
  })

  await click(panel, rows(panel)[1], "Promote")
  assert.equal(calls.at(-2).path, "/api/users/2/promote")
  assert.equal(calls.at(-2).method, "POST")
  assert.equal(text(panel.querySelector(".dp-alert-success span")), "bob2 is now an admin.")

  await click(panel, panel.querySelector(".dp-header"), "Count")
  assert.equal(text(panel.querySelector(".dp-alert-success span")), "10 shown")
})

test("renders custom content, and never reads data as HTML", async () => {
  api = createMockApi()
  api.users[0].name = '<img src=x onerror="alert(1)">'
  const panel = await mount("/api/users", {
    listFields: ["login", "name", "initial", "is_admin"],
    fieldConfig: {
      initial: {
        label: "Initial",
        type: "virtual",
        render: (record) => html`<b>${record.login[0]}</b>`,
      },
      name: { render: (record) => record.name },
    },
    renderers: { boolean: (value) => (value ? "yes" : "no") },
    help: "Help with <b>users</b>.",
  })

  const first = rows(panel)[0]
  assert.equal(cells(first)[1], '<img src=x onerror="alert(1)">')
  assert.equal(panel.querySelector("img"), null)
  assert.equal(first.querySelector("td b").textContent, "a")
  assert.equal(cells(first)[3], "yes")

  await click(panel, panel.querySelector(".dp-header"), "Help")
  assert.equal(text(panel.querySelector(".dp-help div")), "Help with <b>users</b>.")
})

test("shows and edits a singular resource", async () => {
  const panel = await mount("/api/account")

  assert.equal(text(panel.querySelector(".dp-title")), "Account")
  assert.equal(panel.querySelector("table"), null)
  assert.equal(text(panel.querySelector(".dp-show dd:nth-of-type(2)")), "alice1")
  assert.equal(link(panel, "Delete"), undefined, "the API has no delete")

  await click(panel, panel.querySelector(".dp-header"), "Edit")
  const form = panel.querySelector(".dp-edit form")
  fill(form, "name", "Alice S.")
  await submit(panel, form)

  assert.equal(`${calls.at(-2).method} ${calls.at(-2).path}`, "PATCH /api/account")
  assert.deepEqual(calls.at(-2).body, { name: "Alice S." })
  assert.equal(text(panel.querySelector(".dp-show dd:nth-of-type(3)")), "Alice S.")
})

test("works with the Django REST Framework formats", async () => {
  const panel = await mount("/api/drf/users/")

  assert.equal(calls.at(-1).path, "/api/drf/users/")
  assert.equal(rows(panel).length, 10)
  assert.deepEqual([...panel.querySelectorAll("th")].map(text).slice(0, 2), ["id", "login"])
  assert.equal(text(panel.querySelector(".dp-footer span")), "10 of 57 Total")

  await click(panel, panel.querySelector(".dp-footer"), "6")
  assert.equal(calls.at(-1).path, "/api/drf/users/?page=6")
  assert.equal(rows(panel).length, 7)

  await click(panel, panel.querySelector(".dp-header"), "New")
  await submit(panel, panel.querySelector(".dp-new form"))
  assert.equal(text(panel.querySelector(".dp-invalid .dp-invalid-text")), "can't be blank")

  await click(panel, rows(panel)[0], "Edit")
  const form = panel.querySelector("tr.dp-edit form")
  fill(form, "age", "99")
  await submit(panel, form)
  assert.equal(`${calls.at(-2).method} ${calls.at(-2).path}`, "PATCH /api/drf/users/51/")
  assert.deepEqual(calls.at(-2).body, { age: 99 })
})

test("shows a plain array with the configured fields", async () => {
  const panel = await mount("/api/plain/users", { fields: ["id", "login"], schema: false })

  assert.deepEqual(
    calls.map((call) => call.method),
    ["GET"],
  )
  assert.equal(rows(panel).length, 8)
  assert.deepEqual(cells(rows(panel)[0]).slice(0, 2), ["1", "alice1"])
  assert.equal(text(panel.querySelector(".dp-footer span")), "8 Total")
})

test("takes the types from the first record when there is no schema", async () => {
  const panel = await mount("/api/plain/users", {
    fields: ["login", "is_admin", "manager"],
    schema: false,
  })

  assert.equal(panel.resource.fields.is_admin.type, "boolean")
  assert.ok(rows(panel)[0].querySelector("input[type=checkbox]").checked)
  // The first record has no manager, so that field's type stays unknown.
  assert.equal(cells(rows(panel)[1])[2], "alice1")
})

test("reports a failed load, and recovers", async () => {
  const panel = await mount("/api/missing", { schema: false })
  let error = null
  panel.addEventListener("dp-error", (event) => (error = event.detail.error))

  assert.match(text(panel.querySelector(".dp-alert-error span")), /404.*Not found/)
  assert.equal(panel.querySelector("table"), null)

  panel.src = "/api/users"
  await settle(panel)
  assert.equal(panel.querySelector(".dp-alert-error"), null)
  assert.equal(rows(panel).length, 10)
  assert.equal(error, null)
})

test("sends the page's CSRF token with writes only", async () => {
  const meta = document.createElement("meta")
  meta.name = "csrf-token"
  meta.content = "secret"
  document.head.append(meta)

  const panel = await mount("/api/users", { headers: () => ({ "X-Client": "test" }) })
  assert.equal(calls.at(-1).headers["X-CSRF-Token"], undefined)
  assert.equal(calls.at(-1).headers["X-Client"], "test")

  await click(panel, panel.querySelector(".dp-header"), "New")
  fill(panel.querySelector(".dp-new form"), "login", "csrf")
  await submit(panel, panel.querySelector(".dp-new form"))
  assert.equal(calls.at(-2).headers["X-CSRF-Token"], "secret")
})

test("refreshes on a timer until it leaves the page", async () => {
  const panel = await mount("/api/users", { autoRefreshSeconds: 0.02, schema: false })
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  await wait(100)
  const live = calls.length
  assert.ok(live > 2, `expected several refreshes, got ${live}`)

  await click(panel, panel.querySelector(".dp-header"), "Pause")
  await wait(30)
  const paused = calls.length
  await wait(100)
  assert.equal(calls.length, paused, "a paused panel does not refresh")

  await click(panel, panel.querySelector(".dp-header"), "Resume")
  await wait(100)
  assert.ok(calls.length > paused)

  panel.remove()
  await wait(30)
  const removed = calls.length
  await wait(100)
  assert.equal(calls.length, removed, "a removed panel does not refresh")
})

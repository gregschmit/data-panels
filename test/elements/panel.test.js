import assert from "node:assert/strict"
import { test } from "node:test"

import {
  button,
  cells,
  click,
  count,
  createMockApi,
  fill,
  header,
  hold,
  html,
  mock,
  mount,
  place,
  rows,
  sent,
  settle,
  submit,
  text,
  tick,
  wait,
} from "../support/panel.js"

test("builds a panel from the API's own description", async () => {
  const panel = await mount("/api/users")

  assert.deepEqual(
    mock.calls.map((call) => `${call.method} ${call.path}`),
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
  assert.equal(count(panel), "10 of 57 total")

  const first = cells(rows(panel)[0])
  assert.equal(first[1], "alice1")
  assert.equal(first[6], "Unknown", "an option shows its label")
  assert.equal(
    first[7],
    new Date(Date.UTC(2026, 0, 15)).toLocaleDateString(undefined, { timeZone: "UTC" }),
  )
  assert.equal(cells(rows(panel)[1])[9], "alice1", "an association shows its display field")
  assert.equal(first[10], "Support, Engineering", "a list of records shows each of them")

  const cell = rows(panel)[0].querySelector("td")
  assert.equal(cell.dataset.label, "ID", "a cell knows its column, for the styles of the page")
})

test("shows one record below its row", async () => {
  const panel = await mount("/api/users")

  await click(panel, rows(panel)[1], "Show")
  const view = panel.querySelector(".dp-view-row .dp-show")
  assert.equal(text(view.querySelector(".dp-view-title")), "Show Record")
  assert.equal(text(view.querySelector("dd:nth-of-type(2)")), "bob2")
  assert.equal(button(view, "Edit Name"), undefined, "no inline editing unless asked for")

  // The button is an icon. Its name shows when the pointer is on it.
  const close = button(view, "Close")
  assert.ok(close.classList.contains("dp-icon-only"))
  assert.ok(close.querySelector("svg"))
  assert.equal(close.title, "Close")

  await click(panel, view, "Close")
  assert.equal(panel.querySelector(".dp-view-row"), null)
})

test("creates a record, and shows the server's validation errors", async () => {
  const panel = await mount("/api/users")

  await click(panel, header(panel), "New")
  let form = panel.querySelector(".dp-new form")
  assert.equal(form.querySelector("[name=id]"), null, "a read-only field has no input")
  assert.equal(text(form.querySelector("label.dp-required")), "Login")

  fill(form, "age", "44")
  await submit(panel, form)
  // The API names no default for `is_admin`, so the form sends what the checkbox shows.
  assert.deepEqual(mock.calls.at(-1).body, { is_admin: false, age: 44 })
  form = panel.querySelector(".dp-new form")
  assert.equal(
    text(form.querySelector(".dp-field-string.dp-invalid .dp-invalid-text")),
    "can't be blank",
  )
  const login = form.querySelector("[name=login]")
  assert.equal(login.getAttribute("aria-invalid"), "true")
  assert.equal(
    login.getAttribute("aria-describedby"),
    form.querySelector(".dp-invalid-text").id,
    "the input points at its errors",
  )
  assert.match(text(form.querySelector(".dp-alert-error")), /400.*Validation failed/)
  assert.equal(form.querySelector("[name=age]").value, "44", "the input keeps what the user typed")

  fill(form, "login", "zed")
  fill(form, "is_admin", true)
  fill(form, "status", "2")
  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-2).body, {
    login: "zed",
    is_admin: true,
    age: 44,
    status: "offline",
  })
  assert.equal(mock.calls.at(-2).method, "POST")
  assert.equal(panel.querySelector(".dp-new"), null, "the form closes")
  assert.equal(mock.api.users.at(-1).login, "zed")
  assert.equal(count(panel), "10 of 58 total")
})

test("refuses a value that the field's type cannot hold", async () => {
  const panel = await mount("/api/users")
  const requests = mock.calls.length

  await click(panel, header(panel), "New")
  const form = panel.querySelector(".dp-new form")
  fill(form, "login", "big")
  // The emulator's number input takes any text.
  fill(form, "age", "9007199254740993")
  await submit(panel, form)

  assert.equal(mock.calls.length, requests, "nothing is sent")
  assert.match(text(panel.querySelector(".dp-new .dp-invalid .dp-invalid-text")), /too large/)
})

test("updates a record with only the changed fields", async () => {
  const panel = await mount("/api/users")

  await click(panel, rows(panel)[2], "Edit")
  const form = panel.querySelector(".dp-view-row .dp-edit form")
  assert.equal(form.querySelector("[name=login]").value, "carol3")
  assert.equal(form.querySelector("[name=status] option[selected]").textContent.trim(), "Offline")

  fill(form, "name", "Carol N.")
  await submit(panel, form)

  assert.equal(sent(-2), "PATCH /api/users/3")
  assert.deepEqual(mock.calls.at(-2).body, { name: "Carol N." })
  assert.equal(panel.querySelector(".dp-view-row"), null)
  assert.equal(cells(rows(panel)[2])[2], "Carol N.")
})

test("closes a form with no changes, and sends nothing", async () => {
  const panel = await mount("/api/users")
  const requests = mock.calls.length

  await click(panel, rows(panel)[2], "Edit")
  await submit(panel, panel.querySelector(".dp-edit form"))

  assert.equal(mock.calls.length, requests)
  assert.equal(panel.querySelector(".dp-view-row"), null)
})

test("keeps what the user typed when the records load again", async () => {
  const panel = await mount("/api/users")

  await click(panel, rows(panel)[0], "Edit")
  fill(panel.querySelector(".dp-edit form"), "name", "Typed")
  mock.api.users[0].name = "From Server"
  await panel.refresh()
  await settle(panel)

  assert.equal(cells(rows(panel)[0])[2], "From Server")
  assert.equal(panel.querySelector(".dp-edit form [name=name]").value, "Typed")
})

test("deletes a record after a confirmation", async (t) => {
  const panel = await mount("/api/users")
  const confirm = t.mock.method(globalThis, "confirm", () => false)

  await click(panel, rows(panel)[0], "Delete")
  assert.equal(mock.api.users.length, 57, "a refusal deletes nothing")

  confirm.mock.mockImplementation(() => true)
  await click(panel, rows(panel)[0], "Delete")
  assert.equal(sent(-2), "DELETE /api/users/1")
  assert.equal(cells(rows(panel)[0])[1], "bob2")
  assert.equal(count(panel), "10 of 56 total")
})

test("steps back when the last record of the last page is gone", async () => {
  mock.api = createMockApi({ users: 11 })
  const panel = await mount("/api/users")

  await click(panel, panel.querySelector(".dp-footer"), "2")
  assert.equal(rows(panel).length, 1)

  await click(panel, rows(panel)[0], "Delete")
  assert.equal(sent(-2), "GET /api/users?page=2")
  assert.equal(sent(-1), "GET /api/users?page=1")
  assert.equal(rows(panel).length, 10)
})

test("hides the actions that the configuration or the record refuses", async () => {
  mock.api = createMockApi()
  mock.api.users[0]["can_update?"] = false
  const panel = await mount("/api/users", { canDelete: false, canCreate: false })

  assert.equal(button(panel, "New"), undefined)
  assert.equal(button(panel, "Delete"), undefined)
  assert.equal(button(rows(panel)[0], "Edit"), undefined)
  assert.ok(button(rows(panel)[1], "Edit"))
})

test("renders custom content, and never reads data as HTML", async () => {
  mock.api = createMockApi()
  mock.api.users[0].name = '<img src=x onerror="alert(1)">'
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

  await click(panel, header(panel), "Help")
  assert.equal(text(panel.querySelector(".dp-help .dp-help-text")), "Help with <b>users</b>.")
})

test("takes input attributes from the configuration, but never an event handler", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: {
      login: { inputOptions: { maxlength: 8, required: true, disabled: false, onfocus: "x()" } },
      // The form must still find the input, and the input must stay an input.
      name: { inputOptions: { name: "other", ID: "other", type: "submit", formaction: "/x" } },
    },
  })

  await click(panel, header(panel), "New")
  const input = panel.querySelector(".dp-new [name=login]")
  assert.equal(input.getAttribute("maxlength"), "8")
  assert.equal(input.getAttribute("required"), "")
  assert.equal(input.hasAttribute("disabled"), false)
  assert.equal(input.hasAttribute("onfocus"), false)

  const name = panel.querySelector(".dp-new [name=name]")
  assert.equal(name.type, "text")
  assert.notEqual(name.id, "other")
  assert.equal(name.hasAttribute("formaction"), false)
})

test("offers no write for a record whose key would move the URL", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/plain/users?limit=3", { schema: false, pkField: "login" })
  panel._records[1].login = ".."
  panel.requestUpdate()
  await settle(panel)

  assert.equal(button(rows(panel)[1], "Delete"), undefined)
  assert.ok(button(rows(panel)[0], "Delete"))
})

test("gives its elements ids that any key allows", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/plain/users?limit=3", { schema: false, pkField: "name" })

  await click(panel, rows(panel)[0], "Edit")
  const ids = [...panel.querySelectorAll("[id]")].map((item) => item.id)
  assert.ok(ids.length > 3)
  assert.deepEqual(
    ids.filter((id) => /\s/.test(id)),
    [],
  )
})

test("shows and edits a singular resource", async () => {
  const panel = await mount("/api/account")

  assert.equal(text(panel.querySelector(".dp-title")), "Account")
  assert.equal(panel.querySelector("table"), null)
  assert.equal(text(panel.querySelector(".dp-show dd:nth-of-type(2)")), "alice1")
  assert.equal(button(panel, "Delete"), undefined, "the API has no delete")
  assert.equal(panel.querySelector(".dp-search"), null, "one record needs no search")

  await click(panel, header(panel), "Edit")
  const form = panel.querySelector(".dp-edit form")
  fill(form, "name", "Alice S.")
  await submit(panel, form)

  assert.equal(sent(-2), "PATCH /api/account")
  assert.deepEqual(mock.calls.at(-2).body, { name: "Alice S." })
  assert.equal(text(panel.querySelector(".dp-show dd:nth-of-type(3)")), "Alice S.")
})

test("tells the page about loads and writes", async () => {
  const events = []
  const panel = await mount("/api/users", {}, (panel) => {
    for (const name of ["dp-load", "dp-change", "dp-error"]) {
      panel.addEventListener(name, (event) => events.push([name, event.detail]))
    }
  })

  assert.deepEqual(
    events.map(([name]) => name),
    ["dp-load"],
  )
  assert.equal(events[0][1].records.length, 10)
  assert.equal(events[0][1].page.count, 57)

  await click(panel, header(panel), "New")
  fill(panel.querySelector(".dp-new form"), "login", "eve")
  await submit(panel, panel.querySelector(".dp-new form"))
  assert.deepEqual(
    events.slice(1).map(([name]) => name),
    ["dp-change", "dp-load"],
  )
  assert.equal(events[1][1].action, "create")
  assert.equal(events[1][1].record.login, "eve")

  await click(panel, rows(panel)[0], "Delete")
  assert.equal(events[3][1].action, "delete")
  assert.equal(events[3][1].record.login, "alice1")
})

test("reports a failed load, and recovers", async () => {
  const errors = []
  const panel = await mount("/api/missing", { schema: false }, (panel) => {
    panel.addEventListener("dp-error", (event) => errors.push(event.detail.error))
  })

  assert.equal(errors.length, 1)
  assert.match(errors[0], /404.*Not found/)
  assert.match(text(panel.querySelector(".dp-alert-error span")), /404.*Not found/)
  assert.equal(panel.querySelector("table"), null)
  assert.ok(button(header(panel), "Refresh"), "the user can try again")

  await click(panel, panel, "Dismiss")
  assert.equal(panel.querySelector(".dp-alert-error"), null)
  assert.equal(panel.querySelector(".dp-loading"), null, "no spinner when nothing loads")
  assert.equal(text(panel.querySelector(".dp-empty")), "Nothing loaded.")

  panel.src = "/api/users"
  await settle(panel)
  assert.equal(panel.querySelector(".dp-alert-error"), null)
  assert.equal(rows(panel).length, 10)
  assert.equal(errors.length, 1)
})

test("sends the page's CSRF token with writes only", async () => {
  const meta = document.createElement("meta")
  meta.name = "csrf-token"
  meta.content = "secret"
  document.head.append(meta)

  const panel = await mount("/api/users", {
    headers: () => ({ "X-Client": "test" }),
    // The name of a method can be in any case.
    endpoints: { create: { method: "post" } },
  })
  assert.equal(mock.calls.at(-1).headers["X-CSRF-Token"], undefined)
  assert.equal(mock.calls.at(-1).headers["X-Client"], "test")

  await click(panel, header(panel), "New")
  fill(panel.querySelector(".dp-new form"), "login", "csrf")
  await submit(panel, panel.querySelector(".dp-new form"))
  assert.equal(mock.calls.at(-2).method, "POST")
  assert.equal(mock.calls.at(-2).headers["X-CSRF-Token"], "secret")
})

test("sends the CSRF cookie of a Django page", async () => {
  document.cookie = "csrftoken=abc%20def"
  const panel = await mount("/api/users")

  await click(panel, rows(panel)[0], "Delete")
  assert.equal(mock.calls.at(-2).headers["X-CSRFToken"], "abc def")
  assert.equal(mock.calls.at(-1).headers["X-CSRFToken"], undefined)
})

test("keeps its headers and the CSRF token away from other origins", async () => {
  const meta = document.createElement("meta")
  meta.name = "csrf-token"
  meta.content = "secret"
  document.head.append(meta)

  const panel = await mount("https://api.example.test/api/users", {
    headers: { Authorization: "Bearer token" },
    // A schema from somewhere else. (This one is not a schema, so the panel goes on without.)
    schema: "/api/users",
  })

  const [schema, list] = mock.calls
  assert.equal(schema.origin, "http://localhost:8080")
  assert.equal(schema.headers.Authorization, undefined)
  assert.equal(list.origin, "https://api.example.test")
  assert.equal(list.headers.Authorization, "Bearer token")

  await click(panel, header(panel), "New")
  fill(panel.querySelector(".dp-new form"), "login", "far")
  await submit(panel, panel.querySelector(".dp-new form"))
  const write = mock.calls.at(-2)
  assert.equal(write.method, "POST")
  assert.equal(write.headers.Authorization, "Bearer token")
  assert.equal(write.headers["X-CSRF-Token"], undefined)
})

test("ignores the response to a request that a newer one replaced", async () => {
  const panel = await mount("/api/users")
  const release = hold((call) => call.path.includes("ordering=age"))
  const age = () => button(panel.querySelector("thead"), "Age")

  age().click()
  await tick(panel)
  age().click()
  await tick(panel, 20)
  assert.equal(sent(-1), "GET /api/users?ordering=-age")
  assert.equal(cells(rows(panel)[0])[4], "69")

  release()
  await settle(panel)
  assert.equal(cells(rows(panel)[0])[4], "69")
})

test("leaves a form alone that the user opened during a write", async () => {
  const panel = await mount("/api/users")
  const release = hold((call) => call.method === "PATCH")

  await click(panel, rows(panel)[2], "Edit")
  let form = panel.querySelector(".dp-edit form")
  fill(form, "name", "First")
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  await tick(panel)
  assert.ok(form.querySelector("button[type=submit]").disabled, "no second write meanwhile")

  // Close the form and open it again.
  button(panel.querySelector(".dp-edit"), "Close").click()
  await tick(panel)
  button(rows(panel)[2], "Edit").click()
  await tick(panel)
  form = panel.querySelector(".dp-edit form")
  fill(form, "age", "77")

  release()
  await settle(panel)
  assert.equal(cells(rows(panel)[2])[2], "First", "the write went through")
  form = panel.querySelector(".dp-edit form")
  assert.ok(form, "the new form stays open")
  assert.equal(form.querySelector("[name=age]").value, "77")
})

test("drops the work in progress when its source goes away", async () => {
  const panel = await mount("/api/users")
  const release = hold((call) => call.method === "DELETE")

  button(rows(panel)[0], "Delete").click()
  await tick(panel)
  panel.src = ""
  await tick(panel)
  release()
  await settle(panel)

  assert.equal(panel.resource, null)
  assert.equal(panel.querySelector("*"), null)
  assert.equal(sent(-1), "DELETE /api/users/1", "no load follows")
})

test("starts again when it leaves the page before its first load", async () => {
  const release = hold((call) => call.method === "OPTIONS")
  const panel = place("/api/users")
  await tick(panel)
  panel.remove()
  release()
  await settle(panel)
  assert.equal(mock.calls.length, 1, "a panel that is gone loads nothing")

  document.body.append(panel)
  await settle(panel)
  assert.equal(rows(panel).length, 10)
})

test("loads the new source when it changes during a load", async () => {
  const release = hold((call) => call.path.startsWith("/api/users"))
  const panel = place("/api/users", { schema: false })
  await tick(panel)
  panel.src = "/api/teams"
  release()
  await settle(panel)

  assert.equal(count(panel), "4 of 4 total")
  assert.equal(cells(rows(panel)[0])[1], "Support")
})

test("shows icons in place of words when it is compact", async () => {
  const compact = await mount("/api/users", { compact: true })
  assert.ok(compact.classList.contains("dp-compact"))

  const create = button(header(compact), "New")
  assert.equal(create.dataset.tip, "New", "a long press can say what the button does")
  assert.ok(create.querySelector("svg.dp-icon"))

  const wide = await mount("/api/users", { compact: false })
  assert.equal(wide.classList.contains("dp-compact"), false)
})

// The buttons of a cell that are not in a menu.
const own = (cell) =>
  [...cell.querySelectorAll("button:not([role=menuitem])")].map((item) => item.dataset.action)
const itemsOf = (cell) =>
  [...cell.querySelectorAll(".dp-menu > [role=menuitem]")].map((item) => item.dataset.action)
const actionsCell = (panel, index = 0) => rows(panel)[index].querySelector("td.dp-row-actions")

test("has Show and a menu for the other actions of a row when it is compact", async () => {
  const wide = await mount("/api/users", { compact: false })
  const buttons = own(actionsCell(wide))
  assert.deepEqual(buttons.slice(0, 3), ["show", "edit", "delete"])

  const panel = await mount("/api/users", { compact: true })
  const cell = actionsCell(panel)
  // Two buttons, as in the head of the column.
  assert.deepEqual(own(cell), ["show", "menu"])
  assert.equal(cell.querySelector("button[data-action=menu]").dataset.tip, "More")
  // Each other button of a wide row is an item, and Delete is last.
  assert.deepEqual(itemsOf(cell), [
    ...buttons.filter((name) => !["show", "menu", "delete"].includes(name)),
    ...itemsOf(actionsCell(wide)),
    "delete",
  ])
  const items = [...cell.querySelectorAll(".dp-menu > [role=menuitem]")]
  assert.ok(items.at(-1).classList.contains("dp-danger"))
  assert.ok(items.every((item) => item.querySelector("svg.dp-icon")))

  button(cell, "Show").click()
  await settle(panel)
  assert.ok(panel.querySelector(".dp-view-row .dp-show"), "Show opens the record")
  items[0].click()
  await settle(panel)
  assert.ok(panel.querySelector(".dp-view-row .dp-edit form"), "Edit opens the form")
})

test("puts an action with a button of its own in the menu of a row that is compact", async () => {
  const config = { memberActions: [{ name: "ping", label: "Ping", inline: true }] }
  const wide = await mount("/api/users", { ...config, compact: false })
  assert.ok(actionsCell(wide).querySelector(":scope > button[data-action=ping]"))

  const panel = await mount("/api/users", { ...config, compact: true })
  assert.deepEqual(own(actionsCell(panel)), ["show", "menu"])
  assert.ok(itemsOf(actionsCell(panel)).includes("ping"))
})

test("leaves out of a row that is compact what the record refuses", async () => {
  const keyless = await mount("/api/plain/users?limit=3", {
    schema: false,
    pkField: "uuid",
    compact: true,
  })
  // The records have no key, so nothing can change them, and there is no menu.
  assert.deepEqual(own(actionsCell(keyless)), ["show"])

  mock.api = createMockApi()
  mock.api.users[0].may_show = false
  mock.api.users[1].may_update = false
  mock.api.users[1].may_delete = false
  const panel = await mount("/api/users", { actionPermissionField: "may_$action", compact: true })
  assert.deepEqual(own(actionsCell(panel, 0)), ["menu"])
  assert.ok(itemsOf(actionsCell(panel, 0)).includes("edit"))
  assert.ok(!itemsOf(actionsCell(panel, 1)).includes("edit"))
  assert.ok(!itemsOf(actionsCell(panel, 1)).includes("delete"))
  assert.deepEqual(own(actionsCell(panel, 2)), ["show", "menu"])
})

test("gives the focus back to the menu of a row that is compact when a view closes", async () => {
  const panel = await mount("/api/users", { compact: true })
  const more = () => actionsCell(panel).querySelector("button[data-action=menu]")
  more().focus()
  button(actionsCell(panel).querySelector(".dp-menu"), "Edit").click()
  await settle(panel)
  const form = panel.querySelector(".dp-view-row .dp-edit form")
  button(form, "Cancel").focus()
  await click(panel, form, "Cancel")
  // The item of the closed menu cannot take the focus.
  assert.ok(document.activeElement === more())

  // Show is a button of its own.
  button(actionsCell(panel), "Show").click()
  await settle(panel)
  button(panel.querySelector(".dp-view-row"), "Close").focus()
  await click(panel, panel.querySelector(".dp-view-row"), "Close")
  assert.ok(document.activeElement === button(actionsCell(panel), "Show"))
})

test("starts from the button of the menu for the action that a user picks", async () => {
  const panel = await mount("/api/users", { compact: true })
  document.body.focus()
  // A tap in Safari opens the menu and gives no focus to its button.
  button(actionsCell(panel).querySelector(".dp-menu"), "Edit").click()
  await settle(panel)
  assert.ok(document.activeElement === actionsCell(panel).querySelector("button[data-action=menu]"))
})

test("is not compact with no width, as in a parent that hides it", async (t) => {
  const given = globalThis.ResizeObserver
  t.after(() => (globalThis.ResizeObserver = given))
  globalThis.ResizeObserver = class {
    observe() {}

    disconnect() {}
  }
  const panel = await mount("/api/users", {}, (node) => {
    node.getBoundingClientRect = () => ({ width: 0 })
  })
  assert.ok(!panel.classList.contains("dp-compact"))
  assert.deepEqual(own(actionsCell(panel)).slice(0, 3), ["show", "edit", "delete"])
})

test("refreshes on a timer until it leaves the page", async () => {
  const panel = await mount("/api/users", { autoRefreshSeconds: 0.02, schema: false })

  await wait(100)
  const live = mock.calls.length
  assert.ok(live > 2, `expected several refreshes, got ${live}`)

  panel.querySelector("[data-action=status]").click()
  await settle(panel)
  await wait(30)
  const paused = mock.calls.length
  await wait(100)
  assert.equal(mock.calls.length, paused, "a paused panel does not refresh")

  panel.querySelector("[data-action=status]").click()
  await settle(panel)
  await wait(100)
  assert.ok(mock.calls.length > paused)

  panel.remove()
  await wait(30)
  const removed = mock.calls.length
  await wait(100)
  assert.equal(mock.calls.length, removed, "a removed panel does not refresh")
})

test("shows below the title what the API, or the page, says of the resource", async () => {
  const described = (panel) => header(panel).querySelector(":scope > .dp-heading > .dp-description")
  const panel = await mount("/api/users")
  assert.ok(described(panel).previousElementSibling.matches(".dp-title"))
  assert.equal(text(described(panel)), "The people of the demo, with their teams and their emails.")
  // The toolbar is the last part of the header, so nothing is between it and the records.
  assert.ok(header(panel).lastElementChild.matches(".dp-toolbar"))
  assert.ok(header(panel).nextElementSibling.matches(".dp-body"))

  // A blank line starts a new paragraph. Text is never read as HTML.
  panel.remove()
  const own = await mount("/api/users", { description: "One <b>line</b>\nof text.\n\nTwo." })
  assert.deepEqual(
    [...described(own).children].map((part) => part.textContent),
    ["One <b>line</b>\nof text.", "Two."],
  )

  own.remove()
  assert.equal(described(await mount("/api/users", { description: false })), null)
  assert.equal(described(await mount("/api/teams")), null, "the API says nothing of the teams")
})

test("makes the labels of the fields and of the actions with the words of the page", async () => {
  const panel = await mount("/api/plain/users", {
    schema: false,
    fields: ["id", "login"],
    inflections: { login: "Sign-in" },
    collectionActions: [{ name: "sync_api", run: () => {} }],
  })

  const names = [...panel.querySelectorAll("thead th")].map(text).filter(Boolean)
  assert.deepEqual(names.slice(0, 2), ["ID", "Sign-in"])
  assert.ok(button(header(panel), "Sync API"))
})

// Live tests against Django REST Framework. Start them with `npm run test:drf`.
//
// The application keeps its records through the run, so each test makes the records that it
// changes, and the first tests only read.
//
// Do not give a DOM node to `assert.equal`: when it fails, Node takes a minute to print the node.

import assert from "node:assert/strict"
import { test } from "node:test"

import {
  addFilter,
  api,
  button,
  calls,
  cells,
  change,
  choose,
  click,
  column,
  count,
  download,
  fill,
  header,
  last,
  mount,
  rows,
  sent,
  settle,
  submit,
  text,
  type,
  until,
  wait,
} from "../support.js"

// The document that drf-spectacular makes for the whole API.
const SCHEMA = "/api/schema/?format=json"

const value = (panel, row, label) => cells(rows(panel)[row])[column(panel, label)]
const alertText = (panel) => text(panel.querySelector(".dp-alert span"))
const tags = (picker) => [...picker.querySelectorAll(".dp-tag > span")].map(text)
const requests = () => calls.map((call) => `${call.method} ${call.path}`)

// Make a user to work on, and give a panel that shows only that user.
async function userPanel(login, config = {}, attributes = {}) {
  const user = await api("/api/users/", { method: "POST", body: { login, ...attributes } })
  const panel = await mount(`/api/users/?search=${login}`, config)
  assert.equal(rows(panel).length, 1)

  return { user, panel }
}

test("builds a panel from the metadata that `OPTIONS` gives", async () => {
  const panel = await mount("/api/users/")

  assert.deepEqual(requests(), ["OPTIONS /api/users/", "GET /api/users/"])
  assert.equal(text(panel.querySelector(".dp-title")), "Users")
  assert.equal(panel.resource.recordTitle, "User")
  assert.equal(count(panel), "10 of 57 total")
  assert.equal(value(panel, 1, "Login"), "bob2")
  assert.equal(value(panel, 1, "Status"), "Online", "the label of the choice")
  assert.equal(value(panel, 1, "Balance"), "137.31")
  assert.equal(panel.resource.fields.created_at.readonly, true)

  // The metadata does not say how to sort, search or filter.
  assert.equal(panel.resource.sortable, false)
  assert.ok(!header(panel).querySelector(".dp-search"))

  await click(panel, panel, "2")
  assert.equal(sent(), "GET /api/users/?page=2")
  assert.equal(value(panel, 0, "ID"), "11")
})

test("builds a panel from the document of drf-spectacular", async () => {
  const panel = await mount("/api/users/", { schema: SCHEMA })

  // The teams are keys, so their names come from the list of the teams.
  assert.deepEqual(requests(), [`GET ${SCHEMA}`, "GET /api/users/", "GET /api/teams/"])
  assert.equal(text(panel.querySelector(".dp-title")), "Users")
  assert.equal(count(panel), "10 of 57 total")
  assert.equal(value(panel, 1, "Status"), "Online", "the label of the choice")
  assert.equal(value(panel, 1, "Last Reviewed On"), "2/15/2026")
  assert.deepEqual(panel.resource.filterFields, ["is_admin", "age", "status", "manager", "teams"])
  // django-filter lists the two ends of the range of the age.
  assert.deepEqual(panel.resource.fields.age.filterParam, ["age__gte", "age__lte"])

  // The extra actions of the view set.
  assert.ok(button(header(panel), "Ping"))
  assert.ok(button(rows(panel)[1], "Promote"))
})

test("pages, sorts, searches and filters on the server", async () => {
  const panel = await mount("/api/users/", {
    schema: SCHEMA,
    filterFields: ["status", "is_admin", "age"],
    pinnedFilters: ["status", "is_admin"],
  })

  await click(panel, panel, "2")
  assert.equal(sent(), "GET /api/users/?page=2")
  assert.equal(value(panel, 0, "ID"), "11")

  // A new order starts at the first page.
  await click(panel, panel, "Age")
  assert.equal(sent(), "GET /api/users/?ordering=age&page=1")
  assert.equal(value(panel, 0, "Age"), "20")
  await click(panel, panel, "Age")
  assert.equal(sent(), "GET /api/users/?ordering=-age&page=1")
  assert.equal(value(panel, 0, "Age"), "69")

  await type(panel, header(panel).querySelector(".dp-search"), "bob")
  assert.match(sent(), /search=bob/)
  assert.equal(count(panel), "7 of 7 total")

  await type(panel, header(panel).querySelector(".dp-search"), "")
  const [status, admin] = panel.querySelectorAll(".dp-filters select")
  const online = [...status.options].find((option) => text(option) === "Online")
  await change(panel, status, online.value)
  assert.match(sent(), /status=online/)
  assert.ok(rows(panel).length > 0)
  assert.ok(rows(panel).every((row, i) => value(panel, i, "Status") === "Online"))

  await change(panel, admin, "true")
  assert.match(sent(), /is_admin=true/)
  assert.equal(count(panel), "3 of 3 total")

  // The range of the age goes under the parameters of django-filter.
  await click(panel, panel.querySelector(".dp-filters"), "Clear")
  await addFilter(panel, "Age")
  const [from, to] = panel.querySelectorAll("[data-filter=age] input")
  await change(panel, from, "30")
  await change(panel, to, "40")
  assert.match(sent(), /age__gte=30&age__lte=40/)
  const ages = rows(panel).map((row, i) => Number(value(panel, i, "Age")))
  assert.ok(ages.length > 0 && ages.every((age) => age >= 30 && age <= 40), String(ages))
})

test("pages by an offset when the document of the API lists one", async () => {
  const panel = await mount("/api/offset-users/", {
    schema: SCHEMA,
    pagination: { pageSize: [10, 20] },
  })

  assert.deepEqual(panel.resource.pagination.params, {
    page: "page",
    pageSize: "limit",
    offset: "offset",
    cursor: null,
  })
  assert.equal(requests()[1], "GET /api/offset-users/?limit=10")
  assert.equal(count(panel), "10 of 57 total")

  await click(panel, panel, "2")
  assert.equal(sent(), "GET /api/offset-users/?offset=10&limit=10")
  assert.equal(value(panel, 0, "ID"), "11")

  await click(panel, panel, "6")
  assert.equal(sent(), "GET /api/offset-users/?offset=50&limit=10")
  assert.equal(rows(panel).length, 7)
})

test("pages by a cursor when the document of the API lists one", async () => {
  const panel = await mount("/api/cursor-users/", { schema: SCHEMA })
  const page = () => text(panel.querySelector("[aria-current=page]"))

  assert.equal(panel.resource.pagination.params.cursor, "cursor")
  assert.equal(count(panel), "10 total")

  await click(panel, panel, "Next")
  assert.match(sent(), /^GET \/api\/cursor-users\/\?cursor=[\w%]+$/)
  assert.deepEqual([value(panel, 0, "ID"), page()], ["11", "2"])
  await click(panel, panel, "Next")
  assert.deepEqual([value(panel, 0, "ID"), page()], ["21", "3"])
  await click(panel, panel, "Previous")
  assert.deepEqual([value(panel, 0, "ID"), page()], ["11", "2"])
  await click(panel, panel, "Previous")
  assert.equal(sent(), "GET /api/cursor-users/")
  assert.deepEqual([value(panel, 0, "ID"), page()], ["1", "1"])
})

test("works from the configuration only, without a question to the API", async () => {
  const panel = await mount("/api/users/", {
    schema: false,
    title: "People",
    sortable: true,
    searchable: true,
    filterFields: ["status"],
    fields: ["id", "login", "age", "status"],
    fieldConfig: {
      status: {
        options: [
          { value: "online", label: "On" },
          { value: "offline", label: "Off" },
        ],
      },
    },
    pagination: { pageSize: [5, 10, 25] },
  })

  assert.deepEqual(requests(), ["GET /api/users/?page_size=5"])
  assert.equal(text(panel.querySelector(".dp-title")), "People")
  assert.equal(count(panel), "5 of 57 total")
  assert.equal(value(panel, 1, "Status"), "On")

  await click(panel, panel, "Login")
  assert.equal(sent(), "GET /api/users/?ordering=login&page_size=5")
  assert.equal(value(panel, 0, "Login"), "alice1")

  await type(panel, header(panel).querySelector(".dp-search"), "heidi")
  assert.match(sent(), /search=heidi/)
  assert.equal(count(panel), "5 of 6 total")
})

test("creates a record, and shows the validation errors of the server", async () => {
  const panel = await mount("/api/users/")

  await click(panel, header(panel), "New")
  const form = panel.querySelector(".dp-new form")
  fill(form, "name", "No Login")
  await submit(panel, form)
  assert.equal(last("POST").status, 400)
  assert.equal(text(form.querySelector(".dp-invalid-text")), "This field is required.")

  fill(form, "login", "live-create")
  fill(form, "age", "33")
  await submit(panel, form)
  assert.equal(last("POST").path, "/api/users/")
  assert.equal(last("POST").status, 201)
  assert.deepEqual(last("POST").body, {
    login: "live-create",
    name: "No Login",
    is_admin: false,
    age: 33,
  })
  assert.ok(!panel.querySelector(".dp-new"))

  const made = await api("/api/users/?search=live-create")
  assert.equal(made.results[0].age, 33)
})

test("updates a record with only the changed values, and deletes it", async () => {
  const { user, panel } = await userPanel("live-update", {}, { name: "Before", age: 20 })

  await click(panel, rows(panel)[0], "Edit")
  const form = panel.querySelector(".dp-edit form")
  assert.equal(form.querySelector("[name=name]").value, "Before")
  fill(form, "name", "After")
  fill(form, "age", "-5")
  await submit(panel, form)
  assert.equal(last("PATCH").status, 400)
  assert.match(text(form), /Ensure this value is greater than or equal to 0/)

  fill(form, "age", "20")
  await submit(panel, form)
  assert.equal(`${last("PATCH").method} ${last("PATCH").path}`, `PATCH /api/users/${user.id}/`)
  assert.deepEqual(last("PATCH").body, { name: "After" })
  assert.equal(value(panel, 0, "Name"), "After")

  await click(panel, rows(panel)[0], "Delete")
  assert.equal(last("DELETE").path, `/api/users/${user.id}/`)
  assert.equal(last("DELETE").status, 204)
  assert.equal(rows(panel).length, 0)
})

test("clears a choice with the blank value that the API takes", async () => {
  for (const config of [{}, { schema: SCHEMA }]) {
    const login = `live-choice-${config.schema ? "document" : "metadata"}`
    const { user, panel } = await userPanel(login, config, { status: "busy" })
    assert.equal(value(panel, 0, "Status"), "Busy")

    await click(panel, rows(panel)[0], "Edit")
    const form = panel.querySelector(".dp-edit form")
    const select = form.querySelector("select[name=status]")
    const unknown = [...select.options].find((option) => text(option) === "Unknown")
    select.value = unknown.value
    await submit(panel, form)

    assert.deepEqual(last("PATCH").body, { status: "" })
    assert.equal(last("PATCH").status, 200)
    assert.equal((await api(`/api/users/${user.id}/`)).status, "")
  }
})

test("shows the message of a request that the server refuses", async () => {
  const { user, panel } = await userPanel("live-gone")
  await api(`/api/users/${user.id}/`, { method: "DELETE" })

  await click(panel, rows(panel)[0], "Delete")
  assert.equal(last("DELETE").status, 404)
  assert.equal(alertText(panel), "[404 Not Found] No User matches the given query.")
})

test("runs the extra actions of the view set", async () => {
  const { user, panel } = await userPanel("live-action", { schema: SCHEMA })

  await click(panel, header(panel), "Ping")
  assert.equal(sent(), "GET /api/users/ping/")
  assert.equal(alertText(panel), "pong")

  await click(panel, rows(panel)[0], "Promote")
  assert.equal(last("POST").path, `/api/users/${user.id}/promote/`)
  assert.equal(alertText(panel), "live-action is now an admin.")
  assert.equal((await api(`/api/users/${user.id}/`)).is_admin, true)
})

test("chooses associated records that the API gives as primary keys", async () => {
  const { user, panel } = await userPanel(
    "live-associations",
    {
      fieldConfig: {
        manager: { displayFields: ["login"], association: { src: "/api/users/" } },
        teams: { association: { src: "/api/teams/", many: true } },
      },
    },
    { manager: 1, teams: [2] },
  )

  // The table shows the records, not their keys.
  assert.equal(value(panel, 0, "Manager"), "alice1")
  assert.equal(value(panel, 0, "Teams"), "Sales")

  await click(panel, rows(panel)[0], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const select = form.querySelector("select[name=manager]")
  select.value = [...select.options].find((option) => text(option) === "carol3").value

  const teams = form.querySelector("[data-dp-set=teams]")
  teams.querySelector(".dp-picker-search").click()
  await settle(panel)
  button(teams, "Design").click()
  await settle(panel)
  assert.deepEqual(tags(teams), ["Sales", "Design"])

  await submit(panel, form)
  assert.deepEqual(last("PATCH").body, { manager: 3, teams: [2, 4] })
  assert.equal(last("PATCH").status, 200)
  assert.equal(value(panel, 0, "Manager"), "carol3")
  assert.equal(value(panel, 0, "Teams"), "Sales, Design")

  const saved = await api(`/api/users/${user.id}/`)
  assert.deepEqual([saved.manager, saved.teams], [3, [2, 4]])
})

test("finds the resource of a key by the name of its field in the document of drf-spectacular", async () => {
  // The document says only that `teams` is a list of numbers, and `/api/teams/` is in it too.
  const { user, panel } = await userPanel("live-keys", { schema: SCHEMA }, { teams: [2] })
  assert.equal(panel.resource.fields.teams.association.src, "/api/teams/")
  assert.equal(value(panel, 0, "Teams"), "Sales")
  // No resource has the name of this field, so it stays a number.
  assert.equal(panel.resource.fields.manager.association, null)

  await click(panel, rows(panel)[0], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const teams = form.querySelector("[data-dp-set=teams]")
  teams.querySelector(".dp-picker-search").click()
  await settle(panel)
  button(teams, "Design").click()
  await settle(panel)
  await submit(panel, form)
  assert.deepEqual(last("PATCH").body, { teams: [2, 4] })
  assert.equal(value(panel, 0, "Teams"), "Sales, Design")
  assert.deepEqual((await api(`/api/users/${user.id}/`)).teams, [2, 4])

  // One key: the user of an email.
  const emails = await mount("/api/emails/?user=3", { schema: SCHEMA })
  assert.equal(emails.resource.fields.user.association.src, "/api/users/")
  assert.equal(value(emails, 0, "User"), "Carol Nguyen")
})

test("filters by a record of an association", async () => {
  const panel = await mount("/api/users/", {
    filterFields: ["manager", "teams"],
    fieldConfig: {
      manager: { displayFields: ["login"], association: { src: "/api/users/" } },
      teams: { association: { src: "/api/teams/", many: true } },
    },
  })

  // The teams fit on one page, so the filter lists them.
  await addFilter(panel, "Teams")
  const teams = panel.querySelector("[data-filter=teams] select")
  const sales = [...teams.options].find((option) => text(option) === "Sales").value
  await change(panel, teams, sales)
  assert.equal(sent(), `GET /api/users/?teams=${sales}`)
  const shown = rows(panel).map((row, i) => value(panel, i, "Teams"))
  assert.ok(shown.length > 0 && shown.every((names) => names.includes("Sales")), String(shown))
  panel.querySelector("[data-filter=teams] [data-action=remove-filter]").click()
  await settle(panel)

  // The users do not fit on one page, so the filter searches them.
  await addFilter(panel, "Manager")
  const manager = panel.querySelector("[data-filter=manager]")
  const search = manager.querySelector(".dp-picker-search")
  search.value = "carol3"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  await new Promise((resolve) => setTimeout(resolve, 400))
  await settle(panel)
  button(manager, "carol3").click()
  await settle(panel)
  assert.equal(sent(), "GET /api/users/?manager=3")
  assert.deepEqual(tags(manager), ["carol3"])
  const managers = rows(panel).map((row, i) => value(panel, i, "Manager"))
  assert.ok(managers.length > 0 && managers.every((login) => login === "carol3"), String(managers))
})

test("shows the records of a has-many association in a nested panel", async () => {
  const { user, panel } = await userPanel("live-nested", {
    showFields: ["login", "name", "emails"],
    fieldConfig: {
      emails: {
        association: {
          kind: "hasMany",
          src: "/api/emails/",
          foreignKey: "user",
          panel: { recordTitle: "Email" },
        },
      },
    },
  })

  await click(panel, rows(panel)[0], "Show")
  const nested = panel.querySelector(".dp-nested data-panel")
  assert.match(sent(), new RegExp(`^GET /api/emails/\\?user=${user.id}`))
  assert.equal(rows(nested).length, 0)

  await click(nested, header(nested), "New")
  const form = nested.querySelector(".dp-new form")
  assert.ok(!form.querySelector("[name=user]"), "the owner is known")
  fill(form, "email", "live-nested@example.com")
  await submit(nested, form)
  await settle(panel)

  assert.equal(rows(nested).length, 1)
  assert.deepEqual(last("POST").body, {
    email: "live-nested@example.com",
    is_primary: false,
    user: user.id,
  })
  const emails = await api(`/api/emails/?user=${user.id}`)
  assert.deepEqual(
    emails.results.map((email) => email.email),
    ["live-nested@example.com"],
  )
})

test("writes the records of a subform with a serializer that takes the whole list", async () => {
  const login = "live-whole-list"
  const user = await api("/api/nested-users/", {
    method: "POST",
    body: { login, emails: [{ email: "one@example.com" }, { email: "two@example.com" }] },
  })
  const panel = await mount(`/api/nested-users/?search=${login}`, {
    fieldConfig: {
      // The serializer takes the emails under the name of the field, and has no mark for a
      // record to remove.
      emails: {
        type: "array",
        association: {
          input: "form",
          nested: { param: "emails", replace: true },
          form: { recordTitle: "Email", fields: ["email", "is_primary"] },
        },
      },
    },
  })
  const items = (form) => [...form.querySelectorAll("[data-dp-sub=emails] > [data-dp-item]")]
  const emails = async () =>
    (await api(`/api/nested-users/${user.id}/`)).emails.map((email) => email.email)

  await click(panel, rows(panel)[0], "Edit")
  const form = panel.querySelector(".dp-edit form")
  assert.equal(items(form).length, 2)
  fill(items(form)[0], "email", "first@example.com")
  await click(panel, items(form)[1], "Remove")
  await click(panel, form, "Add Email")
  fill(items(form).at(-1), "email", "third@example.com")
  await submit(panel, form)

  assert.equal(last("PATCH").status, 200)
  assert.deepEqual(
    last("PATCH").body.emails.map((email) => email.email),
    ["first@example.com", "third@example.com"],
  )
  assert.deepEqual(await emails(), ["first@example.com", "third@example.com"])
})

test("sends a file as a part of a form, and takes it away with a null", async () => {
  const file = (content, name) => new File([content], name, { type: "text/plain" })
  const row = (panel, title) => rows(panel).findIndex((item) => cells(item).includes(title))
  const shown = (panel, title) => value(panel, row(panel, title), "File")
  const panel = await mount("/api/documents/")

  // The metadata names the kind of the input. The API gives the address of the file.
  const field = panel.resource.fields.file
  assert.deepEqual([field.type, field.multiple, field.upload], ["file", false, "multipart"])
  assert.equal(shown(panel, "Manual"), "manual.txt")
  assert.equal(shown(panel, "Empty"), "")
  const link = rows(panel)[row(panel, "Manual")].querySelector("a.dp-file")
  assert.deepEqual(await download(link.href), { status: 200, text: "The manual.\n" })

  // The API refuses the write, and says so beside the input of the title.
  await click(panel, header(panel), "New")
  let form = panel.querySelector(".dp-new form")
  choose(form, "file", file("The report.", "report.txt"))
  await submit(panel, form)
  assert.equal(last("POST").status, 400)
  assert.equal(text(form.querySelector(".dp-invalid-text")), "This field is required.")

  fill(form, "title", "Report")
  await submit(panel, form)
  assert.equal(last("POST").status, 201)
  assert.equal(last("POST").body, null, "not JSON")
  assert.deepEqual(last("POST").form, [
    ["title", "Report"],
    ["file", { name: "report.txt", type: "text/plain", text: "The report." }],
  ])
  assert.equal(shown(panel, "Report"), "report.txt")
  const { id } = JSON.parse(last("POST").answer)
  let made = await api(`/api/documents/${id}/`)
  assert.deepEqual(await download(made.file), { status: 200, text: "The report." })

  // A write with no change of the file is JSON, and the file stays.
  await click(panel, rows(panel)[row(panel, "Report")], "Edit")
  form = panel.querySelector(".dp-edit form")
  fill(form, "title", "Report 2")
  await submit(panel, form)
  assert.deepEqual(last("PATCH").body, { title: "Report 2" })
  assert.equal(shown(panel, "Report 2"), "report.txt")

  // Another file takes its place.
  await click(panel, rows(panel)[row(panel, "Report 2")], "Edit")
  form = panel.querySelector(".dp-edit form")
  choose(form, "file", file("Again.", "again.txt"))
  await submit(panel, form)
  assert.equal(last("PATCH").status, 200)
  assert.deepEqual(last("PATCH").form, [
    ["file", { name: "again.txt", type: "text/plain", text: "Again." }],
  ])
  assert.equal(shown(panel, "Report 2"), "again.txt")

  // The file goes.
  await click(panel, rows(panel)[row(panel, "Report 2")], "Edit")
  form = panel.querySelector(".dp-edit form")
  form.querySelector('[data-dp-files="file"] [data-dp-remove="0"]').checked = true
  await submit(panel, form)
  assert.deepEqual(last("PATCH").body, { file: null })
  assert.equal(shown(panel, "Report 2"), "")
  made = await api(`/api/documents/${id}/`)
  assert.equal(made.file, null)
})

test("shows and edits a resource that is one record", async () => {
  const panel = await mount("/api/account/", { inlineEdit: true })

  assert.equal(text(panel.querySelector(".dp-title")), "Account")
  assert.ok(!panel.querySelector("table"))

  panel.querySelector(".dp-show [data-action=edit-name]").click()
  await settle(panel)
  const form = panel.querySelector("form.dp-inline")
  fill(form, "name", "Alice Live")
  await submit(panel, form)
  assert.equal(`${last("PATCH").method} ${last("PATCH").path}`, "PATCH /api/account/")
  assert.deepEqual(last("PATCH").body, { name: "Alice Live" })
  assert.equal((await api("/api/account/")).name, "Alice Live")
})

test("hears over Django Channels which user changed, and comes back after a loss", async (t) => {
  const heard = []
  const states = []
  const count = (name) => heard.filter((item) => item === name).length
  // The connection can open before the panel is in the hands of the test.
  const listen = (event) => states.push(event.detail.state)
  document.addEventListener("dp-live", listen)
  t.after(() => document.removeEventListener("dp-live", listen))

  const { user, panel } = await userPanel("channel1", {
    live: {
      url: "/ws/users/",
      // The consumer of the harness says `{ action, id }`.
      changed: ({ action, id }) => {
        heard.push(action)

        return action === "update" ? { id } : true
      },
    },
  })
  // Longer than the wait that collects a burst of messages.
  const quiet = async () => {
    await wait(400)
    await settle(panel)
  }
  const since = (from) => calls.slice(from).map((call) => `${call.method} ${call.path}`)
  const list = "GET /api/users/?search=channel1"
  await until(() => states.includes("open"))
  await quiet()

  // Another client changes the user: only that record loads.
  let before = calls.length
  await api(`/api/users/${user.id}/`, { method: "PATCH", body: { name: "Over the socket" } })
  await until(() => calls.length > before)
  await quiet()
  assert.deepEqual(since(before), [`GET /api/users/${user.id}/`])
  assert.equal(value(panel, 0, "Name"), "Over the socket")

  // The panel changes the user itself. Its own load of the list shows that.
  before = calls.length
  await click(panel, rows(panel)[0], "Edit")
  const form = panel.querySelector(".dp-edit form")
  fill(form, "name", "By the panel")
  await submit(panel, form)
  await until(() => count("update") === 2)
  await quiet()
  assert.equal(since(before).filter((call) => call === list).length, 1)
  assert.equal(value(panel, 0, "Name"), "By the panel")

  // The server closes the socket. The panel says so, connects again, and loads the records
  // that it can have missed.
  before = calls.length
  await api("/harness/hangup/", { method: "POST" })
  await until(() => states.includes("lost"))
  await panel.updateComplete
  assert.equal(text(panel.querySelector(".dp-status-text")), "Reconnecting…")
  await until(() => states.at(-1) === "open")
  await until(() => calls.length > before)
  await quiet()
  assert.deepEqual(states, ["open", "lost", "open"])
  assert.deepEqual(since(before), [list])

  // The new socket hears the changes too. The user is gone, and the list tells.
  before = calls.length
  await api(`/api/users/${user.id}/`, { method: "DELETE" })
  await until(() => calls.length > before)
  await quiet()
  assert.deepEqual(since(before), [list])
  assert.equal(rows(panel).length, 0)
})

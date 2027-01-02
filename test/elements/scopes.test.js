import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

import {
  addFilter,
  click,
  count,
  fetch,
  footer,
  header,
  mock,
  mount,
  rows,
  sent,
  text,
} from "../support/panel.js"

const named = (panel) => (panel.id = "users")
const bars = (panel) => [
  ...panel.querySelectorAll(":scope > .dp-body > .dp-scopes > .dp-scope-group"),
]
// The buttons of a group, with a mark on those that are pressed.
const pills = (group) =>
  [...group.querySelectorAll("button")].map(
    (pill) => (pill.getAttribute("aria-pressed") === "true" ? "*" : "") + text(pill),
  )
const config = { listFields: ["login", "is_admin", "status"], pagination: { pageSize: 5 } }
// The box of the second column, which is that of `is_admin`.
const admin = (row) => row.querySelector("td:nth-child(2) input").checked

afterEach(() => history.replaceState(null, "", "/"))

test("shows no scopes for a panel that has none", async () => {
  const panel = await mount("/api/users", config)

  assert.ok(panel.querySelector(".dp-scopes") === null)
})

test("shows the scopes as a group of buttons, with the choice for all the records", async () => {
  const panel = await mount("/api/users", {
    ...config,
    scopes: ["admins", { name: "online", label: "On line" }],
  })
  const [group, ...rest] = bars(panel)

  assert.equal(rest.length, 0)
  assert.equal(group.getAttribute("role"), "group")
  assert.equal(group.getAttribute("aria-label"), "Scopes")
  assert.ok(group.querySelector(".dp-scope-label") === null)
  assert.deepEqual(pills(group), ["*All", "Admins", "On line"])
  assert.ok([...group.querySelectorAll("button")].every((pill) => pill.type === "button"))
  assert.equal(sent(), "GET /api/users?page_size=5")
  // The scopes are above the records, in the box of the panel.
  assert.ok(panel.querySelector(":scope > .dp-body > .dp-scopes + .dp-table-wrapper"))
})

test("sends the name of the scope that the user chose, from the first page", async () => {
  const panel = await mount("/api/users", { ...config, scopes: ["admins", "online"] })
  const [group] = bars(panel)
  await click(panel, footer(panel), "2")

  await click(panel, group, "Admins")
  assert.equal(sent(), "GET /api/users?scope=admins&page=1&page_size=5")
  assert.deepEqual(pills(group), ["All", "*Admins", "Online"])
  assert.equal(rows(panel).length, 5)
  assert.ok(rows(panel).every(admin))

  // One scope of the group at a time.
  await click(panel, group, "Online")
  assert.equal(sent(), "GET /api/users?scope=online&page=1&page_size=5")
  assert.deepEqual(pills(group), ["All", "Admins", "*Online"])

  await click(panel, group, "All")
  assert.equal(sent(), "GET /api/users?page=1&page_size=5")
  assert.deepEqual(pills(group), ["*All", "Admins", "Online"])

  const calls = mock.calls.length
  await click(panel, group, "All")
  assert.equal(mock.calls.length, calls, "a press on the choice that is on changes nothing")
})

test("takes a scope off with a second press", async () => {
  const panel = await mount("/api/users", { ...config, scopes: ["admins", "online"] })
  const [group] = bars(panel)

  await click(panel, group, "Admins")
  await click(panel, group, "Admins")
  assert.equal(sent(), "GET /api/users?page_size=5")
  assert.deepEqual(pills(group), ["*All", "Admins", "Online"])
})

test("keeps one scope on in a group with no choice for all the records", async () => {
  const panel = await mount("/api/users", {
    ...config,
    scopes: [{ scopes: ["admins", "online"], all: false, default: "online" }],
  })
  const [group] = bars(panel)

  assert.equal(sent(), "GET /api/users?scope=online&page_size=5")
  assert.deepEqual(pills(group), ["Admins", "*Online"])

  const calls = mock.calls.length
  await click(panel, group, "Online")
  assert.equal(mock.calls.length, calls)
  assert.deepEqual(pills(group), ["Admins", "*Online"])

  await click(panel, group, "Admins")
  assert.equal(sent(), "GET /api/users?scope=admins&page_size=5")
  assert.deepEqual(pills(group), ["*Admins", "Online"])
})

test("lets the user choose more than one scope of a group that permits it", async () => {
  const panel = await mount("/api/users", {
    ...config,
    scopes: [
      { name: "role", label: "Role", scopes: ["admins"], all: "Everyone" },
      { name: "more", label: "Only", multiple: true, scopes: ["online", "seniors", "rich"] },
    ],
  })
  const [role, more] = bars(panel)

  assert.equal(role.getAttribute("aria-label"), "Role")
  assert.equal(text(role.querySelector(".dp-scope-label")), "Role")
  assert.equal(role.querySelector(".dp-scope-label").getAttribute("aria-hidden"), "true")
  assert.deepEqual(pills(role), ["*Everyone", "Admins"])
  assert.deepEqual(pills(more), ["Online", "Seniors", "Rich"])

  await click(panel, more, "Rich")
  await click(panel, more, "Online")
  assert.equal(sent(), "GET /api/users?scope=online%2Crich&page_size=5")
  assert.deepEqual(pills(more), ["*Online", "Seniors", "*Rich"])

  // The scopes of the groups go into one request.
  await click(panel, role, "Admins")
  assert.equal(sent(), "GET /api/users?scope=admins%2Conline%2Crich&page_size=5")

  await click(panel, more, "Rich")
  assert.equal(sent(), "GET /api/users?scope=admins%2Conline&page_size=5")
  assert.deepEqual(pills(more), ["*Online", "Seniors", "Rich"])
})

test("sets the filters of a scope, and offers no filter of their fields", async () => {
  history.replaceState(null, "", "/?users.filter.status=offline&users.filter.age=55")
  const panel = await mount(
    "/api/users",
    {
      ...config,
      urlState: true,
      filterFields: ["status", "is_admin", "age"],
      scopes: [
        { name: "admins", filters: { is_admin: true } },
        { name: "busy_admins", filters: { is_admin: true, status: "busy" } },
      ],
    },
    named,
  )
  const [group] = bars(panel)

  // A filter of the address for a field of a scope does not count.
  assert.equal(sent(), "GET /api/users?age=55&page_size=5")
  const labels = [...panel.querySelectorAll(".dp-filters label")].map(text)
  assert.deepEqual(labels, ["Age"])
  assert.ok(panel.querySelector(".dp-filter-add") === null, "no more filters to add")

  await click(panel, group, "Busy Admins")
  assert.equal(sent(), "GET /api/users?age=55&is_admin=true&status=busy&page_size=5")

  await click(panel, panel.querySelector(".dp-filters"), "Clear")
  assert.equal(sent(), "GET /api/users?is_admin=true&status=busy&page_size=5")
  assert.deepEqual(pills(group), ["All", "Admins", "*Busy Admins"], "the scope stays")
  assert.ok(rows(panel).length > 0)
  assert.ok(rows(panel).every((row) => text(row.querySelector("td:nth-child(3)")) === "Busy"))
})

test("asks for the range of a scope, for a field that has one value for the user", async () => {
  const panel = await mount("/api/users", {
    listFields: ["login", "age"],
    pagination: { pageSize: 5 },
    scopes: [
      { name: "thirties", filters: { age: [30, 39] } },
      { name: "seniors", filters: { age: [50, null] } },
    ],
  })
  const [group] = bars(panel)
  const ages = () => rows(panel).map((row) => Number(text(row.querySelector("td:nth-child(2)"))))

  await click(panel, group, "Thirties")
  assert.equal(sent(), "GET /api/users?age_gte=30&age_lte=39&page_size=5")
  assert.equal(ages().length, 5)
  assert.ok(ages().every((age) => age >= 30 && age <= 39))

  await click(panel, group, "Seniors")
  assert.equal(sent(), "GET /api/users?age_gte=50&page_size=5")
  assert.ok(ages().every((age) => age >= 50))
})

test("asks for the range of a scope before the first record tells the fields", async () => {
  const panel = await mount("/api/users", {
    schema: false,
    pagination: { pageSize: 5 },
    scopes: [{ scopes: [{ name: "thirties", filters: { age: [30, 39] } }], default: "thirties" }],
  })

  assert.deepEqual(
    mock.calls.map((call) => call.path),
    ["/api/users?age_gte=30&age_lte=39&page_size=5"],
  )
  assert.equal(count(panel), "5 of 11 total")
})

test("lists the filters that no scope sets", async () => {
  const panel = await mount("/api/users", {
    ...config,
    filterFields: ["status", "is_admin", "age"],
    scopes: [{ name: "admins", filters: { is_admin: true } }],
  })

  await addFilter(panel, "Status")
  const box = panel.querySelector(".dp-filter-add")
  box.querySelector("input").click()
  await panel.updateComplete
  assert.deepEqual([...box.querySelectorAll("[role=option]")].map(text), ["Age"])
})

test("filters in the browser by a scope, and asks the API for a scope that it must read", async () => {
  const panel = await mount("/api/plain/users", {
    schema: false,
    clientSide: true,
    fields: ["login", "is_admin", "age"],
    pagination: { pageSize: 5 },
    scopes: [
      {
        multiple: true,
        scopes: [{ name: "admins", filters: { is_admin: true } }, "seniors"],
      },
    ],
  })
  const [group] = bars(panel)
  const calls = mock.calls.length
  await click(panel, footer(panel), "2")

  await click(panel, group, "Admins")
  assert.equal(mock.calls.length, calls, "no request")
  assert.equal(rows(panel).length, 5)
  assert.ok(rows(panel).every(admin))
  assert.equal(text(panel.querySelector("[aria-current=page]")), "1")

  await click(panel, group, "Seniors")
  assert.equal(mock.calls.length, calls + 1)
  assert.equal(sent(), "GET /api/plain/users?scope=seniors")
  assert.deepEqual(pills(group), ["*Admins", "*Seniors"])
  assert.ok(rows(panel).length > 0)
  for (const row of rows(panel)) {
    assert.ok(admin(row))
    assert.ok(Number(text(row.querySelector("td:nth-child(3)"))) >= 50)
  }

  await click(panel, group, "Admins")
  assert.equal(mock.calls.length, calls + 1, "the list of the API is the same")
  assert.ok(rows(panel).some((row) => !admin(row)))
})

test("starts with the scopes that the address of the page has", async () => {
  history.replaceState(null, "", "/?users.scope=online,nothing&users.scope.more=rich,seniors")
  const panel = await mount(
    "/api/users",
    {
      ...config,
      urlState: true,
      scopes: [
        { scopes: ["admins", "online"] },
        { name: "more", multiple: true, scopes: ["seniors", "rich"] },
      ],
    },
    named,
  )
  const [first, more] = bars(panel)

  assert.equal(sent(), "GET /api/users?scope=online%2Cseniors%2Crich&page_size=5")
  assert.deepEqual(pills(first), ["All", "Admins", "*Online"])
  assert.deepEqual(pills(more), ["*Seniors", "*Rich"])
})

test("keeps the scopes in the address, but for those that a group starts with", async () => {
  history.replaceState(null, "", "/?tab=2")
  const panel = await mount(
    "/api/users",
    {
      ...config,
      urlState: true,
      scopes: [
        { scopes: ["admins", "online"], default: "online" },
        { name: "more", multiple: true, scopes: ["seniors", "rich"] },
      ],
    },
    named,
  )
  const [first, more] = bars(panel)
  assert.equal(location.search, "?tab=2")

  await click(panel, first, "Admins")
  assert.equal(location.search, "?tab=2&users.scope=admins")
  await click(panel, more, "Rich")
  await click(panel, more, "Seniors")
  assert.equal(location.search, "?tab=2&users.scope=admins&users.scope.more=seniors%2Crich")

  // The group starts with a scope: an empty value says that the user took it off.
  await click(panel, first, "All")
  assert.equal(location.search, "?tab=2&users.scope=&users.scope.more=seniors%2Crich")
  await click(panel, first, "Online")
  await click(panel, more, "Rich")
  await click(panel, more, "Seniors")
  assert.equal(location.search, "?tab=2")
})

test("reads from the address that the user took the first scope off", async () => {
  history.replaceState(null, "", "/?users.scope=")
  const panel = await mount(
    "/api/users",
    { ...config, urlState: true, scopes: [{ scopes: ["admins", "online"], default: "online" }] },
    named,
  )

  assert.equal(sent(), "GET /api/users?page_size=5")
  assert.deepEqual(pills(bars(panel)[0]), ["*All", "Admins", "Online"])
})

test("says the scopes in the words of the panel", async () => {
  const panel = await mount("/api/users", {
    ...config,
    words: { All: "Alle", Scopes: "Bereiche" },
    scopes: ["admins"],
  })
  const [group] = bars(panel)

  assert.equal(group.getAttribute("aria-label"), "Bereiche")
  assert.deepEqual(pills(group), ["*Alle", "Admins"])
})

test("shows no scopes for one record, and for a form alone", async () => {
  const one = await mount("/api/account", { scopes: ["admins"] })
  assert.ok(one.querySelector(".dp-view dd"))
  assert.ok(one.querySelector(".dp-scopes") === null)
  assert.equal(sent(), "GET /api/account")

  const form = await mount("/api/users", { mode: "create", scopes: ["admins"] })
  assert.ok(form.querySelector("form"))
  assert.ok(form.querySelector(".dp-scopes") === null)
})

// Take the file that the panel gives to the user, in place of a download.
function downloads(t) {
  t.mock.method(URL, "createObjectURL", () => "blob:test")
  t.mock.method(URL, "revokeObjectURL", () => {})
  t.mock.method(HTMLAnchorElement.prototype, "click", () => {})
}

test("gives the scopes to the list of an export", async (t) => {
  downloads(t)
  const panel = await mount("/api/users", {
    ...config,
    canExport: true,
    scopes: [{ scopes: ["admins", "online"], default: "admins" }],
  })
  let exported = null
  panel.addEventListener("dp-export", (event) => (exported = event.detail.records))
  mock.calls.length = 0

  await click(panel, header(panel), "Export")
  assert.deepEqual(
    mock.calls.map((call) => call.path),
    [1, 2, 3].map((page) => `/api/users?scope=admins&page=${page}&page_size=5`),
  )
  assert.equal(exported.length, 12)
  assert.ok(exported.every((record) => record.is_admin))
})

test("loads the list again when the first record makes the filter of a scope one of the browser", async () => {
  // With no schema and no fields, the API gets the filter of the scope with the first request.
  const panel = await mount("/api/users", {
    schema: false,
    clientSide: true,
    pagination: { pageSize: 5 },
    scopes: [{ scopes: [{ name: "busy", filters: { status: "busy" } }], default: "busy" }],
  })
  const [group] = bars(panel)
  const paths = mock.calls.map((call) => call.path)

  assert.equal(paths[0], "/api/users?status=busy")
  assert.ok(!paths.at(-1).includes("status="), "the list of all the records")
  assert.equal(count(panel), "5 of 14 total")

  // The filter is now one of the browser: the scope goes off with no request.
  const calls = mock.calls.length
  await click(panel, group, "Busy")
  assert.equal(mock.calls.length, calls)
  assert.equal(count(panel), "5 of 57 total")
  await click(panel, group, "Busy")
  assert.equal(count(panel), "5 of 14 total")
})

test("does not take the old list for that of a scope whose load failed", async (t) => {
  downloads(t)
  let down = false
  const api = (url, init) =>
    down
      ? Promise.resolve({ ok: false, status: 503, statusText: "Down", text: async () => "" })
      : fetch(url, init)
  const panel = await mount("/api/plain/users", {
    schema: false,
    clientSide: true,
    canExport: true,
    fetch: api,
    fields: ["login", "is_admin", "age"],
    pagination: { pageSize: 5 },
    scopes: ["admins"],
  })
  const [group] = bars(panel)
  let exported = null
  panel.addEventListener("dp-export", (event) => (exported = event.detail.records))

  down = true
  await click(panel, group, "Admins")
  assert.ok(panel.querySelector(".dp-alert-error"))
  assert.deepEqual(pills(group), ["All", "*Admins"])

  // The browser has the list of all the users. A file of it would not be one of the admins.
  await click(panel, header(panel), "Export")
  assert.equal(exported, null)
  assert.ok(panel.querySelector(".dp-alert-error"))

  // The next change of the list asks the API again.
  down = false
  panel.querySelector("th .dp-sort").click()
  await click(panel, header(panel), "Export")
  assert.equal(sent(), "GET /api/plain/users?scope=admins")
  assert.equal(exported.length, 12)
  assert.ok(exported.every((record) => record.is_admin))
  assert.ok(rows(panel).every(admin))
})

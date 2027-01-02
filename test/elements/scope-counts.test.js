import assert from "node:assert/strict"
import { test } from "node:test"

import {
  createMockApi,
  header,
  hold,
  mock,
  mount,
  rows,
  settle,
  text,
  tick,
} from "../support/panel.js"

const bars = (panel) => [
  ...panel.querySelectorAll(":scope > .dp-body > .dp-scopes > .dp-scope-group"),
]
// The buttons of the panel, with a mark on those that are pressed.
const pills = (panel) =>
  bars(panel).map((group) =>
    [...group.querySelectorAll("button")].map(
      (pill) => (pill.getAttribute("aria-pressed") === "true" ? "*" : "") + text(pill),
    ),
  )
// A press on a scope by its name. Null: the choice for all the records.
const press = async (panel, name, group = 0) => {
  const selector = name === null ? "[data-action=all-scopes]" : `[data-scope="${name}"]`
  bars(panel)[group].querySelector(selector).click()
  await settle(panel)
}
const search = async (panel, value, wait = settle) => {
  const input = header(panel).querySelector("input[type=search]")
  input.value = value
  input.dispatchEvent(new Event("change", { bubbles: true }))
  await wait(panel)
}
const requests = (from = 0) => mock.calls.slice(from).map((call) => `${call.method} ${call.path}`)
const config = {
  listFields: ["login", "is_admin", "status"],
  pagination: { pageSize: 5 },
  locale: "en-US",
  scopes: ["admins", "online"],
}

test("shows no count with no `scopeCounts`, and asks nothing for it", async () => {
  const panel = await mount("/api/users", config)

  assert.deepEqual(pills(panel), [["*All", "Admins", "Online"]])
  assert.deepEqual(requests(), ["OPTIONS /api/users", "GET /api/users?page_size=5"])
})

test("asks for the smallest page of each scope, and shows its count", async () => {
  const panel = await mount("/api/users", { ...config, scopeCounts: true })

  assert.deepEqual(pills(panel), [["*All (57)", "Admins (12)", "Online (14)"]])
  // The scope that is on has the count of the list: no request for it.
  assert.deepEqual(requests(2).sort(), [
    "GET /api/users?scope=admins&page=1&page_size=1",
    "GET /api/users?scope=online&page=1&page_size=1",
  ])
  const pill = bars(panel)[0].querySelector("[data-scope=admins]")
  assert.equal(pill.querySelector(".dp-scope-count").textContent, "(12)")

  let before = mock.calls.length
  await press(panel, "admins")
  assert.deepEqual(pills(panel), [["All (57)", "*Admins (12)", "Online (14)"]])
  assert.deepEqual(requests(before).sort(), [
    "GET /api/users?page=1&page_size=1",
    "GET /api/users?scope=admins&page_size=5",
    "GET /api/users?scope=online&page=1&page_size=1",
  ])

  // The counts are of the list that the search gives.
  before = mock.calls.length
  await search(panel, "alice")
  assert.deepEqual(pills(panel), [["All (7)", "*Admins (2)", "Online (2)"]])
  assert.deepEqual(requests(before).sort(), [
    "GET /api/users?search=alice&page=1&page_size=1",
    "GET /api/users?search=alice&scope=admins&page_size=5",
    "GET /api/users?search=alice&scope=online&page=1&page_size=1",
  ])
})

test("counts the list that a press on the scope shows, with the other groups as they are", async () => {
  const panel = await mount("/api/users", {
    ...config,
    scopeCounts: true,
    scopes: [
      { name: "role", scopes: ["admins"], all: "Everyone" },
      { name: "more", multiple: true, scopes: ["online", "seniors"] },
    ],
  })
  assert.deepEqual(pills(panel), [
    ["*Everyone (57)", "Admins (12)"],
    ["Online (14)", "Seniors (22)"],
  ])

  await press(panel, "online", 1)
  assert.deepEqual(pills(panel), [
    ["*Everyone (14)", "Admins (3)"],
    ["*Online (14)", "Seniors (6)"],
  ])

  await press(panel, "admins")
  assert.deepEqual(pills(panel), [
    ["Everyone (14)", "*Admins (3)"],
    ["*Online (3)", "Seniors (1)"],
  ])
  assert.equal(rows(panel).length, 3)
})

test("shows no count of another list while the new counts are on their way", async () => {
  const panel = await mount("/api/users", { ...config, scopeCounts: true })
  const small = (call) => call.path.endsWith("page_size=1")

  // The same lists again: the counts stay until the new ones come.
  mock.api.users[1].is_admin = true
  let release = hold(small)
  panel.refresh()
  await tick(panel, 10)
  assert.deepEqual(pills(panel), [["*All (57)", "Admins (12)", "Online (14)"]])
  release()
  await settle(panel)
  assert.deepEqual(pills(panel), [["*All (57)", "Admins (13)", "Online (14)"]])

  // Other lists: the scopes that are off have no count until their own comes.
  release = hold(small)
  await search(panel, "alice", (node) => tick(node, 10))
  assert.equal(rows(panel).length, 5)
  assert.deepEqual(pills(panel), [["*All (7)", "Admins", "Online"]])
  release()
  await settle(panel)
  assert.deepEqual(pills(panel), [["*All (7)", "Admins (2)", "Online (2)"]])
})

test("reads the counts of the scopes from the response of the list", async () => {
  const panel = await mount("/api/users?totals=1", { ...config, scopeCounts: "scope_counts" })

  assert.deepEqual(pills(panel), [["*All (57)", "Admins (12)", "Online (14)"]])
  assert.deepEqual(requests(), ["OPTIONS /api/users", "GET /api/users?totals=1&page_size=5"])

  await search(panel, "alice")
  assert.deepEqual(pills(panel), [["*All (7)", "Admins (2)", "Online (2)"]])

  // A key that the response does not have gives no count.
  const none = await mount("/api/users?totals=1", { ...config, scopeCounts: "counts.scopes" })
  assert.deepEqual(pills(none), [["*All", "Admins", "Online"]])
})

test("asks an endpoint for the counts, with the search and the scopes of the list", async () => {
  const panel = await mount("/api/users", {
    ...config,
    scopeCounts: { src: "/api/users/scope_counts" },
  })
  const asked = () => requests().filter((call) => call.includes("scope_counts"))

  assert.deepEqual(pills(panel), [["*All (57)", "Admins (12)", "Online (14)"]])
  assert.deepEqual(asked(), ["GET /api/users/scope_counts"])

  await search(panel, "alice")
  await press(panel, "online")
  assert.deepEqual(pills(panel), [["All (7)", "Admins (2)", "*Online (2)"]])
  assert.deepEqual(asked().slice(1), [
    "GET /api/users/scope_counts?search=alice",
    "GET /api/users/scope_counts?search=alice&scope=online",
  ])
})

test("shows no count when the endpoint fails, and says nothing of it", async () => {
  const errors = []
  const panel = await mount(
    "/api/users",
    { ...config, scopeCounts: { src: "/api/nothing", key: "counts" } },
    (node) => node.addEventListener("dp-error", (event) => errors.push(event.detail.error)),
  )

  assert.deepEqual(pills(panel), [["*All", "Admins", "Online"]])
  assert.ok(panel.querySelector(".dp-alert") === null)
  assert.deepEqual(errors, [])
  assert.equal(rows(panel).length, 5)
})

test("takes no count from the answer of an endpoint that fails", async () => {
  mock.api = createMockApi()
  mock.api.handle = ((handle) => (request) =>
    new URL(request.url).pathname === "/api/users/scope_counts"
      ? new Response(JSON.stringify({ all: 1, admins: 2, online: 3 }), { status: 500 })
      : handle(request))(mock.api.handle)
  const panel = await mount("/api/users", {
    ...config,
    scopeCounts: { src: "/api/users/scope_counts" },
  })

  assert.deepEqual(pills(panel), [["*All", "Admins", "Online"]])
})

test("shows no count of an endpoint for another list while the new counts are on their way", async () => {
  const panel = await mount("/api/users", {
    ...config,
    scopeCounts: { src: "/api/users/scope_counts" },
  })
  const counts = (call) => call.path.includes("scope_counts")

  // The same list again: the counts stay until the new ones come.
  mock.api.users[1].is_admin = true
  let release = hold(counts)
  panel.refresh()
  await tick(panel, 10)
  assert.deepEqual(pills(panel), [["*All (57)", "Admins (12)", "Online (14)"]])
  release()
  await settle(panel)
  assert.deepEqual(pills(panel), [["*All (57)", "Admins (13)", "Online (14)"]])

  release = hold(counts)
  await search(panel, "alice", (node) => tick(node, 10))
  assert.equal(rows(panel).length, 5)
  assert.deepEqual(pills(panel), [["*All", "Admins", "Online"]])
  release()
  await settle(panel)
  assert.deepEqual(pills(panel), [["*All (7)", "Admins (2)", "Online (2)"]])
})

test("counts in the browser the scopes that set filters of a list in the browser", async () => {
  const panel = await mount("/api/plain/users", {
    schema: false,
    clientSide: true,
    scopeCounts: true,
    locale: "en-US",
    fields: ["login", "is_admin", "age"],
    pagination: { pageSize: 5 },
    scopes: [
      {
        multiple: true,
        scopes: [
          { name: "admins", filters: { is_admin: true } },
          { name: "twenties", filters: { age: [20, 29] } },
          "rich",
        ],
      },
    ],
  })
  const calls = mock.calls.length

  // The scope that only the API knows is of a list that the panel does not have.
  assert.deepEqual(pills(panel), [["Admins (12)", "Twenties (12)", "Rich"]])

  await press(panel, "admins")
  assert.deepEqual(pills(panel), [["*Admins (12)", "Twenties (3)", "Rich"]])
  await search(panel, "alice")
  assert.deepEqual(pills(panel), [["*Admins (2)", "Twenties (1)", "Rich"]])
  assert.equal(mock.calls.length, calls, "no request")

  // The list of the API is now that of the scope: the counts are of it.
  await search(panel, "")
  await press(panel, "rich")
  assert.deepEqual(pills(panel), [["*Admins (5)", "Twenties (0)", "*Rich (5)"]])
})

test("keeps apart the counts of two fields of a list in the browser that have one parameter", async () => {
  const panel = await mount("/api/plain/users", {
    schema: false,
    clientSide: true,
    scopeCounts: true,
    locale: "en-US",
    fields: ["login", "status"],
    fieldConfig: { login: { filterParam: "q" }, status: { filterParam: "q" } },
    pagination: { pageSize: 5 },
    scopes: [
      { name: "online", filters: { status: "online" } },
      { name: "named", filters: { login: "online" } },
    ],
  })
  assert.deepEqual(pills(panel), [["*All (57)", "Online (14)", "Named (0)"]])

  // The two lists have one query, but not the same records.
  await press(panel, "online")
  assert.deepEqual(pills(panel), [["All (57)", "*Online (14)", "Named (0)"]])
  await press(panel, "named")
  assert.deepEqual(pills(panel), [["All (57)", "Online (14)", "*Named (0)"]])
})

test("shows no count for an API that does not count its records", async () => {
  const panel = await mount("/api/drf/users/?paging=cursor", {
    ...config,
    scopeCounts: true,
    pagination: { pageSize: 5, params: { cursor: "cursor" } },
  })

  assert.equal(rows(panel).length, 5)
  assert.deepEqual(pills(panel), [["*All", "Admins", "Online"]])
})

test("shows a large count in the form of the locale", async () => {
  mock.api = createMockApi({ users: 6000 })
  const panel = await mount("/api/users", { ...config, locale: "de-DE", scopeCounts: true })

  assert.deepEqual(pills(panel), [["*All (6.000)", "Admins (1.200)", "Online (1.500)"]])
})

test("takes no count while the panel is out of the page, and asks when it returns", async () => {
  const panel = await mount("/api/users", { ...config, scopeCounts: true })
  const small = (call) => call.path.endsWith("page_size=1")

  const release = hold(small)
  await search(panel, "alice", (node) => tick(node, 10))
  panel.remove()
  release()
  await tick(panel, 10)
  assert.deepEqual(pills(panel), [["*All (7)", "Admins", "Online"]])

  const before = mock.calls.length
  document.body.append(panel)
  await settle(panel)
  assert.deepEqual(pills(panel), [["*All (7)", "Admins (2)", "Online (2)"]])
  assert.equal(requests(before).length, 2)

  // A panel that has its counts asks nothing when it returns.
  panel.remove()
  document.body.append(panel)
  await settle(panel)
  assert.equal(requests(before).length, 2)
})

// The API refuses the requests for a list that the test names.
const refuse = (wanted) => {
  mock.api = createMockApi()
  mock.api.handle = ((handle) => (request) =>
    wanted(new URL(request.url).search)
      ? new Response(JSON.stringify({ detail: "Down" }), { status: 500 })
      : handle(request))(mock.api.handle)
}

test("shows no count of the list of another scope while a list loads, or after it fails", async () => {
  refuse((query) => query.includes("scope=online&page_size=5") || query.includes("search=bob"))
  const panel = await mount("/api/users", { ...config, scopeCounts: true })

  // The list of the scope is on its way: each scope keeps the count of its own list.
  const release = hold((call) => call.path.endsWith("scope=admins&page_size=5"))
  bars(panel)[0].querySelector("[data-scope=admins]").click()
  await tick(panel, 10)
  assert.equal(rows(panel).length, 5)
  assert.deepEqual(pills(panel), [["All (57)", "*Admins (12)", "Online (14)"]])
  release()
  await settle(panel)
  assert.deepEqual(pills(panel), [["All (57)", "*Admins (12)", "Online (14)"]])

  // The list of this scope did not come: the list that shows is still that of the admins.
  await press(panel, "online")
  assert.ok(panel.querySelector(".dp-alert"))
  assert.deepEqual(pills(panel), [["All (57)", "Admins (12)", "*Online (14)"]])

  // Nothing tells the counts of a search that failed.
  await search(panel, "bob")
  assert.deepEqual(pills(panel), [["All", "Admins", "*Online"]])
})

test("shows no count by name after the load of another list fails", async () => {
  const counts = [
    { scopeCounts: "scope_counts" },
    { scopeCounts: { src: "/api/users/scope_counts" } },
  ]
  for (const option of counts) {
    refuse((query) => query.includes("search=bob"))
    const src = option.scopeCounts.src ? "/api/users" : "/api/users?totals=1"
    const panel = await mount(src, { ...config, ...option })
    assert.deepEqual(pills(panel), [["*All (57)", "Admins (12)", "Online (14)"]])

    // They stay while the new list loads.
    const release = hold((call) => call.path.includes("search=alice"))
    await search(panel, "alice", (node) => tick(node, 10))
    assert.deepEqual(pills(panel), [["*All (57)", "Admins (12)", "Online (14)"]])
    release()
    await settle(panel)
    assert.deepEqual(pills(panel), [["*All (7)", "Admins (2)", "Online (2)"]])

    await search(panel, "bob")
    assert.ok(panel.querySelector(".dp-alert"))
    assert.deepEqual(pills(panel), [["*All", "Admins", "Online"]])

    // The list comes again: so do its counts.
    await search(panel, "alice")
    assert.deepEqual(pills(panel), [["*All (7)", "Admins (2)", "Online (2)"]])
    panel.remove()
  }
})

test("asks for no count of a scope when the API does not count its records", async () => {
  const panel = await mount("/api/drf/users/?paging=cursor", {
    ...config,
    scopeCounts: true,
    pagination: { pageSize: 5, params: { cursor: "cursor" } },
  })
  const lists = () => requests().filter((call) => call.startsWith("GET"))

  assert.equal(lists().length, 1)
  await press(panel, "admins")
  assert.deepEqual(pills(panel), [["All", "*Admins", "Online"]])
  assert.equal(lists().length, 2)
})

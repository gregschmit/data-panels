import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

import {
  button,
  change,
  click,
  footer,
  header,
  mock,
  mount,
  rows,
  sent,
  settle,
  text,
} from "../support/panel.js"

const named = (panel) => (panel.id = "users")

afterEach(() => history.replaceState(null, "", "/"))

test("starts with the list that the address of the page describes", async () => {
  history.replaceState(
    null,
    "",
    "/people?users.page=2&users.size=5&users.sort=-login&users.search=a&users.filter.is_admin=false",
  )
  const panel = await mount(
    "/api/users",
    { urlState: true, pagination: { pageSize: [10, 5] }, filterFields: ["is_admin"] },
    named,
  )

  assert.equal(sent(), "GET /api/users?ordering=-login&search=a&is_admin=false&page=2&page_size=5")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "2")
  assert.equal(header(panel).querySelector("input").value, "a")
  assert.ok(panel.querySelector(".dp-filters"), "the filters show, because one is set")
})

test("puts each change of the list in the address, with no entry in the history", async () => {
  history.replaceState(null, "", "/people?tab=2#top")
  const entries = history.length
  const panel = await mount("/api/users", { urlState: true, pagination: { pageSize: 5 } }, named)
  assert.equal(location.search, "?tab=2", "nothing to say of the first list")

  await click(panel, footer(panel), "2")
  assert.equal(location.search, "?tab=2&users.page=2")

  panel.querySelector("th button, th [role=button], th").click()
  await settle(panel)
  await change(panel, header(panel).querySelector("input"), "bo")
  const params = new URLSearchParams(location.search)
  assert.equal(params.get("tab"), "2")
  assert.equal(params.get("users.page"), null, "a new search starts at the first page")
  assert.equal(params.get("users.search"), "bo")
  assert.equal(location.hash, "#top")
  assert.equal(location.pathname, "/people")
  assert.equal(history.length, entries)
})

test("says in the address that the user took the first order away", async () => {
  const panel = await mount("/api/users", { urlState: "u", initialSort: "login" })
  assert.equal(location.search, "")

  // Ascending, then descending, then no order.
  const sort = () => button(panel.querySelector("thead"), "Login")
  sort().click()
  await settle(panel)
  assert.equal(location.search, "?u.sort=-login")
  sort().click()
  await settle(panel)
  assert.equal(location.search, "?u.sort=")

  // A panel that starts from this address has no order.
  panel.remove()
  await mount("/api/users", { urlState: "u", initialSort: "login" })
  assert.equal(sent(), "GET /api/users")
})

test("takes from the address only what the panel offers", async () => {
  history.replaceState(null, "", "/?size=100000&filter.secret=1&search=x&page=3")
  await mount("/api/users", {
    urlState: true,
    searchable: false,
    pagination: { pageSize: [10, 5] },
  })

  assert.equal(sent(), "GET /api/users?page=3&page_size=10")
})

test("does not use the address for a source that the panel gets later", async () => {
  history.replaceState(null, "", "/?users.page=3")
  const panel = await mount("/api/users", { urlState: true }, named)
  assert.equal(sent(), "GET /api/users?page=3")

  panel.src = "/api/teams"
  await settle(panel)
  assert.equal(sent(), "GET /api/teams")
  assert.equal(location.search, "")
})

test("keeps the list in the address when it works in the browser", async () => {
  const panel = await mount("/api/users", {
    urlState: "p",
    clientSide: true,
    pagination: { pageSize: 5 },
  })
  const requests = mock.calls.length

  await click(panel, footer(panel), "2")
  assert.equal(location.search, "?p.page=2")
  assert.equal(mock.calls.length, requests)

  panel.remove()
  const again = await mount("/api/users", {
    urlState: "p",
    clientSide: true,
    pagination: { pageSize: 5 },
  })
  assert.equal(text(again.querySelector("[aria-current=page]")), "2")
  assert.equal(rows(again).length, 5)
})

test("leaves the address alone without the option", async () => {
  history.replaceState(null, "", "/?page=3")
  const panel = await mount("/api/users", { pagination: { pageSize: 5 } })
  assert.equal(sent(), "GET /api/users?page_size=5")

  await click(panel, footer(panel), "2")
  assert.equal(location.search, "?page=3")
})

test("uses a filter of the address for a field that the first record makes known", async () => {
  history.replaceState(null, "", "/?p.filter.login=bob2")
  const config = { schema: false, urlState: "p", filterFields: ["login"] }
  const panel = await mount("/api/users", config)

  assert.deepEqual(
    mock.calls.map((call) => call.path),
    ["/api/users", "/api/users?login=bob2"],
    "the first record tells the fields, then the filter goes to the server",
  )
  assert.equal(rows(panel).length, 1)
  assert.equal(panel.querySelector(".dp-filters input").value, "bob2")
  assert.equal(location.search, "?p.filter.login=bob2")

  panel.remove()
  const local = await mount("/api/plain/users", { ...config, clientSide: true })
  assert.equal(mock.calls.length, 1, "in the browser, one request is enough")
  assert.equal(rows(local).length, 3, "each login with these letters in it")
  assert.equal(location.search, "?p.filter.login=bob2")
})

test("takes from the address only an order that the panel offers", async () => {
  history.replaceState(null, "", "/?p.sort=-secret,age")
  const panel = await mount("/api/users", { urlState: "p" })
  assert.equal(sent(), "GET /api/users?ordering=age")

  panel.remove()
  history.replaceState(null, "", "/?p.sort=-age")
  await mount("/api/users", { urlState: "p", sortable: false })
  assert.equal(sent(), "GET /api/users")
})

test("says in the address that the user went back from a later first page", async () => {
  const config = { urlState: "p", pagination: { pageSize: 5, initialPage: 3 } }
  const panel = await mount("/api/users", config)
  assert.equal(location.search, "", "nothing to say of the first list")

  await click(panel, footer(panel), "1")
  assert.equal(location.search, "?p.page=1")

  panel.remove()
  const again = await mount("/api/users", config)
  assert.equal(text(again.querySelector("[aria-current=page]")), "1")
})

test("keeps a range of the address for a field whose type only a record tells", async () => {
  const config = {
    schema: false,
    urlState: "p",
    fields: ["id", "login", "age"],
    filterFields: ["age"],
    fieldConfig: { age: { filter: "range" } },
  }
  history.replaceState(null, "", "/?p.filter.age=30..40")
  const panel = await mount("/api/users", config)

  assert.equal(sent(), "GET /api/users?age_gte=30&age_lte=40")
  assert.ok(rows(panel).length > 0)
  assert.equal(location.search, "?p.filter.age=30..40")
})

test("leaves out an end of a range of the address that its input cannot show", async () => {
  const config = { urlState: "p", clientSide: true, filterFields: ["age", "created_at"] }
  const ends = (panel, name) =>
    [...panel.querySelectorAll(`[data-filter=${name}] input`)].map((input) => input.value)

  history.replaceState(
    null,
    "",
    "/?p.filter.age=bad..30&p.filter.created_at=2026-02-30..2026-01-03",
  )
  const panel = await mount("/api/users", config)
  assert.deepEqual(ends(panel, "age"), ["", "30"])
  assert.deepEqual(ends(panel, "created_at"), ["", "2026-01-03"])
  assert.equal(location.search, "?p.filter.age=..30&p.filter.created_at=..2026-01-03")
  assert.ok(rows(panel).length > 0)

  // Two ends with no value are no filter.
  panel.remove()
  history.replaceState(null, "", "/?p.filter.age=..")
  const none = await mount("/api/users", config)
  assert.equal(none.querySelector(".dp-filters"), null)
  assert.equal(location.search, "")
})

test("takes from the address an order by a field that only a record makes known", async () => {
  history.replaceState(null, "", "/?p.sort=-age")
  await mount("/api/users", { schema: false, urlState: "p", sortable: true, listFields: ["login"] })

  assert.equal(sent(), "GET /api/users?ordering=-age")
  assert.equal(location.search, "?p.sort=-age")
})

test("forgets with Clear a filter of the address that waits for its field", async () => {
  history.replaceState(null, "", "/?p.filter.login=nobody&p.filter.age=30")
  const panel = await mount("/api/users", {
    schema: false,
    urlState: "p",
    listFields: ["login"],
    filterFields: ["login", "age"],
  })
  assert.equal(sent(), "GET /api/users?login=nobody")
  assert.equal(rows(panel).length, 0)

  await click(panel, panel.querySelector(".dp-filters"), "Clear")
  assert.equal(sent(), "GET /api/users")
  assert.equal(location.search, "")
})

test("holds a range of the address until a record tells the type of its field", async () => {
  const config = {
    schema: false,
    urlState: "p",
    fields: ["id", "login", "age", "created_at"],
    filterFields: ["age", "created_at"],
    fieldConfig: { age: { filter: "range" }, created_at: { filter: "range" } },
  }
  history.replaceState(
    null,
    "",
    "/?p.filter.age=bad..30&p.filter.created_at=2026-01-01..2026-01-03",
  )
  const panel = await mount("/api/users", config)

  // The first request has no filter. The second has the ends as the types ask for them.
  const [first, second] = mock.calls.map((call) => new URL(call.path, location.href).searchParams)
  assert.equal(mock.calls.length, 2)
  assert.equal([...first.keys()].length, 0)
  assert.deepEqual(Object.fromEntries(second), {
    age_lte: "30",
    created_at_gte: new Date(2026, 0, 1).toISOString(),
    created_at_lte: new Date(2026, 0, 3, 23, 59, 59, 999).toISOString(),
  })
  assert.equal(panel.querySelector("[data-filter=age] input").value, "")
  assert.equal(location.search, "?p.filter.age=..30&p.filter.created_at=2026-01-01..2026-01-03")

  // A refresh asks for the same records.
  await panel.refresh()
  assert.equal(mock.calls.at(-1).path, mock.calls.at(-2).path)
})

test("cleans a value of the address when a record makes its filter a range", async () => {
  history.replaceState(null, "", "/?p.filter.age=bad..30")
  const panel = await mount("/api/plain/users", {
    schema: false,
    urlState: "p",
    clientSide: true,
    fields: ["id", "age"],
    filterFields: ["age"],
  })

  const ends = [...panel.querySelectorAll("[data-filter=age] input")].map((input) => input.value)
  assert.deepEqual(ends, ["", "30"])
  assert.ok(rows(panel).length > 0)
  assert.equal(location.search, "?p.filter.age=..30")
})

test("keeps a choice in the address by its value, not by its place in the list", async () => {
  const config = { urlState: "p", filterFields: ["status"] }
  const panel = await mount("/api/users", config)
  await click(panel, header(panel), "Filters")
  await click(panel, panel.querySelector(".dp-filter-add"), "Status")
  await change(panel, panel.querySelector(".dp-filters select"), "2")
  assert.equal(sent(), "GET /api/users?status=offline")
  assert.equal(location.search, "?p.filter.status=offline")

  // The address gives the same filter to a new panel, and its list shows the choice.
  panel.remove()
  const again = await mount("/api/users", config)
  assert.equal(sent(), "GET /api/users?status=offline")
  assert.equal(again.querySelector(".dp-filters select").value, "2")
  assert.equal(location.search, "?p.filter.status=offline")

  // A choice that the field does not have is no filter.
  again.remove()
  history.replaceState(null, "", "/?p.filter.status=gone")
  const none = await mount("/api/users", config)
  assert.equal(sent(), "GET /api/users")
  assert.equal(location.search, "")

  // In the browser, a choice with a blank value goes by its label.
  none.remove()
  history.replaceState(null, "", "/?p.filter.status=Unknown")
  const local = await mount("/api/users", { ...config, clientSide: true })
  assert.equal(local.querySelector(".dp-filters select").value, "0")
  assert.equal(location.search, "?p.filter.status=Unknown")
})

test("keeps no page in the address for a list with cursors", async () => {
  const panel = await mount("/api/drf/users/?paging=cursor", {
    schema: false,
    fields: ["id"],
    urlState: "p",
    pagination: { params: { cursor: "cursor" } },
  })

  await click(panel, footer(panel), "Next")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "2")
  assert.equal(location.search, "")
})

test("keeps a choice of the address when the first record makes the fields known", async () => {
  history.replaceState(null, "", "/?p.filter.status=offline")
  const options = [
    { value: null, label: "None" },
    { value: "online", label: "Online" },
    { value: "offline", label: "Offline" },
  ]
  const config = {
    schema: false,
    urlState: "p",
    fields: ["id", "login", "status"],
    filterFields: ["status"],
    fieldConfig: { status: { options } },
  }
  const panel = await mount("/api/users", config)

  assert.equal(sent(), "GET /api/users?status=offline")
  assert.equal(location.search, "?p.filter.status=offline")
  assert.equal(panel.querySelector(".dp-filters select").value, "2")

  // A request takes no blank value: the address cannot ask for the choice that has one.
  panel.remove()
  history.replaceState(null, "", "/?p.filter.status=None")
  const none = await mount("/api/users", config)
  assert.equal(sent(), "GET /api/users")
  assert.equal(location.search, "")
  assert.equal(none.querySelector(".dp-filters"), null)
})

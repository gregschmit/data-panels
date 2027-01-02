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

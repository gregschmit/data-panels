import assert from "node:assert/strict"
import { test } from "node:test"

import {
  button,
  cells,
  change,
  click,
  count,
  footer,
  header,
  mock,
  mount,
  rows,
  sent,
  settle,
  text,
  wait,
} from "../support/panel.js"

test("sorts and pages on the server", async () => {
  const panel = await mount("/api/users", { pagination: { pageSize: [5, 20] } })
  assert.equal(rows(panel).length, 5)

  await click(panel, panel.querySelector("thead"), "Age")
  assert.equal(sent(), "GET /api/users?ordering=age&page_size=5")
  assert.equal(panel.querySelector("th[aria-sort=ascending]").textContent.trim(), "Age")

  await click(panel, panel.querySelector("thead"), "Age")
  assert.equal(sent(), "GET /api/users?ordering=-age&page_size=5")
  assert.equal(cells(rows(panel)[0])[4], "69")

  await click(panel, footer(panel), "2")
  assert.equal(sent(), "GET /api/users?ordering=-age&page=2&page_size=5")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "2")

  await change(panel, panel.querySelector(".dp-page-size select"), "20")
  assert.equal(sent(), "GET /api/users?ordering=-age&page=1&page_size=20")
  assert.equal(rows(panel).length, 20)
})

test("has no sort buttons when the API cannot sort", async () => {
  const panel = await mount("/api/plain/users?limit=3", { schema: false })
  assert.equal(panel.querySelector("thead button"), null)
  assert.equal(panel.querySelector(".dp-search"), null)

  const forced = await mount("/api/plain/users?limit=3", { schema: false, sortable: true })
  assert.ok(button(forced.querySelector("thead"), "Login"))
})

test("goes to a page that has no link", async () => {
  const panel = await mount("/api/users", { pagination: { pageSize: 5 } })
  const pages = () => [...footer(panel).querySelectorAll(".dp-pages > *")].map(text)
  assert.deepEqual(pages().slice(0, 5), ["1", "2", "…", "12", ""])

  await change(panel, footer(panel).querySelector(".dp-jump"), "7")
  assert.equal(sent(), "GET /api/users?page=7&page_size=5")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "7")
  assert.equal(cells(rows(panel)[0])[0], "31")

  const requests = mock.calls.length
  await change(panel, footer(panel).querySelector(".dp-jump"), "99")
  assert.equal(mock.calls.length, requests, "a page that does not exist is not asked for")
})

test("searches on the server", async () => {
  const panel = await mount("/api/users", { pagination: { pageSize: 5 } })
  await click(panel, footer(panel), "2")

  await change(panel, panel.querySelector(".dp-search"), "bob")
  assert.equal(sent(), "GET /api/users?search=bob&page=1&page_size=5", "from the first page")
  assert.equal(count(panel), "5 of 7 Total")
  assert.ok(rows(panel).every((row) => cells(row)[1].startsWith("bob")))
})

test("waits for the user to stop typing before it searches", async () => {
  const panel = await mount("/api/users")
  const requests = mock.calls.length
  const search = panel.querySelector(".dp-search")

  for (const typed of ["c", "ca", "car"]) {
    search.value = typed
    search.dispatchEvent(new Event("input", { bubbles: true }))
    await wait(20)
  }
  assert.equal(mock.calls.length, requests)

  await wait(350)
  await settle(panel)
  assert.equal(mock.calls.length, requests + 1)
  assert.equal(sent(), "GET /api/users?search=car")
})

test("filters on the server with the fields that the configuration names", async () => {
  const panel = await mount("/api/users", { filterFields: ["status", "is_admin", "login"] })
  assert.equal(panel.querySelector(".dp-filters"), null)

  await click(panel, header(panel), "Filter")
  const filters = panel.querySelector(".dp-filters")
  assert.deepEqual([...filters.querySelectorAll("label")].map(text), [
    "Status",
    "Is Admin",
    "Login",
  ])

  // A field with choices gives a list of them.
  const [status, admin] = filters.querySelectorAll("select")
  assert.deepEqual(
    [...status.options].map((option) => text(option)),
    ["Any", "Unknown", "Online", "Offline", "Busy"],
  )
  await change(panel, status, "1")
  assert.equal(sent(), "GET /api/users?status=online")
  assert.equal(count(panel), "10 of 14 Total")

  await change(panel, admin, "true")
  assert.equal(sent(), "GET /api/users?status=online&is_admin=true")
  assert.ok(button(header(panel), "Filter (on)"))

  await click(panel, panel.querySelector(".dp-filters"), "Clear")
  assert.equal(sent(), "GET /api/users")
  assert.equal(count(panel), "10 of 57 Total")
  assert.ok(button(header(panel), "Filter"))
})

test("sends a filter under the parameter that the field names", async () => {
  const panel = await mount("/api/users", {
    filterFields: ["login"],
    fieldConfig: { login: { filterParam: "login_cont" } },
  })

  await click(panel, header(panel), "Filter")
  const input = panel.querySelector(".dp-filters input")
  input.value = "ali"
  input.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(350)
  await settle(panel)

  assert.equal(sent(), "GET /api/users?login_cont=ali")
})

test("keeps the fixed filter of the source, and the extra query", async () => {
  const panel = await mount("/api/users?status=busy", { query: { is_admin: "false" } })
  assert.equal(sent(), "GET /api/users?status=busy&is_admin=false")

  await click(panel, panel.querySelector("thead"), "Age")
  assert.equal(sent(), "GET /api/users?status=busy&ordering=age&is_admin=false")
})

test("sorts, searches, filters and pages in the browser", async () => {
  const panel = await mount("/api/plain/users", {
    schema: false,
    clientSide: true,
    fields: ["id", "login", "age", "status"],
    filterFields: ["status"],
    pagination: { pageSize: [10, 25] },
  })
  const requests = mock.calls.length
  assert.equal(sent(), "GET /api/plain/users")
  assert.equal(count(panel), "10 of 57 Total")

  await click(panel, panel.querySelector("thead"), "Age")
  await click(panel, panel.querySelector("thead"), "Age")
  assert.equal(cells(rows(panel)[0])[2], "69")

  await click(panel, footer(panel), "2")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "2")
  assert.equal(rows(panel).length, 10)

  await change(panel, panel.querySelector(".dp-search"), "bob")
  assert.equal(count(panel), "7 of 7 Total")
  assert.equal(panel.querySelector("[aria-current=page]"), null, "one page needs no links")

  await click(panel, header(panel), "Filter")
  const status = panel.querySelector(".dp-filters input")
  status.value = "busy"
  status.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(350)
  await settle(panel)
  assert.ok(rows(panel).length > 0)
  assert.ok(rows(panel).every((row) => cells(row)[3] === "busy"))

  await change(panel, panel.querySelector(".dp-page-size select"), "25")
  assert.equal(mock.calls.length, requests, "all of this needs no request")

  await click(panel, header(panel), "Refresh")
  assert.equal(mock.calls.length, requests + 1)
})

test("gives a compact panel a list to sort with", async () => {
  const panel = await mount("/api/users", { compact: true, initialSort: "-age" })
  const select = panel.querySelector(".dp-sort-select")
  assert.equal(select.value, "-age")

  await change(panel, select, "login")
  assert.equal(sent(), "GET /api/users?ordering=login")
  assert.equal(cells(rows(panel)[0])[1], "alice1")
})

test("loads every page of an API that pages its list, to work in the browser", async () => {
  const panel = await mount("/api/drf/users/", {
    schema: false,
    clientSide: true,
    fields: ["id", "login"],
  })

  assert.deepEqual(
    mock.calls.map((call) => call.path),
    [
      "/api/drf/users/",
      "/api/drf/users/?page=2",
      "/api/drf/users/?page=3",
      "/api/drf/users/?page=4",
      "/api/drf/users/?page=5",
      "/api/drf/users/?page=6",
    ],
  )
  assert.equal(rows(panel).length, 57)
  assert.equal(count(panel), "57 Total")

  await change(panel, panel.querySelector(".dp-search"), "ivan57")
  assert.equal(rows(panel).length, 0)
  await change(panel, panel.querySelector(".dp-search"), "carol57")
  assert.equal(rows(panel).length, 1, "the search reaches the last page")
})

test("sorts the first load in the browser by a field that only the records name", async () => {
  const panel = await mount("/api/plain/users?limit=5", {
    schema: false,
    clientSide: true,
    initialSort: "-age",
  })

  assert.deepEqual(
    rows(panel).map((row) => row.querySelector("td[data-label=Age]").textContent.trim()),
    ["48", "41", "34", "27", "20"],
  )
})

test("applies two filters that the user types one after the other", async () => {
  const panel = await mount("/api/users", { filterFields: ["login", "name"] })
  await click(panel, header(panel), "Filter")
  const [login, name] = panel.querySelectorAll(".dp-filters input")
  const requests = mock.calls.length

  login.value = "a"
  login.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(50)
  name.value = "Alice Kim"
  name.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(350)
  await settle(panel)

  assert.equal(mock.calls.length, requests + 1)
  assert.equal(sent(), "GET /api/users?login=a&name=Alice+Kim")
})

test("loads at once when the user completes what they type", async () => {
  const panel = await mount("/api/users")
  const search = panel.querySelector(".dp-search")
  const requests = mock.calls.length

  search.value = "dave"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  search.dispatchEvent(new Event("change", { bubbles: true }))
  await settle(panel)
  assert.equal(sent(), "GET /api/users?search=dave")

  await wait(350)
  await settle(panel)
  assert.equal(mock.calls.length, requests + 1, "and not again after the pause")
})

test("forgets what the user typed for another source", async () => {
  const panel = await mount("/api/users")
  const search = panel.querySelector(".dp-search")

  search.value = "dave"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  panel.src = "/api/teams"
  await wait(350)
  await settle(panel)

  assert.equal(sent(), "GET /api/teams")
  assert.equal(panel.querySelector(".dp-search").value, "")
  assert.equal(rows(panel).length, 4)
})

test("shows no choice in a filter after the user clears the filters", async () => {
  const panel = await mount("/api/users", { filterFields: ["status"] })
  await click(panel, header(panel), "Filter")
  const select = panel.querySelector(".dp-filters select")

  await change(panel, select, "1")
  assert.match(sent(), /status=/)
  await click(panel, panel.querySelector(".dp-filters"), "Clear")
  assert.equal(select.value, "")
  assert.equal(select.selectedOptions[0].textContent.trim(), "Any")
})

test("shows a blank choice as the empty option of the form, and not as a filter", async () => {
  const panel = await mount("/api/plain/users?limit=3", {
    schema: false,
    filterFields: ["status"],
    fieldConfig: {
      status: {
        options: [
          { value: "online", label: "On" },
          { value: "", label: "" },
        ],
      },
    },
  })

  await click(panel, header(panel), "Filter")
  const filter = panel.querySelector(".dp-filters select")
  assert.deepEqual(
    [...filter.options].map((option) => text(option)),
    ["Any", "On"],
  )

  await click(panel, header(panel), "New")
  const select = panel.querySelector(".dp-new select[name=status]")
  assert.deepEqual(
    [...select.options].map((option) => text(option)),
    ["On", ""],
  )
})

test("loads every page of the server again from a later page of the list in the browser", async () => {
  const panel = await mount("/api/drf/users/", {
    schema: false,
    clientSide: true,
    fields: ["id", "login"],
    pagination: { pageSize: 5 },
  })
  await click(panel, footer(panel), "2")
  assert.equal(cells(rows(panel)[0])[0], "6")

  mock.calls.length = 0
  await panel.refresh()
  assert.deepEqual(
    mock.calls.map((call) => call.path),
    [
      "/api/drf/users/",
      "/api/drf/users/?page=2",
      "/api/drf/users/?page=3",
      "/api/drf/users/?page=4",
      "/api/drf/users/?page=5",
      "/api/drf/users/?page=6",
    ],
  )
  assert.equal(count(panel), "5 of 57 Total")
  assert.equal(cells(rows(panel)[0])[0], "6", "the same page of the same list")
})

test("reports a function of the page for the sort order that fails", async () => {
  const panel = await mount("/api/users", {
    sortParam: (sort) => {
      if (sort.length) {
        throw new Error("No such order")
      }
    },
  })

  await click(panel, panel.querySelector("thead"), "Age")
  assert.equal(text(panel.querySelector(".dp-alert-error span")), "No such order")
  assert.equal(header(panel).querySelector(".dp-spinner"), null, "the load is over")
})

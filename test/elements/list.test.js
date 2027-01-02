import assert from "node:assert/strict"
import { test } from "node:test"

import {
  addFilter,
  button,
  cells,
  change,
  click,
  count,
  footer,
  header,
  html,
  hold,
  mock,
  mount,
  place,
  rows,
  sent,
  settle,
  text,
  tick,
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
  assert.ok(!panel.querySelector("thead button.dp-sort"))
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
  assert.equal(count(panel), "5 of 7 total")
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

test("filters on the server with the filters that the user adds", async () => {
  const panel = await mount("/api/users", { filterFields: ["status", "is_admin", "login"] })
  assert.equal(panel.querySelector(".dp-filters"), null)

  // With no filter yet, the button shows the fields that can have one.
  await click(panel, header(panel), "Filters")
  const filters = panel.querySelector(".dp-filters")
  const labels = () => [...filters.querySelectorAll("label")].map(text)
  const box = filters.querySelector(".dp-filter-add")
  const options = () => [...box.querySelectorAll("[role=option]")].map(text)
  assert.equal(document.activeElement, box.querySelector("input"))
  assert.deepEqual(options(), ["Status", "Is Admin", "Login"])
  assert.deepEqual(labels(), ["Add filter"])

  // A field with choices gives a list of them.
  await click(panel, box, "Status")
  const status = filters.querySelector("select")
  assert.equal(document.activeElement, status, "the new filter is ready for its value")
  assert.equal(box.querySelector("[role=listbox]"), null)
  assert.deepEqual(labels(), ["Status", "Add filter"])
  // A request takes no blank value, so the choice with one is not in the list.
  assert.deepEqual(
    [...status.options].map((option) => text(option)),
    ["Any", "Online", "Offline", "Busy"],
  )
  await change(panel, status, "1")
  assert.equal(sent(), "GET /api/users?status=online")
  assert.equal(count(panel), "10 of 14 total")

  await addFilter(panel, "Is Admin")
  assert.deepEqual(labels(), ["Status", "Is Admin", "Add filter"])
  await change(panel, filters.querySelectorAll("select")[1], "true")
  assert.equal(sent(), "GET /api/users?status=online&is_admin=true")
  assert.ok(button(header(panel), "Filters (on)"))

  // A filter goes away with its value.
  const remove = filters.querySelector("[data-filter=status] [data-action=remove-filter]")
  assert.equal(remove.getAttribute("aria-label"), "Remove filter Status")
  remove.click()
  await settle(panel)
  assert.equal(sent(), "GET /api/users?is_admin=true")
  assert.deepEqual(labels(), ["Is Admin", "Add filter"])
  assert.equal(document.activeElement, box.querySelector("input"))

  await click(panel, filters, "Clear")
  assert.equal(sent(), "GET /api/users")
  assert.equal(count(panel), "10 of 57 total")
  assert.ok(button(header(panel), "Filters"))
  assert.deepEqual(labels(), ["Add filter"])
})

test("finds the field of a new filter from the letters that the user types", async () => {
  const panel = await mount("/api/users", { filterFields: ["status", "is_admin", "login"] })
  await click(panel, header(panel), "Filters")
  const box = panel.querySelector(".dp-filter-add")
  const input = box.querySelector("input")
  const options = () => [...box.querySelectorAll("[role=option]")].map(text)
  const key = (node, name) =>
    node.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }))

  await change(panel, input, "zz", "input")
  assert.deepEqual(options(), [])
  assert.equal(text(box.querySelector("[role=listbox]")), "No such filter.")

  await change(panel, input, "ADM", "input")
  assert.deepEqual(options(), ["Is Admin"])
  assert.equal(input.getAttribute("aria-expanded"), "true")

  // The Escape key closes the list, and the arrow opens it again.
  key(input, "Escape")
  await settle(panel)
  assert.equal(box.querySelector("[role=listbox]"), null)
  key(input, "ArrowDown")
  await settle(panel)
  assert.equal(text(document.activeElement), "Is Admin")

  // The Enter key takes the first field that the letters name.
  input.focus()
  key(input, "Enter")
  await settle(panel)
  assert.equal(document.activeElement, panel.querySelector("[data-filter=is_admin] select"))
  assert.equal(input.value, "")
})

test("shows the pinned filters from the start, with no button to take them away", async () => {
  const panel = await mount("/api/users", {
    filterFields: ["status", "is_admin", "login"],
    pinnedFilters: ["login"],
  })
  const filters = panel.querySelector(".dp-filters")
  const labels = () => [...filters.querySelectorAll("label")].map(text)
  assert.deepEqual(labels(), ["Login", "Add filter"])
  assert.equal(filters.querySelector("[data-action=remove-filter]"), null)

  await addFilter(panel, "Status")
  assert.deepEqual(labels(), ["Login", "Status", "Add filter"])
  assert.equal(filters.querySelectorAll("[data-action=remove-filter]").length, 1)

  // With every filter pinned, nothing is left to add.
  panel.remove()
  const all = await mount("/api/users", { filterFields: ["status", "login"], pinnedFilters: true })
  assert.deepEqual([...all.querySelectorAll(".dp-filters label")].map(text), ["Status", "Login"])

  // False is none, as the list with no name in it.
  all.remove()
  const none = await mount("/api/users", { filterFields: ["status"], pinnedFilters: false })
  assert.equal(rows(none).length > 0, true)
  assert.equal(none.querySelector(".dp-filters"), null)
  await addFilter(none, "Status")
  assert.equal(none.querySelectorAll("[data-action=remove-filter]").length, 1)
})

test("filters a number and a date by a range", async () => {
  const panel = await mount("/api/users", {
    filterFields: ["age", "created_at", "login"],
    fieldConfig: { age: { filter: "range" } },
  })

  await addFilter(panel, "Age")
  const [from, to] = panel.querySelectorAll("[data-filter=age] input")
  assert.deepEqual(
    [from, to].map((input) => [input.type, input.getAttribute("aria-label")]),
    [
      ["number", "Age from"],
      ["number", "Age to"],
    ],
  )
  await change(panel, from, "30")
  assert.equal(sent(), "GET /api/users?age_gte=30")
  await change(panel, to, "40")
  assert.equal(sent(), "GET /api/users?age_gte=30&age_lte=40")
  const ages = rows(panel).map((row) => Number(row.querySelector("td[data-label=Age]").textContent))
  assert.ok(ages.length > 0 && ages.every((age) => age >= 30 && age <= 40))

  await change(panel, from, "")
  assert.equal(sent(), "GET /api/users?age_lte=40")
  panel.querySelector("[data-filter=age] [data-action=remove-filter]").click()
  await settle(panel)

  // A field with a time takes days, and sends the moments at which they start and end here.
  await addFilter(panel, "Created At")
  const days = panel.querySelectorAll("[data-filter=created_at] input")
  assert.deepEqual(
    [...days].map((input) => input.type),
    ["date", "date"],
  )
  await change(panel, days[0], "2026-01-05")
  await change(panel, days[1], "2026-01-06")
  const sentQuery = new URLSearchParams(mock.calls.at(-1).path.split("?")[1])
  assert.equal(sentQuery.get("created_at_gte"), new Date(2026, 0, 5).toISOString())
  assert.equal(sentQuery.get("created_at_lte"), new Date(2026, 0, 6, 23, 59, 59, 999).toISOString())
  assert.equal(rows(panel).length, 2)
})

test("sends a filter under the parameter that the field names", async () => {
  const panel = await mount("/api/users", {
    filterFields: ["login"],
    fieldConfig: { login: { filterParam: "login_cont" } },
  })

  await addFilter(panel, "Login")
  const input = panel.querySelector(".dp-filters [data-filter] input")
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
  assert.equal(count(panel), "10 of 57 total")

  await click(panel, panel.querySelector("thead"), "Age")
  await click(panel, panel.querySelector("thead"), "Age")
  assert.equal(cells(rows(panel)[0])[2], "69")

  await click(panel, footer(panel), "2")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "2")
  assert.equal(rows(panel).length, 10)

  await change(panel, panel.querySelector(".dp-search"), "bob")
  assert.equal(count(panel), "7 of 7 total")
  assert.equal(panel.querySelector("[aria-current=page]"), null, "one page needs no links")

  await addFilter(panel, "Status")
  const status = panel.querySelector(".dp-filters [data-filter] input")
  status.value = "busy"
  status.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(350)
  await settle(panel)
  assert.ok(rows(panel).length > 0)
  assert.ok(rows(panel).every((row) => cells(row)[3] === "busy"))

  await change(panel, panel.querySelector(".dp-page-size select"), "25")
  assert.equal(mock.calls.length, requests, "all of this needs no request")

  await click(panel, panel, "Refresh")
  assert.equal(mock.calls.length, requests + 1)
})

test("sorts a compact panel by the headings of its table", async () => {
  const panel = await mount("/api/users", { compact: true })
  const heading = (label) =>
    [...panel.querySelectorAll("thead th")].find((th) => text(th) === label)

  assert.ok(panel.classList.contains("dp-compact"))
  assert.equal(panel.querySelector(".dp-toolbar select"), null)

  heading("Age").querySelector("button").click()
  await settle(panel)
  assert.equal(sent(), "GET /api/users?ordering=age")
  assert.equal(heading("Age").getAttribute("aria-sort"), "ascending")
  assert.equal(cells(rows(panel)[0])[1], "alice1")
})

test("keeps the keyboard of a phone from changing what the user searches for", async () => {
  const panel = await mount("/api/users", { filterFields: ["login", "name"] })
  await addFilter(panel, "Login")

  const search = header(panel).querySelector(".dp-search")
  const filter = panel.querySelector(".dp-filters [data-filter=login] input")
  for (const input of [search, filter, panel.querySelector(".dp-filter-add input")]) {
    assert.equal(input.getAttribute("autocapitalize"), "off")
    assert.equal(input.getAttribute("autocorrect"), "off")
    assert.equal(input.getAttribute("spellcheck"), "false")
  }
  assert.equal(search.getAttribute("enterkeyhint"), "search")
})

test("sorts by the heading of the click first, before the sort of the page", async () => {
  const panel = await mount("/api/users", { initialSort: "-id" })
  assert.equal(cells(rows(panel)[0])[1], "carol57")

  await click(panel, panel.querySelector("thead"), "Login")
  assert.equal(sent(), "GET /api/users?ordering=login%2C-id")
  assert.equal(cells(rows(panel)[0])[1], "alice1")
  // The heading of the first key stands out from that of a later key, and only it names the
  // sort to a screen reader.
  assert.deepEqual(
    [...panel.querySelectorAll("thead th[data-sort]")]
      .filter((th) => th.dataset.sort !== "none")
      .map((th) => `${text(th)}:${th.getAttribute("aria-sort")}:${th.dataset.sort}`),
    ["ID:none:descending", "Login:ascending:ascending"],
  )

  await click(panel, panel.querySelector("thead"), "Login")
  assert.equal(sent(), "GET /api/users?ordering=-login%2C-id")
  await click(panel, panel.querySelector("thead"), "Login")
  assert.equal(sent(), "GET /api/users?ordering=-id")
})

const headings = (panel) => [...panel.querySelectorAll("thead th")].map(text).slice(0, -1)
// The Columns button is in the heading of the last column of the table.
const tableHead = (panel) => panel.querySelector(":scope > .dp-body > .dp-table-wrapper thead")
const columnItems = (panel) => [...panel.querySelectorAll(".dp-columns li")]
const columnItem = (panel, label) =>
  columnItems(panel).find((item) => text(item.querySelector("label")) === label)

test("has the Columns button in the heading of the last column, as an icon", async () => {
  const panel = await mount("/api/users", { fields: ["id", "login", "name"] })
  const last = tableHead(panel).querySelector("th:last-child")
  const columns = button(last, "Columns")
  assert.ok(columns.classList.contains("dp-icon-only"))
  assert.equal(columns.title, "Columns")
  assert.equal(columns.getAttribute("aria-pressed"), "false")
  assert.ok(!button(header(panel), "Columns"), "not with the buttons of the panel")

  // The button opens the list of the columns, and the focus comes back to it.
  await click(panel, last, "Columns")
  assert.equal(button(last, "Columns").getAttribute("aria-pressed"), "true")
  // A click of a user gives the focus to the button first.
  button(panel.querySelector(".dp-columns"), "Close").focus()
  await click(panel, panel.querySelector(".dp-columns"), "Close")
  assert.ok(panel.querySelector(".dp-columns") === null)
  assert.ok(document.activeElement === button(last, "Columns"))
})

test("keeps the last column for the Columns button when a row has no action", async () => {
  const bare = { canShow: false, canUpdate: false, canDelete: false, discoverActions: false }
  const panel = await mount("/api/users", { ...bare, fields: ["id", "login", "name"] })
  assert.deepEqual(
    [...rows(panel)[0].querySelectorAll("td.dp-row-actions button")].map((item) => text(item)),
    [],
  )
  assert.ok(button(tableHead(panel).querySelector("th:last-child"), "Columns"))
  // A table with one column has nothing to choose.
  const one = await mount("/api/users", { ...bare, fields: ["login"] })
  assert.ok(!button(tableHead(one), "Columns"))
  assert.equal(tableHead(one).querySelectorAll("th").length, 2)
})

test("lets the user hide, show and move the columns, and keeps the choice", async () => {
  const config = { fields: ["id", "login", "name", "age"] }
  const panel = await mount("/api/users", config)
  await click(panel, tableHead(panel), "Columns")
  assert.deepEqual(
    columnItems(panel).map((item) => text(item.querySelector("label"))),
    ["ID", "Login", "Name", "Age"],
  )
  assert.ok(!button(panel.querySelector(".dp-columns"), "Reset"))

  await change(panel, columnItem(panel, "Name").querySelector("input"), false)
  assert.deepEqual(headings(panel), ["ID", "Login", "Age"])
  assert.deepEqual(cells(rows(panel)[0]).slice(0, 3), ["1", "alice1", "20"])

  // The button keeps the focus while its column moves, as far as the column can go.
  const up = () => columnItem(panel, "Age").querySelector("[data-action=up]")
  up().click()
  await settle(panel)
  assert.ok(document.activeElement === up())
  for (const _ of [1, 2]) {
    up().click()
    await settle(panel)
  }
  assert.deepEqual(headings(panel), ["Age", "ID", "Login"])
  assert.equal(up().disabled, true)
  assert.ok(document.activeElement === columnItem(panel, "Age").querySelector("[data-action=down]"))
  assert.deepEqual(JSON.parse(localStorage.getItem("data-panels:columns:/api/users")), {
    order: ["age", "id", "login", "name"],
    hidden: ["name"],
    shown: [],
  })

  // The choice is there when the panel comes again. A panel that does not ask has its own list.
  panel.remove()
  const again = await mount("/api/users", config)
  assert.deepEqual(headings(again), ["Age", "ID", "Login"])
  const fixed = await mount("/api/users", { ...config, chooseColumns: false })
  assert.deepEqual(headings(fixed), ["ID", "Login", "Name", "Age"])
  assert.ok(!button(tableHead(fixed), "Columns"))

  await click(again, tableHead(again), "Columns")
  await click(again, again.querySelector(".dp-columns"), "Reset")
  assert.deepEqual(headings(again), ["ID", "Login", "Name", "Age"])
  assert.equal(localStorage.getItem("data-panels:columns:/api/users"), null)
  assert.ok(document.activeElement === columnItem(again, "ID").querySelector("input"))
})

test("moves a column when the user drags the handle of its row", async () => {
  const panel = await mount("/api/users", { fields: ["id", "login", "name", "age"] })
  await click(panel, tableHead(panel), "Columns")
  // The emulator has no layout: each row is 30 pixels tall, in the order of the document.
  for (const item of columnItems(panel)) {
    item.getBoundingClientRect = () => {
      const top = [...item.parentElement.children].indexOf(item) * 30
      return { top, bottom: top + 30, height: 30 }
    }
  }
  const order = () => columnItems(panel).map((item) => item.dataset.column)
  const point = (type, y = 0) =>
    new PointerEvent(type, { button: 0, clientY: y, bubbles: true, cancelable: true })
  const drag = async (y) => {
    window.dispatchEvent(point("pointermove", y))
    await settle(panel)
  }
  const grip = () => columnItem(panel, "ID").querySelector(".dp-grip")
  assert.equal(grip().getAttribute("aria-hidden"), "true", "the buttons are for a screen reader")
  assert.ok(grip().nextElementSibling.matches("label"), "before the box")

  const press = point("pointerdown")
  grip().dispatchEvent(press)
  await settle(panel)
  assert.equal(press.defaultPrevented, true, "the drag selects no text")
  assert.ok(columnItem(panel, "ID").classList.contains("dp-dragging"))

  // The row changes places with the next one when the pointer is past the middle of it.
  await drag(40)
  assert.deepEqual(order(), ["id", "login", "name", "age"])
  await drag(50)
  assert.deepEqual(order(), ["login", "id", "name", "age"])
  assert.deepEqual(headings(panel), ["Login", "ID", "Name", "Age"])
  await drag(200)
  assert.deepEqual(order(), ["login", "name", "age", "id"])
  await drag(40)
  assert.deepEqual(order(), ["login", "id", "name", "age"])

  window.dispatchEvent(point("pointerup", 40))
  await settle(panel)
  assert.equal(panel.querySelector(".dp-dragging"), null)
  await drag(200)
  assert.deepEqual(order(), ["login", "id", "name", "age"], "the drag is over")
  assert.deepEqual(JSON.parse(localStorage.getItem("data-panels:columns:/api/users")).order, [
    "login",
    "id",
    "name",
    "age",
  ])

  // Escape puts the column back where the drag started.
  columnItem(panel, "Age").querySelector(".dp-grip").dispatchEvent(point("pointerdown"))
  await drag(0)
  assert.deepEqual(order(), ["age", "login", "id", "name"])
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }))
  await settle(panel)
  assert.deepEqual(order(), ["login", "id", "name", "age"])
  assert.equal(panel.querySelector(".dp-dragging"), null)
  await drag(0)
  assert.deepEqual(order(), ["login", "id", "name", "age"])
})

test("keeps one column at least, and leaves out what the store has of other fields", async () => {
  localStorage.setItem(
    "data-panels:columns:/api/users",
    JSON.stringify({ order: ["gone", "login", 7], hidden: ["id", "gone"] }),
  )
  const panel = await mount("/api/users", { fields: ["id", "login"] })
  assert.deepEqual(headings(panel), ["Login"])

  await click(panel, tableHead(panel), "Columns")
  assert.equal(columnItem(panel, "Login").querySelector("input").disabled, true)
  assert.equal(columnItem(panel, "ID").querySelector("input").disabled, false)

  // A store that hides every column, or that is no JSON, changes nothing.
  panel.remove()
  localStorage.setItem(
    "data-panels:columns:/api/users",
    JSON.stringify({ hidden: ["id", "login"] }),
  )
  assert.deepEqual(headings(await mount("/api/users", { fields: ["id", "login"] })), [
    "ID",
    "Login",
  ])
  localStorage.setItem("data-panels:columns:/api/users", "{")
  assert.deepEqual(headings(await mount("/api/users", { fields: ["id", "login"] })), [
    "ID",
    "Login",
  ])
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
  assert.equal(count(panel), "57 total")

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
  await addFilter(panel, "Login")
  await addFilter(panel, "Name")
  const [login, name] = panel.querySelectorAll(".dp-filters [data-filter] input")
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
  const panel = await mount("/api/users", { filterFields: ["status"], pinnedFilters: true })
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

  await addFilter(panel, "Status")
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
  assert.equal(count(panel), "5 of 57 total")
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

test("marks the filters that go beside the records", async () => {
  const panel = await mount("/api/users", {
    filterFields: ["status", "login"],
    pinnedFilters: ["status"],
    filterPlace: "side",
  })
  const body = panel.querySelector(":scope > .dp-body")
  assert.ok(body.classList.contains("dp-has-side"))
  assert.ok(body.querySelector(":scope > .dp-filters.dp-filters-side"))

  await click(panel, header(panel), "Filters")
  assert.equal(body.classList.contains("dp-has-side"), false)
  assert.equal(body.querySelector(":scope > .dp-filters"), null)
})

test("tells the box that adds a filter from the filter of a field with the same name", async () => {
  const panel = await mount("/api/users", {
    filterFields: ["add", "login"],
    fieldConfig: { add: { label: "Add" } },
  })
  await addFilter(panel, "Add")

  const ids = [...panel.querySelectorAll(".dp-filters [id]")].map((node) => node.id)
  assert.equal(new Set(ids).size, ids.length, "each id once")
  assert.equal(document.activeElement, panel.querySelector("[data-filter=add] input"))
  const box = panel.querySelector(".dp-filter-add")
  assert.equal(box.querySelector("label").htmlFor, box.querySelector("input").id)
})

test("shows from the start a filter that the user adds often", async () => {
  const config = { filterFields: ["status", "login"] }
  const shown = (panel) => [...panel.querySelectorAll(".dp-filters label")].map(text)

  for (let i = 0; i < 3; i++) {
    const panel = await mount("/api/users", config)
    assert.equal(panel.querySelector(".dp-filters"), null, `not yet, at time ${i + 1}`)
    await addFilter(panel, "Login")
    panel.remove()
  }

  const panel = await mount("/api/users", config)
  assert.deepEqual(shown(panel), ["Login", "Add filter"])
  // Another resource has its own count, and the option turns the count off.
  const other = await mount("/api/teams", { filterFields: ["name", "login"] })
  assert.equal(other.querySelector(".dp-filters"), null)
  const off = await mount("/api/users", { ...config, frequentFilters: false })
  assert.equal(off.querySelector(".dp-filters"), null)

  // The button that takes the filter away starts the count again.
  panel.querySelector("[data-filter=login] [data-action=remove-filter]").click()
  await settle(panel)
  assert.deepEqual(shown(panel), ["Add filter"])
  panel.remove()
  const again = await mount("/api/users", config)
  assert.equal(again.querySelector(".dp-filters"), null)
})

// Take the file that the panel gives to the user, in place of a download.
function downloads(t) {
  const files = []
  t.mock.method(URL, "createObjectURL", (blob) => {
    files.push({ blob })
    return "blob:test"
  })
  t.mock.method(URL, "revokeObjectURL", () => {})
  t.mock.method(HTMLAnchorElement.prototype, "click", function () {
    files.at(-1).name = this.download
  })

  return files
}

test("gives every page of the list, with its filters, as a CSV file", async (t) => {
  const files = downloads(t)
  const panel = await mount("/api/users", {
    canExport: true,
    listFields: ["id", "login", "age", "status"],
    filterFields: ["status"],
    pinnedFilters: true,
    pagination: { pageSize: [5, 10] },
  })
  await change(panel, panel.querySelector(".dp-filters select"), "1")
  assert.equal(count(panel), "5 of 14 total")

  let exported = null
  panel.addEventListener("dp-export", (event) => (exported = event.detail.records))
  mock.calls.length = 0
  await click(panel, header(panel), "Export")

  assert.deepEqual(
    mock.calls.map((call) => call.path),
    [
      "/api/users?status=online&page=1&page_size=10",
      "/api/users?status=online&page=2&page_size=10",
    ],
    "the largest page that the panel offers",
  )
  assert.equal(files[0].name, "users.csv")
  const lines = (await files[0].blob.text()).trim().split("\r\n")
  assert.equal(lines[0], "ID,Login,Age,Status")
  // The mark that tells a spreadsheet that the text is UTF-8. `text()` leaves it out.
  const bytes = new Uint8Array(await files[0].blob.arrayBuffer())
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf])
  assert.equal(lines.length, 15)
  assert.ok(lines.slice(1).every((line) => line.endsWith(",Online")))
  assert.equal(exported.length, 14)
  assert.equal(rows(panel).length, 5, "the list on the screen stays")
})

test("gives the list that it has in the browser as a CSV file", async (t) => {
  const files = downloads(t)
  const panel = await mount("/api/plain/users", {
    schema: false,
    clientSide: true,
    canExport: true,
    title: "Les Employés",
    fields: ["id", "login"],
    pagination: { pageSize: 5 },
  })
  await change(panel, panel.querySelector(".dp-search"), "bob")
  const requests = mock.calls.length
  await click(panel, header(panel), "Export")

  assert.equal(mock.calls.length, requests, "no request")
  assert.equal(files[0].name, "les-employés.csv")
  const lines = (await files[0].blob.text()).trim().split("\r\n")
  assert.ok(lines.length > 6, "more than one page")
  assert.ok(lines.slice(1).every((line) => line.includes("bob")))

  // No button without the option.
  panel.remove()
  const plain = await mount("/api/users")
  assert.equal(button(header(plain), "Export"), undefined)
})

test("counts the uses of a filter past text in the store that it cannot read", async () => {
  const key = "data-panels:filters:/api/users"
  const config = { filterFields: ["status", "login"] }

  localStorage.setItem(key, "{")
  const broken = await mount("/api/users", config)
  await addFilter(broken, "Login")
  assert.deepEqual(JSON.parse(localStorage.getItem(key)), { login: 1 })

  // A count that is no whole number counts for nothing.
  broken.remove()
  localStorage.setItem(key, JSON.stringify({ login: [3], status: "9" }))
  const odd = await mount("/api/users", config)
  assert.equal(odd.querySelector(".dp-filters"), null)
  await addFilter(odd, "Login")
  assert.equal(JSON.parse(localStorage.getItem(key)).login, 1)
})

test("keeps one count of filter uses for the records of a nested resource", async () => {
  const panel = await mount("/api/users/7/emails", { filterFields: ["email"] })
  await addFilter(panel, "Email")

  assert.equal(localStorage.key(0), "data-panels:filters:/api/users/*/emails")
})

test("finds the input of a new filter in a shadow tree", async () => {
  const host = document.createElement("div")
  const root = host.attachShadow({ mode: "open" })
  document.body.append(host)
  const panel = await mount("/api/users", { filterFields: ["login", "status"] })
  root.append(panel)
  await settle(panel)

  await addFilter(panel, "Login")
  assert.equal(root.activeElement, panel.querySelector("[data-filter=login] input"))
  panel.querySelector("[data-action=remove-filter]").click()
  await settle(panel)
  assert.equal(root.activeElement, panel.querySelector(".dp-filter-add input"))
})

// The rows of the file that the panel gave, without the row of the names.
const exported = async (file) => (await file.blob.text()).trim().split("\r\n").slice(1)

test("stops the export at the last page of an API that pages in its own way", async (t) => {
  const files = downloads(t)
  // The API does not know this parameter, so each of its pages has 10 records.
  const panel = await mount("/api/drf/users/", {
    schema: false,
    canExport: true,
    fields: ["id", "login"],
    pagination: { pageSize: 5, params: { pageSize: "per" } },
  })
  mock.calls.length = 0
  await click(panel, header(panel), "Export")

  assert.equal(mock.calls.length, 6, "no request past the last page")
  assert.equal((await exported(files[0])).length, 57)
})

test("tells the user that the list changed between two pages of the export", async (t) => {
  const files = downloads(t)
  // A record comes in before the second page: one record shows twice, and the count grows.
  const pages = { 1: [1, 2], 2: [2, 3], 3: [4] }
  const moving = async (url) => {
    const page = Number(new URL(url, location.href).searchParams.get("page")) || 1
    const body = {
      count: page === 1 ? 4 : 5,
      next: page < 3 ? "more" : null,
      results: pages[page].map((id) => ({ id })),
    }
    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
  }
  const panel = await mount("/things", { schema: false, canExport: true, fetch: moving })
  await click(panel, header(panel), "Export")

  assert.deepEqual(await exported(files[0]), ["1", "2", "3", "4"], "each record once")
  assert.equal(
    text(panel.querySelector(".dp-alert-warning span")),
    "The list changed during the export. Records can be missing from the file.",
  )
})

test("exports the list of a load in progress, with the filters that it ends with", async (t) => {
  const files = downloads(t)
  history.replaceState(null, "", "/?p.search=zzzzz&p.filter.age=30..40")
  t.after(() => history.replaceState(null, "", "/"))
  const panel = await mount("/api/users", {
    schema: false,
    urlState: "p",
    canExport: true,
    searchable: true,
    fields: ["id", "login", "age"],
    filterFields: ["age"],
    fieldConfig: { age: { filter: "range" } },
  })
  assert.equal(rows(panel).length, 0, "no record, so the range still waits for the type")

  const release = hold((call) => call.path === "/api/users")
  const search = panel.querySelector(".dp-search")
  search.value = ""
  search.dispatchEvent(new Event("change", { bubbles: true }))
  await tick(panel)
  button(header(panel), "Export").click()
  await tick(panel)
  assert.equal(files.length, 0)
  assert.equal(button(header(panel), "Export").disabled, true, "one export at a time")

  release()
  await settle(panel)
  const ages = (await exported(files[0])).map((line) => Number(line.split(",")[2]))
  assert.ok(ages.length > 0 && ages.length < 57)
  assert.ok(
    ages.every((age) => age >= 30 && age <= 40),
    String(ages),
  )
  assert.equal(button(header(panel), "Export").disabled, false)
})

test("drops an export when the panel gets another source", async (t) => {
  const files = downloads(t)
  const panel = await mount("/api/users", { canExport: true, pagination: { pageSize: 5 } })
  const release = hold((call) => call.path.startsWith("/api/users?page=1"))

  button(header(panel), "Export").click()
  await tick(panel)
  panel.src = "/api/teams"
  release()
  await settle(panel)

  assert.equal(files.length, 0)
  const later = mock.calls.filter((call) => call.path.startsWith("/api/users?page=2"))
  assert.equal(later.length, 0, "no more pages of the old source")
  assert.equal(button(header(panel), "Export").disabled, false)
})

test("reports an export that fails, and is ready for the next one", async (t) => {
  const files = downloads(t)
  let fail = false
  const panel = await mount("/api/users", {
    canExport: true,
    headers: () => {
      if (fail) {
        throw new Error("No token")
      }
      return {}
    },
  })

  fail = true
  await click(panel, header(panel), "Export")
  assert.equal(text(panel.querySelector(".dp-alert-error span")), "No token")
  assert.equal(header(panel).querySelector(".dp-spinner"), null)

  fail = false
  await click(panel, header(panel), "Export")
  assert.equal(files.length, 1)
})

test("keeps the count of filter uses of two versions of an API apart", async () => {
  const empty = async () => ({ ok: true, status: 200, statusText: "OK", text: async () => "[]" })
  const config = { schema: false, fields: ["id", "login"], filterFields: ["login"], fetch: empty }
  await addFilter(await mount("/api/v1/users", config), "Login")
  await addFilter(await mount("/api/v2/users", config), "Login")

  const keys = [localStorage.key(0), localStorage.key(1)].sort()
  assert.deepEqual(keys, ["data-panels:filters:/api/v1/users", "data-panels:filters:/api/v2/users"])
})

// An API of pages that the test gives: the body of each page by its number.
const paged = (bodies) => {
  const calls = []
  const api = async (url) => {
    const page = Number(new URL(url, location.href).searchParams.get("page")) || 1
    calls.push(page)
    const body = typeof bodies === "function" ? bodies(page, calls.length) : bodies[page]
    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
  }

  return { api, calls }
}

test("gives no file when a later page of the export is not a list", async (t) => {
  const files = downloads(t)
  const { api } = paged({
    1: { count: 4, next: "more", results: [{ id: 1 }, { id: 2 }] },
    2: { detail: "oops" },
  })
  const panel = await mount("/things", { schema: false, canExport: true, fetch: api })
  await click(panel, header(panel), "Export")

  assert.equal(files.length, 0)
  assert.equal(text(panel.querySelector(".dp-alert-error span")), "Expected a list of records")
})

test("warns when the pages of the export end before the count of the first one", async (t) => {
  const files = downloads(t)
  const { api } = paged({
    1: { count: 4, next: "more", results: [{ id: 1 }, { id: 2 }] },
    2: { count: 4, next: null, results: [] },
  })
  const panel = await mount("/things", { schema: false, canExport: true, fetch: api })
  await click(panel, header(panel), "Export")

  assert.deepEqual(await exported(files[0]), ["1", "2"])
  assert.ok(text(panel.querySelector(".dp-alert-warning span")).startsWith("The list changed"))
})

test("stops the export when the API gives the same page again", async (t) => {
  const files = downloads(t)
  // This API pages by another parameter, so each request gets its first page.
  const { api, calls } = paged(() => ({ next: "?offset=2", results: [{ id: 1 }, { id: 2 }] }))
  const panel = await mount("/things", { schema: false, canExport: true, fetch: api })
  calls.length = 0
  await click(panel, header(panel), "Export")

  assert.equal(calls.length, 2)
  assert.deepEqual(await exported(files[0]), ["1", "2"])
  assert.equal(
    text(panel.querySelector(".dp-alert-warning span")),
    "Too many records: only the first 2 are here.",
  )
})

test("exports the records of the newest load, and none of a load that failed", async (t) => {
  const files = downloads(t)
  let answer = [{ id: 1 }]
  const waiting = []
  const api = () =>
    new Promise((resolve) => {
      const body = JSON.stringify(answer)
      const ok = body !== "null"
      waiting.push(() =>
        resolve({ ok, status: ok ? 200 : 500, statusText: "", text: async () => body }),
      )
    })
  const config = { schema: false, clientSide: true, canExport: true, fields: ["id"], fetch: api }
  const panel = place("/things", config)
  await tick(panel)
  const answerAll = async () => {
    while (waiting.length) {
      waiting.shift()()
      await tick(panel)
    }
    await settle(panel)
  }
  await answerAll()
  assert.equal(rows(panel).length, 1)

  // Two loads, one after the other: the export waits for the second.
  panel.refresh()
  await tick(panel)
  button(header(panel), "Export").click()
  answer = [{ id: 3 }]
  panel.refresh()
  await tick(panel)
  waiting.shift()()
  await tick(panel)
  assert.equal(files.length, 0, "the first load is not the newest")
  await answerAll()
  assert.deepEqual(await exported(files[0]), ["3"])

  // A load that fails leaves the old records in the panel. They are not the list.
  answer = null
  panel.refresh()
  await tick(panel)
  button(header(panel), "Export").click()
  await answerAll()
  assert.equal(files.length, 1)
  assert.ok(panel.querySelector(".dp-alert-error"))
  assert.equal(button(header(panel), "Export").disabled, false)
})

test("tells the user that the list changed while the browser loaded its pages", async (t) => {
  const files = downloads(t)
  const { api } = paged({
    1: { count: 4, next: "more", results: [{ id: 1 }, { id: 2 }] },
    2: { count: 4, next: null, results: [{ id: 2 }, { id: 3 }] },
  })
  const config = { schema: false, clientSide: true, canExport: true, fetch: api }
  const panel = await mount("/things", config)

  assert.equal(rows(panel).length, 3)
  const warning = () => text(panel.querySelector(".dp-alert-warning span"))
  assert.ok(warning().startsWith("The list changed while it loaded."), warning())

  // The file has the same records, so it gets the same word.
  await click(panel, header(panel), "Export")
  assert.equal((await exported(files[0])).length, 3)
  assert.ok(warning().startsWith("The list changed during the export."), warning())
})

test("shows the reason when an option of the page stops a request", async () => {
  const panel = await mount("/api/users", {
    headers: () => {
      throw new Error("No token")
    },
  })

  assert.equal(text(panel.querySelector(".dp-alert-error span")), "No token")
  assert.equal(header(panel).querySelector(".dp-spinner"), null)
})

test("pages by an offset for an API that takes one", async (t) => {
  const files = downloads(t)
  const panel = await mount("/api/drf/users/", {
    schema: false,
    canExport: true,
    fields: ["id", "login"],
    pagination: { params: { offset: "offset", pageSize: "limit" }, pageSize: [10, 20] },
  })
  assert.equal(sent(), "GET /api/drf/users/?limit=10")

  await click(panel, footer(panel), "2")
  assert.equal(sent(), "GET /api/drf/users/?offset=10&limit=10")
  assert.equal(cells(rows(panel)[0])[0], "11")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "2")
  assert.equal(count(panel), "10 of 57 total")

  await change(panel, panel.querySelector(".dp-page-size select"), "20")
  assert.equal(sent(), "GET /api/drf/users/?limit=20")
  assert.equal(rows(panel).length, 20)

  mock.calls.length = 0
  await click(panel, header(panel), "Export")
  assert.deepEqual(
    mock.calls.map((call) => call.path),
    [
      "/api/drf/users/?limit=20",
      "/api/drf/users/?offset=20&limit=20",
      "/api/drf/users/?offset=40&limit=20",
    ],
  )
  assert.equal((await exported(files[0])).length, 57)
})

test("pages by an offset with the size of the pages that the API chose", async () => {
  const config = { schema: false, fields: ["id"], pagination: { params: { offset: "offset" } } }
  const panel = await mount("/api/drf/users/", config)

  await click(panel, footer(panel), "2")
  assert.equal(sent(), "GET /api/drf/users/?offset=10")
  assert.equal(cells(rows(panel)[0])[0], "11")

  // In the browser, the panel asks for each page from the place where the last one ended.
  panel.remove()
  const local = await mount("/api/drf/users/", { ...config, clientSide: true })
  assert.deepEqual(
    mock.calls.map((call) => call.path),
    ["", 10, 20, 30, 40, 50].map((place) => `/api/drf/users/${place && `?offset=${place}`}`),
  )
  assert.equal(count(local), "57 total")
})

test("warns when the last page of the export comes before the count is reached", async (t) => {
  const files = downloads(t)
  const { api } = paged({
    1: { count: 5, next: "more", results: [{ id: 1 }, { id: 2 }] },
    2: { next: null, results: [{ id: 3 }] },
    3: { next: null, results: [] },
  })
  const panel = await mount("/things", { schema: false, canExport: true, fetch: api })
  await click(panel, header(panel), "Export")

  assert.deepEqual(await exported(files[0]), ["1", "2", "3"])
  assert.ok(text(panel.querySelector(".dp-alert-warning span")).startsWith("The list changed"))
})

test("stops the export when records with no key come again", async (t) => {
  const files = downloads(t)
  const { api, calls } = paged(() => ({ next: "more", results: [{ name: "a" }] }))
  const config = { schema: false, canExport: true, fields: ["name"], fetch: api }
  const panel = await mount("/things", config)
  calls.length = 0
  await click(panel, header(panel), "Export")

  assert.equal(calls.length, 2)
  assert.deepEqual(await exported(files[0]), ["a"])
  assert.ok(text(panel.querySelector(".dp-alert-warning span")).startsWith("Too many records"))
})

test("takes the warning of a load away when the next load has the whole list", async () => {
  let moved = true
  const { api } = paged((page) =>
    page === 1
      ? { count: moved ? 4 : 3, next: "more", results: [{ id: 1 }, { id: 2 }] }
      : { count: moved ? 4 : 3, next: null, results: moved ? [{ id: 2 }, { id: 3 }] : [{ id: 3 }] },
  )
  const panel = await mount("/things", { schema: false, clientSide: true, fetch: api })
  assert.ok(panel.querySelector(".dp-alert-warning"))

  moved = false
  await click(panel, panel, "Refresh")
  assert.equal(panel.querySelector(".dp-alert-warning"), null)
  assert.equal(rows(panel).length, 3)
})

test("ends a load that fails inside the panel", async () => {
  const panel = await mount("/api/users")
  panel._loadList = async () => {
    throw new Error("Broken")
  }
  await click(panel, panel, "Refresh")

  assert.equal(text(panel.querySelector(".dp-alert-error span")), "Broken")
  assert.equal(header(panel).querySelector(".dp-spinner"), null)
})

test("pages by an offset with the size that the API gave, not the one that it was asked for", async () => {
  // The API gives 50 records at most.
  const panel = await mount("/api/drf/users/", {
    schema: false,
    fields: ["id"],
    pagination: { params: { offset: "offset", pageSize: "limit" }, pageSize: 100 },
  })
  assert.equal(rows(panel).length, 50)

  await click(panel, footer(panel), "2")
  assert.equal(sent(), "GET /api/drf/users/?offset=50&limit=100")
  assert.deepEqual([rows(panel).length, cells(rows(panel)[0])[0]], [7, "51"])
})

test("finds the size of the pages before it asks for a later page by an offset", async () => {
  const config = {
    schema: false,
    fields: ["id"],
    pagination: { params: { offset: "offset" }, initialPage: 3 },
  }
  const panel = await mount("/api/drf/users/", config)

  assert.deepEqual(
    mock.calls.map((call) => call.path),
    ["/api/drf/users/", "/api/drf/users/?offset=20"],
  )
  assert.equal(cells(rows(panel)[0])[0], "21")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "3")

  // A list with one page has no third page.
  panel.remove()
  const short = await mount("/api/drf/teams/", { ...config, fields: ["id", "name"] })
  assert.equal(rows(short).length, 4)
  assert.equal(mock.calls.length, 1)
})

test("takes every page of records with no key, when only their links tell the pages apart", async (t) => {
  const files = downloads(t)
  const { api } = paged({
    1: { count: 3, next: "?page=2", results: [{ name: "a" }] },
    2: { count: 3, next: "?page=3", results: [{ name: "a" }] },
    3: { count: 3, next: null, results: [{ name: "b" }] },
  })
  const config = { schema: false, canExport: true, fields: ["name"], fetch: api }
  const panel = await mount("/things", config)
  await click(panel, header(panel), "Export")

  assert.deepEqual(await exported(files[0]), ["a", "a", "b"])
  assert.equal(panel.querySelector(".dp-alert-warning"), null)
})

test("takes the warning of an export of kept records away with the next load", async (t) => {
  downloads(t)
  let stuck = true
  const { api } = paged((page) =>
    stuck
      ? { next: "more", results: [{ id: 1 }] }
      : { count: 2, next: null, results: [{ id: 1 }, { id: 2 }] },
  )
  const config = { schema: false, clientSide: true, canExport: true, fetch: api }
  const panel = await mount("/things", config)
  await click(panel, header(panel), "Export")
  assert.ok(panel.querySelector(".dp-alert-warning"))

  stuck = false
  await click(panel, panel, "Refresh")
  assert.equal(panel.querySelector(".dp-alert-warning"), null)
  assert.equal(rows(panel).length, 2)
})

test("pages by a cursor for an API that gives one", async (t) => {
  const files = downloads(t)
  const panel = await mount("/api/drf/users/?paging=cursor", {
    schema: false,
    canExport: true,
    sortable: true,
    fields: ["id", "login"],
    pagination: { params: { cursor: "cursor" } },
  })
  const page = () => text(panel.querySelector("[aria-current=page]"))
  assert.equal(count(panel), "10 total")
  assert.equal(button(footer(panel), "Previous"), undefined)

  await click(panel, footer(panel), "Next")
  assert.equal(sent(), "GET /api/drf/users/?paging=cursor&cursor=o10")
  assert.deepEqual([cells(rows(panel)[0])[0], page()], ["11", "2"])
  await click(panel, footer(panel), "Next")
  assert.equal(sent(), "GET /api/drf/users/?paging=cursor&cursor=o20")
  await click(panel, footer(panel), "Previous")
  assert.equal(sent(), "GET /api/drf/users/?paging=cursor&cursor=o10")
  assert.deepEqual([cells(rows(panel)[0])[0], page()], ["11", "2"])

  // Another order is another list: its first page has no cursor.
  await click(panel, panel.querySelector("thead"), "Login")
  assert.equal(sent(), "GET /api/drf/users/?paging=cursor&ordering=login")
  assert.equal(page(), "1")
  await click(panel, footer(panel), "Next")
  assert.equal(sent(), "GET /api/drf/users/?paging=cursor&ordering=login&cursor=o10")

  // The export goes from cursor to cursor, to the end.
  mock.calls.length = 0
  await click(panel, header(panel), "Export")
  assert.equal(mock.calls.length, 6)
  assert.equal(mock.calls.at(-1).path, "/api/drf/users/?paging=cursor&ordering=login&cursor=o50")
  assert.equal((await exported(files[0])).length, 57)
  assert.equal(panel.querySelector(".dp-alert-warning"), null)
})

test("goes to the first page when the address names a page that no cursor leads to", async (t) => {
  history.replaceState(null, "", "/?p.page=3")
  t.after(() => history.replaceState(null, "", "/"))
  const config = { schema: false, fields: ["id"], pagination: { params: { cursor: "cursor" } } }
  const panel = await mount("/api/drf/users/?paging=cursor", { ...config, urlState: "p" })

  assert.equal(sent(), "GET /api/drf/users/?paging=cursor")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "1")
  assert.equal(location.search, "")

  // In the browser, the panel loads every page of the cursors.
  panel.remove()
  const local = await mount("/api/drf/users/?paging=cursor", { ...config, clientSide: true })
  assert.equal(mock.calls.length, 6)
  assert.equal(count(local), "57 total")
})

test("finds the size of the pages of an API that gives fewer records than the panel asks for", async () => {
  const panel = await mount("/api/drf/users/", {
    schema: false,
    fields: ["id"],
    pagination: { params: { offset: "offset", pageSize: "limit" }, pageSize: 100, initialPage: 2 },
  })

  assert.deepEqual(
    mock.calls.map((call) => call.path),
    ["/api/drf/users/?limit=100", "/api/drf/users/?offset=50&limit=100"],
  )
  assert.deepEqual([rows(panel).length, cells(rows(panel)[0])[0]], [7, "51"])
  assert.equal(text(panel.querySelector("[aria-current=page]")), "2")
})

// An API that gives each page by the cursor of the page before it.
const byCursor = (bodies) => {
  const calls = []
  const api = async (url) => {
    const cursor = new URL(url, location.href).searchParams.get("cursor") ?? ""
    calls.push(cursor)
    const body = bodies[cursor]
    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
  }

  return { api, calls }
}

test("goes on after a page of a cursor that has no records", async (t) => {
  const files = downloads(t)
  const { api, calls } = byCursor({
    "": { next: "A", results: [{ id: 1 }] },
    A: { next: "B", results: [] },
    B: { next: null, results: [{ id: 3 }] },
  })
  const config = {
    schema: false,
    canExport: true,
    fields: ["id"],
    pagination: { params: { cursor: "cursor" } },
    fetch: api,
  }
  const panel = await mount("/things", config)
  await click(panel, header(panel), "Export")
  assert.deepEqual(await exported(files[0]), ["1", "3"])
  assert.equal(panel.querySelector(".dp-alert-warning"), null)

  // The user sees the empty page, and can go on from it.
  await click(panel, footer(panel), "Next")
  assert.deepEqual([rows(panel).length, text(panel.querySelector("[aria-current=page]"))], [0, "2"])
  await click(panel, footer(panel), "Next")
  assert.equal(cells(rows(panel)[0])[0], "3")
  assert.ok(!button(footer(panel), "Next"))

  panel.remove()
  calls.length = 0
  const local = await mount("/things", { ...config, clientSide: true })
  assert.deepEqual(calls, ["", "A", "B"])
  assert.equal(rows(local).length, 2)
})

test("stops at a cursor that comes a second time", async () => {
  const { api, calls } = byCursor({
    "": { next: "A", results: [{ id: 1 }] },
    A: { next: "B", results: [{ id: 2 }] },
    B: { next: "A", results: [{ id: 3 }] },
  })
  const panel = await mount("/things", {
    schema: false,
    clientSide: true,
    pagination: { params: { cursor: "cursor" } },
    fetch: api,
  })

  assert.deepEqual(calls, ["", "A", "B"])
  assert.equal(rows(panel).length, 3)
  assert.ok(text(panel.querySelector(".dp-alert-warning span")).startsWith("Too many records"))
})

test("takes a cursor that is a number, or that a function of the page reads", async () => {
  const bodies = {
    "": { next: 7, meta: { after: "/w==" }, results: [{ id: 1 }] },
    7: { next: null, meta: {}, results: [{ id: 2 }] },
    "/w==": { next: null, meta: {}, results: [{ id: 3 }] },
  }
  const config = { schema: false, clientSide: true, fields: ["id"] }
  const first = byCursor(bodies)
  const panel = await mount("/things", {
    ...config,
    pagination: { params: { cursor: "cursor" } },
    fetch: first.api,
  })
  assert.deepEqual(first.calls, ["", "7"])
  assert.deepEqual(
    rows(panel).map((row) => cells(row)[0]),
    ["1", "2"],
  )

  panel.remove()
  const second = byCursor(bodies)
  const other = await mount("/things", {
    ...config,
    pagination: { params: { cursor: "cursor" }, keys: { next: (body) => body.meta.after } },
    fetch: second.api,
  })
  assert.deepEqual(second.calls, ["", "/w=="])
  assert.deepEqual(
    rows(other).map((row) => cells(row)[0]),
    ["1", "3"],
  )
})

test("shows the error of a function that reads the cursor", async () => {
  const { api } = byCursor({ "": { next: "A", results: [{ id: 1 }] } })
  const panel = await mount("/things", {
    schema: false,
    clientSide: true,
    pagination: {
      params: { cursor: "cursor" },
      keys: {
        next: () => {
          throw new Error("No cursor")
        },
      },
    },
    fetch: api,
  })

  assert.equal(text(panel.querySelector(".dp-alert-error span")), "No cursor")
  assert.equal(header(panel).querySelector(".dp-spinner"), null)
})

test("keeps the page that the user wants when the lookup of the page size fails", async () => {
  let fails = true
  const calls = []
  const api = async (url) => {
    const query = new URL(url, location.href).searchParams
    calls.push(query.toString())
    if (fails) {
      return { ok: false, status: 500, statusText: "Broken", text: async () => "" }
    }
    const offset = Number(query.get("offset")) || 0
    const results = [1, 2, 3, 4].slice(offset, offset + 2).map((id) => ({ id }))
    const body = { count: 4, next: offset + 2 < 4 ? "more" : null, results }
    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
  }
  const panel = await mount("/things", {
    schema: false,
    fields: ["id"],
    pagination: { params: { offset: "offset", pageSize: "limit" }, pageSize: 2, initialPage: 2 },
    fetch: api,
  })
  assert.ok(panel.querySelector(".dp-alert-error"))

  fails = false
  await click(panel, panel, "Refresh")
  assert.deepEqual(calls, ["limit=2", "limit=2", "offset=2&limit=2"])
  assert.equal(cells(rows(panel)[0])[0], "3")
  assert.equal(text(panel.querySelector("[aria-current=page]")), "2")
})

// A panel with a width, and a way to change it as the browser does.
async function sized(t, width, config, src = "/api/users") {
  const observers = []
  const given = globalThis.ResizeObserver
  t.after(() => (globalThis.ResizeObserver = given))
  globalThis.ResizeObserver = class {
    constructor(callback) {
      observers.push(callback)
    }

    observe() {}

    disconnect() {}
  }
  const panel = await mount(src, config, (node) => {
    node.getBoundingClientRect = () => ({ width })
  })
  const resize = async (now) => {
    observers.at(-1)([{ contentRect: { width: now } }])
    await wait(30)
    await settle(panel)
  }

  return { panel, resize, observers }
}

test("keeps the search box before the buttons at every width, with what the user typed", async (t) => {
  const { panel, resize } = await sized(t, 1200, {})
  const order = () =>
    [...header(panel).querySelectorAll(".dp-search, .dp-buttons")].map((node) => node.className)
  assert.deepEqual(order(), ["dp-search", "dp-buttons"])

  // The user is in the search box when the panel gets narrow. The box shows above the buttons
  // there, so it is the same box at the same place in the document.
  const search = header(panel).querySelector(".dp-search")
  await change(panel, search, "bob", "input")
  search.focus()
  search.setSelectionRange(1, 2)
  await resize(400)
  assert.ok(panel.classList.contains("dp-compact"))
  assert.deepEqual(order(), ["dp-search", "dp-buttons"])
  assert.ok(header(panel).querySelector(".dp-search") === search)
  assert.equal(search.value, "bob")
  assert.ok(panel.ownerDocument.activeElement === search)
  assert.deepEqual([search.selectionStart, search.selectionEnd], [1, 2])

  await resize(1200)
  assert.deepEqual(order(), ["dp-search", "dp-buttons"])
  assert.ok(header(panel).querySelector(".dp-search") === search)
})

test("keeps the focus on the same action of a row when the panel gets narrow or wide", async (t) => {
  const { panel, resize } = await sized(t, 1200, {})
  const cell = () => rows(panel)[0].querySelector("td.dp-row-actions")
  const more = () => cell().querySelector(":scope > .dp-menu-wrap > button[data-action=menu]")
  button(cell(), "Edit").focus()

  // Edit goes in the menu, which is closed: its button takes the focus.
  await resize(300)
  assert.ok(panel.classList.contains("dp-compact"))
  assert.ok(document.activeElement === more())

  // Show is a button at both widths.
  button(cell(), "Show").focus()
  await resize(1200)
  assert.ok(!panel.classList.contains("dp-compact"))
  assert.ok(document.activeElement === button(cell(), "Show"))

  // A wide row with no menu: the first button of the row.
  const { panel: plain, resize: again } = await sized(t, 300, {}, "/api/teams")
  const first = () => rows(plain)[0].querySelector("td.dp-row-actions button")
  rows(plain)[0].querySelector("td.dp-row-actions button[data-action=menu]").focus()
  await again(1200)
  assert.ok(rows(plain)[0].querySelector("button[data-action=menu]") === null)
  assert.ok(document.activeElement === first())
})

test("puts the search box at the start of a header that has no title and no description", async () => {
  const parts = (panel) => [...header(panel).children].map((node) => node.className)
  const toolbar = (panel) =>
    [...header(panel).querySelector(".dp-toolbar").children].map((node) => node.className)

  const named = await mount("/api/users")
  assert.equal(header(named).classList.contains("dp-untitled"), false)
  assert.deepEqual(parts(named), ["dp-heading", "dp-toolbar"])
  assert.deepEqual(toolbar(named), ["dp-search", "dp-buttons"])

  // A blank text and a false both take the title away.
  for (const title of ["", false]) {
    const panel = await mount("/api/users", { title, description: false })
    assert.equal(header(panel).classList.contains("dp-untitled"), true)
    assert.deepEqual(parts(panel), ["dp-toolbar"])
    // The sign of a load has a place of its own, between the box and the buttons.
    assert.deepEqual(toolbar(panel), ["dp-search", "dp-title dp-busy", "dp-buttons"])
    assert.equal(text(header(panel).querySelector(".dp-busy")), "")
  }

  // A description alone keeps the heading.
  const described = await mount("/api/users", { title: "" })
  assert.equal(header(described).classList.contains("dp-untitled"), false)

  // The sign of a load in progress still shows.
  const panel = await mount("/api/users", { title: "", description: false })
  const release = hold((call) => call.method === "GET")
  panel.refresh()
  await tick(panel)
  assert.ok(header(panel).querySelector(".dp-busy .dp-spinner"))
  release()
  mock.gate = null
  await settle(panel)
  assert.ok(header(panel).querySelector(".dp-busy .dp-spinner") === null)
})

test("leaves out the columns that the page names when the panel is too narrow for them", async (t) => {
  const config = {
    fields: ["id", "login", "name", "age"],
    hideBelow: { name: 700, age: 1000 },
    compact: false,
  }
  const { panel, resize } = await sized(t, 1200, config)
  assert.deepEqual(headings(panel), ["ID", "Login", "Name", "Age"])

  await resize(800)
  assert.deepEqual(headings(panel), ["ID", "Login", "Name"])
  assert.equal(cells(rows(panel)[0]).length, 4)
  await resize(400)
  assert.deepEqual(headings(panel), ["ID", "Login"])

  // The user asks for a column that the width took away, and it stays at every width.
  await click(panel, tableHead(panel), "Columns")
  const box = (label) => columnItem(panel, label).querySelector("input")
  assert.deepEqual([box("Name").checked, box("Age").checked], [false, false])
  await change(panel, box("Age"), true)
  assert.deepEqual(headings(panel), ["ID", "Login", "Age"])
  assert.deepEqual(JSON.parse(localStorage.getItem("data-panels:columns:/api/users")), {
    order: [],
    hidden: [],
    shown: ["age"],
  })

  // Without that wish, the column comes and goes with the width again.
  await change(panel, box("Age"), false)
  assert.equal(localStorage.getItem("data-panels:columns:/api/users"), null)
  await resize(1200)
  assert.deepEqual(headings(panel), ["ID", "Login", "Name", "Age"])

  // A column that has room is out only when the user hides it.
  await change(panel, box("Name"), false)
  await resize(400)
  await resize(1200)
  assert.deepEqual(headings(panel), ["ID", "Login", "Age"])
})

test("starts from the columns on screen when the width would leave none", async (t) => {
  // A field that the panel does not have now keeps the choice of the user.
  const stored = { order: [], hidden: ["age"], shown: [] }
  localStorage.setItem("data-panels:columns:/api/users", JSON.stringify(stored))
  const { panel } = await sized(t, 300, {
    fields: ["id", "login"],
    hideBelow: { id: 500, login: 500, age: 500 },
  })
  assert.deepEqual(headings(panel), ["ID", "Login"])

  // The user hides one of the two: the other stays, and is the last.
  await click(panel, tableHead(panel), "Columns")
  const box = (label) => columnItem(panel, label).querySelector("input")
  assert.deepEqual([box("ID").checked, box("Login").checked], [true, true])
  await change(panel, box("ID"), false)
  assert.deepEqual(headings(panel), ["Login"])
  assert.deepEqual([box("ID").checked, box("Login").disabled], [false, true])
  assert.deepEqual(JSON.parse(localStorage.getItem("data-panels:columns:/api/users")), {
    order: [],
    hidden: ["age"],
    shown: ["login"],
  })
})

test("gives the focus to a box that is on after Reset, and names a button by text", async (t) => {
  const { panel } = await sized(t, 300, {
    fields: ["id", "login"],
    hideBelow: { login: 500 },
    fieldConfig: {
      login: { label: html`<b title=${"not text"}>${["Acc", "ount"]}</b> ${html`<i>name</i>`}` },
    },
  })
  assert.equal(headings(panel).length, 1)

  await click(panel, tableHead(panel), "Columns")
  const items = columnItems(panel)
  // The name of a button is the text of the label that the user sees.
  const up = items[1].querySelector("[data-action=up]")
  assert.equal(up.title, "Move Account name up")
  assert.equal(text(up), "Move Account name up")
  items[1].querySelector("[data-action=up]").click()
  await settle(panel)
  await click(panel, panel.querySelector(".dp-columns"), "Reset")

  // The box of the only column on screen is off.
  const boxes = columnItems(panel).map((item) => item.querySelector("input"))
  assert.deepEqual(
    boxes.map((input) => input.disabled),
    [true, false],
  )
  assert.ok(document.activeElement === boxes[1])
})

test("leaves the columns of a new configuration alone when an old resize comes late", async (t) => {
  const frames = []
  t.mock.method(globalThis, "requestAnimationFrame", (callback) => frames.push(callback))
  const { panel, observers } = await sized(t, 1200, {
    fields: ["id", "login"],
    hideBelow: { login: 500 },
    compact: false,
  })

  // The browser reports a narrow panel, and the page gives another configuration before the
  // next frame.
  observers.at(-1)([{ contentRect: { width: 300 } }])
  panel.config = { ...panel.config, hideBelow: {}, compact: false }
  await settle(panel)
  frames.forEach((frame) => frame())
  await settle(panel)

  assert.deepEqual(headings(panel), ["ID", "Login"])
})

test("takes the last width when two resizes come before the next frame", async (t) => {
  const frames = []
  t.mock.method(globalThis, "requestAnimationFrame", (callback) => frames.push(callback))
  const { panel, observers } = await sized(t, 1200, {
    fields: ["id", "login"],
    hideBelow: { login: 500 },
    compact: false,
  })

  // Narrow, and wide again: the second width is the one that the panel shows now.
  observers.at(-1)([{ contentRect: { width: 300 } }])
  observers.at(-1)([{ contentRect: { width: 1200 } }])
  assert.equal(frames.length, 1)
  frames.splice(0).forEach((frame) => frame())
  await settle(panel)
  assert.deepEqual(headings(panel), ["ID", "Login"])

  observers.at(-1)([{ contentRect: { width: 300 } }])
  frames.splice(0).forEach((frame) => frame())
  await settle(panel)
  assert.deepEqual(headings(panel), ["ID"])
})

test("does not fail when the Columns view closes right after Reset", async () => {
  const panel = await mount("/api/users", { fields: ["id", "login"] })
  await click(panel, tableHead(panel), "Columns")
  const view = panel.querySelector(".dp-columns")
  await change(panel, columnItem(panel, "Login").querySelector("input"), false)

  // A rejection that nothing handles fails the test.
  button(view, "Reset").click()
  button(view, "Close").click()
  await settle(panel)
  await wait(20)
  assert.equal(panel.querySelector(".dp-columns"), null)
  assert.deepEqual(headings(panel), ["ID", "Login"])
})

test("filters by a choice with a blank value in the browser only", async () => {
  const panel = await mount("/api/users", { clientSide: true, filterFields: ["status"] })
  await addFilter(panel, "Status")
  const status = panel.querySelector(".dp-filters select")

  assert.deepEqual(
    [...status.options].map((option) => text(option)),
    ["Any", "Unknown", "Online", "Offline", "Busy"],
  )
  await change(panel, status, "0")
  assert.equal(count(panel), "15 total")
})

test("filters by a field that no other list names", async () => {
  const panel = await mount("/api/users", {
    fields: ["id", "login"],
    filterFields: ["status"],
  })
  assert.deepEqual(headings(panel), ["ID", "Login"])

  await addFilter(panel, "Status")
  await change(panel, panel.querySelector(".dp-filters select"), "1")
  assert.equal(sent(), "GET /api/users?status=online")
})

test("finds a filter to add when the label of its field is no text", async () => {
  const panel = await mount("/api/users", {
    filterFields: ["status", "login"],
    fieldConfig: { status: { label: html`<i>Presence</i> now` } },
  })
  await click(panel, header(panel), "Filters")
  const box = panel.querySelector(".dp-filter-add")
  const input = box.querySelector("input")
  assert.equal(input.getAttribute("aria-controls"), box.querySelector("[role=listbox]").id)
  // The search is in the text that the user sees.
  input.value = "presence n"
  input.dispatchEvent(new Event("input", { bubbles: true }))
  await settle(panel)

  const options = [...box.querySelectorAll("[role=option]")]
  assert.equal(options.length, 1)
  assert.equal(options[0].getAttribute("aria-selected"), "false")
})

test("does not count a filter that the user added and gave no value", async () => {
  const panel = await mount("/api/users", { filterFields: ["status", "login"] })
  const uses = () => JSON.parse(localStorage.getItem("data-panels:filters:/api/users"))

  const remove = async (name) => {
    panel.querySelector(`[data-filter=${name}] [data-action=remove-filter]`).click()
    await settle(panel)
  }

  await addFilter(panel, "Login")
  assert.deepEqual(uses(), { login: 1 })
  await remove("login")
  assert.deepEqual(uses(), {})

  // A filter that the user gave a value counts.
  await addFilter(panel, "Status")
  await change(panel, panel.querySelector(".dp-filters select"), "1")
  await remove("status")
  assert.deepEqual(uses(), { status: 1 })
})

test("shows no pager for the only page of a list with cursors", async () => {
  const { api } = byCursor({ "": { next: null, results: [{ id: 1 }] } })
  const panel = await mount("/things", {
    schema: false,
    pagination: { params: { cursor: "cursor" } },
    fetch: api,
  })

  assert.equal(count(panel), "1 total")
  assert.equal(panel.querySelector("[aria-current=page]"), null)
})

test("reads the next page of a list from the key that the page names", async () => {
  const calls = []
  const api = async (url) => {
    const after = new URL(url, location.href).searchParams.get("after")
    calls.push(after)
    const body = after
      ? { data: [{ id: 2 }], meta: { next_cursor: null } }
      : { data: [{ id: 1 }], meta: { next_cursor: "abc" } }
    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
  }
  const panel = await mount("/things", {
    schema: false,
    pagination: {
      params: { cursor: "after" },
      keys: { results: "data", next: "meta.next_cursor" },
    },
    fetch: api,
  })

  await click(panel, footer(panel), "Next")
  assert.deepEqual(calls, [null, "abc"])
  assert.equal(cells(rows(panel)[0])[0], "2")
  assert.ok(!button(footer(panel), "Next"))
})

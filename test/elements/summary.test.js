import assert from "node:assert/strict"
import { test } from "node:test"

import {
  click,
  createMockApi,
  footer,
  header,
  hold,
  html,
  mock,
  mount,
  place,
  rows,
  settle,
  text,
  tick,
} from "../support/panel.js"

const config = {
  listFields: ["login", "age", "balance", "is_admin"],
  pagination: { pageSize: 5 },
  locale: "en-US",
}
const table = (panel) => panel.querySelector(":scope > .dp-body > .dp-table-wrapper > table")
const summary = (panel) => [...table(panel).querySelectorAll(":scope > tfoot > tr.dp-summary")]
// The cells of a row, with the count of the columns of a cell that has more than one.
const cellsOf = (row) =>
  [...row.children].map((cell) =>
    cell.colSpan > 1 ? `${text(cell)} (${cell.colSpan})` : text(cell),
  )
const search = async (panel, value) => {
  const input = header(panel).querySelector("input[type=search]")
  input.value = value
  input.dispatchEvent(new Event("change", { bubbles: true }))
  await settle(panel)
}
// The requests to the endpoint of a summary row.
const asked = () =>
  mock.calls.filter((call) => call.path.startsWith("/api/users/summary")).map((call) => call.path)

test("shows no foot for a panel with no summary", async () => {
  const panel = await mount("/api/users", config)

  assert.ok(table(panel).querySelector("tfoot") === null)
})

test("shows the calculations of the page below their columns, each with its name", async () => {
  const panel = await mount("/api/users", {
    ...config,
    summary: { fields: { age: "sum", balance: "average", is_admin: "count" } },
  })
  const [row, ...rest] = summary(panel)

  assert.equal(rest.length, 0)
  assert.ok(table(panel).querySelector(":scope > tbody + tfoot"))
  // The column before the first value has the name of the row, for a screen reader.
  const [head] = row.children
  assert.equal(head.tagName, "TH")
  assert.equal(head.getAttribute("scope"), "row")
  assert.ok(head.querySelector(".dp-sr"))
  assert.deepEqual(cellsOf(row), ["Summary", "sum 170", "average 274.62", "count 1", ""])
  // A cell for each column of the table, so that each value is below its heading.
  assert.equal(row.children.length, rows(panel)[0].children.length)
  assert.equal(row.querySelector("td[data-field=age] .dp-summary-caption").textContent, "sum")

  await click(panel, footer(panel), "2")
  assert.deepEqual(cellsOf(summary(panel)[0]), [
    "Summary",
    "sum 245",
    "average 961.17",
    "count 1",
    "",
  ])
})

test("names the values by the label of the row, and a cell by its own label", async () => {
  const panel = await mount("/api/users", {
    ...config,
    summary: [
      { label: "This page", fields: { age: "sum", balance: { calc: "sum", label: "in all" } } },
      { fields: { age: { calc: "max", label: false }, balance: { calc: "min", label: "least" } } },
    ],
  })

  assert.deepEqual(summary(panel).map(cellsOf), [
    ["This page", "170", "in all 1,373.1", "", ""],
    ["Summary", "48", "least 0", "", ""],
  ])
  assert.ok(summary(panel)[0].querySelector("th .dp-sr") === null)
})

test("gives the label the columns before the first value, with that of the boxes", async () => {
  const panel = await mount("/api/users", {
    ...config,
    selectable: true,
    summary: { label: "Totals", fields: { balance: "sum" } },
  })

  assert.deepEqual(cellsOf(summary(panel)[0]), ["Totals (3)", "1,373.1", "", ""])
  assert.equal(summary(panel)[0].children.length + 2, rows(panel)[0].children.length)
})

test("puts the label above the first value when no column is free", async () => {
  const panel = await mount("/api/users", {
    ...config,
    listFields: ["age", "login"],
    summary: [{ label: "Totals", fields: { age: "sum" } }, { fields: { age: "max" } }],
  })
  const [labeled, plain] = summary(panel)

  assert.ok(labeled.querySelector("th") === null)
  assert.deepEqual(cellsOf(labeled), ["Totals 170", "", ""])
  assert.equal(text(labeled.querySelector("td[data-field=age] > .dp-summary-label")), "Totals")
  // A screen reader still gets a name for the row.
  assert.deepEqual(cellsOf(plain), ["Summary max 48", "", ""])
  assert.ok(plain.querySelector("td[data-field=age] > .dp-sr"))
})

test("keeps the label out of the column of the boxes, which is too narrow for it", async () => {
  const panel = await mount("/api/users", {
    ...config,
    listFields: ["age", "login"],
    selectable: true,
    summary: [
      { label: "All records", fields: { age: "sum" } },
      { label: "Gone", src: "/api/nothing", fields: { age: true } },
    ],
  })
  const [row, failed] = summary(panel)

  assert.ok(row.querySelector("th") === null)
  assert.deepEqual(cellsOf(row), ["", "All records 170", "", ""])
  assert.equal(row.children.length, rows(panel)[0].children.length)
  assert.deepEqual(cellsOf(failed), ["", "Gone [404] Not found. (3)"])
})

test("follows the columns as the user arranged them", async () => {
  localStorage.setItem(
    "data-panels:columns:/api/users",
    JSON.stringify({ order: ["is_admin", "balance", "login", "age"], hidden: ["age"], shown: [] }),
  )
  const panel = await mount("/api/users", {
    ...config,
    summary: [
      { label: "Page", fields: { age: "sum", balance: "sum" } },
      { label: "Ages", fields: { age: "max" } },
      { label: "Admins", fields: { is_admin: "count" } },
    ],
  })

  // The column of the ages is out, and so is the row that has only a value for it.
  assert.deepEqual(summary(panel).map(cellsOf), [
    ["Page", "1,373.1", "", ""],
    ["Admins 1", "", "", ""],
  ])
})

test("leaves out a row that has no column in the table, and the foot with no row", async () => {
  const panel = await mount("/api/users", {
    ...config,
    summary: [{ fields: { status: "count" } }, { fields: { age: "sum", name: "count" } }],
  })

  assert.deepEqual(summary(panel).map(cellsOf), [["Summary", "sum 170", "", "", ""]])
  assert.equal(summary(panel)[0].dataset.summary, "1")

  const none = await mount("/api/users", { ...config, summary: { fields: { status: "count" } } })
  assert.ok(table(none).querySelector("tfoot") === null)
})

test("shows no summary for a list with no records", async () => {
  const panel = await mount("/api/users", { ...config, summary: { fields: { age: "sum" } } })

  await search(panel, "nobody")
  assert.equal(rows(panel).length, 0)
  assert.ok(table(panel).querySelector("tfoot") === null)
})

test("reads a value of the whole list from the response of the page", async () => {
  const panel = await mount("/api/users?totals=1", {
    ...config,
    summary: {
      label: "All pages",
      fields: {
        age: { key: "totals.age.average" },
        balance: { key: "totals.balance.sum", label: "sum" },
        is_admin: { key: "totals.admins" },
      },
    },
  })

  assert.deepEqual(cellsOf(summary(panel)[0]), ["All pages", "44.07", "sum 119,146.76", "12", ""])

  // The values are of the list that the search gives.
  await search(panel, "alice")
  assert.deepEqual(cellsOf(summary(panel)[0]), ["All pages", "37.57", "sum 15,951.59", "2", ""])
})

test("asks the endpoint of a row for the records of the list", async () => {
  const panel = await mount("/api/users", {
    ...config,
    initialSort: "-age",
    scopes: ["admins"],
    summary: [
      { label: "Page", fields: { age: "average" } },
      {
        label: "All",
        src: "/api/users/summary",
        fields: {
          age: { key: "age.average" },
          balance: { key: "balance.sum" },
          is_admin: { key: "admins" },
        },
      },
    ],
  })

  // No order and no page: they do not change which records the list has.
  assert.deepEqual(asked(), ["/api/users/summary"])
  assert.deepEqual(summary(panel).map(cellsOf), [
    ["Page", "67", "", "", ""],
    ["All", "44.07", "119,146.76", "12", ""],
  ])

  await click(panel, footer(panel), "2")
  assert.deepEqual(asked().slice(1), ["/api/users/summary"])

  await search(panel, "alice")
  assert.deepEqual(asked().slice(2), ["/api/users/summary?search=alice"])
  assert.deepEqual(cellsOf(summary(panel)[1]), ["All", "37.57", "15,951.59", "2", ""])

  await click(panel, panel.querySelector(".dp-scopes"), "Admins")
  assert.deepEqual(asked().slice(3), ["/api/users/summary?search=alice&scope=admins"])
  assert.deepEqual(cellsOf(summary(panel)[1]), ["All", "27.5", "1,178.95", "2", ""])
})

test("shows the list before the answer of a slow endpoint, and drops a late answer", async () => {
  const release = hold((call) => call.path === "/api/users/summary")
  const panel = await mountHeld({
    ...config,
    summary: { label: "All", src: "/api/users/summary", fields: { age: { key: "age.max" } } },
  })

  assert.equal(rows(panel).length, 5)
  assert.deepEqual(cellsOf(summary(panel)[0]), ["All", "", "", "", ""])

  // The first answer comes after a search asked again: it is of another list.
  const second = hold((call) => call.path === "/api/users/summary?search=alice")
  const input = header(panel).querySelector("input[type=search]")
  input.value = "alice"
  input.dispatchEvent(new Event("change", { bubbles: true }))
  await tick(panel, 10)
  release()
  await tick(panel, 10)
  assert.deepEqual(cellsOf(summary(panel)[0]), ["All", "", "", "", ""])

  second()
  await settle(panel)
  assert.deepEqual(cellsOf(summary(panel)[0]), ["All", "59", "", "", ""])
})

test("shows no answer of another list while the endpoint is slow", async () => {
  const errors = []
  const panel = await mount(
    "/api/users",
    {
      ...config,
      summary: [
        { label: "All", src: "/api/users/summary", fields: { age: { key: "age.max" } } },
        { label: "Gone", src: "/api/nothing", fields: { age: true } },
      ],
    },
    (node) => node.addEventListener("dp-error", (event) => errors.push(event.detail.error)),
  )
  const shown = () => summary(panel).map(cellsOf)
  assert.deepEqual(shown(), [
    ["All", "69", "", "", ""],
    ["Gone", "[404] Not found. (4)"],
  ])

  // The same list again: the values stay until the new ones come.
  let release = hold((call) => !call.path.startsWith("/api/users?"))
  panel.refresh()
  await tick(panel, 10)
  assert.deepEqual(shown()[0], ["All", "69", "", "", ""])
  release()
  await settle(panel)

  // Another list: its rows are empty until their own values come.
  release = hold((call) => !call.path.startsWith("/api/users?"))
  const input = header(panel).querySelector("input[type=search]")
  input.value = "alice"
  input.dispatchEvent(new Event("change", { bubbles: true }))
  await tick(panel, 10)
  assert.equal(rows(panel).length, 5)
  assert.deepEqual(shown(), [
    ["All", "", "", "", ""],
    ["Gone", "", "", "", ""],
  ])

  release()
  await settle(panel)
  assert.deepEqual(shown(), [
    ["All", "59", "", "", ""],
    ["Gone", "[404] Not found. (4)"],
  ])
  assert.equal(errors.length, 3)
})

test("takes no answer while the panel is out of the page, and asks when it returns", async () => {
  const errors = []
  const panel = await mount(
    "/api/users",
    {
      ...config,
      summary: [
        { label: "All", src: "/api/users/summary", fields: { age: { key: "age.max" } } },
        { label: "Gone", src: "/api/nothing", fields: { age: true } },
      ],
    },
    (node) => node.addEventListener("dp-error", (event) => errors.push(event.detail.error)),
  )
  assert.equal(errors.length, 1)

  const release = hold((call) => !call.path.startsWith("/api/users?"))
  panel.refresh()
  await tick(panel, 10)
  panel.remove()
  release()
  await tick(panel, 10)
  assert.equal(errors.length, 1, "no event from a panel that is out of the page")

  const requests = asked().length
  document.body.append(panel)
  await settle(panel)
  assert.equal(asked().length, requests + 1)
  assert.equal(errors.length, 2)
  assert.deepEqual(cellsOf(summary(panel)[0]), ["All", "69", "", "", ""])

  // A panel that had all of its answers asks nothing when it returns.
  panel.remove()
  document.body.append(panel)
  await settle(panel)
  assert.equal(asked().length, requests + 1)
})

// Put a panel in the page, and wait for its list, but not for a response that the test holds.
async function mountHeld(options) {
  const panel = place("/api/users", options)
  await tick(panel, 20)

  return panel
}

test("says in the row that its endpoint failed, and tells the page", async () => {
  const errors = []
  const panel = await mount(
    "/api/users",
    {
      ...config,
      summary: [
        { label: "Page", fields: { balance: "sum" } },
        { label: "All", src: "/api/nothing", fields: { balance: true } },
      ],
    },
    (node) => node.addEventListener("dp-error", (event) => errors.push(event.detail.error)),
  )

  assert.deepEqual(errors, ["[404] Not found."])
  assert.deepEqual(summary(panel).map(cellsOf), [
    ["Page (2)", "1,373.1", "", ""],
    ["All (2)", "[404] Not found. (3)"],
  ])
  assert.ok(summary(panel)[1].querySelector("td.dp-summary-error"))
  // The list itself is good.
  assert.ok(panel.querySelector(".dp-alert") === null)
  assert.equal(rows(panel).length, 5)
})

test("says in the row that the address of its endpoint is no address", async () => {
  const errors = []
  const panel = await mount(
    "/api/users",
    { ...config, summary: { label: "Bad", src: "http://[invalid", fields: { age: true } } },
    (node) => node.addEventListener("dp-error", (event) => errors.push(event.detail.error)),
  )

  assert.equal(errors.length, 1)
  assert.deepEqual(cellsOf(summary(panel)[0]), ["Bad", `${errors[0]} (4)`])
  assert.equal(rows(panel).length, 5)
})

test("asks no endpoint for a list with no records", async () => {
  const panel = await mount("/api/users", {
    ...config,
    summary: { label: "All", src: "/api/users/summary", fields: { age: { key: "age.max" } } },
  })
  assert.equal(asked().length, 1)

  await search(panel, "nobody")
  assert.equal(rows(panel).length, 0)
  assert.equal(asked().length, 1)

  await search(panel, "alice")
  assert.deepEqual(asked().slice(1), ["/api/users/summary?search=alice"])
  assert.deepEqual(cellsOf(summary(panel)[0]), ["All", "59", "", "", ""])
})

test("shows no label for a cell that has nothing to show", async () => {
  const { nothing } = await import("../../src/index.js")
  const panel = await mount("/api/users", {
    ...config,
    summary: {
      label: "All",
      fields: {
        age: { key: "missing", label: "avg" },
        balance: { calc: "sum", label: "none", render: () => nothing },
        is_admin: { calc: "count", label: "null", render: () => null },
      },
    },
  })

  assert.deepEqual(cellsOf(summary(panel)[0]), ["All", "", "", "", ""])
})

test("keeps the label of a row that failed when no column is free for it", async () => {
  const panel = await mount("/api/users", {
    ...config,
    summary: { label: "All", src: "/api/nothing", fields: { login: true } },
  })
  const [row] = summary(panel)

  assert.deepEqual(cellsOf(row), ["All [404] Not found. (5)"])
  assert.equal(text(row.querySelector("td.dp-summary-error > .dp-summary-label")), "All")
})

test("calculates from every record of a list in the browser with `all`", async () => {
  const panel = await mount("/api/plain/users", {
    ...config,
    clientSide: true,
    summary: [
      { label: "Page", fields: { age: "sum", is_admin: "count" } },
      { label: "All", all: true, fields: { age: "sum", is_admin: "count" } },
    ],
  })
  const requests = mock.calls.length

  assert.deepEqual(summary(panel).map(cellsOf), [
    ["Page", "170", "", "1", ""],
    ["All", "2,512", "", "12", ""],
  ])

  // The search is of the browser: the rows follow it with no request.
  await search(panel, "alice")
  assert.deepEqual(summary(panel).map(cellsOf), [
    ["Page", "180", "", "1", ""],
    ["All", "263", "", "2", ""],
  ])
  assert.equal(mock.calls.length, requests)
})

test("asks the endpoint again for a search in the browser", async () => {
  const panel = await mount("/api/plain/users", {
    ...config,
    clientSide: true,
    summary: { label: "All", src: "/api/users/summary", fields: { age: { key: "age.max" } } },
  })

  assert.deepEqual(asked(), ["/api/users/summary"])
  await search(panel, "alice")
  assert.deepEqual(asked().slice(1), ["/api/users/summary?search=alice"])
  assert.deepEqual(cellsOf(summary(panel)[0]), ["All", "59", "", "", ""])

  // Another page of the same list has the same answer.
  await click(panel, footer(panel), "2")
  assert.equal(asked().length, 2)
})

test("gives a function the records, the response and the field", async () => {
  const seen = []
  const panel = await mount("/api/users?totals=1", {
    ...config,
    summary: {
      label: "Mine",
      fields: {
        age: (context) => {
          seen.push(context)
          return context.html`<b class="mine">${context.records.length} of ${context.data.count}</b>`
        },
        balance: {
          calc: (values) => values.filter((value) => Number(value) > 200).length,
          render: (value, { html: tag }) => tag`<i>${value} large</i>`,
        },
        is_admin: { key: "totals.admins", render: (value) => `${value} admins` },
      },
    },
  })
  const [row] = summary(panel)

  assert.deepEqual(cellsOf(row), ["Mine", "5 of 57", "3 large", "12 admins", ""])
  assert.ok(row.querySelector("td[data-field=age] > b.mine"))
  assert.ok(row.querySelector("td[data-field=balance] > i"))
  const [context] = seen
  assert.equal(context.field.name, "age")
  assert.ok(context.panel === panel)
  assert.ok(context.html === html)
  assert.deepEqual(
    context.records.map((record) => record.age),
    [20, 27, 34, 41, 48],
  )
  assert.equal(context.data.totals.count, 57)
})

test("follows the records after a write", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/users", {
    ...config,
    summary: [
      { label: "Page", fields: { age: "sum" } },
      { label: "All", src: "/api/users/summary", fields: { age: { key: "age.max" } } },
    ],
  })
  assert.deepEqual(summary(panel).map(cellsOf), [
    ["Page", "170", "", "", ""],
    ["All", "69", "", "", ""],
  ])

  mock.api.users[0].age = 90
  await panel.refresh()
  await settle(panel)
  assert.deepEqual(summary(panel).map(cellsOf), [
    ["Page", "240", "", "", ""],
    ["All", "90", "", "", ""],
  ])
})

test("says the names of the calculations in the words of the panel", async () => {
  const { default: de } = await import("../../src/words/de.js")
  const panel = await mount("/api/users", {
    ...config,
    words: de,
    locale: "de-DE",
    summary: {
      fields: { login: "count", age: "average", balance: "sum", is_admin: "count" },
    },
  })

  assert.deepEqual(cellsOf(summary(panel)[0]), [
    "Zusammenfassung Anzahl 5",
    "Durchschnitt 34",
    "Summe 1.373,1",
    "Anzahl 1",
    "",
  ])
})

test("has no summary for a resource of one record", async () => {
  const panel = await mount("/api/account", {
    summary: { src: "/api/users/summary", fields: { age: "sum", balance: true } },
  })

  assert.ok(panel.querySelector("tfoot") === null)
  assert.deepEqual(asked(), [])
})

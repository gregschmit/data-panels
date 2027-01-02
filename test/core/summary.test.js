import assert from "node:assert/strict"
import { test } from "node:test"

import { summaryQuery } from "../../src/core/list.js"
import { buildResource, mergeConfig } from "../../src/core/resource.js"
import { buildSummary, summaryText, summaryValue } from "../../src/core/summary.js"

const build = (config) => buildResource(mergeConfig({ src: "/api/users", ...config }))
const field = (name, type = "string", more = {}) => ({ name, type, format: null, ...more })
const records = [
  { age: 20, balance: "0.10", on: true, tags: ["a"], name: "Ann", day: "2026-03-01" },
  { age: 31, balance: "0.20", on: false, tags: [], name: "", day: "2026-01-15" },
  { age: null, balance: null, on: null, tags: null, name: "Cy", day: null },
  { age: "9", balance: "x", on: true, tags: ["b", "c"], name: "Di", day: "2026-02-10" },
]
// The value of the cell that a row gives to a field.
const value = (given, of, data = null) => {
  const [row] = buildSummary({ fields: { [of.name]: given } })

  return summaryValue(row.cells[of.name], { records, data, field: of })
}

test("has no rows with no summary, and no row for a summary with no cell", () => {
  const silent = console.warn
  console.warn = () => {}
  try {
    assert.deepEqual(build({}).summary, [])
    assert.deepEqual(buildSummary(null), [])
    assert.deepEqual(buildSummary([]), [])
    assert.deepEqual(buildSummary({ label: "None" }), [])
    assert.deepEqual(buildSummary({ fields: {} }), [])
    assert.deepEqual(buildSummary({ fields: { age: "median", name: null, on: {}, day: 3 } }), [])
    assert.deepEqual(buildSummary(["sum", 1, null]), [])
  } finally {
    console.warn = silent
  }
})

test("says that a name is no calculation", () => {
  const silent = console.warn
  const said = []
  console.warn = (message) => said.push(message)
  try {
    buildSummary({ fields: { age: "avg" } })
  } finally {
    console.warn = silent
  }

  assert.deepEqual(said, ['data-panels: "avg" is no calculation of a summary'])
})

test("reads one row, or a list of rows, with the short forms of a cell", () => {
  const content = () => "x"
  const calc = () => 1
  const render = () => "y"
  const blank = { calc: null, key: null, label: null, format: null, render: null, content: null }

  assert.deepEqual(buildSummary({ fields: { age: "average" } }), [
    { label: "", src: null, all: false, cells: { age: { ...blank, calc: "average" } } },
  ])
  assert.deepEqual(
    build({
      summary: [
        { label: "Page", all: 1, fields: { age: "sum", name: content } },
        {
          label: "All",
          src: "/api/users/summary",
          fields: {
            balance: true,
            age: { key: "age.average", label: "avg", format: { maximumFractionDigits: 1 } },
            on: { calc, label: false, format: false, render },
            day: { calc: "median", render },
          },
        },
      ],
    }).summary,
    [
      {
        label: "Page",
        src: null,
        all: true,
        cells: { age: { ...blank, calc: "sum" }, name: { ...blank, content } },
      },
      {
        label: "All",
        src: "/api/users/summary",
        all: false,
        cells: {
          balance: { ...blank, key: "balance" },
          age: {
            ...blank,
            key: "age.average",
            label: "avg",
            format: { maximumFractionDigits: 1 },
          },
          on: { ...blank, calc, label: false, format: false, render },
          day: { ...blank, render },
        },
      },
    ],
  )
})

test("calculates from the values of the column, and leaves out what is no number", () => {
  const age = field("age", "integer")
  const balance = field("balance", "decimal")

  assert.equal(value("sum", age), 60)
  // Binary has no 0.1 and no 0.2: the sum is still 0.3.
  assert.equal(value("sum", balance), 0.3)
  assert.equal(value("average", age), 20)
  assert.equal(value("average", balance), 0.15)
  assert.equal(value("min", age), 9)
  assert.equal(value("max", age), 31)
  assert.equal(value("max", balance), 0.2)
  // A box that is on counts as one.
  assert.equal(value("sum", field("on", "boolean")), 2)
  assert.equal(value("sum", field("name")), 0)
  assert.equal(value("average", field("name")), null)
  assert.equal(value("min", field("name")), null)
})

test("keeps small amounts, and the average of large numbers", () => {
  const amount = field("amount", "decimal")
  const value = (calc, ...values) => {
    const [row] = buildSummary({ fields: { amount: calc } })
    const records = values.map((item) => ({ amount: item }))

    return summaryValue(row.cells.amount, { records, data: null, field: amount })
  }

  assert.equal(value("sum", "0.00000000001", "0.00000000002"), 0.00000000003)
  assert.equal(value("sum", 1e20, 1), 1e20)
  assert.equal(value("average", 1e308, 1e308), 1e308)
  assert.equal(value("average", 0.1, 0.2, 0.3), 0.2)
  assert.equal(value("average", 1, 2), 1.5)
})

test("takes a text of spaces, and a number with no end, for no number", () => {
  const age = field("age", "integer")
  const value = (calc, ...values) => {
    const [row] = buildSummary({ fields: { age: calc } })
    const records = values.map((item) => ({ age: item }))

    return summaryValue(row.cells.age, { records, data: null, field: age })
  }

  assert.equal(value("average", 10, "   ", 20), 15)
  assert.equal(value("min", 10, "   ", 20), 10)
  assert.equal(value("sum", "Infinity", "-Infinity", 5, NaN, " 7 "), 12)
  assert.equal(value("max", Infinity, 5), 5)
})

test("counts the values that are not blank, not false and not an empty list", () => {
  assert.equal(value("count", field("age", "integer")), 3)
  assert.equal(value("count", field("on", "boolean")), 2)
  assert.equal(value("count", field("tags", "array")), 2)
  assert.equal(value("count", field("name")), 3)
  assert.equal(value("count", field("none")), 0)
})

test("gives the first and the last moment of a column as the API sent it", () => {
  const day = field("day", "date")
  const at = field("at", "time")
  const times = [{ at: "08:30:00" }, { at: "2000-01-01T07:15:00.000Z" }, { at: null }]
  const [row] = buildSummary({ fields: { at: "min" } })

  assert.equal(value("min", day), "2026-01-15")
  assert.equal(value("max", day), "2026-03-01")
  // A time of day can have a zone.
  const zoned = [{ at: "08:30:00Z" }, { at: "07:15:00Z" }, { at: "09:00:00+02:00" }]
  assert.equal(
    summaryValue(row.cells.at, { records: zoned, data: null, field: at }),
    "09:00:00+02:00",
  )
  assert.equal(
    summaryValue(row.cells.at, { records: times, data: null, field: at }),
    "2000-01-01T07:15:00.000Z",
  )
})

test("gives the values and the context to a calculation of the page", () => {
  const age = field("age", "integer")
  const seen = []
  const calc = (values, context) => {
    seen.push(values, context.field, context.records, context.data)
    return values.filter((item) => item > 18).length
  }

  assert.equal(value({ calc }, age, { count: 4 }), 2)
  assert.deepEqual(seen, [[20, 31, null, "9"], age, records, { count: 4 }])
  assert.equal(value({ calc: () => undefined }, age), null)
})

test("reads a key of the response, which can be a path", () => {
  const age = field("age", "integer")
  const data = {
    age: 44.5,
    "a.b": 1,
    totals: { age: { average: 12 }, list: [7, 8] },
    none: null,
  }

  assert.equal(value(true, age, data), 44.5)
  assert.equal(value({ key: "totals.age.average" }, age, data), 12)
  assert.equal(value({ key: "a.b" }, age, data), 1)
  assert.equal(value({ key: "totals.list.1" }, age, data), 8)
  // The key goes before the calculation.
  assert.equal(value({ key: "age", calc: "sum" }, age, data), 44.5)
  assert.equal(value({ key: "none" }, age, data), null)
  assert.equal(value({ key: "totals.age.sum" }, age, data), null)
  assert.equal(value({ key: "age.average.more" }, age, data), null)
  // Only the keys of the response count, not the names that every object has.
  assert.equal(value({ key: "toString" }, age, data), null)
  assert.equal(value({ key: "totals.constructor.name" }, age, data), null)
  // No response yet, or a response that is a list.
  assert.equal(value(true, age, null), null)
  assert.equal(value({ key: "length" }, age, [1, 2]), null)
})

test("shows a number as the field shows its numbers", () => {
  const resource = { locale: "en-US" }
  const cell = (given) => buildSummary({ fields: { x: given } })[0].cells.x
  const age = field("age", "integer")
  const price = field("price", "decimal", { format: { style: "currency", currency: "USD" } })

  assert.equal(summaryText(cell("sum"), age, 1234567, resource), "1,234,567")
  assert.equal(summaryText(cell("sum"), price, 1234.5, resource), "$1,234.50")
  assert.equal(summaryText(cell("average"), age, 33.33333, resource), "33.33")
  assert.equal(summaryText(cell("average"), price, 33.33333, resource), "$33.33")
  // A count of prices is no price.
  assert.equal(summaryText(cell("count"), price, 1200, resource), "1,200")
  assert.equal(summaryText(cell({ key: "n" }), price, 9.5, resource), "$9.50")
  // A number of the API, as text.
  assert.equal(summaryText(cell({ key: "n" }), price, "9.5", resource), "$9.50")
  // A number below a column of other things.
  assert.equal(summaryText(cell({ key: "n" }), field("on", "boolean"), 12, resource), "12")
  assert.equal(summaryText(cell({ key: "n" }), field("name"), 1200, { locale: "de-DE" }), "1.200")
})

test("shows the first and the last moment of a column as a moment", () => {
  const resource = { locale: "en-US" }
  const cell = (given) => buildSummary({ fields: { x: given } })[0].cells.x
  const at = field("at", "datetime", { format: { dateStyle: "medium", timeZone: "UTC" } })
  const moment = Date.UTC(2024, 0, 1)

  // An API can count the time of a moment.
  assert.equal(summaryText(cell("max"), at, moment, resource), "Jan 1, 2024")
  assert.equal(summaryText(cell("min"), at, "2024-01-01T00:00:00Z", resource), "Jan 1, 2024")
  // A count of moments is a number, and so is a number of the API below the column.
  assert.equal(summaryText(cell("count"), at, 1200, resource), "1,200")
  assert.equal(summaryText(cell({ key: "n" }), at, 1200, resource), "1,200")
})

test("shows a number that the API sends as text below a column of checkboxes", () => {
  const resource = { locale: "en-US" }
  const cell = buildSummary({ fields: { on: { key: "n" } } })[0].cells.on
  const on = field("on", "boolean")

  assert.equal(summaryText(cell, on, "0", resource), "0")
  assert.equal(summaryText(cell, on, "1200", resource), "1,200")
  assert.equal(summaryText(cell, on, "none", resource), "none")
  assert.equal(summaryText(cell, on, true, resource), "True")
  assert.equal(summaryText(cell, field("name"), "1200", resource), "1,200")
  assert.equal(summaryText(cell, field("name"), "12 of 57", resource), "12 of 57")
})

test("shows words below a column as they are, when they are no value of the column", () => {
  const cell = buildSummary({ fields: { x: { key: "n" } } })[0].cells.x
  const team = field("team", "object", { displayFields: ["name"] })

  assert.equal(summaryText(cell, field("meta", "json"), "5 items", {}), "5 items")
  assert.equal(summaryText(cell, field("tags", "array"), "12", {}), "12")
  assert.equal(summaryText(cell, field("tags", "array"), "none", {}), "none")
  assert.equal(summaryText(cell, field("name"), true, {}), "true")
  // A record below a column of records shows as the column shows it.
  assert.equal(summaryText(cell, team, { id: 1, name: "Sales" }, {}), "Sales")
})

test("takes the format of the cell before that of the field", () => {
  const resource = { locale: "en-US" }
  const cell = (given) => buildSummary({ fields: { x: given } })[0].cells.x
  const price = field("price", "decimal", { format: { style: "currency", currency: "USD" } })
  const day = field("day", "date")

  assert.equal(
    summaryText(cell({ calc: "sum", format: { maximumFractionDigits: 0 } }), price, 99.6, resource),
    "100",
  )
  assert.equal(summaryText(cell({ calc: "sum", format: false }), price, 1234.5, resource), "1234.5")
  assert.equal(summaryText(cell("max"), day, "2026-03-01", resource), "3/1/2026")
  assert.equal(
    summaryText(cell({ calc: "max", format: { dateStyle: "long" } }), day, "2026-03-01", resource),
    "March 1, 2026",
  )
  assert.equal(summaryText(cell("sum"), price, null, resource), "")
  assert.equal(summaryText(cell("sum"), price, "", resource), "")
})

test("does not read a value below a column of choices as one of the choices", () => {
  const status = field("status", "string", { options: [{ value: 1, label: "On" }] })
  const cell = buildSummary({ fields: { status: true } })[0].cells.status

  assert.equal(summaryText(cell, status, "1", {}), "1")
})

test("asks a summary for the records of the list: no order and no page", () => {
  const resource = build({
    src: "/api/users?team=1",
    query: { kind: "staff" },
    searchable: true,
    filterFields: ["status", "age"],
    fieldConfig: { age: { type: "integer", filter: "range" } },
    scopes: ["admins", { name: "adults", filters: { born: [null, "2008-01-01"] } }],
    scopeParam: "only",
    fields: ["id", "status", "age"],
  })
  const state = {
    sort: [{ field: "age", desc: true }],
    search: "ann",
    filters: { status: "online", age: "18..30" },
    scopes: { "": ["admins"] },
    page: 3,
    pageSize: 25,
  }

  assert.deepEqual(summaryQuery(resource, state), [
    ["team", "1"],
    ["search", "ann"],
    ["status", "online"],
    ["age_gte", "18"],
    ["age_lte", "30"],
    ["only", "admins"],
    ["kind", "staff"],
  ])
  assert.deepEqual(summaryQuery(resource, { ...state, scopes: { "": ["adults"] }, search: "" }), [
    ["team", "1"],
    ["status", "online"],
    ["age_gte", "18"],
    ["age_lte", "30"],
    ["born_lte", "2008-01-01"],
    ["kind", "staff"],
  ])
})

test("leaves the order and the page out of the query of a summary, whatever set them", () => {
  const resource = build({
    src: "/api/users?page=3&ordering=name&team=1",
    query: { page_size: 5, limit: 9, kind: "staff" },
    pagination: { params: { offset: "limit", cursor: "after" } },
    fields: ["id"],
  })
  const state = { sort: [], search: "", filters: {}, scopes: {}, page: 2, pageSize: 25 }

  assert.deepEqual(summaryQuery(resource, state), [
    ["team", "1"],
    ["kind", "staff"],
  ])
})

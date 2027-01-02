import assert from "node:assert/strict"
import { test } from "node:test"

import { csvCell, toCsv } from "../../src/core/csv.js"
import { buildResource, mergeConfig } from "../../src/core/resource.js"

const resource = buildResource(
  mergeConfig({
    src: "/api/users",
    listFields: ["id", "name", "age", "status", "admin", "joined", "team", "tags", "avatar"],
    fieldConfig: {
      id: { type: "integer" },
      age: { type: "integer" },
      status: {
        options: [
          { value: "", label: "Unknown" },
          { value: "on", label: "Online" },
        ],
      },
      admin: { type: "boolean" },
      joined: { type: "datetime" },
      team: { type: "object", displayFields: ["name"] },
      tags: { type: "array" },
      avatar: { type: "virtual", render: () => "picture" },
    },
  }),
)

test("writes the list as the rows of a CSV file", () => {
  const records = [
    {
      id: 1,
      name: 'Bob "the builder", Jr.',
      age: 30,
      status: "on",
      admin: true,
      joined: "2026-01-05T09:30:00.000Z",
      team: { id: 7, name: "Support" },
      tags: ["a", "b"],
    },
    { id: 2, name: "Two\nlines", age: null, status: "", admin: false, joined: null, team: null },
  ]

  assert.equal(
    toCsv(resource, records),
    [
      "ID,Name,Age,Status,Admin,Joined,Team,Tags",
      '1,"Bob ""the builder"", Jr.",30,Online,true,2026-01-05T09:30:00.000Z,Support,"a, b"',
      '2,"Two\nlines",,Unknown,false,,,',
      "",
    ].join("\r\n"),
  )
  assert.equal(toCsv(resource, records, ["name", "none", "id"]).split("\r\n")[2], '"Two\nlines",2')
})

test("keeps a spreadsheet from running the text of the API as a formula", () => {
  const text = resource.fields.name
  assert.equal(csvCell(text, "=SUM(A1:A9)"), "'=SUM(A1:A9)")
  assert.equal(csvCell(text, "@cmd"), "'@cmd")
  assert.equal(csvCell(text, "+1 555 0100"), "'+1 555 0100")
  assert.equal(csvCell(text, '=HYPERLINK("x","y")'), `"'=HYPERLINK(""x"",""y"")"`)
  // A number stays a number.
  assert.equal(csvCell(resource.fields.age, -5), "-5")
  assert.equal(csvCell(text, "-12.50"), "-12.50")
  assert.equal(csvCell(text, " padded "), '" padded "')
})

test("finds a formula after the spaces that a spreadsheet takes away", () => {
  const text = resource.fields.name
  assert.equal(csvCell(text, " =1+1"), "' =1+1")
  assert.equal(csvCell(text, "\n@cmd"), '"\'\n@cmd"')
  assert.equal(csvCell(text, "\tname"), "'\tname")
  assert.equal(csvCell(text, " -5"), '" -5"', "a number stays a number")
})

test("writes a value that has no field", () => {
  assert.equal(csvCell(null, "plain"), "plain")
  assert.equal(csvCell(null, { a: 1 }), '"{""a"":1}"')
  assert.equal(csvCell(undefined, [1, 2]), '"[1,2]"')
  assert.equal(csvCell(null, null), "")
})

test("names a column by its field when the label is no text", () => {
  const labeled = {
    ...resource,
    fields: { ...resource.fields, id: { ...resource.fields.id, label: {} } },
  }
  assert.equal(toCsv(labeled, [], ["id", "name"]), "ID,Name\r\n")
})

test("takes a field that only the list of the export names", () => {
  const extra = buildResource(
    mergeConfig({ src: "/a", fields: ["id"], exportFields: ["id", "login"] }),
  )
  assert.equal(toCsv(extra, [{ id: 1, login: "bob" }]), "ID,Login\r\n1,bob\r\n")
})

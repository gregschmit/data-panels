import assert from "node:assert/strict"
import { test } from "node:test"

import { fromInput, parseErrors, readForm, toInput } from "../../src/core/form.js"
import { buildResource, formFields, mergeConfig } from "../../src/core/resource.js"

const resource = buildResource(
  mergeConfig({
    src: "/api/users",
    fieldConfig: {
      id: {},
      login: {},
      age: { type: "integer" },
      balance: { type: "decimal" },
      is_admin: { type: "boolean" },
      day_start: { type: "time" },
      seen_at: { type: "datetime" },
      preferences: { type: "json" },
      state: {
        options: [
          { value: 0, label: "default" },
          { value: 3, label: "archived" },
        ],
      },
    },
  }),
)
const { fields } = resource

test("converts values to inputs", () => {
  assert.equal(toInput(fields.login, null), "")
  assert.equal(toInput(fields.age, 62), "62")
  assert.equal(toInput(fields.is_admin, null), false)
  assert.equal(toInput(fields.day_start, "2000-01-01T08:05:00.000Z"), "08:05")
  assert.equal(toInput(fields.day_start, "08:05:30"), "08:05")
  assert.equal(toInput(fields.preferences, { a: 1 }), '{\n  "a": 1\n}')
  // Rails sends the name of an enum value, and lists the numbers as the values.
  assert.equal(toInput(fields.state, "archived"), "1")
  assert.equal(toInput(fields.state, 3), "1")
  assert.equal(toInput(fields.state, null), "")
})

test("converts inputs to values", () => {
  assert.deepEqual(fromInput(fields.login, ""), { value: "" })
  assert.deepEqual(fromInput(fields.age, ""), { value: null })
  assert.deepEqual(fromInput(fields.age, "41"), { value: 41 })
  assert.ok(fromInput(fields.age, "4.5").error)
  assert.deepEqual(fromInput(fields.balance, "10.50"), { value: "10.50" })
  assert.deepEqual(fromInput(fields.is_admin, true), { value: true })
  assert.deepEqual(fromInput(fields.state, "1"), { value: 3 })
  assert.deepEqual(fromInput(fields.state, ""), { value: null })
  assert.deepEqual(fromInput(fields.preferences, '{"a": [1]}'), { value: { a: [1] } })
  assert.ok(fromInput(fields.preferences, "{oops").error)
})

test("keeps a date and time through the form", () => {
  const input = toInput(fields.seen_at, "2026-11-12T21:30:00.000Z")

  assert.match(input, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  assert.deepEqual(fromInput(fields.seen_at, input), { value: "2026-11-12T21:30:00.000Z" })
})

test("sends only what the user changed", () => {
  const record = {
    id: 7,
    login: "bob",
    age: 30,
    balance: "5.00",
    is_admin: false,
    state: "archived",
  }
  const editable = formFields(resource, resource.updateFields)
  assert.ok(!editable.includes(fields.id), "the primary key is not editable")

  const inputs = { login: "bob", age: "31", balance: "5.00", is_admin: false, state: "1" }
  assert.deepEqual(readForm(editable, inputs, record), { body: { age: 31 }, errors: {} })

  // An API that replaces the record gets every input.
  assert.deepEqual(readForm(editable, inputs, record, true).body, {
    login: "bob",
    age: 31,
    balance: "5.00",
    is_admin: false,
    state: 3,
  })

  // A new record leaves the untouched inputs to the server's defaults.
  assert.deepEqual(readForm(editable, { login: "carol", age: "", is_admin: false }, null), {
    body: { login: "carol" },
    errors: {},
  })

  assert.deepEqual(readForm(editable, { age: "x" }, record), {
    body: {},
    errors: { age: ["must be a whole number"] },
  })
})

test("reads the errors of Rails REST Framework", () => {
  const data = {
    message: "Validation failed",
    errors: { login: ["can't be blank"], base: ["Account is locked"] },
  }

  assert.deepEqual(parseErrors(data, ["base"]), {
    base: ["Account is locked"],
    fields: { login: ["can't be blank"] },
  })
})

test("reads the errors of Django REST Framework", () => {
  const data = { login: ["This field is required."], non_field_errors: ["Passwords differ."] }

  assert.deepEqual(parseErrors(data, ["non_field_errors"]), {
    base: ["Passwords differ."],
    fields: { login: ["This field is required."] },
  })
  assert.deepEqual(parseErrors({ detail: "Not found." }, []), { base: [], fields: {} })
  assert.deepEqual(parseErrors(null, []), { base: [], fields: {} })
})

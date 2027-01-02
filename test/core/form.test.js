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

  // An API that replaces the record gets every value. An untouched one goes back as it came.
  assert.deepEqual(readForm(editable, inputs, record, true).body, {
    login: "bob",
    age: 31,
    balance: "5.00",
    is_admin: false,
    state: "archived",
  })

  // A new record leaves the untouched inputs to the server's defaults. A checkbox with no known
  // default is sent as it shows.
  assert.deepEqual(readForm(editable, { login: "carol", age: "", is_admin: false }, null), {
    body: { login: "carol", is_admin: false },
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

test("sends an untouched value back whole, for an API that replaces the record", () => {
  const record = {
    id: 1,
    login: null,
    day_start: "08:12:45",
    seen_at: "2026-11-12T21:30:23.456Z",
    is_admin: null,
  }
  const editable = formFields(resource, ["login", "day_start", "seen_at", "is_admin"])
  const inputs = Object.fromEntries(
    editable.map((field) => [field.name, toInput(field, record[field.name])]),
  )

  // The inputs hold less: no seconds, and no difference between null and blank.
  assert.equal(inputs.day_start, "08:12")
  assert.deepEqual(readForm(editable, inputs, record, true).body, {
    login: null,
    day_start: "08:12:45",
    seen_at: "2026-11-12T21:30:23.456Z",
    is_admin: null,
  })
})

test("sends an untouched list back as it came, for an API that replaces the record", () => {
  const listed = buildResource(
    mergeConfig({
      src: "/a",
      fieldConfig: {
        name: {},
        tags: {
          type: "array",
          multiple: true,
          options: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ],
        },
        teams: { type: "array", association: { src: "/teams", param: "team_ids" } },
        owner: { type: "object", association: { src: "/users", param: "owner_id" } },
      },
    }),
  )
  // The form cannot show a choice that is gone, nor the order of the lists.
  const record = {
    name: "x",
    tags: ["b", "retired", "a"],
    teams: [{ id: 10 }, { id: 2 }],
    owner: { id: 7, login: "g" },
  }
  const editable = formFields(listed, ["name", "tags", "teams", "owner"])
  const inputs = Object.fromEntries(
    editable.map((field) => [field.name, toInput(field, record[field.name])]),
  )
  inputs.name = "y"

  assert.deepEqual(readForm(editable, inputs, record, true).body, {
    name: "y",
    tags: ["b", "retired", "a"],
    team_ids: [10, 2],
    owner_id: 7,
  })
  assert.deepEqual(readForm(editable, inputs, record).body, { name: "y" })
})

test("sends a default that only the configuration knows", () => {
  const schema = {
    fields: {
      role: { type: "string", default: "member" },
      plan: { type: "string" },
      active: { type: "boolean", default: true },
      admin: { type: "boolean" },
    },
  }
  const config = mergeConfig({ src: "/a", fieldConfig: { plan: { default: "free" } } })
  const editable = formFields(buildResource(config, schema), ["role", "plan", "active", "admin"])
  const inputs = Object.fromEntries(
    editable.map((field) => [field.name, toInput(field, field.default)]),
  )

  // The server applies `role` and `active` by itself.
  assert.deepEqual(readForm(editable, inputs, null).body, { plan: "free", admin: false })
})

test("rejects a whole number that JavaScript cannot hold", () => {
  assert.equal(fromInput(fields.age, "9007199254740993").error, "is too large")
})

test("reads and writes the keys of an association", () => {
  const schema = {
    fields: {
      manager: { type: "object", association: { many: false, param: "manager_id", pk: "id" } },
      teams: { type: "array", association: { many: true, param: "team_ids", pk: "id" } },
    },
  }
  const config = mergeConfig({
    src: "/a",
    fieldConfig: {
      manager: { association: { src: "/users" } },
      teams: { association: { src: "/teams" } },
    },
  })
  const { manager, teams } = buildResource(config, schema).fields

  assert.equal(manager.readonly, false)
  assert.equal(toInput(manager, { id: 3, login: "a" }), "3")
  assert.equal(toInput(manager, 3), "3", "an API can send only the key")
  assert.equal(toInput(manager, null), "")
  assert.equal(toInput(teams, [{ id: 2 }, { id: 10 }]), "[10,2]", "the order does not matter")
  assert.deepEqual(fromInput(manager, ""), { value: null })

  const record = { id: 1, manager: { id: 3 }, teams: [{ id: 2 }] }
  assert.deepEqual(readForm([manager, teams], { manager: "4", teams: "[2]" }, record), {
    body: { manager_id: 4 },
    errors: {},
  })
  assert.deepEqual(readForm([manager, teams], { manager: "3", teams: "[2,5]" }, record).body, {
    team_ids: [2, 5],
  })
})

test("reads a list of options", () => {
  const options = [
    { value: "mon", label: "Monday" },
    { value: "tue", label: "Tuesday" },
  ]
  const config = mergeConfig({
    src: "/a",
    fieldConfig: { days: { type: "array", multiple: true, options } },
  })
  const { days } = buildResource(config).fields

  assert.equal(days.readonly, false)
  assert.equal(toInput(days, ["tue"]), "[1]")
  assert.deepEqual(fromInput(days, "[0,1]"), { value: ["mon", "tue"] })
})

test("reads errors under a field named like a message, or under another key", () => {
  assert.deepEqual(parseErrors({ message: ["is required"] }, []), {
    base: [],
    fields: { message: ["is required"] },
  })

  const data = { error: "Invalid.", fields: { login: ["is required"] } }
  assert.deepEqual(parseErrors(data, [], "fields"), {
    base: [],
    fields: { login: ["is required"] },
  })
})

test("clears a choice with the blank option, when the options have one", () => {
  const options = [
    { value: "", label: "" },
    { value: "on", label: "On" },
  ]
  const config = mergeConfig({ src: "/a", fieldConfig: { status: { options } } })
  const { status } = buildResource(config).fields

  assert.equal(toInput(status, "on"), "1")
  assert.equal(toInput(status, ""), "0")
  assert.equal(toInput(status, undefined), "0", "a new record starts on the blank choice")
  assert.deepEqual(fromInput(status, "0"), { value: "" })
  assert.deepEqual(readForm([status], { status: "0" }, null).body, {}, "nothing changed")
  assert.deepEqual(readForm([status], { status: "0" }, { status: "on" }).body, { status: "" })
})

test("does not take the message of an error response for the error of a field", () => {
  const body = { error: "Bad Request", description: "the URL is not that of an issue" }
  assert.deepEqual(parseErrors(body), { base: [], fields: {} })
  assert.deepEqual(parseErrors({ description: ["is too long"] }).fields, {
    description: ["is too long"],
  })
})

test("reads the errors of nested records", () => {
  const drf = {
    emails: [{}, { email: ["Enter a valid address."] }],
    profile: { bio: ["Too long."] },
  }
  assert.deepEqual(parseErrors(drf).fields, {
    "emails.1.email": ["Enter a valid address."],
    "profile.bio": ["Too long."],
  })

  const mixed = { errors: { tags: ["is too long", { name: ["is blank"] }] } }
  assert.deepEqual(parseErrors(mixed).fields, {
    tags: ["is too long"],
    "tags.1.name": ["is blank"],
  })
})

test("keeps a rich text as the user typed it", () => {
  const { fields } = buildResource(
    mergeConfig({
      src: "/api/posts",
      fieldConfig: { body: { type: "markdown" }, notes: { type: "html" } },
    }),
  )

  assert.equal(toInput(fields.body, "# Title\n\n  text  "), "# Title\n\n  text  ")
  assert.equal(toInput(fields.notes, null), "")
  assert.deepEqual(fromInput(fields.body, "  - item\n"), { value: "  - item\n" })
  assert.deepEqual(fromInput(fields.notes, "<p> a </p>"), { value: "<p> a </p>" })
  assert.deepEqual(fromInput(fields.notes, ""), { value: "" })
})

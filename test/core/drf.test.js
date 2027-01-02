import assert from "node:assert/strict"
import { test } from "node:test"

import { describeDRF, isDRFMetadata } from "../../src/core/drf.js"

// What Django REST Framework answers to `OPTIONS` on a list.
const metadata = {
  name: "User List",
  description: "",
  renders: ["application/json", "text/html"],
  parses: ["application/json"],
  actions: {
    POST: {
      id: { type: "integer", required: false, read_only: true, label: "ID" },
      login: { type: "string", required: true, read_only: false, label: "Login", max_length: 150 },
      score: { type: "float", required: false, read_only: false, label: "Score" },
      joined: { type: "datetime", required: false, read_only: true, label: "Joined" },
      status: {
        type: "choice",
        required: false,
        read_only: false,
        label: "Status",
        choices: [
          { value: "on", display_name: "Online" },
          { value: "off", display_name: "Offline" },
        ],
      },
      days: {
        type: "multiple choice",
        required: false,
        read_only: false,
        label: "Days",
        choices: [{ value: 1, display_name: "Monday" }],
      },
      manager: { type: "field", required: false, read_only: false, label: "Manager" },
      contact: { type: "email", required: false, read_only: false, label: "Contact" },
      site: { type: "url", required: false, read_only: false, label: "Site" },
    },
  },
}

test("describes a resource from the metadata of Django REST Framework", () => {
  const schema = describeDRF(metadata)

  assert.equal(schema.title, null, "the URL names a list better")
  assert.equal(schema.recordTitle, "User")
  assert.equal(schema.can.create, true)
  assert.deepEqual(schema.fields.id, { type: "integer", label: "ID", readonly: true })
  assert.deepEqual(schema.fields.login, { type: "string", label: "Login", required: true })
  assert.equal(schema.fields.score.type, "number")
  assert.equal(schema.fields.joined.type, "datetime")
  assert.deepEqual(schema.fields.status.options, [
    { value: "on", label: "Online" },
    { value: "off", label: "Offline" },
  ])
  assert.equal(schema.fields.days.type, "array")
  assert.equal(schema.fields.days.multiple, true)
  assert.equal(schema.fields.manager.type, "string")
  // An address is text, with the keyboard for it.
  const address = { autocapitalize: "off", autocorrect: "off", spellcheck: "false" }
  assert.deepEqual(schema.fields.contact, {
    type: "string",
    inputOptions: { inputmode: "email", ...address },
    label: "Contact",
  })
  assert.deepEqual(schema.fields.site.inputOptions, { inputmode: "url", ...address })
})

test("gives no schema when the metadata names no fields", () => {
  // A user who may not write gets no `actions`.
  assert.equal(describeDRF({ name: "User List", renders: ["application/json"] }), null)
  assert.equal(isDRFMetadata({ openapi: "3.1.0", paths: {} }), false)
  assert.equal(describeDRF(null), null)
})

test("takes the documentation of the view as the description", () => {
  assert.equal(describeDRF(metadata).description, null)
  assert.equal(
    describeDRF({ ...metadata, description: "The users.\n\nAdmins see all of them." }).description,
    "The users.\n\nAdmins see all of them.",
  )
})

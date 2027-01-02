// The API of the demo and of the tests must stay up when a request is one it cannot read.

import assert from "node:assert/strict"
import { test } from "node:test"

import { createMockApi } from "../../dev/mock-api.js"

const HI = "SGku"

test("refuses a write that it cannot read, and keeps no file of a write that it refuses", async () => {
  const api = createMockApi()
  const post = (body) =>
    api.handle(
      new Request("http://localhost/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      }),
    )
  const before = api.files.size

  const unreadable = [
    '{"title":"x","file":{"io":"!!!","filename":"a.txt"}}',
    '{"title":"x","file":"data:text/plain;base64,!!!"}',
    "null",
    "{",
  ]
  for (const body of unreadable) {
    assert.equal((await post(body)).status, 400, body)
  }
  // The file is good, but the record is not.
  const refused = await post(JSON.stringify({ title: "", file: { io: HI, filename: "a.txt" } }))
  assert.equal(refused.status, 400)
  assert.equal(api.files.size, before)
  assert.equal(api.documents.length, 2)

  // A type that cannot be the value of a header does not become one.
  const content_type = "text/plain\r\nX-Test: 1"
  const made = await post(
    JSON.stringify({ title: "T", file: { io: HI, filename: "a.txt", content_type } }),
  )
  assert.equal(made.status, 201)
  const { file } = await made.json()
  const got = await api.handle(new Request(`http://localhost${file.url}`))
  assert.equal(got.headers.get("content-type"), "application/octet-stream")
  assert.equal(await got.text(), "Hi.")
})

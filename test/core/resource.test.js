import assert from "node:assert/strict"
import { test } from "node:test"

import {
  buildResource,
  collectionUrl,
  DEFAULTS,
  memberUrl,
  mergeConfig,
  recordPermits,
} from "../../src/core/resource.js"

test("merges options over the defaults", (t) => {
  const warn = t.mock.method(console, "warn", () => {})
  const config = mergeConfig(
    { pagination: { pageSize: 5 } },
    { src: "/a", pagination: { params: { page: "p" } }, target: "/old" },
  )

  assert.equal(config.src, "/a")
  assert.deepEqual(config.pagination.pageSize, [5])
  assert.equal(config.pagination.params.page, "p")
  assert.equal(config.pagination.params.pageSize, "page_size")
  assert.equal(warn.mock.calls.length, 1, "an unknown option gives a warning")
  assert.equal(DEFAULTS.pagination.params.page, "page", "the defaults do not change")
})

test("builds the fields from a schema, with the configuration on top", () => {
  const schema = {
    title: "Users",
    pkField: "id",
    fields: {
      id: { type: "integer", label: "ID", readonly: true },
      login: { type: "string", label: "Login", required: true },
      token: { type: "string", writeOnly: true },
      manager: { type: "object", displayFields: ["login"] },
    },
    can: { list: true, create: true, show: true, update: false, delete: true },
    updateMethod: "PUT",
  }
  const config = mergeConfig({
    src: "/api/users/?team=3",
    sortable: true,
    canDelete: false,
    fieldConfig: { login: { label: "Username" }, score: { type: "virtual", render: () => "1" } },
  })
  const resource = buildResource(config, schema)

  assert.equal(resource.url, "/api/users")
  assert.equal(resource.trailingSlash, true)
  assert.deepEqual(resource.baseQuery, { team: "3" })
  assert.equal(resource.title, "Users")
  assert.deepEqual(Object.keys(resource.fields), ["id", "login", "token", "manager", "score"])
  assert.equal(resource.fields.login.label, "Username")
  assert.equal(resource.fields.login.required, true)
  assert.equal(resource.fields.login.sortable, true)
  assert.equal(resource.fields.id.readonly, true)
  assert.equal(resource.fields.manager.readonly, true)
  assert.equal(resource.fields.manager.sortable, false)
  assert.equal(resource.fields.score.readonly, true)
  assert.deepEqual(resource.listFields, ["id", "login", "manager", "score"], "no write-only field")
  assert.deepEqual(resource.can, {
    show: true,
    create: true,
    update: false,
    delete: false,
    refresh: true,
  })
  assert.equal(resource.updateMethod, "PUT")
})

test("infers the fields from a record when nothing names them", () => {
  const sample = {
    id: 1,
    login: "a",
    is_admin: true,
    score: 1.5,
    born_on: "2000-01-31",
    seen_at: "2026-01-01T10:00:00Z",
    tags: [],
    meta: {},
  }
  const resource = buildResource(mergeConfig({ src: "/api/users" }), null, sample)

  assert.deepEqual(
    Object.values(resource.fields).map((field) => field.type),
    ["integer", "string", "boolean", "number", "date", "datetime", "array", "object"],
  )
  assert.equal(resource.title, "Records")
})

test("adds a field that only a list names", () => {
  const resource = buildResource(
    mergeConfig({ src: "/a", fields: ["id"], createFields: [{ Login: ["login"] }] }),
  )

  assert.equal(resource.fields.login.label, "login")
})

test("builds the URLs in the style of `src`", () => {
  const plain = buildResource(mergeConfig({ src: "/api/users" }))
  const slashed = buildResource(mergeConfig({ src: "/api/users/" }))

  assert.equal(collectionUrl(plain), "/api/users")
  assert.equal(memberUrl(plain, "a/b"), "/api/users/a%2Fb")
  assert.equal(memberUrl(plain, 7, "ban"), "/api/users/7/ban")
  assert.equal(collectionUrl(slashed), "/api/users/")
  assert.equal(collectionUrl(slashed, "export"), "/api/users/export/")
  assert.equal(memberUrl(slashed, 7), "/api/users/7/")
})

test("lets a record refuse an action", () => {
  const resource = buildResource(mergeConfig({ src: "/a" }))

  assert.equal(recordPermits(resource, { "can_update?": false }, "update"), false)
  assert.equal(recordPermits(resource, { "can_update?": false }, "delete"), true)
  assert.equal(recordPermits(resource, {}, "update"), true)
})

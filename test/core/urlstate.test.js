import assert from "node:assert/strict"
import { test } from "node:test"

import { readUrlState, writeUrlState } from "../../src/core/urlstate.js"

test("reads the list of a panel from the address of the page", () => {
  const search =
    "?tab=2&users.page=3&users.size=25&users.sort=-name,id&users.search=bob+j" +
    "&users.filter.status=busy&users.filter.age=&teams.page=9"

  assert.deepEqual(readUrlState(search, "users."), {
    page: 3,
    pageSize: 25,
    sort: "-name,id",
    search: "bob j",
    filters: { status: "busy" },
  })
  assert.deepEqual(readUrlState(search, "teams."), {
    page: 9,
    pageSize: null,
    sort: null,
    search: null,
    filters: {},
  })
})

test("reads an address with no prefix, and takes no page that is not a number", () => {
  assert.equal(readUrlState("?page=2", "").page, 2)
  assert.equal(readUrlState("?page=0", "").page, null)
  assert.equal(readUrlState("?page=1.5", "").page, null)
  assert.equal(readUrlState("?page=last", "").page, null)
  // An empty order is an order: the user took the first one away.
  assert.equal(readUrlState("?sort=", "").sort, "")
  assert.equal(readUrlState("", "").sort, null)
})

test("writes the list of a panel, and keeps the other parameters of the page", () => {
  const before = "?tab=2&users.page=3&users.filter.status=busy&teams.page=9"
  const state = { page: 2, pageSize: null, sort: "", search: "a b", filters: { age: "30" } }

  assert.equal(
    writeUrlState(before, "users.", state),
    "?tab=2&teams.page=9&users.page=2&users.sort=&users.search=a+b&users.filter.age=30",
  )

  const none = { page: null, pageSize: null, sort: null, search: null, filters: {} }
  assert.equal(writeUrlState(before, "users.", none), "?tab=2&teams.page=9")
  assert.equal(writeUrlState("?page=4", "", none), "")
})

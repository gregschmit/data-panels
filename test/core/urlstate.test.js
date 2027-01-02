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
    scopes: {},
    show: null,
  })
  assert.deepEqual(readUrlState(search, "teams."), {
    page: 9,
    pageSize: null,
    sort: null,
    search: null,
    filters: {},
    scopes: {},
    show: null,
  })
})

test("reads the scopes of a panel by the key of their group", () => {
  const search = "?users.scope=staff&users.scope.state=on,new&users.scope.kind=&scope=other"

  assert.deepEqual(readUrlState(search, "users.").scopes, {
    "": ["staff"],
    state: ["on", "new"],
    // The user took the scopes of this group off.
    kind: [],
  })
  assert.deepEqual(readUrlState(search, "").scopes, { "": ["other"] })
  // A parameter of the page that only starts with the word is no scope.
  assert.deepEqual(readUrlState("?scopes=a&scoped.b=c", "").scopes, {})
})

test("takes no name from the address that every object has", () => {
  const { scopes, filters } = readUrlState("?scope.__proto__=a,b&filter.__proto__=c", "")

  assert.deepEqual(scopes, {})
  assert.ok(Object.getPrototypeOf(scopes) === Object.prototype)
  assert.ok(Object.getPrototypeOf(filters) === Object.prototype)
  assert.equal(Object.hasOwn(readUrlState("?scope.toString=a", "").scopes, "toString"), true)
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
  const state = {
    page: 2,
    pageSize: null,
    sort: "",
    search: "a b",
    filters: { age: "30" },
    scopes: {},
  }

  assert.equal(
    writeUrlState(before, "users.", state),
    "?tab=2&teams.page=9&users.page=2&users.sort=&users.search=a+b&users.filter.age=30",
  )

  const none = { page: null, pageSize: null, sort: null, search: null, filters: {}, scopes: {} }
  assert.equal(writeUrlState(before, "users.", none), "?tab=2&teams.page=9")
  assert.equal(writeUrlState("?page=4", "", none), "")
})

test("writes the scopes of a panel in the place of those that the address had", () => {
  const none = { page: null, pageSize: null, sort: null, search: null, filters: {} }
  const before = "?tab=2&users.scope=old&users.scope.kind=a&teams.scope=mine&scopes=page"

  assert.equal(
    writeUrlState(before, "users.", { ...none, scopes: { "": ["staff"], state: ["on", "new"] } }),
    "?tab=2&users.scope.kind=a&teams.scope=mine&scopes=page" +
      "&users.scope=staff&users.scope.state=on%2Cnew",
  )
  // An empty list stays in the address: the group starts with a scope, and the user took it off.
  assert.equal(writeUrlState("", "", { ...none, scopes: { state: [] } }), "?scope.state=")
  // A null takes the group out of the address.
  assert.equal(
    writeUrlState(before, "users.", { ...none, scopes: { "": null, kind: null } }),
    "?tab=2&teams.scope=mine&scopes=page",
  )
})

test("leaves the parameters of a panel with a longer name where they are", () => {
  const none = { page: null, pageSize: null, sort: null, search: null, filters: {} }
  // The second panel has the name `users.scope`.
  const before = "?users.scope.page=3&users.scope.search=bob&users.scope=old"

  assert.equal(
    writeUrlState(before, "users.", { ...none, scopes: { "": ["staff"] } }),
    "?users.scope.page=3&users.scope.search=bob&users.scope=staff",
  )
  // A state with no scopes, as a page wrote it before the panel had them.
  assert.equal(writeUrlState(before, "users.", none), before)
})

test("reads and writes the record of the show dialog", () => {
  assert.equal(readUrlState("?users.show=7&teams.show=a%2Fb", "users.").show, "7")
  assert.equal(readUrlState("?users.show=7&teams.show=a%2Fb", "teams.").show, "a/b")
  assert.equal(readUrlState("?users.show=", "users.").show, null)
  assert.equal(readUrlState("?show=7", "users.").show, null)

  const state = { page: null, pageSize: null, sort: null, search: null, filters: {} }
  assert.equal(writeUrlState("?tab=2", "users.", { ...state, show: "7" }), "?tab=2&users.show=7")
  assert.equal(
    writeUrlState("?users.show=7&teams.show=9", "users.", { ...state, show: "a/b" }),
    "?teams.show=9&users.show=a%2Fb",
  )
  // A state with no record takes the record out of the address.
  assert.equal(writeUrlState("?users.show=7&teams.show=9", "users.", state), "?teams.show=9")
  assert.equal(writeUrlState("?users.show=7", "users.", { ...state, show: null }), "")
})

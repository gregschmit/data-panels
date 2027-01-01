import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import {
  cycleSort,
  formatSort,
  listQuery,
  pageWindow,
  parseList,
  parseSort,
} from "../../src/core/list.js"
import { buildResource, mergeConfig } from "../../src/core/resource.js"

const resource = buildResource(mergeConfig({ src: "/api/users?is_admin=true", query: { team: 3 } }))
const state = { sort: [], page: null, pageSize: null }

test("parses and formats a sort order", () => {
  const keys = parseSort("name, -created_at,")

  assert.deepEqual(keys, [
    { field: "name", desc: false },
    { field: "created_at", desc: true },
  ])
  assert.equal(formatSort(keys), "name,-created_at")
  assert.deepEqual(parseSort(""), [])
})

test("cycles a column through ascending, descending and unsorted", () => {
  let keys = cycleSort([], "name")
  assert.equal(formatSort(keys), "name")

  keys = cycleSort(keys, "age")
  keys = cycleSort(keys, "name")
  assert.equal(formatSort(keys), "-name,age")

  keys = cycleSort(keys, "name")
  assert.equal(formatSort(keys), "age")
})

test("builds the query of a list request", () => {
  const query = listQuery(resource, { sort: parseSort("-id"), page: 2, pageSize: 5 })

  assert.deepEqual(query, { is_admin: "true", ordering: "-id", page: 2, page_size: 5, team: 3 })
})

test("reads a Rails REST Framework page", () => {
  const payload = JSON.parse(
    readFileSync(new URL("../fixtures/rrf/users.list.json", import.meta.url), "utf8"),
  )
  const list = parseList(payload, resource, state)

  assert.equal(list.records.length, 3)
  assert.deepEqual(list.page, {
    count: 1002,
    page: 1,
    pageSize: 3,
    totalPages: 334,
    hasPrevious: false,
    hasNext: true,
  })
})

test("reads a Django REST Framework page", () => {
  const records = [{ id: 11 }, { id: 12 }]
  const first = parseList(
    { count: 5, next: "http://x/?page=2", previous: null, results: records },
    resource,
    state,
  )
  assert.deepEqual(first.page, {
    count: 5,
    page: 1,
    pageSize: 2,
    totalPages: 3,
    hasPrevious: false,
    hasNext: true,
  })

  // The last page can be short, so only a requested page size gives the total.
  const last = parseList(
    { count: 5, next: null, previous: "http://x/", results: [{ id: 15 }] },
    resource,
    {
      ...state,
      page: 3,
    },
  )
  assert.equal(last.page.totalPages, null)
  assert.equal(last.page.hasNext, false)
  assert.equal(last.page.hasPrevious, true)

  const sized = parseList(
    { count: 5, next: null, previous: "http://x/", results: [{ id: 15 }] },
    resource,
    {
      ...state,
      page: 3,
      pageSize: 2,
    },
  )
  assert.equal(sized.page.totalPages, 3)
})

test("reads an array, one record, and bad payloads", () => {
  assert.deepEqual(parseList([{ id: 1 }], resource, state), { records: [{ id: 1 }], page: null })
  assert.deepEqual(parseList({ id: 1, login: "a" }, resource, state), {
    record: { id: 1, login: "a" },
  })
  assert.ok(parseList(null, resource, state).error)
  assert.ok(parseList("oops", resource, state).error)
})

test("picks the page links", () => {
  assert.deepEqual(pageWindow(6, 20), [1, null, 5, 6, 7, null, 20])
  assert.deepEqual(pageWindow(1, 20), [1, 2, null, 20])
  assert.deepEqual(pageWindow(3, 5), [1, 2, 3, 4, 5])
  assert.deepEqual(pageWindow(10, 20, 2), [1, 2, null, 8, 9, 10, 11, 12, null, 19, 20])
  assert.deepEqual(pageWindow(1, 1), [])
})

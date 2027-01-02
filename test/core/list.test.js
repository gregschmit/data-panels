import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import {
  cycleSort,
  formatSort,
  listQuery,
  localList,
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

  assert.deepEqual(query, [
    ["is_admin", "true"],
    ["ordering", "-id"],
    ["page", 2],
    ["page_size", 5],
    ["team", 3],
  ])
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

test("keeps repeated parameters of `src`, and lets the panel's state replace them", () => {
  const fixed = buildResource(mergeConfig({ src: "/api/users?tag=a&tag=b&ordering=name" }))

  assert.deepEqual(listQuery(fixed, state), [
    ["tag", "a"],
    ["tag", "b"],
    ["ordering", "name"],
  ])
  assert.deepEqual(listQuery(fixed, { ...state, sort: parseSort("-age") }), [
    ["tag", "a"],
    ["tag", "b"],
    ["ordering", "-age"],
  ])
})

test("adds the search and the filters to the query", () => {
  const filtered = buildResource(
    mergeConfig({
      src: "/api/users",
      searchable: true,
      filterFields: ["status", "name"],
      fieldConfig: {
        status: { options: [{ value: "on", label: "Online" }] },
        name: { filterParam: "name_cont" },
      },
    }),
  )
  const query = listQuery(filtered, {
    ...state,
    search: "bo",
    filters: { status: "0", name: "smi" },
  })

  assert.deepEqual(query, [
    ["search", "bo"],
    ["status", "on"],
    ["name_cont", "smi"],
  ])
})

test("takes the sort order in the form of another API", () => {
  const sortParam = ([key]) => key && { sort: key.field, dir: key.desc ? "desc" : "asc" }
  const other = buildResource(mergeConfig({ src: "/a", sortParam }))

  assert.deepEqual(listQuery(other, { ...state, sort: parseSort("-age") }), [
    ["sort", "age"],
    ["dir", "desc"],
  ])
  assert.deepEqual(listQuery(other, state), [])
})

test("reads a page with nested keys", () => {
  const keys = {
    results: "data",
    count: "meta.total",
    pageSize: "meta.per_page",
    page: "meta.page",
  }
  const nested = buildResource(mergeConfig({ src: "/a", pagination: { keys } }))
  const payload = { data: [{ id: 1 }, { id: 2 }], meta: { total: 5, page: 2, per_page: 2 } }

  assert.deepEqual(parseList(payload, nested, state).page, {
    count: 5,
    page: 2,
    pageSize: 2,
    totalPages: 3,
    hasPrevious: true,
    hasNext: true,
  })
})

test("uses the page size that the server shows, not the requested one", () => {
  const records = Array.from({ length: 10 }, (_, i) => ({ id: i }))
  const first = parseList(
    { count: 57, next: "http://x/?page=2", previous: null, results: records },
    resource,
    { ...state, pageSize: 100 },
  )
  assert.equal(first.page.pageSize, 10)
  assert.equal(first.page.totalPages, 6)
  assert.equal(first.page.hasNext, true)

  // The last page says nothing about the size, so the size of an earlier page is used.
  const last = parseList(
    { count: 57, next: null, previous: "http://x/?page=5", results: records.slice(0, 7) },
    resource,
    { ...state, page: 6, seenPageSize: 10 },
  )
  assert.equal(last.page.totalPages, 6)
})

test("reads the record of a singular resource that has a list in it", () => {
  const singular = buildResource(mergeConfig({ src: "/a", singular: true }))
  const payload = { id: 1, results: [{ ok: true }] }

  assert.deepEqual(parseList(payload, singular, state), { record: payload })
})

test("searches, filters, sorts and pages in the browser", () => {
  const all = [
    { id: 1, name: "Bob", age: 30, admin: false },
    { id: 2, name: "alice", age: 4, admin: true },
    { id: 3, name: "Carol", age: null, admin: true },
    { id: 4, name: "bo", age: 25, admin: true },
  ]
  const config = mergeConfig({ src: "/a", clientSide: true, filterFields: ["admin"] })
  const local = buildResource(config, null, all[0])
  const names = (changes) =>
    localList(all, local, { ...state, ...changes }).records.map((record) => record.name)

  assert.equal(local.sortable, true)
  assert.deepEqual(listQuery(local, { ...state, sort: parseSort("name"), page: 2 }), [])

  assert.deepEqual(names({ sort: parseSort("name") }), ["alice", "bo", "Bob", "Carol"])
  assert.deepEqual(names({ sort: parseSort("-age") }), ["Bob", "bo", "alice", "Carol"])
  assert.deepEqual(names({ sort: parseSort("age") }), ["alice", "bo", "Bob", "Carol"])
  assert.deepEqual(names({ search: "BO" }), ["Bob", "bo"])
  assert.deepEqual(names({ filters: { admin: "true" } }), ["alice", "Carol", "bo"])

  const paged = localList(all, local, { ...state, page: 2, pageSize: 3 })
  assert.deepEqual(
    paged.records.map((record) => record.id),
    [4],
  )
  assert.deepEqual(paged.page, {
    count: 4,
    page: 2,
    pageSize: 3,
    totalPages: 2,
    hasPrevious: true,
    hasNext: false,
  })
})

test("reports a body that is no list and no record, with the words of the panel", () => {
  const resource = buildResource(mergeConfig({ src: "/a" }))
  const error = "The response is not a list and not a record."
  assert.deepEqual(parseList(null, resource, {}), { error })
  assert.deepEqual(parseList(7, resource, {}), { error })

  const french = buildResource(mergeConfig({ src: "/a", words: { invalidPayload: "Réponse ?" } }))
  assert.deepEqual(parseList("text", french, {}), { error: "Réponse ?" })
})

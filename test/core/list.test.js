import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import {
  cleanFilter,
  cycleSort,
  filterFromUrl,
  filterToUrl,
  formatSort,
  listQuery,
  localList,
  nextCursor,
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

  // The column of the click is the first key, so that the click shows in the records.
  keys = cycleSort(keys, "age")
  assert.equal(formatSort(keys), "age,name")
  keys = cycleSort(keys, "name")
  assert.equal(formatSort(keys), "-name,age")

  keys = cycleSort(keys, "name")
  assert.equal(formatSort(keys), "age")

  // A sort from the page that names a field two times.
  keys = cycleSort(parseSort("age,age,-id"), "age")
  assert.equal(formatSort(keys), "-age,-id")
  assert.equal(formatSort(cycleSort(keys, "age")), "-id")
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

test("gives the place of the first record to an API that pages by an offset", () => {
  const params = { ...resource.pagination.params, offset: "offset", pageSize: "limit" }
  const paged = { ...resource, pagination: { ...resource.pagination, params } }
  const query = (state) => new URLSearchParams(listQuery(paged, { sort: [], ...state })).toString()

  assert.equal(query({ page: 3, pageSize: 5 }), "is_admin=true&offset=10&limit=5&team=3")
  assert.equal(query({ page: 1, pageSize: 5 }), "is_admin=true&limit=5&team=3")
  // The API chose the size of its pages, and an earlier page showed it.
  assert.equal(
    query({ page: 3, pageSize: null, seenPageSize: 20 }),
    "is_admin=true&offset=40&team=3",
  )
  assert.equal(query({ page: null, pageSize: null }), "is_admin=true&team=3")
  assert.equal(query({ page: 9, pageSize: 5, offset: 7 }), "is_admin=true&offset=7&limit=5&team=3")
})

test("gives the cursor of the page to an API that pages by a cursor", () => {
  const params = { ...resource.pagination.params, cursor: "cursor" }
  const paged = { ...resource, pagination: { ...resource.pagination, params } }
  const query = (state) => new URLSearchParams(listQuery(paged, { sort: [], ...state })).toString()

  assert.equal(
    query({ page: 3, pageSize: 5, cursor: "abc" }),
    "is_admin=true&cursor=abc&page_size=5&team=3",
  )
  assert.equal(query({ page: 1, pageSize: null, cursor: null }), "is_admin=true&team=3")
})

test("finds the cursor of the next page in a link, or takes it as it is", () => {
  const next = (value) => nextCursor({ next: value }, "cursor")

  assert.equal(next("http://api.test/users/?cursor=cD0x&page_size=5"), "cD0x")
  assert.equal(next("/users/?cursor=a%3D%3D"), "a==", "decoded, for the next query")
  assert.equal(next("?after=1&cursor=abc"), "abc")
  assert.equal(next("YWJj=="), "YWJj==", "the cursor itself")
  assert.equal(next("http://api.test/users/"), null)
  assert.equal(next("/users/?page=2"), null)
  assert.equal(next(null), null)
  assert.equal(nextCursor([], "cursor"), null)

  // A cursor is any text, or a number: it can start as a path does.
  assert.equal(next("/w=="), "/w==")
  assert.equal(next(42), "42")
  assert.equal(next(""), null)
})

test("reads the cursor of the next page from the key that the page names", () => {
  const payload = { meta: { after: "a?b" }, next: "/users/?cursor=no" }

  assert.equal(nextCursor(payload, "cursor", "meta.after"), null, "read as a link")
  // A function gives the cursor as it is.
  assert.equal(
    nextCursor(payload, "cursor", (body) => body.meta.after),
    "a?b",
  )
  assert.equal(
    nextCursor({ next: false }, "cursor", (body) => body.next),
    null,
    "no next page",
  )
  assert.equal(
    nextCursor(payload, "cursor", () => 7),
    "7",
  )
  assert.equal(
    nextCursor(payload, "cursor", () => null),
    null,
  )
  assert.equal(nextCursor({ meta: { after: "abc" } }, "cursor", "meta.after"), "abc")
  assert.equal(nextCursor(null, "cursor"), null)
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

test("sends the two ends of a range under the parameters of the field", () => {
  const ranged = buildResource(
    mergeConfig({
      src: "/api/users",
      filterFields: ["age", "born", "seen"],
      fieldConfig: {
        age: { type: "integer", filter: "range" },
        born: { type: "date", filter: "range", filterParam: ["born_after", "born_before"] },
        seen: { type: "datetime", filter: "range" },
      },
    }),
  )
  const query = (filters) => listQuery(ranged, { ...state, filters })

  assert.deepEqual(query({ age: "30..40" }), [
    ["age_gte", "30"],
    ["age_lte", "40"],
  ])
  assert.deepEqual(query({ age: "30.." }), [["age_gte", "30"]])
  assert.deepEqual(query({ age: "..1.5" }), [["age_lte", "1.5"]])
  assert.deepEqual(query({ age: "41" }), [
    ["age_gte", "41"],
    ["age_lte", "41"],
  ])
  assert.deepEqual(query({ born: "2026-01-05.." }), [["born_after", "2026-01-05"]])
  // A field with a time stores moments: the days are those of the user's clock.
  assert.deepEqual(query({ seen: "2026-01-05..2026-01-06" }), [
    ["seen_gte", new Date(2026, 0, 5).toISOString()],
    ["seen_lte", new Date(2026, 0, 6, 23, 59, 59, 999).toISOString()],
  ])
})

test("filters by a range in the browser", () => {
  const all = [
    { id: 1, age: 30, born: "1996-03-01", seen: new Date(2026, 0, 5, 8).toISOString() },
    { id: 2, age: 4, born: "2022-07-15", seen: new Date(2026, 0, 6, 23, 30).toISOString() },
    { id: 3, age: null, born: null, seen: null },
    { id: 4, age: 25.5, born: "2001-01-31", seen: new Date(2026, 0, 7, 0, 10).toISOString() },
  ]
  const config = mergeConfig({
    src: "/a",
    clientSide: true,
    filterFields: ["age", "born", "seen"],
    fieldConfig: { born: { type: "date" }, seen: { type: "datetime" } },
  })
  const local = buildResource(config, null, all[0])
  const ids = (filters) =>
    localList(all, local, { ...state, filters }).records.map((record) => record.id)

  // In the browser, a number and a date have a range with no word from the developer.
  assert.deepEqual(
    ["age", "born", "seen", "id"].map((name) => local.fields[name].filter),
    ["range", "range", "range", "range"],
  )
  assert.deepEqual(ids({ age: "25..30" }), [1, 4])
  assert.deepEqual(ids({ age: "..25" }), [2], "a record with no value is in no range")
  assert.deepEqual(ids({ age: "4" }), [2])
  assert.deepEqual(ids({ born: "1996-03-01..2001-01-31" }), [1, 4])
  assert.deepEqual(ids({ born: "2002-01-01.." }), [2])
  assert.deepEqual(ids({ seen: "2026-01-06..2026-01-06" }), [2], "the whole day, to its end")
  assert.deepEqual(ids({ seen: "..2026-01-06" }), [1, 2])
})

test("leaves out of a range what its inputs cannot show", () => {
  const fields = buildResource(
    mergeConfig({
      src: "/a",
      fieldConfig: {
        age: { type: "integer", filter: "range" },
        born: { type: "date", filter: "range" },
        name: { filter: "range" },
        status: {},
      },
      fields: ["age", "born", "name", "status"],
    }),
  ).fields

  assert.equal(cleanFilter(fields.age, "30..40"), "30..40")
  assert.equal(cleanFilter(fields.age, "-2.5..1e3"), "-2.5..1e3")
  assert.equal(cleanFilter(fields.age, ".5"), ".5...5", "one value is both ends")
  assert.equal(cleanFilter(fields.age, "bad..30"), "..30")
  // `Number` takes these, and a number input does not.
  assert.equal(cleanFilter(fields.age, " ..30"), "..30")
  assert.equal(cleanFilter(fields.age, "0x10..Infinity"), "")
  assert.equal(cleanFilter(fields.age, ".."), "")

  assert.equal(cleanFilter(fields.born, "2024-02-29..2026-12-31"), "2024-02-29..2026-12-31")
  assert.equal(cleanFilter(fields.born, "2026-02-29..2026-02-30"), "")
  assert.equal(cleanFilter(fields.born, "0000-02-29..0001-01-01"), "..0001-01-01")
  assert.equal(cleanFilter(fields.born, "0099-12-31..0100-01-01"), "0099-12-31..0100-01-01")
  assert.equal(cleanFilter(fields.born, "yesterday..2026-1-5"), "")

  // The type of this field is not known yet, and this one has no range.
  assert.equal(cleanFilter(fields.name, "a..b"), "a..b")
  assert.equal(cleanFilter(fields.status, "bad..30"), "bad..30")
})

test("sends the start of a day by the clock of that day", (t) => {
  const zone = process.env.TZ
  t.after(() => (zone === undefined ? delete process.env.TZ : (process.env.TZ = zone)))
  // In this zone, the first hour of October 8 was left out of the year 2000, and not of 2026.
  process.env.TZ = "America/Sao_Paulo"

  const seen = buildResource(
    mergeConfig({
      src: "/a",
      filterFields: ["seen"],
      fieldConfig: { seen: { type: "datetime", filter: "range" } },
    }),
  )
  const sent = (raw) => Object.fromEntries(listQuery(seen, { ...state, filters: { seen: raw } }))

  assert.deepEqual(sent("2026-10-08..2026-10-08"), {
    seen_gte: "2026-10-08T03:00:00.000Z",
    seen_lte: "2026-10-09T02:59:59.999Z",
  })
  assert.equal(new Date(sent("0099-06-01..").seen_gte).getFullYear(), 99)
})

test("writes a choice to the address by its value, and reads it again", () => {
  const field = {
    options: [
      { value: "", label: "Unknown" },
      { value: "online", label: "Online" },
      { value: 3, label: "Three" },
    ],
  }

  assert.equal(filterToUrl(field, "1"), "online")
  assert.equal(filterToUrl(field, "2"), "3")
  assert.equal(filterToUrl(field, "0"), "Unknown", "a blank value goes by its label")
  assert.equal(filterToUrl(field, "9"), "9")
  assert.equal(filterToUrl({}, "bob"), "bob")

  assert.equal(filterFromUrl(field, "online"), "1")
  assert.equal(filterFromUrl(field, "3"), "2")
  assert.equal(filterFromUrl(field, "gone"), "")
  assert.equal(filterFromUrl({}, "bob"), "bob")
  assert.equal(filterFromUrl({ ...field, filter: "range" }, "1..2"), "1..2")
  // Only a list in the browser filters by a choice with a blank value.
  assert.equal(filterFromUrl(field, "Unknown"), "")
  assert.equal(filterFromUrl(field, "Unknown", true), "0")

  // The label of the blank choice is the value of another choice: its place goes in its stead.
  const twin = {
    options: [
      { value: "", label: "Unknown" },
      { value: "Unknown", label: "Known" },
      { value: null, label: "" },
    ],
  }
  assert.equal(filterToUrl(twin, "0"), "#0")
  assert.equal(filterFromUrl(twin, "#0", true), "0")
  assert.equal(filterFromUrl(twin, "Unknown", true), "1")
  assert.equal(filterToUrl(twin, "2"), "#2", "a choice with no label")
  assert.equal(filterFromUrl(twin, "#2", true), "", "the filter does not offer such a choice")
  assert.equal(filterFromUrl(twin, "#1", true), "", "only for a choice with a blank value")
  assert.equal(filterFromUrl(twin, "#9", true), "")

  // No two choices get the same text, so each choice comes back as itself.
  const clash = {
    options: [
      { value: null, label: "#0" },
      { value: "#0", label: "Real" },
      { value: "", label: "None" },
      { value: undefined, label: "None" },
    ],
  }
  const texts = clash.options.map((option, i) => filterToUrl(clash, String(i)))
  assert.deepEqual(texts, ["##0", "#0", "#2", "#3"])
  assert.deepEqual(
    texts.map((item) => filterFromUrl(clash, item, true)),
    ["0", "1", "2", "3"],
  )
})

test("finds the records with no value by the choice that has none", () => {
  const states = buildResource(
    mergeConfig({
      src: "/a",
      clientSide: true,
      fields: ["id", "state"],
      filterFields: ["state"],
      fieldConfig: {
        state: {
          options: [
            { value: null, label: "None" },
            { value: "a", label: "A" },
          ],
        },
      },
    }),
  )
  const all = [{ id: 1, state: null }, { id: 2, state: "a" }, { id: 3 }, { id: 4, state: "" }]
  const found = (raw, resource = states) =>
    localList(all, resource, { sort: [], filters: { state: raw } }).records.map((item) => item.id)

  assert.deepEqual(found("0"), [1, 3, 4])
  assert.deepEqual(found("1"), [2])
  assert.deepEqual(found("9"), [], "no such choice")

  // "None" has more than one form: an API can give an empty text for it.
  for (const value of ["", undefined]) {
    const options = [
      { value, label: "None" },
      { value: "a", label: "A" },
    ]
    const other = buildResource(
      mergeConfig({
        src: "/a",
        clientSide: true,
        fields: ["id", "state"],
        filterFields: ["state"],
        fieldConfig: { state: { options } },
      }),
    )
    assert.deepEqual(found("0", other), [1, 3, 4])
    assert.deepEqual(found("1", other), [2])
  }
})

test("takes `false` for the end of the pages", () => {
  const list = (next) => parseList({ results: [{ id: 1 }], next }, resource, { page: 1 })

  assert.equal(list(false).page.hasNext, false)
  assert.equal(list(null).page.hasNext, false)
  assert.equal(list("?page=2").page.hasNext, true)
  assert.equal(list(0).page.hasNext, true, "a cursor that is a number")
})

test("tells from the key of the page if a page has a next one", () => {
  const resource = buildResource(
    mergeConfig({
      src: "/a",
      pagination: { keys: { results: "data", next: "meta.next_cursor" } },
    }),
  )
  const page = (next) =>
    parseList({ data: [{ id: 1 }], meta: { next_cursor: next } }, resource, { page: 1 }).page

  assert.equal(page("abc").hasNext, true)
  assert.equal(page(null).hasNext, false)
  assert.equal(page("abc").pageSize, 1, "a page with a next one is full")
})

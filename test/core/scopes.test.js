import assert from "node:assert/strict"
import { test } from "node:test"

import { listQuery, localList, scopeNames, scopeParts } from "../../src/core/list.js"
import { buildResource, inheritedConfig, mergeConfig } from "../../src/core/resource.js"

const state = { sort: [], page: null, pageSize: null }
const build = (config, sample = null) =>
  buildResource(mergeConfig({ src: "/api/users", ...config }), null, sample)

test("makes one group of a list of scopes", () => {
  const [group, ...rest] = build({
    scopes: ["staff", { name: "rxg_admins", label: "rXg Admins" }, { name: "on", filters: {} }],
  }).scopes

  assert.deepEqual(rest, [])
  assert.deepEqual(group, {
    key: "",
    label: "",
    multiple: false,
    all: "All",
    param: "scope",
    initial: [],
    scopes: [
      { name: "staff", label: "Staff", filters: null },
      { name: "rxg_admins", label: "rXg Admins", filters: null },
      { name: "on", label: "On", filters: {} },
    ],
  })
  assert.deepEqual(build({}).scopes, [])
  assert.deepEqual(build({ scopes: [] }).scopes, [])
})

test("takes the groups of scopes with their own options", () => {
  const groups = build({
    scopeParam: "only",
    words: { All: "Alle" },
    scopes: [
      { name: "kind", label: "Kind", scopes: ["staff", "support"], default: "support" },
      { scopes: ["enabled", "recent"], multiple: true, param: "state", default: ["recent", "x"] },
      { name: "age", scopes: ["old", "new"], all: "Any age" },
      { scopes: ["a", "b"], all: false },
      { scopes: ["c", "d"], multiple: true, all: true },
    ],
  }).scopes

  assert.deepEqual(
    groups.map(({ scopes, ...group }) => group),
    [
      {
        key: "kind",
        label: "Kind",
        multiple: false,
        all: "Alle",
        param: "only",
        initial: ["support"],
      },
      // The first group with no name has none in the address: `?scope=recent`.
      { key: "", label: "", multiple: true, all: null, param: "state", initial: ["recent"] },
      { key: "age", label: "", multiple: false, all: "Any age", param: "only", initial: [] },
      // With no choice for all the records, the first scope is on.
      { key: "3", label: "", multiple: false, all: null, param: "only", initial: ["a"] },
      { key: "4", label: "", multiple: true, all: "Alle", param: "only", initial: [] },
    ],
  )
})

test("gives the first group with no name the short name in the address", () => {
  const keys = (scopes) => build({ scopes }).scopes.map((group) => group.key)

  assert.deepEqual(keys([{ name: "kind", scopes: ["a"] }, { scopes: ["b"] }, { scopes: ["c"] }]), [
    "kind",
    "",
    "2",
  ])
  // A group with no scopes is no group, but it has a place in the list.
  assert.deepEqual(keys([{ scopes: [] }, { scopes: ["b"] }, { scopes: ["c"] }]), ["", "2"])
})

test("puts the scopes that are in no group into one, at the place of the first", () => {
  const groups = build({
    scopes: [{ scopes: ["a"] }, "staff", { scopes: ["b"], name: "later" }, "support"],
  }).scopes

  assert.deepEqual(
    groups.map((group) => [group.key, group.scopes.map((scope) => scope.name)]),
    [
      ["", ["a"]],
      ["1", ["staff", "support"]],
      ["later", ["b"]],
    ],
  )
})

test("leaves out a scope with no name, a second scope of one name, and an empty group", () => {
  const groups = build({
    scopes: [
      { scopes: [] },
      // A comma parts the names of a list, in the request and in the address of the page.
      { scopes: ["x,y"] },
      { name: "one", scopes: ["a", { name: "a", label: "Again" }, "", null, { label: "None" }, 3] },
      { name: "one", scopes: ["b"] },
    ],
  }).scopes

  assert.deepEqual(
    groups.map((group) => [group.key, group.scopes.map((scope) => scope.label)]),
    [
      ["one", ["A"]],
      // Two groups do not share a key: a choice in one is not a choice in the other.
      ["one_", ["B"]],
    ],
  )
})

test("tells the scopes of a group that are on", () => {
  const [one, many, must] = build({
    scopes: [
      { scopes: ["a", "b", "c"], default: "b" },
      { scopes: ["a", "b", "c"], multiple: true, default: ["a", "c"] },
      { scopes: ["a", "b", "c"], all: false, default: "c" },
    ],
  }).scopes

  assert.deepEqual(scopeNames(one, undefined), ["b"])
  assert.deepEqual(scopeNames(one, []), [])
  assert.deepEqual(scopeNames(one, ["c", "a"]), ["a"], "one scope at a time")
  assert.deepEqual(scopeNames(one, ["x"]), [], "a name that the group does not have")

  assert.deepEqual(scopeNames(many, null), ["a", "c"])
  assert.deepEqual(scopeNames(many, ["c", "x", "b"]), ["b", "c"], "in the order of the group")
  assert.deepEqual(scopeNames(many, []), [])

  assert.deepEqual(scopeNames(must, ["a"]), ["a"])
  // One scope is always on: with no good name, the one of the start.
  assert.deepEqual(scopeNames(must, []), ["c"])
  assert.deepEqual(scopeNames(must, ["x"]), ["c"])
})

test("sends the names of the scopes that are on in the parameter of their group", () => {
  const resource = build({
    scopes: [
      { name: "kind", scopes: ["staff", "support"] },
      { name: "state", scopes: ["enabled", "recent", "vip"], multiple: true },
      { name: "age", scopes: ["old"], param: "age_group" },
    ],
  })
  const query = (scopes) => listQuery(resource, { ...state, scopes })

  assert.deepEqual(query({}), [])
  assert.deepEqual(query({ kind: ["staff"] }), [["scope", "staff"]])
  // The groups of one parameter go together.
  assert.deepEqual(query({ kind: ["support"], state: ["vip", "enabled"], age: ["old"] }), [
    ["scope", "support,enabled,vip"],
    ["age_group", "old"],
  ])
})

test("starts with the scopes that the groups name", () => {
  const resource = build({
    scopes: [
      { name: "kind", scopes: ["staff", "support"], default: "support" },
      { name: "state", scopes: ["enabled"], all: false, param: "state" },
    ],
  })

  assert.deepEqual(listQuery(resource, state), [
    ["scope", "support"],
    ["state", "enabled"],
  ])
  assert.deepEqual(listQuery(resource, { ...state, scopes: { kind: [] } }), [["state", "enabled"]])
})

test("sets the filters of a scope, and leaves them out of the filters of the user", () => {
  const resource = build({
    searchable: true,
    filterFields: ["status", "name", "age", "team"],
    fieldConfig: {
      status: {
        options: [
          { value: "on", label: "Online" },
          { value: "off", label: "Offline" },
        ],
      },
      name: { filterParam: "name_cont" },
      age: { type: "integer", filter: "range" },
      admin: { type: "boolean" },
      team: {},
    },
    scopes: [
      { name: "online", filters: { status: "on" } },
      { name: "adults", filters: { age: [18, null], admin: true } },
      { name: "thirty", filters: { age: "30..39", plan: "pro", seen: ["2026-01-01", null] } },
    ],
  })
  const query = (names, filters = {}) =>
    listQuery(resource, { ...state, filters, scopes: { "": names } })

  assert.deepEqual(resource.filterFields, ["name", "team"])
  assert.deepEqual(query(["online"]), [["status", "on"]])
  assert.deepEqual(query(["adults"]), [
    ["age_gte", "18"],
    ["admin", "true"],
  ])
  // A name that is no field is a parameter, with the value as the page gave it. A list is
  // the two ends of a range there too.
  assert.deepEqual(query(["thirty"]), [
    ["age_gte", "30"],
    ["age_lte", "39"],
    ["plan", "pro"],
    ["seen_gte", "2026-01-01"],
  ])
  // The filter of a scope wins over what the state has for its field.
  assert.deepEqual(query(["online"], { status: "1", name: "bo" }), [
    ["name_cont", "bo"],
    ["status", "on"],
  ])
  assert.deepEqual(query([], { status: "1", name: "bo" }), [["name_cont", "bo"]])
})

test("takes a list of two for a range, whatever filter the field has for the user", () => {
  const resource = build({
    filterFields: ["age", "born", "name"],
    fieldConfig: {
      // One value for the user, as a number has with no word of the API on a range.
      age: { type: "integer" },
      born: { type: "date", filterParam: ["born_after", "born_before"] },
      status: { options: [{ value: "on", label: "Online" }] },
      name: {},
    },
    scopes: [
      { name: "thirties", filters: { age: [30, 39] } },
      { name: "adults", filters: { age: [18, null] } },
      { name: "young", filters: { born: [null, "2010-12-31"] } },
      { name: "shown", filters: { status: ["on", "away"] } },
    ],
  })
  const query = (name) => listQuery(resource, { ...state, scopes: { "": [name] } })

  assert.equal(resource.fields.age.filter, "range")
  assert.deepEqual(resource.filterFields, ["name"])
  assert.deepEqual(query("thirties"), [
    ["age_gte", "30"],
    ["age_lte", "39"],
  ])
  assert.deepEqual(query("adults"), [["age_gte", "18"]])
  assert.deepEqual(query("young"), [["born_before", "2010-12-31"]])
  // A field with choices has no range: the list is of choices.
  assert.deepEqual(query("shown"), [["status", ["on", "away"]]])
})

test("sends the same range before and after the first record makes the field known", () => {
  const config = {
    scopes: [{ scopes: [{ name: "thirties", filters: { age: [30, 39] } }], default: "thirties" }],
  }
  const range = [
    ["age_gte", 30],
    ["age_lte", 39],
  ]

  assert.deepEqual(listQuery(build(config), state), range)
  assert.deepEqual(
    listQuery(build(config, { id: 1, age: 31 }), state).map(([name, value]) => [
      name,
      Number(value),
    ]),
    range,
  )
})

test("leaves the open end of a range out, for a name that is no field too", () => {
  const config = {
    scopes: [
      {
        scopes: [
          { name: "adults", filters: { age: [18, null] } },
          { name: "young", filters: { age: [null, 17] } },
        ],
      },
    ],
  }
  const query = (name) => listQuery(build(config), { ...state, scopes: { "": [name] } })

  assert.deepEqual(query("adults"), [["age_gte", 18]])
  assert.deepEqual(query("young"), [["age_lte", 17]])
})

test("takes a name that every object has for a parameter, and a blank value for no filter", () => {
  const resource = build({
    clientSide: true,
    fieldConfig: { age: { type: "integer" } },
    scopes: [
      {
        multiple: true,
        scopes: [
          { name: "text", filters: { toString: "1", constructor: "2" } },
          { name: "none", filters: { age: null, name: "", plan: undefined } },
        ],
      },
    ],
  })
  const parts = (names) => scopeParts(resource, { ...state, scopes: { "": names } })

  assert.deepEqual(parts(["text"]), {
    filters: {},
    query: [
      ["toString", "1"],
      ["constructor", "2"],
    ],
  })
  assert.deepEqual(
    localList([{ id: 1 }], resource, { ...state, scopes: { "": ["text"] } }).records,
    [{ id: 1 }],
  )
  // Nothing for the API: the list in the browser stays good.
  assert.deepEqual(parts(["none"]), { filters: {}, query: [] })
})

test("sends a choice that the field does not list as the page gave it", () => {
  const resource = build({
    fieldConfig: { status: { options: [{ value: "on", label: "Online" }], filterParam: "state" } },
    scopes: [
      { name: "gone", filters: { status: "archived" } },
      // The value of a choice, not its place in the list.
      { name: "first", filters: { status: "0" } },
      { name: "none", filters: { status: null, name: "" } },
    ],
  })
  const query = (name) => listQuery(resource, { ...state, scopes: { "": [name] } })

  assert.deepEqual(query("gone"), [["state", "archived"]])
  assert.deepEqual(query("first"), [["state", "0"]])
  assert.deepEqual(query("none"), [], "a blank value sets no filter")
})

test("lets the later of two scopes set a filter that both name", () => {
  const resource = build({
    fieldConfig: { role: {} },
    scopes: [
      { scopes: [{ name: "staff", filters: { role: "staff", plan: "free" } }] },
      { scopes: [{ name: "admin", filters: { role: "admin", plan: "pro" } }] },
    ],
  })

  assert.deepEqual(listQuery(resource, { ...state, scopes: { "": ["staff"], 1: ["admin"] } }), [
    ["role", "admin"],
    ["plan", "pro"],
  ])
})

test("sends one value for a field when one scope has a choice that the field does not list", () => {
  const config = {
    fieldConfig: { status: { options: [{ value: "busy", label: "Busy" }] } },
    scopes: [
      { scopes: [{ name: "busy", filters: { status: "busy" } }] },
      { scopes: [{ name: "gone", filters: { status: "archived" } }] },
    ],
  }
  const both = { ...state, scopes: { "": ["busy"], 1: ["gone"] } }

  assert.deepEqual(listQuery(build(config), both), [["status", "archived"]])
  // In the browser too: the filter of the first scope does not stay beside that of the second.
  const local = build({ ...config, clientSide: true })
  assert.deepEqual(scopeParts(local, both), { filters: {}, query: [["status", "archived"]] })
  // The later scope wins, whichever of the two it is.
  const turned = build({ ...config, scopes: [...config.scopes].reverse() })
  assert.deepEqual(listQuery(turned, { ...state, scopes: { "": ["gone"], 1: ["busy"] } }), [
    ["status", "busy"],
  ])
})

test("lets the `query` option win over the filter of a scope in the browser too", () => {
  const all = [
    { id: 1, status: "online", age: 30 },
    { id: 2, status: "online", age: 60 },
  ]
  const resource = build(
    {
      clientSide: true,
      // The API gave the records of this status: the scope must not ask for another.
      query: { status: "online", age_gte: 18 },
      filterFields: ["name"],
      fieldConfig: { age: { filterParam: ["age_gte", "age_lte"] } },
      scopes: [
        { scopes: [{ name: "busy", filters: { status: "busy" } }], default: "busy" },
        { scopes: [{ name: "old", filters: { age: [50, null] } }], default: "old" },
      ],
    },
    all[0],
  )

  assert.equal(resource.fields.age.filter, "range")
  assert.deepEqual(
    localList(all, resource, state).records.map((record) => record.id),
    [1, 2],
  )
})

test("applies the filters of a scope in the browser, and sends the rest to the API", () => {
  const all = [
    { id: 1, name: "Bob", age: 30, admin: false, status: "on" },
    { id: 2, name: "alice", age: 4, admin: true, status: "off" },
    { id: 3, name: "Carol", age: 41, admin: true, status: "on" },
  ]
  const resource = build(
    {
      clientSide: true,
      fieldConfig: { status: { options: [{ value: "on", label: "Online" }, { value: "off" }] } },
      scopes: [
        {
          name: "list",
          multiple: true,
          scopes: [
            { name: "admins", filters: { admin: true } },
            { name: "online", filters: { status: "on" } },
            { name: "adults", filters: { age: [18, null] } },
            { name: "pro", filters: { plan: "pro" } },
            "staff",
          ],
        },
      ],
    },
    all[0],
  )
  const found = (names) => {
    const scoped = { ...state, scopes: { list: names } }

    return [
      localList(all, resource, scoped).records.map((record) => record.id),
      listQuery(resource, scoped),
    ]
  }

  assert.deepEqual(found([]), [[1, 2, 3], []])
  assert.deepEqual(found(["admins"]), [[2, 3], []])
  assert.deepEqual(found(["online"]), [[1, 3], []])
  assert.deepEqual(found(["admins", "online", "adults"]), [[3], []])
  // Only the API knows a scope by its name, and a filter of no field.
  assert.deepEqual(found(["adults", "pro", "staff"]), [
    [1, 3],
    [
      ["scope", "staff"],
      ["plan", "pro"],
    ],
  ])
  assert.deepEqual(scopeParts(resource, { ...state, scopes: { list: ["adults", "staff"] } }), {
    filters: { age: "18.." },
    query: [["scope", "staff"]],
  })
})

test("lets the `query` option win over a scope, and a scope over the address of `src`", () => {
  const resource = build({
    src: "/api/users?scope=first&plan=free",
    query: { plan: "team" },
    scopes: ["staff", { name: "pro", filters: { plan: "pro" } }],
  })

  assert.deepEqual(listQuery(resource, state), [
    ["scope", "first"],
    ["plan", "team"],
  ])
  assert.deepEqual(listQuery(resource, { ...state, scopes: { "": ["staff"] } }), [
    ["scope", "staff"],
    ["plan", "team"],
  ])
})

test("gives the parameter of the scopes to a nested panel", () => {
  const resource = build({ scopeParam: "only" })

  assert.equal(inheritedConfig(resource, "/api/teams").scopeParam, "only")
})

test("reads where the counts of the scopes come from", () => {
  const counts = (scopeCounts, scopes = ["staff"]) => build({ scopes, scopeCounts }).scopeCounts

  assert.equal(build({ scopes: ["staff"] }).scopeCounts, null)
  assert.equal(counts(false), null)
  assert.equal(counts(""), null)
  assert.equal(counts({}), null)
  assert.equal(counts(1), null)
  assert.deepEqual(counts(true), { each: true, src: null, key: null })
  assert.deepEqual(counts("meta.scopes"), { each: false, src: null, key: "meta.scopes" })
  assert.deepEqual(counts({ key: "scopes" }), { each: false, src: null, key: "scopes" })
  assert.deepEqual(counts({ src: "/api/counts" }), { each: false, src: "/api/counts", key: null })
  assert.deepEqual(counts({ src: "/api/counts", key: "scopes" }), {
    each: false,
    src: "/api/counts",
    key: "scopes",
  })
  // A panel with no scopes has nothing to count.
  assert.equal(counts(true, []), null)
})

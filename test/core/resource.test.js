import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { describeOpenAPI } from "../../src/core/openapi.js"

import {
  buildResource,
  collectionUrl,
  DEFAULTS,
  fillTemplate,
  inheritedConfig,
  layerConfig,
  memberUrl,
  mergeConfig,
  nestedConfig,
  panelConfig,
  recordPermits,
  registered,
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
  assert.deepEqual(resource.baseQuery, [["team", "3"]])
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
    export: false,
  })
  assert.equal(resource.endpoints.update.method, "PUT")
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
  assert.equal(resource.title, "Users", "from the URL")
  assert.equal(resource.recordTitle, "Record")
  assert.equal(buildResource(mergeConfig({ src: "/" })).title, "Records")
})

test("adds a field that only a list names", () => {
  const resource = buildResource(
    mergeConfig({ src: "/a", fields: ["id"], createFields: [{ Login: ["login"] }] }),
  )

  assert.equal(resource.fields.login.label, "Login")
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

test("merges sets of named parts, and ignores a set that is not an object", () => {
  const config = mergeConfig(
    { renderers: { boolean: 1 }, fieldConfig: { a: { label: "A" } }, pagination: null },
    {
      renderers: { date: 2 },
      fieldConfig: { a: { type: "integer" }, b: {} },
      endpoints: { delete: { method: "POST", path: "remove" } },
      pagination: false,
    },
  )

  assert.deepEqual(config.renderers, { boolean: 1, date: 2 })
  assert.deepEqual(config.fieldConfig, { a: { label: "A", type: "integer" }, b: {} })
  assert.deepEqual(config.endpoints.delete, { method: "POST", path: "remove" })
  assert.deepEqual(config.endpoints.create, { method: "POST", path: "" })
  assert.deepEqual(config.pagination.pageSize, [])
  assert.equal(DEFAULTS.endpoints.delete.method, "DELETE", "the defaults do not change")
})

test("keeps the fields of the records when the configuration names only some", () => {
  const config = mergeConfig({ src: "/a", fieldConfig: { balance: { format: {} } } })
  const resource = buildResource(config, null, { id: 1, login: "a", balance: "1" })

  assert.deepEqual(Object.keys(resource.fields), ["id", "login", "balance"])
})

test("lets the configuration make the primary key editable", () => {
  const config = mergeConfig({
    src: "/a",
    pkField: "sku",
    fieldConfig: { sku: { readonly: false } },
  })

  assert.equal(buildResource(config, null, { sku: "x" }).fields.sku.readonly, false)
  assert.equal(buildResource(mergeConfig({ src: "/a" }), null, { id: 1 }).fields.id.readonly, true)
})

test("turns on the sorting, the search and the filters that the schema declares", () => {
  const base = { fields: { name: { type: "string" }, status: { type: "string" } } }
  const config = mergeConfig({ src: "/a" })

  const declared = buildResource(config, {
    ...base,
    queryParams: ["ordering", "search", "status", "page"],
  })
  assert.equal(declared.sortable, true)
  assert.equal(declared.fields.name.sortable, true)
  assert.equal(declared.searchable, true)
  assert.deepEqual(declared.filterFields, ["status"])

  const silent = buildResource(config, base)
  assert.equal(silent.sortable, false)
  assert.equal(silent.searchable, false)
  assert.deepEqual(silent.filterFields, [])

  const any = buildResource(mergeConfig({ src: "/a", sortable: false }), {
    ...base,
    anyQuery: true,
  })
  assert.equal(any.sortable, false, "the configuration wins")
  assert.equal(any.searchable, true)
})

test("sorts by a field that holds a key, but not by one that holds records", () => {
  const association = { param: "team", pk: "id", nested: null, fields: null, src: "/teams" }
  const schema = {
    queryParams: ["ordering"],
    fields: {
      team: { type: "integer", association: { ...association, many: false } },
      teams: { type: "array", association: { ...association, many: true } },
      owner: { type: "object", association: { ...association, many: false } },
    },
  }
  const { fields } = buildResource(mergeConfig({ src: "/a" }), schema)

  assert.equal(fields.team.sortable, true, "the API sorts by the key, as by any number")
  assert.equal(fields.teams.sortable, false)
  assert.equal(fields.owner.sortable, false)

  // With no schema, a first record with null tells nothing of what the others hold.
  const fieldConfig = {
    boss: { association: { src: "/users" } },
    crew: { association: { src: "/users", many: true } },
  }
  const config = mergeConfig({ src: "/a", sortable: true, fieldConfig })
  const bare = buildResource(config, null, { id: 1, name: "A", boss: null, crew: null })
  assert.equal(bare.fields.name.sortable, true)
  assert.equal(bare.fields.boss.sortable, false)
  assert.equal(bare.fields.crew.sortable, false)

  // The page can say that the API sorts by the field.
  fieldConfig.boss.sortable = true
  const said = buildResource(mergeConfig({ src: "/a", fieldConfig }), null, { id: 1, boss: null })
  assert.equal(said.fields.boss.sortable, true)
})

test("gives each form the fields that its write takes", () => {
  const schema = {
    fields: { id: { type: "integer" }, name: { type: "string" }, invite: { type: "string" } },
    updateMethod: "PUT",
    writable: { POST: ["name", "invite"], PATCH: null, PUT: ["name"] },
  }
  const fieldConfig = { note: { type: "virtual" } }
  const resource = buildResource(mergeConfig({ src: "/a", fieldConfig }), schema)
  assert.equal(resource.fields.name.inputOptions, null)

  assert.deepEqual(resource.createFields, ["name", "invite", "note"])
  assert.deepEqual(resource.updateFields, ["name", "note"])

  // The configuration can name the fields itself, and the method in any case.
  const config = { src: "/a", updateFields: ["invite"], endpoints: { update: { method: "patch" } } }
  const other = buildResource(mergeConfig(config), schema)
  assert.deepEqual(other.updateFields, ["invite"])
  assert.equal(other.endpoints.update.method, "PATCH")
  assert.deepEqual(other.endpoints.delete, { method: "DELETE", path: "" })
})

test("deletes many records in one request when the schema or the page says how", () => {
  const many = (endpoints, schema = { fields: {} }) =>
    buildResource(mergeConfig({ src: "/a", endpoints }), schema).endpoints.deleteMany

  assert.equal(many({}), null, "one request for each record")
  assert.deepEqual(many({}, { fields: {}, deleteManyMethod: "DELETE" }), {
    method: "DELETE",
    path: "",
    body: null,
  })
  assert.equal(
    many({ deleteMany: { method: false } }, { fields: {}, deleteManyMethod: "DELETE" }),
    null,
  )
  assert.deepEqual(many({ deleteMany: { method: "post", path: "remove" } }), {
    method: "POST",
    path: "remove",
    body: null,
  })
})

test("adds the actions that the schema lists, unless the configuration hides them", () => {
  const schema = {
    fields: {},
    extraActions: [
      { name: "ping", label: "Ping", method: "GET", member: false },
      { name: "ban", label: "Ban", method: "POST", member: true },
      { name: "purge", label: "Purge", method: "POST", member: true },
    ],
  }
  const memberActions = [
    { name: "ban", label: "Ban user", confirm: "Sure?" },
    { name: "purge", hidden: true },
  ]
  const resource = buildResource(mergeConfig({ src: "/a", memberActions }), schema)

  assert.deepEqual(
    resource.collectionActions.map((action) => action.name),
    ["ping"],
  )
  // The configuration changes parts of an action that the schema lists.
  assert.deepEqual(resource.memberActions, [
    { name: "ban", label: "Ban user", confirm: "Sure?", method: "POST", member: true },
  ])

  const none = buildResource(mergeConfig({ src: "/a", discoverActions: false }), schema)
  assert.deepEqual(none.collectionActions, [])
})

test("describes an association from the schema and the configuration", () => {
  const found = (many, param) => ({ many, param, pk: "id" })
  const schema = {
    fields: {
      manager: { type: "object", association: found(false, "manager_id") },
      emails: { type: "array", association: found(true, "email_ids") },
      phone: { type: "object", association: found(false, null) },
    },
  }
  const config = mergeConfig({
    src: "/api/users",
    fieldConfig: {
      manager: { association: { src: "/api/users", create: true } },
      emails: { association: { kind: "hasMany", src: "/api/emails", foreignKey: "user_id" } },
      phone: { association: { kind: "hasOne", nestedSrc: "/api/users/{id}/phone" } },
    },
  })
  const resource = buildResource(config, schema)
  const { manager, emails, phone } = resource.fields

  assert.equal(manager.association.select, true)
  assert.deepEqual(manager.association.create, {})
  assert.equal(manager.readonly, false)
  assert.equal(emails.association.select, false, "the emails belong to the user")
  assert.equal(emails.readonly, true)
  assert.equal(phone.readonly, true)

  const record = { id: 7 }
  const byFilter = nestedConfig(resource, emails, record)
  assert.equal(byFilter.src, "/api/emails")
  assert.deepEqual(byFilter.query, { user_id: 7 })
  assert.deepEqual(byFilter.createValues, { user_id: 7 })

  const byPath = nestedConfig(resource, phone, record)
  assert.equal(byPath.src, "/api/users/7/phone")
  assert.equal(byPath.singular, true)

  assert.equal(nestedConfig(resource, manager, record), null)

  // A null for the parameter says that the form cannot change the association.
  const fixed = buildResource(
    mergeConfig({ src: "/api/users", fieldConfig: { manager: { association: { param: null } } } }),
    schema,
  )
  assert.equal(fixed.fields.manager.association.param, null)
  assert.equal(fixed.fields.manager.association.select, false)
  assert.equal(fixed.fields.manager.readonly, true)

  // Also when the API takes the records in the write of their owner: the null asks for no
  // subform in place of the keys.
  const nested = { param: "emails_attributes", destroyKey: "_destroy" }
  const both = {
    fields: {
      emails: {
        type: "array",
        association: { many: true, param: "email_ids", pk: "id", nested, fields: ["email"] },
      },
    },
  }
  const emailsWith = (association) =>
    buildResource(
      mergeConfig({ src: "/api/users", fieldConfig: { emails: { association } } }),
      both,
    ).fields.emails
  assert.equal(emailsWith({ param: null }).association.input, "search")
  assert.equal(emailsWith({ param: null }).association.nested, null)
  assert.equal(emailsWith({ param: null }).readonly, true)
  // The page can still ask for the subform.
  assert.equal(emailsWith({ param: null, input: "form" }).readonly, false)
})

test("takes an association from the configuration alone", () => {
  // Django REST Framework sends the primary keys, and takes them under the same name.
  const keys = buildResource(
    mergeConfig({
      src: "/api/users/",
      fieldConfig: {
        manager: { association: { kind: "belongsTo", src: "/api/users/" } },
        teams: { association: { kind: "habtm", src: "/api/teams/" } },
      },
    }),
    null,
    { id: 1, manager: 3, teams: [1, 2] },
  )
  assert.equal(keys.fields.manager.association.param, "manager")
  assert.equal(keys.fields.teams.association.param, "teams")
  assert.equal(keys.fields.teams.association.many, true)
  assert.equal(keys.fields.teams.readonly, false)

  const records = buildResource(
    mergeConfig({
      src: "/a",
      fieldConfig: { manager: { association: { kind: "belongsTo", src: "/u" } } },
    }),
    null,
    { id: 1, manager: { id: 3 } },
  )
  assert.equal(records.fields.manager.association.param, "manager_id")
})

test("fills a template from a record", () => {
  assert.equal(fillTemplate("/api/users/{id}/emails", { id: 7 }), "/api/users/7/emails")
  assert.equal(fillTemplate("/a/{slug}", { slug: "a b/c" }), "/a/a%20b%2Fc")
  assert.deepEqual(fillTemplate({ user_id: "{id}", kind: "x" }, { id: 7 }), {
    user_id: 7,
    kind: "x",
  })
})

test("gives a nested panel the parser of Markdown of its panel", () => {
  const parser = { render: (text) => text }
  const resource = buildResource(mergeConfig(DEFAULTS, { src: "/api/users", markdown: parser }))
  const none = buildResource(mergeConfig(DEFAULTS, { src: "/api/users", markdown: false }))

  // The parser of a page is one thing: the panel makes no copy of it.
  assert.equal(resource.markdown, parser)
  assert.equal(inheritedConfig(resource, "/api/emails").markdown, parser)
  assert.equal(inheritedConfig(none, "/api/emails").markdown, false)
  assert.equal(DEFAULTS.markdown, null)
})

test("makes the sections, the side panel and the tabs of the detail view", () => {
  const build = (config) =>
    buildResource(
      mergeConfig(DEFAULTS, {
        src: "/api/users",
        fields: ["id", "login", "email", "phone", "secret", "made", "emails", "notes"],
        fieldConfig: {
          secret: { writeOnly: true },
          emails: { association: { kind: "hasMany", src: "/api/emails", foreignKey: "user_id" } },
        },
        ...config,
      }),
    )

  // With no list: each field that the API gives, in one section with no title.
  const plain = build({})
  assert.deepEqual(plain.showSections, [
    { title: null, fields: ["id", "login", "email", "phone", "made", "emails", "notes"] },
  ])
  assert.deepEqual(plain.showFields, ["id", "login", "email", "phone", "made", "emails", "notes"])
  assert.deepEqual(plain.showSide, [])
  assert.deepEqual(plain.showTabs, [])
  assert.equal(plain.showModal, null)

  const resource = build({
    showFields: ["id", "login", { Contact: ["email", { More: ["phone"] }] }, "notes", "login"],
    showSide: ["made", { Keys: ["id", "secret"] }],
    showTabs: ["emails", "notes", "emails"],
    showModal: true,
  })
  // A field is in one part: a tab, then the side panel, then the sections.
  assert.deepEqual(resource.showTabs, ["emails"], "only a field with a nested panel has a tab")
  assert.deepEqual(resource.showSide, [
    { title: null, fields: ["made"] },
    { title: "Keys", fields: ["id"] },
  ])
  assert.deepEqual(resource.showSections, [
    { title: null, fields: ["login"] },
    { title: "Contact", fields: ["email", "phone"] },
    { title: null, fields: ["notes"] },
  ])
  assert.deepEqual(resource.showFields, ["login", "email", "phone", "notes"])
  assert.deepEqual(resource.showModal, { width: null })

  // With no list of its own, the main part has the fields that the other parts do not.
  const rest = build({ showSide: ["made"], showTabs: ["emails"] })
  assert.deepEqual(rest.showSections, [
    { title: null, fields: ["id", "login", "email", "phone", "notes"] },
  ])

  assert.deepEqual(build({ showModal: { width: " 90em " } }).showModal, { width: "90em" })
  assert.deepEqual(build({ showModal: { width: 90 } }).showModal, { width: null })
  assert.equal(build({ showModal: false }).showModal, null)
})

test("gives the headers only to a panel for the same origin", () => {
  const resource = buildResource(
    mergeConfig(DEFAULTS, { src: "/api/users", headers: { Authorization: "x" } }),
  )

  assert.deepEqual(inheritedConfig(resource, "/api/emails").headers, { Authorization: "x" })
  assert.equal(inheritedConfig(resource, "/api/emails").csrf, true)
  // Not `undefined`: a panel takes the defaults of the page for an option that it does not have.
  assert.equal(inheritedConfig(resource, "https://other.example/emails").headers, null)

  // The token of the page does not go with a write that an API at another origin sent the
  // panel to: a record of that API can have an address of the page.
  assert.equal(inheritedConfig(resource, "https://other.example/emails").csrf, false)
  const other = buildResource(mergeConfig(DEFAULTS, { src: "https://other.example/items" }))
  assert.equal(inheritedConfig(other, "/api/admin/users").csrf, false)
  assert.equal(inheritedConfig(other, "https://other.example/parts").csrf, true)

  // An address with no origin is at no origin: two of them are not at the same one.
  const file = buildResource(
    mergeConfig(DEFAULTS, { src: "data:application/json,[]", headers: { Authorization: "x" } }),
  )
  assert.equal(inheritedConfig(file, "data:application/json,[1]").headers, null)
  assert.equal(inheritedConfig(file, "data:application/json,[1]").csrf, false)
})

test("makes no nested panel when a value of the record would move its URL", () => {
  const resource = buildResource(
    mergeConfig(DEFAULTS, {
      src: "/api/users",
      fieldConfig: {
        emails: { association: { kind: "hasMany", nestedSrc: "/api/users/{id}/emails" } },
      },
    }),
    null,
    { id: 1, emails: [] },
  )
  const field = resource.fields.emails

  assert.equal(nestedConfig(resource, field, { id: 7 }).src, "/api/users/7/emails")
  assert.equal(nestedConfig(resource, field, { id: ".." }), null)
  assert.equal(nestedConfig(resource, field, { id: "." }), null)
})

test("makes no nested panel for a record that does not have a value of the URL", () => {
  const panelOf = (association, record) => {
    const resource = buildResource(
      mergeConfig(DEFAULTS, { src: "/api/users", fieldConfig: { emails: { association } } }),
      null,
      { id: 1, emails: [] },
    )

    return nestedConfig(resource, resource.fields.emails, record)
  }

  // An empty part would make "//emails", which is an address at another host.
  const atRoot = { kind: "hasMany", nestedSrc: "/{account}/emails" }
  assert.equal(panelOf(atRoot, { id: 7, account: "acme" }).src, "/acme/emails")
  for (const account of ["", null, undefined]) {
    assert.equal(panelOf(atRoot, { id: 7, account }), null)
  }

  // A template can go up itself. A value of the record still cannot.
  const above = { kind: "hasMany", nestedSrc: "../users/{id}/emails" }
  assert.equal(panelOf(above, { id: 7 }).src, "../users/7/emails")
  assert.equal(panelOf(above, { id: ".." }), null)

  // A record can have the URL itself.
  const linked = { kind: "hasMany", nestedSrc: "{emails_url}" }
  assert.equal(
    panelOf(linked, { id: 7, emails_url: "/api/users/7/emails" }).src,
    "/api/users/7/emails",
  )
  assert.equal(panelOf(linked, { id: 7, emails_url: "" }), null)
  assert.equal(panelOf(linked, { id: 7 }), null)

  // A filter with no value would show the records of every owner.
  const filtered = { kind: "hasMany", src: "/api/emails", foreignKey: "user_id" }
  assert.deepEqual(panelOf(filtered, { id: 7 }).query, { user_id: 7 })
  assert.equal(panelOf(filtered, { id: null }), null)
  assert.equal(panelOf(filtered, {}), null)

  // A list or an object is no part of an address, and no key. A name that every object has
  // is no value of the record.
  for (const account of [[], [""], ["a", "b"], {}, Object.create(null), NaN, Symbol("x")]) {
    assert.equal(panelOf(atRoot, { id: 7, account }), null)
  }
  const twice = { kind: "hasMany", nestedSrc: "/{a}/{b}/emails" }
  assert.equal(panelOf(twice, { id: 7, a: [], b: "other.example" }), null)
  assert.equal(panelOf({ kind: "hasMany", nestedSrc: "/api/{toString}/emails" }, { id: 7 }), null)
  assert.equal(panelOf(atRoot, { id: 7, account: 0 }).src, "/0/emails")
  assert.equal(panelOf(atRoot, { id: 7, account: false }).src, "/false/emails")
  for (const id of [[], [7], {}, ""]) {
    assert.equal(panelOf(filtered, { id }), null)
  }
  assert.deepEqual(panelOf(filtered, { id: 0 }).query, { user_id: 0 })

  // The URL of a record is an address that the panel can ask.
  for (const emails_url of [
    "   ",
    "data:application/json,[]",
    "javascript:alert(1)",
    "http://[bad",
  ]) {
    assert.equal(panelOf(linked, { id: 7, emails_url }), null)
  }
  assert.equal(
    panelOf(linked, { id: 7, emails_url: " https://api.example/users/7/emails " }).src,
    "https://api.example/users/7/emails",
  )

  // A nested resource has an address of its own, so a singular owner needs no key.
  const under = { kind: "hasMany", nestedSrc: "/api/account/emails", foreignKey: "account_id" }
  const nested = panelOf(under, { name: "Alice" })
  assert.equal(nested.src, "/api/account/emails")
  assert.deepEqual(nested.createValues, {})
  assert.deepEqual(panelOf(under, { id: 7 }).createValues, { account_id: 7 })

  // A panel with no key gets only the filter that it names.
  const own = { kind: "hasMany", panel: { src: "/api/emails", query: { owner: "{id}" } } }
  assert.deepEqual(panelOf(own, { id: 7 }).query, { owner: 7 })
  assert.deepEqual(panelOf(own, { id: 7 }).createValues, {})
})

test("describes how the records of a subform go in a write", () => {
  const build = (association, schema = null) =>
    buildResource(
      mergeConfig(DEFAULTS, { src: "/api/users", fieldConfig: { emails: { association } } }),
      schema,
      { id: 1, emails: [] },
    ).fields.emails

  // The names of Rails are the default.
  const field = build({ input: "form" })
  assert.deepEqual(field.association.nested, {
    param: "emails_attributes",
    destroyKey: "_destroy",
    replace: false,
  })
  assert.equal(field.readonly, false)
  assert.equal(field.association.select, false)

  assert.deepEqual(
    build({ input: "form", nested: { param: "emails", replace: true } }).association.nested,
    {
      param: "emails",
      destroyKey: null,
      replace: true,
    },
  )
  assert.equal(build({}).association.nested, null)
})

test("gives the owner's key to the new records of a nested resource", () => {
  const resource = buildResource(
    mergeConfig(DEFAULTS, {
      src: "/api/users",
      fieldConfig: {
        emails: {
          association: {
            kind: "hasMany",
            nestedSrc: "/api/users/{id}/emails",
            foreignKey: "user_id",
          },
        },
      },
    }),
    null,
    { id: 1, emails: [] },
  )
  const config = nestedConfig(resource, resource.fields.emails, { id: 7 })

  assert.equal(config.src, "/api/users/7/emails")
  assert.deepEqual(config.createValues, { user_id: 7 })
  assert.deepEqual(config.query, {}, "the URL is the filter")
})

test("leaves out a locale that the browser does not take", (t) => {
  const warn = t.mock.method(console, "warn", () => {})

  assert.equal(buildResource(mergeConfig({ src: "/a", locale: "de-DE" })).locale, "de-DE")
  assert.equal(warn.mock.callCount(), 0)

  // `toLocaleString` throws an error for this name.
  assert.equal(buildResource(mergeConfig({ src: "/a", locale: "en_US" })).locale, undefined)
  assert.equal(warn.mock.calls[0].arguments[0], 'data-panels: "en_US" is not a locale')
})

test("gives a range to a number or a date when the API is known to take one", () => {
  const schema = {
    fields: {
      id: { type: "integer" },
      age: { type: "integer" },
      score: { type: "number" },
      born: { type: "date" },
      name: { type: "string" },
    },
    queryParams: ["ordering", "name", "age__gte", "age__lte", "born_after", "born_before"],
  }
  const resource = buildResource(mergeConfig({ src: "/a" }), schema)
  const filter = (from, name) => [from.fields[name].filter, from.fields[name].filterParam]

  assert.deepEqual(filter(resource, "age"), ["range", ["age__gte", "age__lte"]])
  assert.deepEqual(filter(resource, "born"), ["range", ["born_after", "born_before"]])
  assert.deepEqual(filter(resource, "score"), ["value", null])
  assert.deepEqual(filter(resource, "name"), ["value", null])
  // A field with the two parameters of a range is a field to filter by.
  assert.deepEqual(resource.filterFields, ["age", "born", "name"])

  // Rails REST Framework takes `_gte` and `_lte` for every field. Only a date gets them unasked.
  const rails = buildResource(
    mergeConfig({ src: "/a", fieldConfig: { score: { filter: "range" }, born: {} } }),
    { ...schema, queryParams: null, anyQuery: true },
  )
  assert.deepEqual(filter(rails, "born"), ["range", ["born_gte", "born_lte"]])
  assert.deepEqual(filter(rails, "age"), ["value", null])
  assert.deepEqual(filter(rails, "score"), ["range", ["score_gte", "score_lte"]])

  const exact = buildResource(
    mergeConfig({ src: "/a", clientSide: true, fieldConfig: { age: { filter: "value" } } }),
    schema,
  )
  assert.deepEqual(filter(exact, "age"), ["value", null])
})

test("gives a field the filter that it can use", () => {
  const schema = {
    fields: {
      size: { type: "integer", options: [{ value: 42, label: "Large" }] },
      age: { type: "integer" },
      name: { type: "string" },
    },
    queryParams: ["size_min", "size_max", "age_min", "age_max"],
  }
  const resource = buildResource(mergeConfig({ src: "/a" }), schema)
  // The two ends of a range are of no use to a list of choices.
  assert.deepEqual(resource.filterFields, ["age"])
  assert.equal(resource.fields.size.filter, "value")

  // The word of the page counts before a record tells the type. One name starts both
  // parameters.
  const early = buildResource(
    mergeConfig({
      src: "/a",
      fields: ["age", "born"],
      fieldConfig: { age: { filter: "range" }, born: { filter: "range", filterParam: "birth" } },
    }),
  )
  assert.deepEqual(early.fields.age.filterParam, ["age_gte", "age_lte"])
  assert.deepEqual(early.fields.born.filterParam, ["birth_gte", "birth_lte"])
})

test("makes the labels with the words of the page, over those that the panel knows", () => {
  const config = mergeConfig({
    src: "/api/skus",
    fields: ["id", "qty", "os", "api_url"],
    inflections: { skus: "SKUs", QTY: "Quantity", os: null },
  })
  const resource = buildResource(config)

  assert.equal(resource.title, "SKUs")
  assert.deepEqual(
    Object.values(resource.fields).map((field) => field.label),
    ["ID", "Quantity", "Os", "API URL"],
  )
  assert.equal(resource.inflections.guid, "GUID")
})

test("adds the words of a panel to those of the page", () => {
  const config = mergeConfig(
    { inflections: { sku: "SKU", qty: "Qty." } },
    { src: "/a", fields: ["sku_qty", "user_id"], inflections: { qty: "Quantity" } },
  )

  assert.deepEqual(
    Object.values(buildResource(config).fields).map((field) => field.label),
    ["SKU Quantity", "User ID"],
  )
})

test("uses only the words of the page when it asks for that", () => {
  const config = mergeConfig({
    src: "/a",
    fields: ["id", "api_url"],
    inflections: { id: "Id." },
    defaultInflections: false,
  })

  assert.deepEqual(
    Object.values(buildResource(config).fields).map((field) => field.label),
    ["Id.", "Api Url"],
  )
})

test("gives the words of a resource to the resources of its fields", () => {
  // The page has a word for every panel. This resource takes it away, and one more.
  const page = { inflections: { qty: "Quantity" } }
  const config = mergeConfig(page, { src: "/a", inflections: { sku: "SKU", id: null, qty: null } })
  const inherited = inheritedConfig(buildResource(config, null, { id: 1 }), "/b")
  const fields = ["sku_id", "url", "qty"]
  const other = buildResource(mergeConfig(page, inherited, { src: "/b", fields }))

  assert.deepEqual(
    Object.values(other.fields).map((field) => field.label),
    ["SKU Id", "URL", "Qty"],
  )
})

test("pages by an offset when the API lists that parameter and no page", () => {
  const fields = { id: { type: "integer" } }
  const params = (queryParams, config = {}) =>
    buildResource(mergeConfig({ src: "/a", ...config }), { fields, queryParams }).pagination.params

  assert.deepEqual(params(["limit", "offset", "ordering"]), {
    page: "page",
    pageSize: "limit",
    offset: "offset",
    cursor: null,
  })
  assert.equal(params(["cursor", "ordering"]).cursor, "cursor")
  assert.equal(params(["cursor", "page"]).cursor, null, "a page number comes first")
  assert.equal(params(["page", "page_size"]).offset, null)
  assert.equal(params(["page", "offset"]).offset, null, "a page number comes first")
  assert.equal(params(["offset", "page_size"]).pageSize, "page_size")
  const own = params(["limit", "offset"], { pagination: { params: { offset: "skip" } } })
  assert.deepEqual(own, { page: "page", pageSize: "page_size", offset: "skip", cursor: null })
})

test("keeps the page parameters that a description gave out of the resources of the fields", () => {
  const schema = { fields: { id: { type: "integer" } }, queryParams: ["limit", "offset"] }
  const found = buildResource(mergeConfig({ src: "/a" }), schema)
  assert.equal(found.pagination.params.offset, "offset")
  assert.equal(inheritedConfig(found, "/b").pagination.params.offset, null)

  // The names of the configuration are for the whole API.
  const given = mergeConfig({ src: "/a", pagination: { params: { offset: "skip" } } })
  assert.equal(inheritedConfig(buildResource(given), "/b").pagination.params.offset, "skip")
})

test("gives a subform to an association that the API takes only as nested records", () => {
  const doc = JSON.parse(
    readFileSync(new URL("../fixtures/rrf/users.options.json", import.meta.url), "utf8"),
  )
  const src = "/api/demo/users"
  const build = (fieldConfig = {}) =>
    buildResource(mergeConfig({ src, fieldConfig }), describeOpenAPI(doc, src)).fields

  // A phone number has no key that a write of the user takes: only its attributes.
  const phone = build().phone_number
  assert.equal(phone.association.input, "form")
  assert.deepEqual(phone.association.nested, {
    param: "phone_number_attributes",
    destroyKey: "_destroy",
    replace: false,
  })
  assert.deepEqual(phone.association.fields, ["id", "number"])
  assert.equal(phone.readonly, false)

  // The API takes a manager by a key too, so the user chooses one.
  assert.equal(build().manager.association.input, "list")
  assert.equal(build().movies.association.input, "search")
  // The page can say another input.
  const chosen = build({ phone_number: { association: { input: "list" } } }).phone_number
  assert.deepEqual([chosen.association.input, chosen.readonly], ["list", true])

  // With no field to ask for, a subform would write empty records.
  delete doc.components.schemas["Api.Demo.Users"].properties.phone_number[
    "x-rrf-association_fields"
  ]
  assert.deepEqual(
    [build().phone_number.association.input, build().phone_number.readonly],
    ["list", true],
  )
  const given = build({ phone_number: { association: { form: { fields: ["number"] } } } })
  assert.equal(given.phone_number.association.input, "form")

  // The keys are no inputs: those of the record, and that of its owner.
  const input = (association) => build({ phone_number: { association } }).phone_number.association
  assert.equal(input({ form: {} }).input, "list")
  assert.equal(input({ form: { fields: ["id"] } }).input, "list")
  doc.components.schemas["Api.Demo.Users"].properties.phone_number["x-rrf-association_fields"] = [
    "id",
    "user_id",
  ]
  assert.equal(input({}).input, "form")
  assert.equal(input({ foreignKey: "user_id" }).input, "list")
  // The fields that the page lists take the place of those of the API.
  assert.equal(input({ form: { fields: ["id"] } }).input, "list")
  assert.equal(input({ form: { pkField: "user_id", fields: ["id", "user_id"] } }).input, "form")

  // The page can name the fields of the forms, or an API that describes the records.
  delete doc.components.schemas["Api.Demo.Users"].properties.phone_number[
    "x-rrf-association_fields"
  ]
  assert.equal(input({}).input, "list")
  assert.equal(input({ form: { createFields: ["number"] } }).input, "form")
  assert.equal(input({ form: { updateFields: [{ Phone: ["number"] }] } }).input, "form")
  assert.equal(input({ src: "/api/demo/phone_numbers" }).input, "form")
  assert.equal(input({ form: { fieldConfig: { number: {} } } }).input, "form")

  // A field that the page only configures is no field of a subform with fields from the API.
  doc.components.schemas["Api.Demo.Users"].properties.phone_number["x-rrf-association_fields"] = [
    "id",
  ]
  assert.equal(input({ form: { fieldConfig: { number: {} } } }).input, "list")
  assert.equal(input({ form: { createFields: ["number"] } }).input, "form")
})

test("gives an input the attributes of the schema, and then those of the page", () => {
  const schema = {
    fields: {
      id: { type: "integer" },
      secret: { type: "string", inputOptions: { type: "password", autocomplete: "new-password" } },
      contact: { type: "string", inputOptions: { inputmode: "email" } },
      login: { type: "string", inputOptions: { inputmode: "email" } },
      site: { type: "string", inputOptions: { inputmode: "url" } },
      owner: { type: "string", inputOptions: { inputmode: "email" } },
    },
  }
  const fieldConfig = {
    secret: { inputOptions: { minlength: 12, autocomplete: "off" } },
    // The page makes these fields something other than a text input.
    login: { type: "boolean" },
    site: { options: ["a.example", "b.example"], inputOptions: { disabled: true } },
    owner: { association: { src: "/users" } },
  }
  const { fields } = buildResource(mergeConfig({ src: "/a", fieldConfig }), schema)

  assert.deepEqual(fields.secret.inputOptions, {
    type: "password",
    autocomplete: "off",
    minlength: 12,
  })
  assert.deepEqual(fields.contact.inputOptions, { inputmode: "email" })
  assert.equal(fields.id.inputOptions, null)
  assert.equal(fields.login.inputOptions, null)
  assert.deepEqual(fields.site.inputOptions, { disabled: true }, "what the page says stays")
  assert.ok(fields.owner.association)
  assert.equal(fields.owner.inputOptions, null)
})

test("gives each field its answer to the options of the edit in place", () => {
  const build = (config, fieldConfig = {}) =>
    buildResource(mergeConfig({ src: "/a", ...config, fieldConfig: { name: {}, ...fieldConfig } }))
      .fields
  const brief = ({ inlineEdit, inlinePencil, inlineModal }) => [
    inlineEdit,
    inlinePencil,
    inlineModal,
  ]

  // Off by default.
  assert.deepEqual(brief(build({}).name), [false, false, null])
  // What the panel says is for each field.
  assert.deepEqual(brief(build({ inlineEdit: true, inlinePencil: true }).name), [true, true, null])
  // A field has its own answer, yes or no.
  const own = build(
    { inlineEdit: true, inlineModal: "Take care." },
    {
      age: { inlineEdit: false, inlinePencil: true },
      login: { inlineModal: false },
    },
  )
  assert.deepEqual(brief(own.name), [true, false, { message: "Take care.", alert: null }])
  assert.deepEqual(brief(own.age), [false, true, { message: "Take care.", alert: null }])
  assert.deepEqual(brief(own.login), [true, false, null])

  // The forms of the dialog option.
  const modal = (inlineModal) => build({ inlineModal }).name.inlineModal
  const said = () => "From the record."
  assert.deepEqual(modal(true), { message: null, alert: null })
  assert.deepEqual(modal({ message: "M" }), { message: "M", alert: null })
  assert.deepEqual(modal({ message: "M", alert: true }), { message: "M", alert: "warning" })
  assert.deepEqual(modal({ message: "M", alert: "error" }), { message: "M", alert: "error" })
  assert.deepEqual(modal({ alert: "info" }), { message: null, alert: "info" })
  assert.deepEqual(modal({ message: "M", alert: "loud" }), { message: "M", alert: null })
  assert.deepEqual(modal(said), { message: said, alert: null })
  // A template is an object, and it is the message.
  const template = { _$litType$: 1, strings: ["x"], values: [] }
  assert.deepEqual(modal(template), { message: template, alert: null })
  assert.equal(modal(null), null)
  assert.equal(modal(""), null)
})

test("lays configurations on each other, with only the options that they give", (t) => {
  const warn = t.mock.method(console, "warn", () => {})
  const layered = layerConfig(
    { title: "A", pagination: { pageSize: 5, params: { page: "p" } }, bogus: 1 },
    null,
    { title: undefined, pagination: { params: { pageSize: "size" } }, fieldConfig: { a: {} } },
  )
  assert.deepEqual(layered, {
    title: "A",
    pagination: { pageSize: 5, params: { page: "p", pageSize: "size" } },
    fieldConfig: { a: {} },
    bogus: 1,
  })
  assert.equal(warn.mock.callCount(), 0, "the merge with the defaults reports it")

  // The merge reports the option once, and leaves it out.
  const merged = mergeConfig(layered)
  assert.equal(warn.mock.callCount(), 1)
  assert.equal("bogus" in merged, false)
  assert.equal(merged.pagination.params.page, "p")
})

test("changes parts of the association of a field, not the whole association", () => {
  const base = {
    fieldConfig: {
      emails: { label: "Emails", association: { src: "/api/emails", foreignKey: "user_id" } },
      teams: { association: { src: "/api/teams" } },
      manager: { association: { src: "/api/users" } },
    },
  }
  const layered = layerConfig(base, {
    fieldConfig: {
      emails: { association: { limit: 0, panel: false } },
      teams: { association: false },
      manager: { label: "Boss" },
      notes: { association: { src: "/api/notes" } },
    },
  })

  assert.deepEqual(layered.fieldConfig, {
    emails: {
      label: "Emails",
      association: { src: "/api/emails", foreignKey: "user_id", limit: 0, panel: false },
    },
    teams: { association: false },
    manager: { label: "Boss", association: { src: "/api/users" } },
    notes: { association: { src: "/api/notes" } },
  })
  // The configuration below is as it was.
  assert.deepEqual(base.fieldConfig.emails.association, {
    src: "/api/emails",
    foreignKey: "user_id",
  })
})

test("finds what the page registered for a resource, by its address", () => {
  const resources = {
    "/api/users": { recordTitle: "User" },
    "/api/users/{id}/emails": { recordTitle: "Email of a user" },
    "/api/users/new": { recordTitle: "New" },
    "/api/teams/": { recordTitle: "Team", resources: { "/api/x": {} } },
    "https://other.example/api/users": { recordTitle: "Other user" },
    "/api/broken": "no configuration",
  }
  const title = (src) => registered(resources, src)?.recordTitle ?? null

  assert.equal(title("/api/users"), "User")
  assert.equal(title("/api/users/"), "User", "a slash at the end is no other place")
  assert.equal(title("/api/users?is_admin=true"), "User", "a query is a filter of the same place")
  assert.equal(title("http://localhost/api/users"), "User", "the origin of the page")
  assert.equal(title("https://other.example/api/users/"), "Other user")
  assert.equal(title("https://third.example/api/users"), null)
  assert.equal(title("/api/users/3/emails"), "Email of a user")
  assert.equal(title("/api/users/new"), "New", "an address with no mark goes first")
  assert.equal(title("/api/users/3"), null)
  assert.equal(title("/api/users/3/4/emails"), null, "a mark is one part of a path")
  assert.equal(title("/api/user"), null)
  assert.equal(title("/api/broken"), null)
  assert.equal(title(""), null)
  assert.equal(registered(null, "/api/users"), null)
  assert.deepEqual(registered(resources, "/api/teams"), { recordTitle: "Team" })
})

test("has no input for a key when the input of its record sends that key", () => {
  const fields = ["login", "team", "team_id", "owner", "owner_id"]
  const team = { association: { src: "/api/teams", param: "team_id" } }
  const resource = buildResource(
    mergeConfig({
      src: "/api/users",
      fields,
      fieldConfig: {
        team: { type: "object", ...team },
        // The form cannot change this record, so its key keeps an input.
        owner: { type: "object", association: { param: "owner_id" } },
      },
    }),
  )

  assert.deepEqual(resource.createFields, ["login", "team", "owner", "owner_id"])
  assert.deepEqual(resource.updateFields, ["login", "team", "owner", "owner_id"])
  assert.equal(resource.fields.team.readonly, false)
  assert.equal(resource.fields.owner.readonly, true)
  // The key is a field of the list and of the detail view as before.
  assert.deepEqual(resource.listFields, fields)

  // The page can ask for the input of the key.
  const asked = buildResource(
    mergeConfig({
      src: "/api/users",
      fields,
      updateFields: ["team_id"],
      fieldConfig: { team: { type: "object", ...team } },
    }),
  )
  assert.deepEqual(asked.updateFields, ["team_id"])
})

test("tells an address with a mark from an address that only looks like one", () => {
  const title = (resources, src) => registered(resources, src)?.title ?? null

  // No text of an address stands for a mark.
  const literal = { "/api/~any~": { title: "Literal" }, "/api/~dp-any~": { title: "Literal" } }
  assert.equal(title(literal, "/api/users"), null)
  assert.equal(title(literal, "/api/~any~"), "Literal")
  const both = { "/api/~any~/{id}": { title: "Both" } }
  assert.equal(title(both, "/api/~any~/3"), "Both")
  assert.equal(title(both, "/api/users/3"), null)

  // Braces in the address of a resource are `%7B` and `%7D`. They are no mark, in any order of
  // the entries.
  const braces = { "/api/{id}": { title: "Mark" }, "/api/%7Bid%7D": { title: "Braces" } }
  assert.equal(title(braces, "/api/%7Bid%7D"), "Braces")
  assert.equal(title(braces, "/api/users"), "Mark")
  assert.equal(title({ "/api/{id}": { title: "Mark" } }, "/api/%7Bid%7D"), "Mark")

  // A mark beside other text, and the marks of an address of another origin.
  const more = {
    "/api/users/{id}.json": { title: "File" },
    "https://other.example/api/{kind}/{id}": { title: "Other" },
  }
  assert.equal(title(more, "/api/users/3.json"), "File")
  assert.equal(title(more, "/api/users/3"), null)
  assert.equal(title(more, "https://other.example/api/users/3"), "Other")
  assert.equal(title(more, "/api/users/3/4"), null)
})

test("gives no part of a configuration to a name that every object has", () => {
  const resources = JSON.parse(
    '{"__proto__": {"title": "Proto"}, "/api/users": {"title": "Users"}}',
  )
  const layered = layerConfig({ resources: { "/api/teams": {} } }, { resources })

  assert.deepEqual(Object.keys(layered.resources).sort(), ["/api/teams", "/api/users"])
  assert.equal(Object.getPrototypeOf(layered.resources), Object.prototype)
  assert.equal(layered.resources.title, undefined)
  assert.equal(registered(layered.resources, "constructor"), null)
  assert.equal(registered(layered.resources, "/api/users").title, "Users")

  // The same for the options themselves.
  const config = JSON.parse('{"__proto__": {"title": "Proto"}, "constructor": {"a": 1}}')
  const options = layerConfig({ src: "/api/users" }, config)
  assert.equal(Object.getPrototypeOf(options), Object.prototype)
  assert.equal(options.title, undefined)
  assert.deepEqual(options.constructor, { a: 1 }, "an option as any other, and no set of parts")
  const warn = console.warn
  const warned = []
  console.warn = (message) => warned.push(message)
  try {
    assert.equal(Object.hasOwn(mergeConfig({ src: "/api/users" }, config), "constructor"), false)
  } finally {
    console.warn = warn
  }
  assert.deepEqual(warned, [
    'data-panels: unknown option "__proto__"',
    'data-panels: unknown option "constructor"',
  ])
})

test("takes the later of two entries of the registry for one place", () => {
  // The registry of the page, then that of the panel, which spells the place in another way.
  const layered = layerConfig(
    { resources: { "/api/emails/": { title: "Page" }, "/api/{kind}": { title: "Any of page" } } },
    { resources: { "/api/emails": { title: "Panel" }, "/api/{name}/": { title: "Any of panel" } } },
  )

  assert.equal(registered(layered.resources, "/api/emails").title, "Panel")
  assert.equal(registered(layered.resources, "/api/teams").title, "Any of panel")

  // The registry of the page spells a place in two ways, and the panel has the first of them.
  const page = { "/users": { title: "A" }, "/users/": { title: "B" }, "/{kind}": { title: "C" } }
  const config = { src: "/users", resources: { "/users": { title: "Local" } } }
  assert.equal(panelConfig([{ resources: page }], config).title, "Local")
  const any = { src: "/teams", resources: { "/{kind}": { title: "Any" }, "/{a}/": { title: "Z" } } }
  assert.equal(panelConfig([{ resources: { ...page, "/{b}": { title: "D" } } }], any).title, "Z")
  const first = { src: "/teams", resources: { "/{kind}": { title: "Any" } } }
  assert.equal(
    panelConfig([{ resources: { ...page, "/{b}": { title: "D" } } }], first).title,
    "Any",
  )
})

test("puts what the page registered below the configuration of the panel", () => {
  const shared = {
    recordTitle: "Record",
    canDelete: false,
    resources: { "/api/users": { recordTitle: "User", title: "People", canDelete: true } },
  }
  const config = panelConfig([shared], { src: "/api/users?is_admin=true", title: "Admins" })
  assert.equal(config.title, "Admins", "the panel's own")
  assert.equal(config.recordTitle, "User", "what the page registered")
  assert.equal(config.canDelete, true, "over the shared configuration")

  // A panel can have a registry of its own. Another resource gets nothing.
  const own = { src: "/api/teams", resources: { "/api/teams": { recordTitle: "Team" } } }
  assert.equal(panelConfig([shared], own).recordTitle, "Team")
  assert.equal(panelConfig([shared], { src: "/api/emails" }).recordTitle, "Record")
  assert.equal(panelConfig([shared], { src: "/api/emails" }).canDelete, false)
})

test("gives a nested panel what the page registered for its resource", () => {
  const config = mergeConfig({
    src: "/api/users",
    compact: true,
    pagination: { params: { page: "p" } },
    resources: {
      "/api/emails": {
        recordTitle: "Mail",
        title: "Mail addresses",
        compact: false,
        listFields: ["email"],
        pagination: { pageSize: 3 },
      },
    },
    fieldConfig: {
      emails: { association: { kind: "hasMany", src: "/api/emails", foreignKey: "user_id" } },
      notes: {
        association: {
          kind: "hasMany",
          src: "/api/emails",
          foreignKey: "user_id",
          panel: { title: "Notes", listFields: ["id"] },
        },
      },
    },
  })
  const resource = buildResource(config, null, { id: 1, emails: [], notes: [] })
  const nested = nestedConfig(resource, resource.fields.emails, { id: 7 })

  assert.equal(nested.title, "Mail addresses", "over the label of the field")
  assert.equal(nested.recordTitle, "Mail")
  assert.equal(nested.compact, false, "over what the panel hands down")
  assert.deepEqual(nested.listFields, ["email"])
  assert.deepEqual(nested.pagination.pageSize, 3)
  assert.equal(nested.pagination.params.page, "p", "the parts that the panel hands down stay")
  assert.deepEqual(nested.query, { user_id: 7 })
  assert.deepEqual(nested.createValues, { user_id: 7 })
  assert.deepEqual(nested.resources, resource.resources, "the registry goes on to the next panel")

  // The association's own panel goes over it.
  const notes = nestedConfig(resource, resource.fields.notes, { id: 7 })
  assert.equal(notes.title, "Notes")
  assert.deepEqual(notes.listFields, ["id"])
  assert.equal(notes.recordTitle, "Mail")
})

test("takes the number of records that a cell names from the association", () => {
  const limit = (given) => {
    const association = { kind: "hasMany", src: "/api/emails", foreignKey: "user_id", ...given }
    const config = mergeConfig({ src: "/api/users", fieldConfig: { emails: { association } } })

    return buildResource(config, null, { id: 1, emails: [] }).fields.emails.association.limit
  }

  assert.equal(limit({}), 3)
  assert.equal(limit({ limit: 1 }), 1)
  assert.equal(limit({ limit: 0 }), 0)
  assert.equal(limit({ limit: -1 }), 3)
  assert.equal(limit({ limit: "2" }), 3)
})

test("gives a field the editor of its type, or its own", () => {
  const mine = () => {}
  const other = () => {}
  const build = (config) =>
    buildResource(
      mergeConfig({
        src: "/a",
        ...config,
        fieldConfig: {
          body: { type: "markdown" },
          notes: { type: "html" },
          name: {},
          ...config.fieldConfig,
        },
      }),
    ).fields
  const editorsOf = (fields) => [fields.body.editor, fields.notes.editor, fields.name.editor]

  assert.deepEqual(editorsOf(build({})), [null, null, null])
  assert.deepEqual(editorsOf(build({ editors: { markdown: mine, html: "trix" } })), [
    mine,
    "trix",
    null,
  ])
  // A field can have another editor, or the input of the panel.
  assert.deepEqual(
    editorsOf(
      build({
        editors: { markdown: mine, html: mine, string: mine },
        fieldConfig: {
          body: { type: "markdown", editor: other },
          notes: { type: "html", editor: false },
        },
      }),
    ),
    [other, null, mine],
  )
  assert.deepEqual(editorsOf(build({ fieldConfig: { name: { editor: "quill" } } })), [
    null,
    null,
    "quill",
  ])
  // A name that every object has is no type with an editor.
  assert.equal(build({ fieldConfig: { name: { type: "toString" } } }).name.editor, null)
  assert.deepEqual(editorsOf(build({ editors: "trix" })), [null, null, null])
})

test("lays the editors of a panel over those of the page", () => {
  const mine = () => {}
  const merged = mergeConfig({ editors: { html: mine } }, { editors: { markdown: "codemirror" } })

  assert.deepEqual(merged.editors, { html: mine, markdown: "codemirror" })
  assert.deepEqual(mergeConfig({}).editors, {})
})

test("edits a rich text in a dialog when the edit is in place", () => {
  const build = (config, fieldConfig = {}) =>
    buildResource(
      mergeConfig({
        src: "/a",
        inlineEdit: true,
        ...config,
        fieldConfig: { body: { type: "markdown", ...fieldConfig }, name: {} },
      }),
    ).fields

  assert.deepEqual(build({}).body.inlineModal, { message: null, alert: null })
  assert.equal(build({}).name.inlineModal, null)
  assert.equal(build({}, { inlineModal: false }).body.inlineModal, null)
  assert.equal(build({ inlineModal: "Careful." }).body.inlineModal.message, "Careful.")
  assert.equal(build({ inlineModal: "Careful." }).name.inlineModal.message, "Careful.")
  assert.equal(build({}, { inlineModal: "Mine." }).body.inlineModal.message, "Mine.")
})

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { describeOpenAPI, isOpenAPI } from "../../src/core/openapi.js"
import { buildResource, mergeConfig } from "../../src/core/resource.js"

// Real responses of the Rails REST Framework demo app.
const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/rrf/${name}.json`, import.meta.url), "utf8"))

test("describes a Rails REST Framework resource", () => {
  const schema = describeOpenAPI(fixture("users.options"), "http://localhost:3000/api/demo/users")

  assert.equal(schema.title, "Users")
  assert.equal(schema.pkField, "id")
  assert.equal(schema.hasMember, true)
  assert.deepEqual(schema.can, { list: true, create: true, show: true, update: true, delete: true })
  assert.equal(schema.updateMethod, "PATCH")

  assert.deepEqual(schema.fields.id, {
    type: "integer",
    label: "ID",
    readonly: true,
    required: true,
  })
  assert.equal(schema.fields.login.default, "")
  assert.equal(schema.fields.balance.type, "decimal")
  assert.equal(schema.fields.day_start.type, "time")
  assert.equal(schema.fields.last_reviewed_on.type, "date")
  assert.equal(schema.fields.created_at.type, "datetime")
  assert.equal(schema.fields.created_at.readonly, true)
  assert.equal(schema.fields.preferences.type, "json")
  assert.deepEqual(schema.fields.state.options[3], { value: 3, label: "archived" })
  assert.deepEqual(schema.fields.status.options[0], { value: "", label: "Unknown" })
  assert.equal(schema.fields.manager.type, "object")
  assert.deepEqual(schema.fields.manager.displayFields, ["id", "login"])
  assert.equal(schema.fields.movies.type, "array")
})

test("finds the resource whatever the origin of `src` is", () => {
  const doc = fixture("users.options")

  assert.equal(describeOpenAPI(doc, "/api/demo/users").title, "Users")
  assert.equal(describeOpenAPI(doc, "https://example.com/proxy/users/?page=2").title, "Users")
})

test("lists the extra actions, but not the nested resources", () => {
  const schema = describeOpenAPI(fixture("movies.options"), "/api/demo/movies")

  assert.deepEqual(
    schema.extraActions.map((action) => [action.name, action.method, action.member]),
    [
      ["child_ping", "GET", false],
      ["ping", "GET", false],
      ["random", "GET", false],
      ["random", "GET", true],
    ],
  )
})

test("describes a singular resource", () => {
  const schema = describeOpenAPI(fixture("test_user.options"), "/api/test/user")

  assert.equal(schema.hasMember, false)
  assert.equal(schema.can.show, true)
  assert.equal(schema.can.update, true)
  assert.ok("login" in schema.fields)
})

test("describes a resource in a document for a whole API", () => {
  const doc = {
    openapi: "3.0.3",
    info: { title: "Shop" },
    paths: {
      "/api/products/": {
        get: {
          responses: {
            200: {
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/PaginatedProducts" } },
              },
            },
          },
        },
      },
      "/api/products/{sku}/": {
        get: {
          responses: {
            200: {
              content: { "application/json": { schema: { $ref: "#/components/schemas/Product" } } },
            },
          },
        },
        put: {},
      },
      "/api/orders/": { get: {} },
    },
    components: {
      schemas: {
        PaginatedProducts: {
          type: "object",
          properties: {
            count: { type: "integer" },
            results: { type: "array", items: { $ref: "#/components/schemas/Product" } },
          },
        },
        Product: {
          type: "object",
          required: ["sku"],
          properties: {
            sku: { type: "string", readOnly: true },
            price: { type: "string", format: "decimal" },
            released_at: { type: ["string", "null"], format: "date-time" },
            size: { enum: ["S", "M"] },
            secret: { type: "string", format: "password", writeOnly: true },
            contact: { type: "string", format: "email" },
            site: { type: ["string", "null"], format: "uri" },
          },
        },
      },
    },
  }

  const schema = describeOpenAPI(doc, "https://shop.example/api/products/")

  assert.equal(schema.pkField, "sku")
  assert.deepEqual(schema.can, {
    list: true,
    create: false,
    show: true,
    update: true,
    delete: false,
  })
  assert.equal(schema.updateMethod, "PUT")
  assert.deepEqual(Object.keys(schema.fields), [
    "sku",
    "price",
    "released_at",
    "size",
    "secret",
    "contact",
    "site",
  ])
  assert.equal(schema.fields.price.type, "decimal")
  assert.equal(schema.fields.released_at.type, "datetime")
  assert.deepEqual(schema.fields.size.options, [
    { value: "S", label: "S" },
    { value: "M", label: "M" },
  ])
  assert.equal(schema.fields.secret.writeOnly, true)
  // The format of a text gives the attributes of its input. An address keeps the type `text`:
  // the API decides if it is valid, not the browser.
  assert.deepEqual(schema.fields.secret.inputOptions, {
    type: "password",
    autocomplete: "new-password",
  })
  const address = { autocapitalize: "off", autocorrect: "off", spellcheck: "false" }
  assert.deepEqual(schema.fields.contact.inputOptions, { inputmode: "email", ...address })
  assert.deepEqual(schema.fields.site.inputOptions, { inputmode: "url", ...address })
  assert.equal(schema.fields.price.inputOptions, undefined)

  // The list response is a page: the record schema is inside it.
  delete doc.paths["/api/products/{sku}/"]
  assert.deepEqual(Object.keys(describeOpenAPI(doc, "/api/products").fields).slice(0, 2), [
    "sku",
    "price",
  ])
})

test("rejects what is not an OpenAPI document", () => {
  assert.equal(isOpenAPI({ name: "User List", renders: [] }), false)
  assert.equal(describeOpenAPI(null, "/api/users"), null)
  assert.equal(describeOpenAPI({ openapi: "3.1.0", paths: { "/other": {} } }, "/api/users"), null)
})

test("reads the associations of Rails REST Framework", () => {
  const schema = describeOpenAPI(fixture("users.options"), "/api/demo/users")

  assert.deepEqual(schema.fields.manager.association, {
    many: false,
    param: "manager_id",
    pk: "id",
    // The model takes the attributes of a manager with those of the user.
    nested: { param: "manager_attributes", destroyKey: "_destroy" },
    fields: ["id", "login"],
  })
  assert.deepEqual(schema.fields.movies.association, {
    many: true,
    param: "movie_ids",
    pk: "id",
    nested: null,
    fields: ["id", "name"],
  })
  assert.equal(schema.fields.phone_number.association.param, null, "a has-one has no key")
  assert.equal(schema.anyQuery, true)
  assert.equal(schema.queryParams, null)
})

// A small document: one resource, with the given operations.
function document(paths, schemas) {
  return { openapi: "3.0.3", info: { title: "Shop" }, paths, components: { schemas } }
}

const body = (name) => ({
  content: { "application/json": { schema: { $ref: `#/components/schemas/${name}` } } },
})
const ok = (name) => ({ responses: { 200: body(name) } })

test("does not take a record with a list in it for a page of records", () => {
  const doc = document(
    { "/orders": { get: ok("Order") }, "/orders/{id}": { get: ok("Order") } },
    {
      Order: {
        type: "object",
        properties: {
          id: { type: "integer" },
          items: { type: "array", items: { type: "object", properties: { sku: {} } } },
        },
      },
    },
  )

  assert.deepEqual(Object.keys(describeOpenAPI(doc, "/orders").fields), ["id", "items"])
})

test("reads a page only from the answer of a list request", () => {
  // The other properties of this order look like those of a page.
  const Order = {
    type: "object",
    properties: {
      total: { type: "number" },
      items: { type: "array", items: { type: "object", properties: { sku: {} } } },
    },
  }
  const Page = {
    type: "object",
    properties: { total: { type: "integer" }, items: { type: "array", items: Order } },
  }
  const doc = document(
    {
      "/orders": { get: ok("Page"), post: { ...ok("Order"), requestBody: body("Order") } },
      "/orders/{id}": { get: ok("Order") },
    },
    { Order, Page },
  )
  assert.deepEqual(Object.keys(describeOpenAPI(doc, "/orders").fields), ["total", "items"])

  // With no path for one record, the page of the list gives the fields.
  delete doc.paths["/orders/{id}"]
  delete doc.paths["/orders"].post
  assert.deepEqual(Object.keys(describeOpenAPI(doc, "/orders").fields), ["total", "items"])
})

test("takes the fields of a write from the schema of its body", () => {
  const doc = document(
    {
      "/users": { get: ok("User"), post: { ...ok("User"), requestBody: body("NewUser") } },
      "/users/{id}": { get: ok("User"), patch: { ...ok("User"), requestBody: body("NewUser") } },
    },
    {
      User: {
        type: "object",
        required: ["id", "name", "created"],
        properties: {
          id: { type: "integer" },
          name: { type: "string" },
          created: { type: "string" },
        },
      },
      NewUser: {
        type: "object",
        required: ["name"],
        properties: { name: { type: "string" }, password: { type: "string" } },
      },
    },
  )
  const { fields } = describeOpenAPI(doc, "/users")

  assert.deepEqual(Object.keys(fields), ["id", "name", "created", "password"])
  assert.equal(fields.id.readonly, true, "the API does not take it")
  assert.equal(fields.id.required, undefined)
  assert.equal(fields.name.required, true)
  assert.equal(fields.name.readonly, undefined)
  assert.equal(fields.password.writeOnly, true, "the API does not return it")
})

test("takes the input of a field from a write when the read does not give one", () => {
  const read = {
    type: "object",
    properties: {
      id: { type: "integer" },
      token: { type: "string" },
      contact: { type: "string", format: "email" },
      level: { enum: ["low", "high"] },
    },
  }
  const write = {
    type: "object",
    properties: {
      token: { type: "string", format: "password" },
      contact: { type: "string", format: "password" },
      level: { type: "string", format: "password" },
    },
  }
  const doc = document(
    {
      "/keys": { get: ok("Key") },
      "/keys/{id}": { get: ok("Key"), patch: { ...ok("Key"), requestBody: body("KeyWrite") } },
    },
    { Key: read, KeyWrite: write },
  )
  const { fields } = describeOpenAPI(doc, "/keys")

  assert.deepEqual(fields.token.inputOptions, { type: "password", autocomplete: "new-password" })
  assert.equal(fields.token.writeOnly, undefined, "the API returns it")
  assert.equal(fields.contact.inputOptions.inputmode, "email", "the read says what it is")
  assert.equal(fields.level.inputOptions, undefined, "a choice is not a text input")
})

test("reads a field whose schema is true or false, in place of an object", () => {
  const read = {
    type: "object",
    properties: { id: { type: "integer" }, note: { type: "string" }, extra: true },
  }
  const write = {
    type: "object",
    properties: { note: true, mixed: { anyOf: [true, { type: "string" }] }, never: false },
  }
  const doc = document(
    {
      "/notes": { get: ok("Note"), post: { ...ok("Note"), requestBody: body("NoteWrite") } },
      "/notes/{id}": { get: ok("Note") },
    },
    { Note: read, NoteWrite: write },
  )
  const { fields } = describeOpenAPI(doc, "/notes")

  assert.deepEqual(Object.keys(fields), ["id", "note", "extra", "mixed", "never"])
  assert.deepEqual(fields.note, { type: "string" })
  assert.equal(fields.extra.type, "string")
  assert.equal(fields.mixed.writeOnly, true)
})

test("gives choices from constants only when no alternative lets another value in", () => {
  const open = (alternatives) => {
    const record = { type: "object", properties: { id: { type: "integer" }, kind: alternatives } }
    const doc = document({ "/things": { get: ok("Thing") } }, { Thing: record })

    return describeOpenAPI(doc, "/things").fields.kind.options
  }
  const a = { const: "a", title: "First" }

  assert.deepEqual(open({ oneOf: [a, { const: "b" }] }), [
    { value: "a", label: "First" },
    { value: "b", label: "b" },
  ])
  assert.deepEqual(open({ anyOf: [a, { type: "null" }] }), [{ value: "a", label: "First" }])
  assert.equal(open({ anyOf: [true, a] }), undefined)
  assert.equal(open({ anyOf: [a, { type: "string" }] }), undefined)
})

test("finds the request of Rails REST Framework that deletes many records", () => {
  const Thing = { type: "object", properties: { id: { type: "integer" } } }
  const paths = {
    "/": { get: ok("Thing"), delete: ok("Thing") },
    "/{id}": { get: ok("Thing"), delete: ok("Thing") },
  }
  const rails = { ...document(paths, { Thing }), "x-rrf-primary_key": "id" }
  assert.equal(describeOpenAPI(rails, "/things").deleteManyMethod, "DELETE")

  // In another API, `DELETE` on a list can delete all of its records.
  assert.equal(describeOpenAPI(document(paths, { Thing }), "/things").deleteManyMethod, null)

  // On the one path of a singular resource, it deletes the record.
  const one = { ...document({ "/": paths["/"] }, { Thing }), "x-rrf-primary_key": "id" }
  assert.equal(describeOpenAPI(one, "/thing").deleteManyMethod, null)
  assert.equal(describeOpenAPI(one, "/thing").can.delete, true)

  delete rails.paths["/"].delete
  assert.equal(describeOpenAPI(rails, "/things").deleteManyMethod, null)
})

test("names the fields that each write takes", () => {
  const properties = (...names) => ({
    type: "object",
    properties: Object.fromEntries(names.map((name) => [name, { type: "string" }])),
  })
  const doc = document(
    {
      "/users": { get: ok("User"), post: { ...ok("User"), requestBody: body("NewUser") } },
      "/users/{id}": { get: ok("User"), put: { ...ok("User"), requestBody: body("Rename") } },
    },
    {
      User: properties("id", "name", "invite"),
      NewUser: properties("name", "invite"),
      Rename: properties("name"),
    },
  )
  const schema = describeOpenAPI(doc, "/users")

  assert.deepEqual(schema.writable, { POST: ["name", "invite"], PATCH: null, PUT: ["name"] })
  assert.equal(schema.fields.invite.readonly, undefined, "one of the writes takes it")
})

test("reads the declared query parameters, and a list of options", () => {
  const parameters = [
    { name: "ordering", in: "query" },
    { name: "search", in: "query" },
    { name: "status", in: "query" },
    { name: "X-Trace", in: "header" },
  ]
  const doc = document(
    { "/shifts": { get: { ...ok("Shift"), parameters } } },
    {
      Shift: {
        type: "object",
        properties: {
          id: { type: "integer" },
          days: { type: "array", items: { enum: ["mon", "tue"] } },
        },
      },
    },
  )
  const schema = describeOpenAPI(doc, "/shifts")

  assert.deepEqual(schema.queryParams, ["ordering", "search", "status"])
  assert.equal(schema.anyQuery, false)
  assert.equal(schema.fields.days.multiple, true)
  assert.deepEqual(schema.fields.days.options, [
    { value: "mon", label: "mon" },
    { value: "tue", label: "tue" },
  ])
})

test("reads the choices that drf-spectacular describes", () => {
  const description = "* `online` - Online\n* `offline` - Off line"
  const doc = document(
    {
      "/api/users/": { get: ok("User") },
      "/api/users/{id}/": { get: ok("User") },
      "/api/users/{id}/set_password/": { post: ok("User") },
      "/api/teams/": { get: ok("User") },
    },
    {
      User: {
        type: "object",
        properties: {
          id: { type: "integer", readOnly: true },
          status: {
            oneOf: [
              { $ref: "#/components/schemas/StatusEnum" },
              { $ref: "#/components/schemas/BlankEnum" },
              { $ref: "#/components/schemas/NullEnum" },
            ],
          },
          role: { allOf: [{ $ref: "#/components/schemas/RoleEnum" }], default: "staff" },
          note: { oneOf: [{ type: "string" }, { type: "integer" }] },
        },
      },
      StatusEnum: { enum: ["online", "offline"], type: "string", description },
      RoleEnum: { enum: ["staff", "admin"], type: "string" },
      BlankEnum: { enum: [""] },
      NullEnum: { enum: [null] },
    },
  )
  doc.info = { title: "The whole API" }
  const schema = describeOpenAPI(doc, "/api/users/")

  assert.deepEqual(schema.fields.status.options, [
    { value: "online", label: "Online" },
    { value: "offline", label: "Off line" },
    { value: "", label: "" },
  ])
  assert.deepEqual(schema.fields.role.options, [
    { value: "staff", label: "staff" },
    { value: "admin", label: "admin" },
  ])
  assert.equal(schema.fields.note.options, undefined, "not every alternative is a choice")
  assert.equal(schema.title, "Users", "the title of the document names the API")
  assert.deepEqual(
    schema.extraActions.map((action) => action.label),
    ["Set Password"],
  )
})

test("takes what the document says of the resource", () => {
  const paths = { "/users": { get: { tags: ["people"], responses: {} } }, "/users/{id}": {} }
  const own = { openapi: "3.1.0", info: { title: "Users", description: " The people. \n" }, paths }
  assert.equal(describeOpenAPI(own, "/users").description, "The people.")

  // The document of a whole API describes the API. The tag of the list describes the resource.
  const whole = {
    ...own,
    info: { title: "Shop", description: "Everything of the shop." },
    tags: [{ name: "people", description: "Who buys." }],
    paths: { ...paths, "/orders": { get: { description: "The orders.", responses: {} } } },
  }
  assert.equal(describeOpenAPI(whole, "/users").description, "Who buys.")
  assert.equal(describeOpenAPI(whole, "/orders").description, "The orders.")
  assert.equal(describeOpenAPI({ ...whole, tags: [] }, "/users").description, null)
})

test("finds the resource of a field that holds keys, by the name of the field", () => {
  const record = (properties) => ({
    get: {
      responses: {
        200: { content: { "application/json": { schema: { type: "object", properties } } } },
      },
    },
  })
  const key = { type: "integer" }
  const keys = { type: "array", items: key }
  const uuid = { type: "string", format: "uuid" }
  const list = { get: { responses: {} } }
  const paths = {
    "/api/users/": list,
    "/api/users/{id}/": record({
      id: key,
      age: key,
      team: { ...key, nullable: true },
      teams: keys,
      category_id: uuid,
      userGroupIds: keys,
      emails: key,
      status: key,
      role: { type: "integer", enum: [1, 2] },
      tags: keys,
      labels: { type: "array", items: { type: "string" } },
      address: key,
      // The key of the other resource is of another kind.
      category: key,
      place: key,
      // A number with a limit is no key.
      order: { ...key, minimum: 0 },
      // The API does not give this list.
      upload_id: key,
    }),
    "/api/teams/": list,
    "/api/teams/{id}/": record({ id: key, name: { type: "string" } }),
    "/api/categories/": list,
    "/api/categories/{pk}/": record({ id: uuid }),
    "/api/user-groups/": list,
    "/api/user-groups/{id}/": record({ id: key }),
    "/api/emails/": list,
    "/api/emails/{id}/": record({ id: key, user: key }),
    "/api/places/": list,
    "/api/places/{slug}/": record({ slug: { type: "string" } }),
    "/api/orders/": list,
    "/api/orders/{id}/": record({ id: key }),
    "/api/labels/": list,
    "/api/labels/{id}/": record({ id: key }),
    "/api/uploads/": { post: {} },
    "/api/uploads/{id}/": record({ id: key }),
    // A list with no path for one record is no resource.
    "/api/statuses/": list,
    // Two lists have this name.
    "/api/addresses/": list,
    "/api/addresses/{id}/": record({ id: key }),
    "/api/old/addresses/": list,
    "/api/old/addresses/{id}/": record({ id: key }),
    // A list inside a record.
    "/api/users/{id}/tags/": list,
    "/api/users/{id}/tags/{tag}/": record({ id: key }),
  }
  const doc = { openapi: "3.0.3", info: { title: "Shop" }, paths }
  const associations = (src) =>
    Object.entries(describeOpenAPI(doc, src).fields)
      .filter(([, field]) => field.association)
      .map(([name, { association }]) => [name, association.src, association.many, association.pk])

  const { fields } = describeOpenAPI(doc, "https://shop.test/v2/api/users/?age=3")
  assert.deepEqual(associations("https://shop.test/v2/api/users/?age=3"), [
    ["team", "https://shop.test/v2/api/teams/", false, "id"],
    ["teams", "https://shop.test/v2/api/teams/", true, "id"],
    ["category_id", "https://shop.test/v2/api/categories/", false, "id"],
    ["userGroupIds", "https://shop.test/v2/api/user-groups/", true, "id"],
  ])
  assert.deepEqual(fields.teams.association, {
    many: true,
    param: "teams",
    pk: "id",
    nested: null,
    fields: null,
    src: "https://shop.test/v2/api/teams/",
  })

  // A relative URL keeps its form.
  assert.deepEqual(
    associations("api/users/").map(([, src]) => src),
    ["api/teams/", "api/teams/", "api/categories/", "api/user-groups/"],
  )
  assert.deepEqual(
    associations("../api/users").map(([, src]) => src),
    ["../api/teams/", "../api/teams/", "../api/categories/", "../api/user-groups/"],
  )

  const emails = describeOpenAPI(doc, "/api/emails")
  assert.equal(emails.fields.user.association.src, "/api/users/")
  assert.equal(emails.fields.id.association, undefined, "the key of the record itself")
})

test("gives a record that the API only returns the key that the API only takes", () => {
  const json = (schema) => ({ content: { "application/json": { schema } } })
  const key = { type: "integer" }
  const keys = { type: "array", items: key }
  const ref = (name) => ({ $ref: `#/components/schemas/${name}` })
  const resource = (name, request = name) => ({
    [`/api/${name.toLowerCase()}s/`]: {
      get: { responses: { 200: json({ type: "array", items: ref(name) }) } },
      post: { requestBody: json(ref(request)), responses: {} },
    },
    [`/api/${name.toLowerCase()}s/{id}/`]: {
      get: { responses: { 200: json(ref(name)) } },
      patch: { requestBody: json(ref(request)), responses: {} },
    },
  })
  const named = { type: "object", properties: { id: { ...key, readOnly: true }, name: {} } }
  // One schema for the read and the write, as drf-spectacular makes by default.
  const User = {
    type: "object",
    required: ["login", "team_id"],
    properties: {
      id: { ...key, readOnly: true },
      login: { type: "string" },
      team: { allOf: [ref("Team")], readOnly: true },
      team_id: { ...key, writeOnly: true },
      tags: { type: "array", items: ref("Tag"), readOnly: true },
      tag_ids: { ...keys, writeOnly: true },
      // The name of the record, not the record: the form could not show the choice.
      city: { type: "string", readOnly: true },
      city_id: { ...key, writeOnly: true },
      // The API gives no list of these.
      boss: { allOf: [ref("Team")], readOnly: true },
      boss_id: { ...key, writeOnly: true },
      // The API gives this key, so the key is a field of its own.
      group: { allOf: [ref("Team")], readOnly: true },
      group_id: key,
      // A write takes this record as it is.
      plan: ref("Team"),
      plan_id: { ...key, writeOnly: true },
      // The names of the records, and a part of a record with no key: neither has the key that
      // the write takes, so an unchanged value could not go back.
      labels: { type: "array", items: { type: "string" }, readOnly: true },
      label_ids: { ...keys, writeOnly: true },
      owner: { type: "object", properties: { name: {} }, readOnly: true },
      owner_id: { ...key, writeOnly: true },
      // A list that does not say what it has can have the records.
      notes: { type: "array", readOnly: true },
      note_ids: { ...keys, writeOnly: true },
    },
  }
  const doc = {
    openapi: "3.0.3",
    info: { title: "Shop" },
    components: {
      schemas: {
        User,
        Team: named,
        Tag: named,
        City: named,
        Group: named,
        Plan: named,
        Label: named,
        Owner: named,
        Note: named,
      },
    },
    paths: {
      ...resource("User"),
      ...resource("Team"),
      ...resource("Tag"),
      ...resource("City"),
      ...resource("Group"),
      ...resource("Plan"),
      ...resource("Label"),
      ...resource("Owner"),
      ...resource("Note"),
    },
  }

  const described = describeOpenAPI(doc, "/api/users/")
  const { fields } = described
  assert.deepEqual(fields.team.association, {
    many: false,
    param: "team_id",
    pk: "id",
    nested: null,
    fields: null,
    src: "/api/teams/",
  })
  assert.equal(fields.team.readonly, undefined, "the form changes the record through its key")
  assert.equal(fields.team.required, true, "the API asks for the key")
  assert.equal(fields.team_id.writeOnly, true)
  assert.deepEqual(
    [fields.tags.association.param, fields.tags.association.many, fields.tags.association.src],
    ["tag_ids", true, "/api/tags/"],
  )
  assert.equal(fields.tags.required, undefined)

  assert.equal(fields.city.association, undefined)
  assert.equal(fields.city.readonly, true)
  assert.equal(fields.boss.association, undefined)
  assert.equal(fields.group.association, undefined)
  assert.equal(fields.group_id.association.src, "/api/groups/")
  assert.equal(fields.plan.association, undefined)
  assert.equal(fields.labels.association, undefined)
  assert.equal(fields.labels.readonly, true)
  assert.equal(fields.label_ids.association.src, "/api/labels/")
  assert.equal(fields.owner.association, undefined)
  assert.equal(fields.notes.association.param, "note_ids")

  // A resource with the two fields: the form has the record, and not the key.
  const built = buildResource(mergeConfig({ src: "/api/users/" }), described)
  assert.deepEqual(
    built.updateFields.filter((name) => !built.fields[name].readonly),
    [
      "login",
      "team",
      "tags",
      "city_id",
      "boss_id",
      "group_id",
      "plan_id",
      "label_ids",
      "owner_id",
      "notes",
    ],
  )
  assert.equal(built.fields.team.readonly, false)
  assert.equal(built.fields.team.association.param, "team_id")
  assert.ok(!built.listFields.includes("team_id"))

  // A document with one schema for what the API takes, as drf-spectacular makes with
  // `COMPONENT_SPLIT_REQUEST`.
  const { team_id, tag_ids, label_ids, owner_id, note_ids, ...given } = User.properties
  const split = {
    ...doc,
    components: {
      schemas: {
        ...doc.components.schemas,
        User: { type: "object", properties: given },
        UserRequest: {
          type: "object",
          properties: { login: { type: "string" }, team_id, tag_ids },
        },
      },
    },
    paths: { ...doc.paths, ...resource("User", "UserRequest") },
  }
  const other = describeOpenAPI(split, "/api/users/")
  assert.equal(other.fields.team.association.param, "team_id")
  assert.equal(other.fields.tags.association.param, "tag_ids")
  assert.deepEqual(buildResource(mergeConfig({ src: "/api/users/" }), other).updateFields, [
    "login",
    "team",
    "tags",
  ])
})

// A document of users and teams, with a schema of the user for the read and for each write.
function pairDoc({ User, Create = User, Update = User }) {
  const json = (schema) => ({ content: { "application/json": { schema } } })
  const ref = (name) => ({ $ref: `#/components/schemas/${name}` })
  const id = { type: "integer", readOnly: true }
  const Team = { type: "object", properties: { id, name: { type: "string" } } }
  const resource = (name, create = name, update = name) => ({
    [`/api/${name.toLowerCase()}s/`]: {
      get: { responses: { 200: json({ type: "array", items: ref(name) }) } },
      post: { requestBody: json(ref(create)), responses: {} },
    },
    [`/api/${name.toLowerCase()}s/{id}/`]: {
      get: { responses: { 200: json(ref(name)) } },
      patch: { requestBody: json(ref(update)), responses: {} },
    },
  })

  return {
    openapi: "3.0.3",
    info: { title: "Shop" },
    components: { schemas: { User, UserCreate: Create, UserUpdate: Update, Team } },
    paths: { ...resource("User", "UserCreate", "UserUpdate"), ...resource("Team") },
  }
}

test("gives the record of a pair what the API says of its key", () => {
  const team = { allOf: [{ $ref: "#/components/schemas/Team" }], readOnly: true }
  const key = { type: "integer", writeOnly: true }
  const user = (required, team_id) => ({
    type: "object",
    required,
    properties: { login: { type: "string" }, team, team_id },
  })

  // The API always returns the record, and a write can leave the key out.
  const optional = describeOpenAPI(
    pairDoc({ User: user(["team"], { ...key, default: 2 }) }),
    "/api/users/",
  )
  assert.equal(optional.fields.team.association.param, "team_id")
  assert.equal(optional.fields.team.required, undefined)
  assert.equal(optional.fields.team.default, 2)
  const built = buildResource(mergeConfig({ src: "/api/users/" }), optional)
  assert.equal(built.fields.team.required, false)
  assert.equal(built.fields.team.default, 2)

  // A write must have the key, and a new record starts with no choice.
  const asked = describeOpenAPI(pairDoc({ User: user(["team", "team_id"], key) }), "/api/users/")
  assert.equal(asked.fields.team.required, true)
  assert.equal("default" in asked.fields.team, false)
})

test("takes no path of another origin for the resource of a key", () => {
  const team = { allOf: [{ $ref: "#/components/schemas/Team" }], readOnly: true }
  const User = {
    type: "object",
    properties: { login: { type: "string" }, team, team_id: { type: "integer", writeOnly: true } },
  }
  const doc = pairDoc({ User })
  // The teams are under a key that a browser reads as an address of another host.
  // A browser takes a tab, and the end of a line, out of an address before it reads it.
  const hosts = ["//other.example", "/\\other.example", "https://other.example"]
  for (const prefix of [...hosts, "/\t/other.example", "/\n\\other.example", "/\r/other.example"]) {
    const paths = Object.fromEntries(
      Object.entries(doc.paths).map(([key, value]) => [
        key.startsWith("/api/teams") ? prefix + key.slice(4) : key,
        value,
      ]),
    )
    const { fields } = describeOpenAPI({ ...doc, paths }, "/api/users/")
    assert.equal(fields.team.association, undefined, prefix)
    assert.equal(fields.team_id.association, undefined, prefix)
  }
  assert.equal(describeOpenAPI(doc, "/api/users/").fields.team.association.src, "/api/teams/")
  assert.equal(new URL("/\t/other.example/teams/", "https://api.example").host, "other.example")
})

test("keeps the key of a pair when no form has its record", () => {
  const team = { allOf: [{ $ref: "#/components/schemas/Team" }], readOnly: true }
  const User = {
    type: "object",
    required: ["team_id"],
    properties: { login: { type: "string" }, team, team_id: { type: "integer", writeOnly: true } },
  }
  const described = describeOpenAPI(pairDoc({ User }), "/api/users/")
  const build = (config) => buildResource(mergeConfig({ src: "/api/users/", ...config }), described)

  // The page names the fields of the forms, and shows the record only in the detail view.
  const shown = build({ fields: ["login", "team_id"], showFields: ["login", "team"] })
  assert.deepEqual(shown.createFields, ["login", "team_id"])
  assert.deepEqual(shown.updateFields, ["login", "team_id"])

  // The page names the record and not its key: the record is still the input of the key.
  const named = build({ fields: ["login", "team"] })
  assert.deepEqual(named.createFields, ["login", "team"])
  assert.deepEqual(named.updateFields, ["login", "team"])

  // The records of a subform go under a name of their own, so the key is still an input.
  const emails = { type: "array", association: { param: "email_ids", input: "form" } }
  const sub = buildResource(
    mergeConfig({
      src: "/api/users/",
      fields: ["login", "emails", "email_ids"],
      fieldConfig: { emails },
    }),
  )
  assert.deepEqual(sub.updateFields, ["login", "emails", "email_ids"])
})

test("leaves the record of a pair out of a write that does not take its key", () => {
  const team = { allOf: [{ $ref: "#/components/schemas/Team" }], readOnly: true }
  const login = { type: "string" }
  const User = { type: "object", properties: { login, team } }
  // Only a new record takes the key. Each write names the record that the API returns.
  const Create = {
    type: "object",
    properties: { login, team, team_id: { type: "integer", writeOnly: true } },
  }
  const described = describeOpenAPI(pairDoc({ User, Create }), "/api/users/")
  assert.equal(described.fields.team.association.param, "team_id")

  const built = buildResource(mergeConfig({ src: "/api/users/" }), described)
  assert.deepEqual(built.createFields, ["login", "team"])
  assert.deepEqual(built.updateFields, ["login"])
})

test("reads a type that is one level down in the schema", () => {
  const json = (schema) => ({ content: { "application/json": { schema } } })
  const record = (properties) => ({
    get: { responses: { 200: json({ type: "object", properties }) } },
  })
  const list = { get: { responses: { 200: json({ type: "array", items: {} }) } } }
  const orNull = (schema) => ({ anyOf: [schema, { type: "null" }] })
  const doc = {
    openapi: "3.1.0",
    info: { title: "Shop" },
    components: { schemas: { Id: { type: "integer" }, Day: { type: "string", format: "date" } } },
    paths: {
      "/users": list,
      "/users/{id}": record({
        id: { type: "integer" },
        // Pydantic writes a value that can be null this way.
        age: { ...orNull({ type: "integer", minimum: 0 }), title: "Years" },
        born: orNull({ $ref: "#/components/schemas/Day" }),
        site: { oneOf: [{ type: "null" }, { type: "string", format: "uri" }] },
        tags: orNull({ type: "array", items: { type: "string", enum: ["a", "b"] } }),
        // OpenAPI 3.0 adds a word to a `$ref` this way.
        count: { allOf: [{ $ref: "#/components/schemas/Id" }], nullable: true },
        either: { anyOf: [{ type: "integer" }, { type: "string" }] },
        both: { allOf: [{ type: "integer" }, { minimum: 1 }] },
        team_id: orNull({ type: "integer" }),
        group_ids: orNull({ type: "array", items: orNull({ type: "integer" }) }),
        owner: { allOf: [{ $ref: "#/components/schemas/Id" }], nullable: true },
      }),
      "/teams": list,
      "/teams/{id}": record({ id: orNull({ type: "integer" }) }),
      "/groups": list,
      "/groups/{id}": record({ id: { $ref: "#/components/schemas/Id" } }),
      "/owners": list,
      "/owners/{id}": record({ id: { type: "integer" } }),
    },
  }

  const { fields } = describeOpenAPI(doc, "/users")
  const types = Object.fromEntries(Object.entries(fields).map(([name, { type }]) => [name, type]))
  assert.deepEqual(types, {
    id: "integer",
    age: "integer",
    born: "date",
    site: "string",
    tags: "array",
    count: "integer",
    either: "string",
    both: "string",
    team_id: "integer",
    group_ids: "array",
    owner: "integer",
  })
  assert.equal(fields.age.label, "Years")
  assert.equal(fields.site.inputOptions.inputmode, "url")
  assert.deepEqual(
    fields.tags.options.map((option) => option.value),
    ["a", "b"],
  )
  assert.equal(fields.tags.multiple, true)

  assert.equal(fields.team_id.association.src, "/teams")
  assert.deepEqual(
    [fields.group_ids.association.src, fields.group_ids.association.many],
    ["/groups", true],
  )
  assert.equal(fields.owner.association.src, "/owners")
  assert.equal(fields.age.association, undefined)
})

test("reads the other words of a type that is one level down", () => {
  const json = (schema) => ({ content: { "application/json": { schema } } })
  const record = (properties) => ({
    get: { responses: { 200: json({ type: "object", properties }) } },
  })
  const keyed = { type: "object", properties: { id: { type: "integer" } } }
  const list = (items = {}) => ({ get: { responses: { 200: json({ type: "array", items }) } } })
  const orNull = (schema) => ({ anyOf: [schema, { type: "null" }] })
  const id = { $ref: "#/components/schemas/Id" }
  const doc = {
    openapi: "3.1.0",
    info: { title: "Shop" },
    components: { schemas: { Id: { type: "integer" } } },
    paths: {
      "/orders": list(),
      "/orders/{id}": record({
        id: { type: "integer" },
        user: orNull({ type: "integer", oneOf: [{ const: 1, title: "One" }, { const: 2 }] }),
        paid: orNull({ type: "boolean", default: true }),
        code: orNull({ type: "string", readOnly: true }),
        secret: orNull({ type: "string", writeOnly: true }),
        // A limit beside a `$ref` counts as one in the schema itself.
        team: orNull({ ...id, minimum: 1 }),
        group: { type: ["string", "integer"] },
        owner: { ...id, title: "Owner", readOnly: true },
        item: { type: "integer" },
      }),
      "/users": list(),
      "/users/{id}": record(keyed.properties),
      "/teams": list(),
      "/teams/{id}": record(keyed.properties),
      "/groups": list(),
      "/groups/{id}": record(keyed.properties),
      "/owners": list(),
      "/owners/{id}": record(keyed.properties),
      // Only the list describes the key.
      "/items": list(keyed),
      "/items/{id}": record({ name: { type: "string" } }),
    },
  }

  const { fields } = describeOpenAPI(doc, "/orders")
  assert.deepEqual(fields.user.options, [
    { value: 1, label: "One" },
    { value: 2, label: "2" },
  ])
  assert.equal(fields.user.association, undefined, "the choices are all the values")
  assert.equal(fields.paid.default, true)
  assert.equal(fields.code.readonly, true)
  assert.equal(fields.secret.writeOnly, true)

  assert.equal(fields.team.association, undefined)
  assert.deepEqual([fields.group.type, fields.group.association], ["string", undefined])
  assert.deepEqual([fields.owner.label, fields.owner.readonly], ["Owner", true])
  assert.equal(fields.owner.association.src, "/owners")
  assert.equal(fields.item.association.src, "/items")
})

test("reads a field of Markdown or of HTML", () => {
  const json = (schema) => ({ content: { "application/json": { schema } } })
  const doc = {
    openapi: "3.1.0",
    info: { title: "Posts" },
    paths: {
      "/posts": { get: { responses: { 200: json({ type: "array", items: {} }) } } },
      "/posts/{id}": {
        get: {
          responses: {
            200: json({
              type: "object",
              properties: {
                id: { type: "integer" },
                body: { type: "string", format: "markdown" },
                page: { type: "string", format: "html" },
                text: { type: "string", contentMediaType: "text/markdown" },
                mail: { type: "string", contentMediaType: "text/html; charset=utf-8" },
                // Rails REST Framework says this of a text of Action Text.
                content: { type: "string", "x-rrf-rich_text": true },
                image: { type: "string", contentMediaType: "image/png" },
                count: { type: "integer", "x-rrf-rich_text": true },
                plain: { type: "string", format: "toString" },
              },
            }),
          },
        },
      },
    },
  }
  const { fields } = describeOpenAPI(doc, "/posts")
  const types = Object.fromEntries(
    Object.entries(fields).map(([name, field]) => [name, field.type]),
  )

  assert.deepEqual(types, {
    id: "integer",
    body: "markdown",
    page: "html",
    text: "markdown",
    mail: "html",
    content: "html",
    image: "string",
    count: "integer",
    plain: "string",
  })
})

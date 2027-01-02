import assert from "node:assert/strict"
import { test } from "node:test"

import {
  addFilter,
  button,
  cells,
  change,
  click,
  count,
  createMockApi,
  defaults,
  fetch,
  fill,
  header,
  hold,
  html,
  mock,
  mount,
  rows,
  sent,
  settle,
  submit,
  text,
  tick,
  wait,
} from "../support/panel.js"

const optionsOf = (select) => [...select.options].map((option) => text(option))
// The records that an input which searches shows as chosen.
const tags = (picker) => [...picker.querySelectorAll(".dp-tag > span")].map(text)
const results = (picker) => [...picker.querySelectorAll("[role=option]")]
const checked = (list) =>
  [...list.querySelectorAll("input[type=checkbox]")]
    .filter((box) => box.checked)
    .map((box) => text(box.closest("label")))

test("shows an association, but has no input for it without a source", async () => {
  const panel = await mount("/api/users")

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  assert.equal(form.querySelector("[name=manager]"), null)
  assert.equal(form.querySelector("[data-dp-set]"), null)
})

test("chooses the record of a belongs-to association from a list", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: { manager: { association: { src: "/api/users" } } },
  })

  await click(panel, rows(panel)[1], "Edit")
  let form = panel.querySelector(".dp-edit form")
  const select = form.querySelector("select[name=manager]")
  assert.deepEqual(optionsOf(select).slice(0, 3), ["", "alice1", "bob2"])
  assert.equal(select.value, "1", "the current record is chosen")
  assert.equal(sent(), "GET /api/users", "the list comes from the source")

  select.value = "5"
  await submit(panel, form)
  assert.equal(sent(-2), "PATCH /api/users/2")
  assert.deepEqual(mock.calls.at(-2).body, { manager_id: 5 })
  assert.equal(cells(rows(panel)[1])[9], "erin5")

  // No record at all.
  await click(panel, rows(panel)[1], "Edit")
  form = panel.querySelector(".dp-edit form")
  form.querySelector("select[name=manager]").value = ""
  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-2).body, { manager_id: null })
  assert.equal(cells(rows(panel)[1])[9], "")
})

test("searches a list of records that is too long to show whole", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: { manager: { association: { src: "/api/users" } } },
  })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const search = form.querySelector(".dp-picker-search")
  assert.ok(search, "the source has more pages")

  search.value = "heidi"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(350)
  await settle(panel)
  assert.equal(sent(), "GET /api/users?search=heidi")
  const select = form.querySelector("select[name=manager]")
  assert.ok(optionsOf(select).includes("heidi8"))
  assert.ok(optionsOf(select).includes("alice1"), "the current record stays in the list")

  // What the user chose stays in the list through the next search.
  await change(panel, select, "8")
  search.value = "ivan"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(350)
  await settle(panel)
  assert.ok(optionsOf(select).includes("heidi8"))
  assert.ok(optionsOf(select).includes("ivan9"))

  select.value = "8"
  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-2).body, { manager_id: 8 })
})

test("chooses the records of a many-to-many association from a checklist", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: { teams: { association: { src: "/api/teams", input: "list" } } },
  })
  assert.equal(cells(rows(panel)[1])[10], "Sales")

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const list = form.querySelector("[data-dp-set=teams]")
  assert.equal(list.getAttribute("role"), "group")
  assert.equal(list.getAttribute("aria-label"), "Teams")
  assert.deepEqual([...list.querySelectorAll("label")].map(text).sort(), [
    "Design",
    "Engineering",
    "Sales",
    "Support",
  ])
  assert.deepEqual(checked(list), ["Sales"])

  const engineering = [...list.querySelectorAll("input")].find((box) => box.value === "3")
  await change(panel, engineering, true)
  await submit(panel, form)
  assert.equal(sent(-2), "PATCH /api/users/2")
  assert.deepEqual(mock.calls.at(-2).body, { team_ids: [2, 3] })
  assert.equal(cells(rows(panel)[1])[10], "Sales, Engineering")
})

test("makes a new associated record from the form, and chooses it", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: {
      teams: { association: { src: "/api/teams", create: { recordTitle: "Team" } } },
    },
  })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  await click(panel, form, "New Team")

  const dialog = panel.querySelector(":scope > dialog.dp-dialog")
  assert.ok(dialog.open)
  const inner = dialog.querySelector("data-panel")
  assert.equal(text(inner.querySelector(".dp-title")), "New Team")
  assert.equal(inner.querySelector("table"), null, "only the form")
  assert.equal(
    mock.calls.some((call) => call.method === "GET" && call.path === "/api/teams?page=1"),
    false,
  )

  // The server's refusal shows in the dialog.
  await submit(panel, inner.querySelector("form"))
  assert.equal(text(inner.querySelector(".dp-invalid-text")), "can't be blank")

  fill(inner.querySelector("form"), "name", "Operations")
  await submit(panel, inner.querySelector("form"))
  assert.deepEqual(mock.calls.findLast((call) => call.method === "POST").body, {
    name: "Operations",
  })
  assert.equal(panel.querySelector("dialog.dp-dialog"), null, "the dialog closes")

  const list = panel.querySelector(".dp-edit form [data-dp-set=teams]")
  assert.deepEqual(tags(list), ["Sales", "Operations"])
  assert.equal(document.activeElement, list.querySelector(".dp-picker-search"))

  await submit(panel, panel.querySelector(".dp-edit form"))
  assert.equal(sent(-2), "PATCH /api/users/2")
  assert.deepEqual(mock.calls.at(-2).body, { team_ids: [2, 5] })
})

test("closes the dialog of a new associated record on Cancel", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: { manager: { association: { src: "/api/users", create: true } } },
  })

  await click(panel, header(panel), "New")
  await click(panel, panel.querySelector(".dp-new form"), "New Manager")
  const inner = panel.querySelector("dialog.dp-dialog data-panel")
  assert.ok(inner.querySelector("[name=login]"))

  await click(panel, inner, "Cancel")
  assert.equal(panel.querySelector("dialog.dp-dialog"), null)
  assert.ok(panel.querySelector(".dp-new form"), "the form under it stays")
})

test("works with an API that sends only the keys of the associated records", async () => {
  const panel = await mount("/api/drf/users/", {
    fieldConfig: {
      manager: {
        displayFields: ["login"],
        association: { kind: "belongsTo", src: "/api/drf/users/" },
      },
      teams: { association: { kind: "habtm", src: "/api/drf/teams/", input: "list" } },
    },
  })

  const second = cells(rows(panel)[1])
  assert.equal(second[9], "alice1", "the key shows as the record that it names")
  assert.equal(cells(rows(panel)[0])[10], "Support, Engineering")

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const select = form.querySelector("select[name=manager]")
  assert.equal(select.value, "1")
  const list = form.querySelector("[data-dp-set=teams]")
  assert.deepEqual(checked(list), ["Sales"])

  select.value = "3"
  await change(
    panel,
    [...list.querySelectorAll("input")].find((box) => box.value === "1"),
    true,
  )
  await submit(panel, form)
  assert.equal(sent(-2), "PATCH /api/drf/users/2/")
  // The write takes the keys under the field's own name.
  assert.deepEqual(mock.calls.at(-2).body, { manager: 3, teams: [1, 2] })
})

test("shows the records of a has-many association in a nested panel", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: {
      emails: { association: { kind: "hasMany", src: "/api/emails", foreignKey: "user_id" } },
    },
  })
  assert.equal(cells(rows(panel)[1])[11], "bob2@example.com, bob2@work.example")

  await click(panel, rows(panel)[1], "Show")
  const view = panel.querySelector(".dp-view-row .dp-show")
  assert.equal(
    [...view.querySelectorAll(":scope > dl > dt")].map(text).includes("Emails"),
    false,
    "the nested panel shows them, not the list of values",
  )

  const nested = view.querySelector(".dp-nested > data-panel")
  // The box of the panel has the title.
  assert.equal(text(nested.closest(".dp-section").querySelector(".dp-section-title")), "Emails")
  assert.equal(text(nested.querySelector(".dp-title")), "")
  assert.equal(sent(), "GET /api/emails?user_id=2")
  assert.equal(count(nested), "2 of 2 total")
  assert.equal(rows(panel).length, 10, "the rows of the nested panel are its own")

  // A new record points at its parent by itself.
  await click(nested, header(nested), "New")
  const form = nested.querySelector(".dp-new form")
  assert.equal(form.querySelector("[name=user_id]"), null)
  fill(form, "email", "bob@new.example")
  await submit(nested, form)
  await settle(panel)

  const post = mock.calls.findLast((call) => call.method === "POST")
  assert.equal(post.path, "/api/emails")
  assert.deepEqual(post.body, { email: "bob@new.example", is_primary: false, user_id: 2 })
  assert.equal(count(nested), "3 of 3 total")
  assert.match(cells(rows(panel)[1])[11], /bob@new\.example$/, "the parent loads again")
  assert.equal(
    panel.querySelector(".dp-nested > data-panel"),
    nested,
    "the nested panel does not start again",
  )
})

test("shows a nested resource in a nested panel", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: {
      emails: {
        association: {
          kind: "hasMany",
          nestedSrc: "/api/users/{id}/emails",
          panel: { title: "Addresses", listFields: ["email"] },
        },
      },
    },
  })

  await click(panel, rows(panel)[2], "Show")
  const nested = panel.querySelector(".dp-nested > data-panel")
  assert.equal(sent(-2), "OPTIONS /api/users/3/emails")
  assert.equal(sent(-1), "GET /api/users/3/emails")
  assert.equal(text(nested.closest(".dp-section").querySelector(".dp-section-title")), "Addresses")
  assert.deepEqual(
    rows(nested).map((row) => cells(row)[0]),
    ["carol3@example.com", "carol3@work.example"],
  )

  await click(nested, rows(nested)[1], "Delete")
  await settle(panel)
  assert.equal(
    mock.calls.findLast((call) => call.method === "DELETE").path,
    "/api/users/3/emails/6",
  )
  assert.equal(count(nested), "1 of 1 total")
})

test("opens a nested panel from a field that the records do not have", async () => {
  const panel = await mount("/api/users", {
    listFields: ["login"],
    showFields: ["login", "reports"],
    fieldConfig: {
      reports: {
        label: "Reports",
        type: "virtual",
        association: {
          kind: "hasMany",
          src: "/api/users",
          foreignKey: "manager_id",
          panel: { listFields: ["login"], canCreate: false },
        },
      },
    },
  })
  assert.deepEqual([...panel.querySelectorAll("th")].map(text), ["Login", "Actions Refresh"])

  await click(panel, rows(panel)[0], "Show")
  const nested = panel.querySelector(".dp-nested > data-panel")
  assert.equal(sent(), "GET /api/users?manager_id=1")
  assert.equal(count(nested), "10 of 56 total")
  assert.equal(button(header(nested), "New"), undefined)
})

test("starts a nested panel again when the values of its configuration change", async () => {
  const panel = await mount("/api/drf/users/", {
    fieldConfig: {
      // The emails of the manager of this user.
      inbox: {
        label: "Inbox",
        type: "virtual",
        association: {
          kind: "hasMany",
          src: "/api/emails",
          foreignKey: "user_id",
          panel: { query: { user_id: "{manager}" }, canCreate: false },
        },
      },
    },
  })

  await click(panel, rows(panel)[1], "Show")
  const nested = panel.querySelector(".dp-nested > data-panel")
  assert.equal(sent(), "GET /api/emails?user_id=1")
  assert.equal(cells(rows(nested)[0])[2], "alice1@example.com")

  // The same values: the nested panel stays as it is.
  const requests = mock.calls.length
  await panel.refresh()
  await settle(panel)
  assert.equal(mock.calls.length, requests + 1)

  mock.api.users[1].manager_id = 3
  await panel.refresh()
  await settle(panel)
  assert.equal(sent(), "GET /api/emails?user_id=3")
  assert.equal(cells(rows(nested)[0])[2], "carol3@example.com")
})

test("keeps the names in the table while an input searches the same source", async () => {
  const panel = await mount("/api/drf/users/", {
    fieldConfig: {
      manager: {
        displayFields: ["login"],
        association: { kind: "belongsTo", src: "/api/drf/users/" },
      },
    },
  })
  assert.equal(cells(rows(panel)[1])[9], "alice1")

  await click(panel, rows(panel)[1], "Edit")
  await click(panel, rows(panel)[2], "Edit")
  const [first, second] = panel.querySelectorAll(".dp-edit form .dp-picker-search")
  first.value = "carol12"
  first.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(350)
  await settle(panel)

  assert.equal(cells(rows(panel)[1])[9], "alice1", "the cell still knows the record")
  assert.equal(first.value, "carol12")
  assert.equal(second.value, "", "each input has a search of its own")
  const lists = [...panel.querySelectorAll(".dp-edit form select[name=manager]")].map(optionsOf)
  assert.ok(lists[0].includes("carol12"))
  assert.equal(lists[1].includes("carol12"), false)
  assert.ok(lists[1].includes("bob2"))
})

test("names the dialog of a new associated record, and keeps its events from the page", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: { manager: { association: { src: "/api/users", create: true } } },
  })
  const heard = []
  document.body.addEventListener("dp-cancel", () => heard.push("dp-cancel"))

  await click(panel, header(panel), "New")
  await click(panel, panel.querySelector(".dp-new form"), "New Manager")
  const dialog = panel.querySelector("dialog.dp-dialog")
  assert.equal(dialog.getAttribute("aria-label"), "New Manager")
  assert.equal(document.activeElement, dialog.querySelector("[name=login]"))

  await click(panel, dialog.querySelector("data-panel"), "Cancel")
  assert.deepEqual(heard, [])
})

test("keeps its headers from a nested panel at another origin", async () => {
  const panel = await mount("/api/users", {
    headers: { Authorization: "Bearer secret" },
    showFields: ["login", "emails", "elsewhere"],
    fieldConfig: {
      emails: { association: { kind: "hasMany", src: "/api/emails", foreignKey: "user_id" } },
      elsewhere: {
        association: { kind: "hasMany", src: "https://other.example/emails", foreignKey: "user" },
      },
    },
  })

  await click(panel, rows(panel)[1], "Show")
  const same = mock.calls.find((call) => call.path.startsWith("/api/emails"))
  const other = mock.calls.find((call) => call.origin === "https://other.example")
  assert.equal(same.headers.Authorization, "Bearer secret")
  assert.ok(other)
  assert.equal("Authorization" in other.headers, false)
})

test("keeps the headers of every panel from an API at another origin", async (t) => {
  defaults.headers = { Authorization: "Bearer secret" }
  t.after(() => delete defaults.headers)
  const panel = await mount("/api/users", {
    showFields: ["login", "emails", "elsewhere"],
    fieldConfig: {
      emails: { association: { kind: "hasMany", src: "/api/emails", foreignKey: "user_id" } },
      elsewhere: {
        association: { kind: "hasMany", src: "https://other.example/emails", foreignKey: "user" },
      },
      manager: { association: { src: "https://other.example/users", create: true } },
    },
  })
  const elsewhere = () => mock.calls.filter((call) => call.origin === "https://other.example")

  await click(panel, rows(panel)[1], "Show")
  const same = mock.calls.find((call) => call.path.startsWith("/api/emails"))
  assert.equal(same.headers.Authorization, "Bearer secret")
  assert.ok(elsewhere().length > 0)

  // The form of a new associated record is a panel too. The form around it asks the other
  // API first, for the records of its list.
  await click(panel, header(panel), "New")
  const before = elsewhere().length
  await click(panel, panel.querySelector(".dp-new form"), "New Manager")
  await settle(panel)
  assert.ok(elsewhere().length > before, "the new panel asks the API to describe itself")
  assert.deepEqual(
    elsewhere().filter((call) => "Authorization" in call.headers),
    [],
  )
})

const SUBFORM = {
  recordTitle: "User",
  updateFields: ["login", "emails"],
  createFields: ["login", "emails"],
  fieldConfig: {
    emails: {
      association: {
        input: "form",
        src: "/api/emails",
        foreignKey: "user_id",
        panel: false,
        form: { recordTitle: "Email" },
      },
    },
  },
}

const subItems = (form) => [...form.querySelectorAll("[data-dp-sub=emails] > [data-dp-item]")]

test("edits the records of an association in a subform, with one write", async () => {
  const panel = await mount("/api/users", SUBFORM)

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  assert.deepEqual(
    subItems(form).map((item) => item.querySelector("[name=email]").value),
    ["bob2@example.com", "bob2@work.example"],
  )
  assert.equal(form.querySelector("[data-dp-sub] [name=user_id]"), null, "the owner is known")

  // Change the first, remove the second, and add one.
  fill(subItems(form)[0], "email", "robert@example.com")
  await click(panel, subItems(form)[1], "Remove")
  assert.match(text(subItems(form)[1]), /removed when you save/)
  await click(panel, form, "Add Email")
  const added = subItems(form)[2]
  assert.equal(document.activeElement, added.querySelector("[name=email]"))
  fill(added, "email", "bob@new.example")

  await submit(panel, form)
  assert.equal(sent(-2), "PATCH /api/users/2")
  assert.deepEqual(mock.calls.at(-2).body, {
    emails_attributes: [
      { id: 3, email: "robert@example.com" },
      { id: 4, _destroy: true },
      { email: "bob@new.example", is_primary: false },
    ],
  })
  assert.equal(panel.querySelector(".dp-edit"), null)
  assert.deepEqual(
    mock.api.emails.filter((email) => email.user_id === 2).map((email) => email.email),
    ["robert@example.com", "bob@new.example"],
  )
})

test("sends nothing for a subform that the user left alone, and can undo a removal", async () => {
  const panel = await mount("/api/users", SUBFORM)

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  await click(panel, subItems(form)[0], "Remove")
  await click(panel, subItems(form)[0], "Undo")
  assert.equal(subItems(form)[0].querySelector("[name=email]").value, "bob2@example.com")

  // A record that the user added and then removed was never there.
  await click(panel, form, "Add Email")
  await click(panel, subItems(form)[2], "Remove")
  assert.equal(subItems(form).length, 2)

  fill(form, "login", "bobby")
  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-2).body, { login: "bobby" })
})

test("makes the records of a subform with a new record, and shows their errors", async () => {
  const panel = await mount("/api/users", SUBFORM)

  await click(panel, header(panel), "New")
  const form = panel.querySelector(".dp-new form")
  assert.equal(subItems(form).length, 0)
  fill(form, "login", "zoe")
  await click(panel, form, "Add Email")

  // The server refuses an email with no address. It names the field and not the record, as
  // Rails does. The user made one record, so the error is of that record.
  await submit(panel, form)
  assert.equal(sent(), "POST /api/users")
  const list = form.querySelector("[data-dp-sub]")
  assert.equal(text(subItems(form)[0].querySelector(".dp-invalid-text")), "can't be blank")
  assert.ok(!list.querySelector(":scope > .dp-invalid-text"))

  // With two new records, the panel cannot tell which one it is.
  await click(panel, form, "Add Email")
  fill(subItems(form)[1], "email", "zoe@example.com")
  await submit(panel, form)
  assert.equal(text(list.querySelector(":scope > .dp-invalid-text")), "Email: can't be blank")
  assert.ok(!subItems(form).some((item) => item.querySelector(".dp-invalid-text")))

  // The name of the field is the text of its label, also when the label is a template.
  const form2 = { ...SUBFORM.fieldConfig.emails.association.form }
  form2.fieldConfig = { email: { label: html`<i>Mail</i> address` } }
  const labelled = await mount("/api/users", {
    ...SUBFORM,
    fieldConfig: {
      emails: { association: { ...SUBFORM.fieldConfig.emails.association, form: form2 } },
    },
  })
  await click(labelled, header(labelled), "New")
  const other = labelled.querySelector(".dp-new form")
  fill(other, "login", "yan")
  await click(labelled, other, "Add Email")
  await click(labelled, other, "Add Email")
  fill(subItems(other)[1], "email", "yan@example.com")
  await submit(labelled, other)
  assert.equal(
    text(other.querySelector("[data-dp-sub] > .dp-invalid-text")),
    "Mail address: can't be blank",
  )

  await click(panel, subItems(form)[0], "Remove")
  await submit(panel, form)
  assert.deepEqual(mock.calls.findLast((call) => call.method === "POST").body, {
    login: "zoe",
    emails_attributes: [{ email: "zoe@example.com", is_primary: false }],
  })
  assert.ok(mock.api.emails.some((email) => email.email === "zoe@example.com"))
})

test("offers no new record in a subform that has no input for one", async () => {
  const config = structuredClone(SUBFORM)
  config.fieldConfig.emails.association.form.fields = ["id", "user_id"]
  const panel = await mount("/api/users", config)

  await click(panel, header(panel), "New")
  const form = panel.querySelector(".dp-new form")
  assert.ok(form.querySelector("[data-dp-sub=emails]"))
  assert.ok(!button(form, "Add Email"), "an empty record would go to the API")
})

test("sends every record of a subform to an API that replaces the list", async () => {
  const config = structuredClone(SUBFORM)
  config.fieldConfig.emails.association.nested = { param: "emails", replace: true }
  const panel = await mount("/api/users", config)

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  await click(panel, subItems(form)[1], "Remove")
  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-2).body, {
    emails: [{ id: 3, email: "bob2@example.com", is_primary: true }],
  })
})

test("searches the records of a many-to-many association, and shows the chosen ones as tags", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: { teams: { association: { src: "/api/teams" } } },
  })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const picker = form.querySelector("[data-dp-set=teams]")
  const search = picker.querySelector(".dp-picker-search")
  assert.deepEqual(tags(picker), ["Sales"])
  assert.equal(results(picker).length, 0, "the results show only on demand")

  search.click()
  await settle(panel)
  assert.equal(search.getAttribute("aria-expanded"), "true")
  assert.deepEqual(results(picker).map(text), ["Support", "Sales", "Engineering", "Design"])
  assert.equal(results(picker)[1].getAttribute("aria-selected"), "true")

  search.value = "eng"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(350)
  await settle(panel)
  assert.equal(sent(), "GET /api/teams?search=eng")
  assert.deepEqual(results(picker).map(text), ["Engineering"])

  results(picker)[0].click()
  await settle(panel)
  assert.deepEqual(tags(picker), ["Sales", "Engineering"])
  assert.equal(results(picker).length, 1, "the results stay open for the next choice")

  // A chosen record leaves with its button.
  picker.querySelector(".dp-tag button").click()
  await settle(panel)
  assert.deepEqual(tags(picker), ["Engineering"])

  await submit(panel, form)
  assert.equal(sent(-2), "PATCH /api/users/2")
  assert.deepEqual(mock.calls.at(-2).body, { team_ids: [3] })
  assert.equal(cells(rows(panel)[1])[10], "Engineering")
})

test("changes a record that the API only gives through the key that the API only takes", async () => {
  const json = (schema) => ({ content: { "application/json": { schema } } })
  const ref = (name) => ({ $ref: `#/components/schemas/${name}` })
  const resource = (name) => ({
    [`/api/${name.toLowerCase()}s`]: {
      get: { responses: { 200: json({ type: "array", items: ref(name) }) } },
      post: { requestBody: json(ref(name)), responses: {} },
    },
    [`/api/${name.toLowerCase()}s/{id}`]: {
      get: { responses: { 200: json(ref(name)) } },
      patch: { requestBody: json(ref(name)), responses: {} },
    },
  })
  const id = { type: "integer", readOnly: true }
  // The document of a serializer with a read-only `teams` and a write-only `team_ids`.
  const User = {
    type: "object",
    properties: {
      id,
      login: { type: "string" },
      teams: { type: "array", items: ref("Team"), readOnly: true },
      team_ids: { type: "array", items: { type: "integer" }, writeOnly: true },
    },
  }
  const Team = { type: "object", properties: { id, name: { type: "string" } } }
  const schema = {
    openapi: "3.0.3",
    info: { title: "Demo" },
    components: { schemas: { User, Team } },
    paths: { ...resource("User"), ...resource("Team") },
  }
  const panel = await mount("/api/users", { schema })
  assert.deepEqual(cells(rows(panel)[1]).slice(0, 3), ["2", "bob2", "Sales"])

  // The form has one input for the two fields: that of the records, with the choice of now.
  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  assert.ok(form.querySelector("[name=team_ids]") === null)
  const picker = form.querySelector("[data-dp-set=teams]")
  assert.deepEqual(tags(picker), ["Sales"])

  picker.querySelector(".dp-picker-search").click()
  await settle(panel)
  results(picker)
    .find((result) => text(result) === "Engineering")
    .click()
  await settle(panel)
  await submit(panel, form)
  assert.equal(sent(-2), "PATCH /api/users/2")
  assert.deepEqual(mock.calls.at(-2).body, { team_ids: [2, 3] })
  assert.equal(cells(rows(panel)[1])[2], "Sales, Engineering")

  // A new record takes the key too.
  await click(panel, header(panel), "New")
  const create = panel.querySelector(".dp-new form")
  assert.ok(create.querySelector("[name=team_ids]") === null)
  const chooser = create.querySelector("[data-dp-set=teams]")
  fill(create, "login", "zed")
  chooser.querySelector(".dp-picker-search").click()
  await settle(panel)
  results(chooser)
    .find((result) => text(result) === "Support")
    .click()
  await settle(panel)
  await submit(panel, create)
  assert.equal(sent(-2), "POST /api/users")
  assert.deepEqual(mock.calls.at(-2).body, { login: "zed", team_ids: [1] })
})

test("searches for the one record of a belongs-to association", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: { manager: { association: { src: "/api/users", input: "search" } } },
  })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const picker = form.querySelector(".dp-field-association .dp-record-select")
  const search = picker.querySelector(".dp-picker-search")
  assert.deepEqual(tags(picker), ["alice1"])
  assert.equal(form.querySelector("label[for]").htmlFor.length > 0, true)
  assert.equal(form.querySelector(`label[for="${search.id}"]`).textContent.trim(), "Manager")

  // The Enter key goes into the results. It does not send the form.
  search.value = "heidi"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(350)
  await settle(panel)
  const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
  search.dispatchEvent(enter)
  await settle(panel)
  assert.ok(enter.defaultPrevented)
  assert.equal(document.activeElement, results(picker)[0])

  results(picker)[0].click()
  await settle(panel)
  assert.deepEqual(tags(picker), ["heidi8"], "the choice takes the place of the record before")
  assert.equal(results(picker).length, 0, "one choice closes the results")
  assert.equal(document.activeElement, search)

  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-2).body, { manager_id: 8 })

  // No record at all.
  await click(panel, rows(panel)[1], "Edit")
  const again = panel.querySelector(".dp-edit form .dp-record-select")
  again.querySelector(".dp-tag button").click()
  await settle(panel)
  await submit(panel, panel.querySelector(".dp-edit form"))
  assert.deepEqual(mock.calls.at(-2).body, { manager_id: null })
})

test("forgets what the user did in a form when another view takes its place", async () => {
  const panel = await mount("/api/users", SUBFORM)

  await click(panel, rows(panel)[1], "Edit")
  await click(panel, subItems(panel.querySelector(".dp-edit form"))[0], "Remove")
  await click(panel, rows(panel)[1], "Show")
  await click(panel, rows(panel)[1], "Edit")

  const form = panel.querySelector(".dp-edit form")
  assert.doesNotMatch(text(subItems(form)[0]), /removed when you save/)
  fill(form, "login", "bobby")
  await submit(panel, form)
  assert.deepEqual(mock.calls.findLast((call) => call.method === "PATCH").body, { login: "bobby" })
  assert.equal(mock.api.emails.filter((email) => email.user_id === 2).length, 2)
})

test("takes the records of an open subform from a refresh", async () => {
  const config = structuredClone(SUBFORM)
  config.fieldConfig.emails.association.nested = { replace: true }
  mock.api = createMockApi()
  const panel = await mount("/api/users", config)

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  fill(subItems(form)[0], "email", "robert@example.com")

  // Another user adds an email, and the panel loads the records again.
  mock.api.emails.push({ id: 900, user_id: 2, email: "late@example.com", is_primary: false })
  await panel.refresh()
  await settle(panel)
  assert.equal(subItems(form).length, 3)
  assert.equal(subItems(form)[0].querySelector("[name=email]").value, "robert@example.com")

  await submit(panel, form)
  assert.deepEqual(
    mock.calls
      .findLast((call) => call.method === "PATCH")
      .body.emails_attributes.map((email) => email.id),
    [3, 4, 900],
    "a write that replaces the list has the new record too",
  )
})

test("keeps what the user typed in a record of a subform through Remove and Undo", async () => {
  const panel = await mount("/api/users", SUBFORM)

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  fill(subItems(form)[0], "email", "typed@example.com")
  await click(panel, subItems(form)[0], "Remove")
  assert.ok(subItems(form)[0].querySelector(".dp-subform-fields").hidden)
  await click(panel, subItems(form)[0], "Undo")
  assert.equal(subItems(form)[0].querySelector("[name=email]").value, "typed@example.com")

  // The Add button takes the focus when a new record goes.
  await click(panel, form, "Add Email")
  await click(panel, subItems(form)[2], "Remove")
  assert.ok(document.activeElement === button(form, "Add Email"))
})

test("has one active record at most in the subform of a single record", async () => {
  const panel = await mount("/api/users", {
    updateFields: ["login", "manager"],
    fieldConfig: {
      manager: { association: { input: "form", form: { recordTitle: "Manager" } } },
    },
  })
  const items = (form) => [...form.querySelectorAll("[data-dp-sub=manager] > [data-dp-item]")]

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  assert.equal(items(form).length, 1)
  assert.ok(!button(form, "Add Manager"))

  await click(panel, items(form)[0], "Remove")
  await click(panel, form, "Add Manager")
  assert.ok(!button(items(form)[0], "Undo"), "the new record is in the way")
  assert.ok(!button(form, "Add Manager"))

  await click(panel, items(form)[1], "Remove")
  await click(panel, items(form)[0], "Undo")
  assert.equal(items(form).length, 1)

  // Another user gives the record a new manager while this user writes a replacement.
  await click(panel, items(form)[0], "Remove")
  await click(panel, form, "Add Manager")
  mock.api.users[1].manager_id = 5
  await panel.refresh()
  await settle(panel)
  const active = items(form).filter((item) => !item.classList.contains("dp-removed"))
  assert.equal(active.length, 1, "the replacement of this user stands")
  assert.match(text(active[0]), /New Manager/)
})

test("shows the errors that the API gives for each record of a subform", async () => {
  // Django REST Framework answers with a list: one object of errors for each record.
  const refuse = (url, init) =>
    init.method === "PATCH"
      ? {
          ok: false,
          status: 400,
          statusText: "Bad Request",
          text: async () =>
            JSON.stringify({
              emails: [
                { non_field_errors: ["Duplicate address."] },
                { email: ["Enter a valid address."] },
              ],
              emails_attributes: ["Too many emails."],
            }),
        }
      : fetch(url, init)
  const panel = await mount("/api/users", { ...SUBFORM, fetch: refuse })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  fill(subItems(form)[0], "email", "a@example.com")
  await click(panel, form, "Add Email")
  fill(subItems(form)[2], "email", "bad")
  await submit(panel, form)

  // The second record of the write is the third form: the second form did not change.
  assert.equal(
    text(subItems(form)[0].querySelector(".dp-invalid-text")),
    "Duplicate address.",
    "an error of the record, not of one of its fields",
  )
  assert.ok(!subItems(form)[1].querySelector(".dp-invalid-text"))
  assert.equal(text(subItems(form)[2].querySelector(".dp-invalid-text")), "Enter a valid address.")
  const whole = form.querySelector("[data-dp-sub=emails]").parentElement
  assert.equal(text(whole.querySelector(":scope > .dp-invalid-text")), "Too many emails.")
})

test("puts an error that names no record at the one record that the user removed", async () => {
  // Rails names the field of the error, and not the record.
  const refuse = (url, init) =>
    init.method === "PATCH"
      ? {
          ok: false,
          status: 422,
          statusText: "Unprocessable Content",
          text: async () => JSON.stringify({ errors: { "emails.base": ["Cannot remove it."] } }),
        }
      : fetch(url, init)
  const panel = await mount("/api/users", { ...SUBFORM, fetch: refuse })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const list = form.querySelector("[data-dp-sub=emails]")
  await click(panel, subItems(form)[1], "Remove")
  await submit(panel, form)
  assert.match(text(subItems(form)[1].querySelector(".dp-invalid-text")), /Cannot remove it\./)
  assert.ok(!list.querySelector(":scope > .dp-invalid-text"))

  // The user also changed a record: the panel cannot tell which of the two the error is of.
  fill(subItems(form)[0], "email", "a@example.com")
  await submit(panel, form)
  assert.match(text(list.querySelector(":scope > .dp-invalid-text")), /Cannot remove it\./)
  assert.ok(!subItems(form).some((item) => item.querySelector(".dp-invalid-text")))
})

test("does not send again the choice of a record that a refresh changed", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/users", {
    fieldConfig: { teams: { association: { src: "/api/teams" } } },
  })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const picker = form.querySelector("[data-dp-set=teams]")
  assert.deepEqual(tags(picker), ["Sales"])

  // Another user changes the teams, and the panel loads the records again.
  mock.api.users[1].team_ids = [1, 3]
  await panel.refresh()
  await settle(panel)
  assert.deepEqual(tags(picker), ["Support", "Engineering"])

  // A choice that the user takes back is no choice: the input follows the record again.
  picker.querySelector(".dp-picker-search").click()
  await settle(panel)
  for (let i = 0; i < 2; i++) {
    button(picker, "Design").click()
    await settle(panel)
  }
  mock.api.users[1].team_ids = [4]
  await panel.refresh()
  await settle(panel)
  assert.deepEqual(tags(picker), ["Design"])

  fill(form, "login", "bobby")
  await submit(panel, form)
  assert.deepEqual(mock.calls.findLast((call) => call.method === "PATCH").body, { login: "bobby" })
})

test("starts an input that searches with the default of the field", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: { teams: { default: [1], association: { src: "/api/teams" } } },
  })

  await click(panel, header(panel), "New")
  const form = panel.querySelector(".dp-new form")
  const picker = form.querySelector("[data-dp-set=teams]")
  assert.deepEqual(tags(picker), ["Support"])

  // The search box takes the focus when a tag goes.
  picker.querySelector(".dp-tag button").focus()
  picker.querySelector(".dp-tag button").click()
  await settle(panel)
  assert.deepEqual(tags(picker), [])
  assert.ok(document.activeElement === picker.querySelector(".dp-picker-search"))
})

test("keeps the focus in an input when new results take away the result that had it", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: { manager: { association: { src: "/api/users", input: "search" } } },
  })

  await click(panel, rows(panel)[1], "Edit")
  const picker = panel.querySelector(".dp-edit .dp-record-select")
  const search = picker.querySelector(".dp-picker-search")
  search.click()
  await settle(panel)

  // The user types, and goes into the old results before the new ones come.
  search.value = "carol"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  results(picker)[0].focus()
  assert.equal(text(document.activeElement), "alice1")
  await wait(350)
  await settle(panel)

  assert.ok(results(picker).every((item) => text(item).startsWith("carol")))
  assert.ok(document.activeElement === search)
  assert.equal(search.getAttribute("aria-expanded"), "true")
})

test("searches in two inputs at the same time", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: {
      manager: { association: { src: "/api/users", input: "search" } },
      teams: { association: { src: "/api/teams" } },
    },
  })

  await click(panel, rows(panel)[1], "Edit")
  const [manager, teams] = panel.querySelectorAll(".dp-edit .dp-picker-search")
  for (const [input, value] of [
    [manager, "carol"],
    [teams, "des"],
  ]) {
    input.value = value
    input.dispatchEvent(new Event("input", { bubbles: true }))
  }
  await wait(350)
  await settle(panel)

  const paths = mock.calls.map((call) => call.path)
  assert.ok(paths.includes("/api/users?search=carol"))
  assert.ok(paths.includes("/api/teams?search=des"))
})

test("asks for an associated record that the first page of its source does not have", async () => {
  mock.api = createMockApi()
  mock.api.users[1].manager_id = 37
  const panel = await mount("/api/drf/users/", {
    schema: false,
    fields: ["id", "login", "manager"],
    fieldConfig: {
      manager: { displayFields: ["login"], association: { src: "/api/drf/users/" } },
    },
  })

  assert.equal(cells(rows(panel)[1])[2], "alice37")
  assert.equal(cells(rows(panel)[2])[2], "alice1", "from the list")
  assert.deepEqual(
    mock.calls.map((call) => call.path).filter((path) => /\/\d+\/$/.test(path)),
    ["/api/drf/users/37/"],
    "one request, for the one record that the list does not have",
  )
})

test("filters by an associated record that the user chooses from a list", async () => {
  const panel = await mount("/api/users", {
    filterFields: ["manager", "teams"],
    fieldConfig: {
      manager: { association: { src: "/api/users" } },
      teams: { association: { src: "/api/teams" } },
    },
  })

  await addFilter(panel, "Teams")
  const teams = panel.querySelector("[data-filter=teams] select")
  assert.deepEqual(optionsOf(teams), ["Any", "Support", "Sales", "Engineering", "Design"])
  // Rails REST Framework filters a list of records by a field of them.
  await change(panel, teams, "3")
  assert.equal(sent(), "GET /api/users?teams.id=3")
  const column = [...panel.querySelectorAll("thead th")].findIndex((th) => text(th) === "Teams")
  assert.ok(rows(panel).length > 0)
  assert.ok(rows(panel).every((row) => cells(row)[column].includes("Engineering")))

  // A list that is too long for a choice gets a box that searches its records.
  await addFilter(panel, "Manager")
  const manager = panel.querySelector("[data-filter=manager]")
  const search = manager.querySelector(".dp-picker-search")
  assert.equal(manager.querySelector("select"), null)
  assert.ok(document.activeElement === search, "the focus goes to the box")
  assert.equal(manager.querySelector("label").htmlFor, search.id)
  search.value = "alice"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(350)
  await settle(panel)
  assert.equal(sent(), "GET /api/users?search=alice")
  assert.equal(text(results(manager)[0]), "alice1")

  results(manager)[0].click()
  await settle(panel)
  assert.equal(sent(), "GET /api/users?manager=1&teams.id=3")
  assert.deepEqual(tags(manager), ["alice1"])
  assert.equal(results(manager).length, 0, "the results close after the choice")

  // The button of the tag takes the choice away.
  manager.querySelector(".dp-tag button").click()
  await settle(panel)
  assert.equal(sent(), "GET /api/users?teams.id=3")
  assert.deepEqual(tags(manager), [])
})

test("shows the record of a filter that the address gives, in the box that searches", async () => {
  history.replaceState(null, "", "/?p.filter.manager=37")
  const panel = await mount("/api/users", {
    urlState: "p",
    filterFields: ["manager"],
    fieldConfig: { manager: { association: { src: "/api/users" } } },
  })
  history.replaceState(null, "", "/")

  assert.ok(mock.calls.some((call) => call.path === "/api/users?manager=37"))
  // The record is not on the first page of the list, so the panel asks for it.
  assert.deepEqual(tags(panel.querySelector("[data-filter=manager]")), ["alice37"])

  await click(panel, panel.querySelector(".dp-filters"), "Clear")
  assert.equal(panel.querySelector("[data-filter=manager]"), null)
})

test("keeps the focus when the filter of an association becomes a box that searches", async () => {
  const panel = await mount("/api/users", {
    filterFields: ["manager"],
    fieldConfig: { manager: { association: { src: "/api/users" } } },
  })
  // The managers are the records of the panel, but the filter asks for them again.
  await click(panel, header(panel), "Filters")
  const release = hold((call) => call.path === "/api/users")
  button(panel.querySelector(".dp-filter-add"), "Manager").click()
  await tick(panel)
  const select = panel.querySelector("[data-filter=manager] select")
  assert.ok(document.activeElement === select, "a list, until the panel knows better")

  release()
  await settle(panel)
  assert.equal(select.isConnected, false)
  const box = panel.querySelector("[data-filter=manager] input.dp-picker-search")
  assert.ok(document.activeElement === box, document.activeElement?.tagName)
})

test("moves through the results of a filter with the keys, also in a shadow tree", async () => {
  const host = document.createElement("div")
  const root = host.attachShadow({ mode: "open" })
  document.body.append(host)
  const panel = await mount("/api/users", {
    filterFields: ["manager"],
    pinnedFilters: ["manager"],
    fieldConfig: { manager: { association: { src: "/api/users" } } },
  })
  root.append(panel)
  await settle(panel)

  const manager = panel.querySelector("[data-filter=manager]")
  const search = manager.querySelector(".dp-picker-search")
  const press = async (target, key) => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
    await settle(panel)
  }
  search.focus()
  await press(search, "ArrowDown")
  assert.ok(root.activeElement === results(manager)[0], "the first result")
  await press(root.activeElement, "ArrowDown")
  assert.ok(root.activeElement === results(manager)[1], "the second result")
  await press(root.activeElement, "ArrowUp")
  await press(root.activeElement, "ArrowUp")
  assert.ok(root.activeElement === search, "back in the box")
})

test("forgets the search of a filter when the user clears the filters", async () => {
  const panel = await mount("/api/users", {
    filterFields: ["manager"],
    pinnedFilters: ["manager"],
    fieldConfig: { manager: { association: { src: "/api/users" } } },
  })
  const manager = () => panel.querySelector("[data-filter=manager]")
  const search = manager().querySelector(".dp-picker-search")
  search.value = "alice"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  await wait(350)
  await settle(panel)
  results(manager())[0].click()
  await settle(panel)
  assert.deepEqual(tags(manager()), ["alice1"])

  await click(panel, panel.querySelector(".dp-filters"), "Clear")
  assert.deepEqual(tags(manager()), [])
  assert.equal(manager().querySelector(".dp-picker-search").value, "")
})

test("keeps a filter by key apart from a key that holds it, in the browser", async () => {
  const records = [
    { id: 1, teams: [3] },
    { id: 2, teams: [13] },
  ]
  const lists = { "/things": records, "/teams": [3, 13].map((id) => ({ id, name: `T${id}` })) }
  const api = async (url) => {
    const body = JSON.stringify(lists[new URL(url, location.href).pathname])
    return { ok: true, status: 200, statusText: "OK", text: async () => body }
  }
  const panel = await mount("/things", {
    schema: false,
    clientSide: true,
    fetch: api,
    filterFields: ["teams"],
    fieldConfig: { teams: { association: { src: "/teams", many: true } } },
  })

  await addFilter(panel, "Teams")
  await change(panel, panel.querySelector("[data-filter=teams] select"), "3")
  assert.equal(rows(panel).length, 1)
})

test("gives the key of one associated record a choice, not a range, in the browser", async () => {
  const lists = { "/things": [{ id: 1, team: 3 }], "/teams": [{ id: 3, name: "Three" }] }
  const api = async (url) => {
    const body = JSON.stringify(lists[new URL(url, location.href).pathname])
    return { ok: true, status: 200, statusText: "OK", text: async () => body }
  }
  const panel = await mount("/things", {
    schema: false,
    clientSide: true,
    fetch: api,
    filterFields: ["team"],
    fieldConfig: { team: { association: { src: "/teams" } } },
  })

  await addFilter(panel, "Team")
  const select = panel.querySelector("[data-filter=team] select")
  assert.deepEqual(optionsOf(select), ["Any", "Three"])
})

test("filters by an associated record in the browser, and with keys only", async () => {
  const panel = await mount("/api/plain/users", {
    schema: false,
    clientSide: true,
    filterFields: ["teams"],
    fieldConfig: { teams: { association: { kind: "habtm", src: "/api/drf/teams/" } } },
  })
  const requests = () => mock.calls.filter((call) => call.path.startsWith("/api/plain")).length
  const before = requests()

  await addFilter(panel, "Teams")
  await change(panel, panel.querySelector("[data-filter=teams] select"), "3")
  assert.equal(requests(), before, "no request for the list")
  assert.equal(count(panel), "28 total")

  // Django REST Framework takes the name of the field.
  panel.remove()
  const drf = await mount("/api/drf/users/", {
    filterFields: ["teams"],
    fieldConfig: { teams: { association: { kind: "habtm", src: "/api/drf/teams/" } } },
  })
  await addFilter(drf, "Teams")
  await change(drf, drf.querySelector("[data-filter=teams] select"), "3")
  assert.equal(sent(), "GET /api/drf/users/?teams=3")
  assert.equal(count(drf), "10 of 28 total")
})

test("gives a subform with no configuration when the API takes only nested records", async () => {
  const ok = {
    200: { content: { "application/json": { schema: { $ref: "#/components/schemas/Person" } } } },
  }
  const doc = {
    openapi: "3.1.0",
    info: { title: "People" },
    paths: {
      "/people": { get: { responses: ok }, post: { responses: ok } },
      "/people/{id}": { get: { responses: ok }, patch: { responses: ok } },
    },
    components: {
      schemas: {
        Person: {
          type: "object",
          properties: {
            id: { type: "integer", readOnly: true },
            name: { type: "string" },
            profile: {
              type: "object",
              title: "Profile",
              "x-rrf-kind": "association",
              "x-rrf-association_pk": "id",
              "x-rrf-association_fields": ["id", "bio"],
              "x-rrf-id_field": null,
              "x-rrf-nested_attributes_options": {
                field: "profile_attributes",
                allow_destroy: true,
              },
            },
          },
        },
      },
    },
  }
  const writes = []
  // An API with these people. The answer to a write is the first of them.
  const serve =
    (people) =>
    async (url, options = {}) => {
      if (options.method && options.method !== "GET") {
        writes.push([
          options.method,
          new URL(url, location.href).pathname,
          JSON.parse(options.body),
        ])
      }
      const body = options.method === "PATCH" ? people[0] : people
      return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
    }
  const items = (form) => [...form.querySelectorAll("[data-dp-sub=profile] > [data-dp-item]")]

  // No record of the list has a profile to look at: the API named the fields.
  const none = [
    { id: 1, name: "Ann", profile: null },
    { id: 2, name: "Bo", profile: null },
  ]
  const panel = await mount("/people", { schema: doc, fetch: serve(none) })
  await click(panel, rows(panel)[0], "Edit")
  let form = panel.querySelector(".dp-edit form")
  assert.equal(items(form).length, 0)
  await click(panel, form, "Add Profile")
  assert.equal(items(form)[0].querySelector("[name=id]"), null)
  fill(items(form)[0], "bio", "New here")
  await submit(panel, form)
  assert.deepEqual(writes, [["PATCH", "/people/1", { profile_attributes: { bio: "New here" } }]])

  // A profile that is there shows in the subform.
  panel.remove()
  const some = [{ id: 2, name: "Bo", profile: { id: 9, bio: "Hi" } }]
  const other = await mount("/people", { schema: doc, fetch: serve(some) })
  await click(other, rows(other)[0], "Edit")
  form = other.querySelector(".dp-edit form")
  assert.equal(items(form)[0].querySelector("[name=bio]").value, "Hi")

  // The key of a profile can have another name. The form does not ask for it, and a write
  // names the profile by it.
  other.remove()
  writes.length = 0
  const profile = doc.components.schemas.Person.properties.profile
  profile["x-rrf-association_pk"] = "code"
  profile["x-rrf-association_fields"] = ["code", "bio"]
  const coded = [{ id: 3, name: "Cy", profile: { code: "abc", bio: "Hi" } }]
  const third = await mount("/people", { schema: doc, fetch: serve(coded) })
  await click(third, rows(third)[0], "Edit")
  form = third.querySelector(".dp-edit form")
  assert.equal(items(form)[0].querySelector("[name=code]"), null)
  fill(items(form)[0], "bio", "Changed")
  await submit(third, form)
  assert.deepEqual(writes, [
    ["PATCH", "/people/3", { profile_attributes: { code: "abc", bio: "Changed" } }],
  ])

  // With no field to ask for, a subform would write an empty profile: the field is not in the form.
  third.remove()
  delete profile["x-rrf-association_fields"]
  const bare = await mount("/people", { schema: doc, fetch: serve(none) })
  await click(bare, rows(bare)[0], "Edit")
  assert.equal(bare.querySelector(".dp-edit [data-dp-sub=profile]"), null)
})

// A user whose emails have labels, whose labels have notes, whose notes have marks. No API of
// the mock has such records, so the list gives them to the second user.
const MARKS = { recordTitle: "Mark", fields: ["id", "sign"] }
const NOTES = {
  recordTitle: "Note",
  fields: ["id", "text", "marks"],
  fieldConfig: { marks: { association: { kind: "hasMany", input: "form", form: MARKS } } },
}
const LABELS = {
  recordTitle: "Label",
  fields: ["id", "name", "notes"],
  fieldConfig: { notes: { association: { kind: "hasMany", input: "form", form: NOTES } } },
}
const DEEP = {
  ...SUBFORM,
  fieldConfig: {
    emails: {
      association: {
        ...SUBFORM.fieldConfig.emails.association,
        form: {
          recordTitle: "Email",
          fields: ["id", "email", "labels"],
          fieldConfig: {
            labels: { association: { kind: "hasMany", input: "form", form: LABELS } },
          },
        },
      },
    },
  },
}
const deepItems = (root, name) => [
  ...root.querySelectorAll(`:scope [data-dp-sub=${name}] > [data-dp-item]`),
]
function deepFetch(answer = null) {
  return async (url, init) => {
    if (init.method !== "GET" && init.method !== "OPTIONS" && answer) {
      return answer(url, init)
    }

    const response = await fetch(url, init)
    if (init.method !== "GET" || !String(url).includes("/api/users")) {
      return response
    }
    const body = JSON.parse(await response.text())
    const [first, second] = body.results[1].emails
    first.labels = [
      { id: 7, name: "Home", notes: [{ id: 70, text: "Old", marks: [{ id: 700, sign: "x" }] }] },
      { id: 8, name: "Work", notes: [] },
    ]
    second.labels = []

    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
  }
}

test("edits the records of a subform in a record of a subform, with one write", async () => {
  const panel = await mount("/api/users", { ...DEEP, fetch: deepFetch() })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const emails = () => subItems(form)
  const labels = (email) => deepItems(email, "labels")
  assert.equal(emails().length, 2)
  assert.deepEqual(
    labels(emails()[0]).map((item) => item.querySelector("[name=name]").value),
    ["Home", "Work"],
  )
  assert.equal(labels(emails()[1]).length, 0)
  // A third level, and no more: a form stays readable.
  const notes = deepItems(labels(emails()[0])[0], "notes")
  assert.deepEqual(
    notes.map((item) => item.querySelector("[name=text]").value),
    ["Old"],
  )
  assert.equal(notes[0].querySelector("[data-dp-sub]"), null)
  assert.equal(notes[0].querySelector("[name=sign]"), null)
  // Each input has an id of its own, and the label of its own record.
  const ids = [...form.querySelectorAll("[id]")].map((element) => element.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(
    [...form.querySelectorAll("[data-dp-sub]")].map((group) => group.getAttribute("aria-label")),
    ["Emails", "Labels", "Notes", "Notes", "Labels"],
  )

  // Nothing changed: nothing goes.
  fill(form, "login", "bobby")
  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-2).body, { login: "bobby" })

  // A change two levels down is a change of each record above it, and of no other.
  await click(panel, rows(panel)[1], "Edit")
  const again = panel.querySelector(".dp-edit form")
  const first = () => subItems(again)[0]
  fill(deepItems(labels(first())[0], "notes")[0], "text", "New")
  await click(panel, labels(first())[1], "Remove")
  await click(panel, labels(first())[0], "Add Note")
  const added = deepItems(labels(first())[0], "notes")[1]
  assert.equal(document.activeElement, added.querySelector("[name=text]"))
  fill(added, "text", "More")
  await click(panel, subItems(again)[1], "Add Label")
  fill(labels(subItems(again)[1])[0], "name", "Spare")
  await submit(panel, again)

  assert.equal(sent(-2), "PATCH /api/users/2")
  assert.deepEqual(mock.calls.at(-2).body, {
    emails_attributes: [
      {
        id: 3,
        labels_attributes: [
          { id: 7, notes_attributes: [{ id: 70, text: "New" }, { text: "More" }] },
          { id: 8, _destroy: true },
        ],
      },
      { id: 4, labels_attributes: [{ name: "Spare" }] },
    ],
  })
})

test("sends the records of a record in full to an API that replaces the lists", async () => {
  const config = structuredClone(DEEP)
  const emails = config.fieldConfig.emails.association
  emails.nested = { param: "emails", replace: true }
  emails.form.fieldConfig.labels.association.nested = { param: "labels", replace: true }
  const panel = await mount("/api/users", { ...config, fetch: deepFetch() })

  // The user changes the second email only. The first goes as it is, with its labels: an
  // API that replaces the list would take the labels of an email that has none in the write.
  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  fill(subItems(form)[1], "email", "robert@work.example")
  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-2).body, {
    emails: [
      {
        id: 3,
        email: "bob2@example.com",
        // The notes of a label go as Rails takes them: only when they change.
        labels: [
          { id: 7, name: "Home" },
          { id: 8, name: "Work" },
        ],
      },
      { id: 4, email: "robert@work.example", labels: [] },
    ],
  })

  // A change of a note is a change of its label, of its email and of the list.
  await click(panel, rows(panel)[1], "Edit")
  const again = panel.querySelector(".dp-edit form")
  const home = deepItems(subItems(again)[0], "labels")[0]
  fill(deepItems(home, "notes")[0], "text", "New")
  await submit(panel, again)
  assert.deepEqual(mock.calls.at(-2).body.emails[0].labels, [
    { id: 7, name: "Home", notes_attributes: [{ id: 70, text: "New" }] },
    { id: 8, name: "Work" },
  ])

  // Nothing changed: a write of parts has no list.
  await click(panel, rows(panel)[1], "Edit")
  const third = panel.querySelector(".dp-edit form")
  fill(third, "login", "bobby")
  await submit(panel, third)
  assert.deepEqual(mock.calls.at(-2).body, { login: "bobby" })
})

test("sends a list that the API replaces in a write that replaces the record", async () => {
  const config = structuredClone(SUBFORM)
  config.fieldConfig.emails.association.nested = { param: "emails", replace: true }
  config.endpoints = { update: { method: "PUT" } }
  const panel = await mount("/api/users", config)

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  fill(form, "login", "bobby")
  await submit(panel, form)
  assert.equal(sent(-2), "PUT /api/users/2")
  assert.deepEqual(mock.calls.at(-2).body, {
    login: "bobby",
    emails: [
      { id: 3, email: "bob2@example.com", is_primary: true },
      { id: 4, email: "bob2@work.example", is_primary: false },
    ],
  })

  // The records of Rails go only when they change, also in such a write.
  const rails = await mount("/api/users", { ...SUBFORM, endpoints: config.endpoints })
  await click(rails, rows(rails)[1], "Edit")
  const other = rails.querySelector(".dp-edit form")
  fill(other, "login", "bob")
  await submit(rails, other)
  assert.deepEqual(mock.calls.at(-2).body, { login: "bob" })
})

test("shows the errors of a record of a subform in a record of a subform", async () => {
  // The API names each record by its place in the write.
  const refuse = () => ({
    ok: false,
    status: 422,
    statusText: "Unprocessable Content",
    text: async () =>
      JSON.stringify({
        errors: {
          "emails_attributes.0.labels_attributes.1.name": ["is too short"],
          "emails[0].labels[0].notes[0].text": ["can't be blank"],
          "emails.0.labels": ["has too many"],
          "emails.0.labels.1.color": ["is not a color"],
        },
      }),
  })
  const panel = await mount("/api/users", { ...DEEP, fetch: deepFetch(refuse) })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const labels = () => deepItems(subItems(form)[0], "labels")
  fill(labels()[0], "name", "House")
  await click(panel, labels()[0], "Add Note")
  await click(panel, subItems(form)[0], "Add Label")
  fill(labels()[2], "name", "X")
  await submit(panel, form)

  // The second label of the write is the third form: the second form did not change. The
  // first note of the write is the second form, for the same reason.
  // The errors of a record, without those of the records inside it.
  const problems = (item) =>
    [...item.querySelectorAll(".dp-invalid-text")]
      .filter((node) => node.closest("[data-dp-item]") === item)
      .map(text)
  assert.deepEqual(problems(labels()[2]), ["is not a color", "is too short"])
  assert.deepEqual(problems(labels()[1]), [])
  const notes = deepItems(labels()[0], "notes")
  assert.deepEqual(problems(notes[1]), ["can't be blank"])
  assert.deepEqual(problems(notes[0]), [])
  // An error of the list of the labels is below the list, in the record of the email.
  const list = subItems(form)[0].querySelector("[data-dp-sub=labels]").parentElement
  assert.equal(text(list.querySelector(":scope > .dp-invalid-text")), "has too many")
  // It marks no input: those of the list are of the fields of its records.
  const marked = (item, name) => item.querySelector(`[name=${name}]`).closest(".dp-invalid")
  assert.ok(marked(labels()[1], "name") === null)
  assert.ok(marked(labels()[2], "name") !== null)
  assert.ok(marked(notes[0], "text") === null)
  // No error shows twice, and none is left at the top of the form.
  assert.equal(form.querySelectorAll(".dp-invalid-text").length, 4)
})

test("names the fields on the way to an error that names no record", async () => {
  const refuse = () => ({
    ok: false,
    status: 422,
    statusText: "Unprocessable Content",
    text: async () =>
      JSON.stringify({
        errors: { "emails.labels.name": ["can't be blank"], "emails.labels.0.other": ["is odd"] },
      }),
  })
  const panel = await mount("/api/users", { ...DEEP, fetch: deepFetch(refuse) })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  fill(subItems(form)[0], "email", "one@example.com")
  fill(subItems(form)[1], "email", "two@example.com")
  await submit(panel, form)

  // The user changed two records, so the errors are above them.
  const above = form.querySelector("[data-dp-sub=emails] > .dp-invalid-text")
  assert.deepEqual([...above.children].map(text), [
    "Labels: Name: can't be blank",
    "Labels: other: is odd",
  ])
})

// The button of a record itself, not one of a record inside it.
const own = (item, label) =>
  [...item.querySelectorAll(":scope > button, :scope > .dp-subform-note > button")].find(
    (one) => text(one) === label,
  )

test("gives the focus to an input that the user can use after a record returns", async () => {
  const config = structuredClone(DEEP)
  config.fieldConfig.emails.association.form.fields = ["id", "labels", "email"]
  const panel = await mount("/api/users", { ...config, fetch: deepFetch() })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const email = () => subItems(form)[0]
  const labels = () => deepItems(email(), "labels")
  const press = async (button) => {
    button.click()
    await settle(panel)
  }

  // The first label is removed: its inputs stay, out of sight.
  await press(own(labels()[0], "Remove"))
  assert.ok(document.activeElement === own(labels()[0], "Undo"))
  assert.equal(own(labels()[0], "Undo").getAttribute("aria-label"), "Undo: Home")

  await press(own(email(), "Remove"))
  assert.ok(document.activeElement === own(email(), "Undo"))
  await press(own(email(), "Undo"))
  assert.ok(document.activeElement === labels()[1].querySelector("[name=name]"))
})

test("gives the focus to a button of a new record that has only a subform", async () => {
  const panel = await mount("/api/users", {
    updateFields: ["login", "manager"],
    fieldConfig: {
      manager: {
        association: {
          input: "form",
          form: {
            recordTitle: "Manager",
            fields: ["id", "emails"],
            fieldConfig: {
              emails: {
                association: {
                  kind: "hasMany",
                  input: "form",
                  form: { recordTitle: "Email", fields: ["id", "email"] },
                },
              },
            },
          },
        },
      },
    },
  })

  await click(panel, rows(panel)[0], "Edit")
  const form = panel.querySelector(".dp-edit form")
  await click(panel, form, "Add Manager")
  assert.equal(text(document.activeElement), "Add Email")
})

test("sends the file of a record two levels down in the form of its field", async () => {
  const seen = []
  const upload = async (chosen, { record }) => {
    seen.push([chosen.name, record?.text ?? null])
    return `stored-${chosen.name}`
  }
  const config = structuredClone(DEEP)
  const labels = config.fieldConfig.emails.association.form.fieldConfig.labels.association.form
  labels.fieldConfig.notes.association.form.fields = ["id", "text", "scan"]
  labels.fieldConfig.notes.association.form.fieldConfig = { scan: { type: "file", upload } }
  const panel = await mount("/api/users", { ...config, fetch: deepFetch() })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const home = () => deepItems(subItems(form)[0], "labels")[0]
  const [note] = deepItems(home(), "notes")
  note.querySelector("input[type=file]").files.push(new File(["A."], "a.txt"))
  await click(panel, home(), "Add Note")
  const added = deepItems(home(), "notes")[1]
  fill(added, "text", "More")
  added.querySelector("input[type=file]").files.push(new File(["B."], "b.txt"))
  await submit(panel, form)

  assert.deepEqual(mock.calls.at(-2).body, {
    emails_attributes: [
      {
        id: 3,
        labels_attributes: [
          {
            id: 7,
            notes_attributes: [
              { id: 70, scan: "stored-a.txt" },
              { text: "More", scan: "stored-b.txt" },
            ],
          },
        ],
      },
    ],
  })
  // The function of the page gets the record that has the file.
  assert.deepEqual(seen, [
    ["a.txt", "Old"],
    ["b.txt", null],
  ])
})

test("sends the file of a record two levels down as a part with brackets in its name", async () => {
  const config = structuredClone(DEEP)
  const labels = config.fieldConfig.emails.association.form.fieldConfig.labels.association.form
  labels.fieldConfig.notes.association.form.fields = ["id", "text", "scan"]
  labels.fieldConfig.notes.association.form.fieldConfig = { scan: { type: "file" } }
  const panel = await mount("/api/users", {
    ...config,
    partNames: "brackets",
    fetch: deepFetch(),
  })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const home = () => deepItems(subItems(form)[0], "labels")[0]
  await click(panel, home(), "Add Note")
  const added = deepItems(home(), "notes")[1]
  fill(added, "text", "More")
  added.querySelector("input[type=file]").files.push(new File(["B."], "b.txt"))
  await submit(panel, form)

  // The mock API reads no form for a user, so no list comes after the write.
  const write = mock.calls.findLast((call) => call.method === "PATCH")
  assert.equal(write.body, null, "no JSON")
  assert.deepEqual(write.form, [
    ["emails_attributes[0][id]", "3"],
    ["emails_attributes[0][labels_attributes][0][id]", "7"],
    ["emails_attributes[0][labels_attributes][0][notes_attributes][0][text]", "More"],
    [
      "emails_attributes[0][labels_attributes][0][notes_attributes][0][scan]",
      { name: "b.txt", type: "", text: "B." },
    ],
  ])
})

test("makes no record of a value of a subform that is none", async () => {
  // An API can give a key, a text or a list where the records of a record are.
  const odd = async (url, init) => {
    const response = await deepFetch()(url, init)
    if (init.method !== "GET" || !String(url).includes("/api/users")) {
      return response
    }
    const body = JSON.parse(await response.text())
    const [first, second] = body.results[1].emails
    first.labels = [7, "Home", null, ["x"], { id: 8, name: "Work", notes: "none" }]
    second.labels = "none"

    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
  }
  const panel = await mount("/api/users", { ...DEEP, fetch: odd })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const labels = deepItems(subItems(form)[0], "labels")
  assert.deepEqual(
    labels.map((item) => item.querySelector("[name=name]").value),
    ["Work"],
  )
  assert.equal(deepItems(labels[0], "notes").length, 0)
  assert.equal(deepItems(subItems(form)[1], "labels").length, 0)

  fill(labels[0], "name", "Job")
  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-2).body, {
    emails_attributes: [{ id: 3, labels_attributes: [{ id: 8, name: "Job" }] }],
  })
})

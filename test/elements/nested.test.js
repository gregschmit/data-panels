// The panel of the records of an association, below a row of the table, and the registry that
// gives a resource the same configuration in every panel.

import assert from "node:assert/strict"
import { test } from "node:test"

import {
  button,
  cells,
  click,
  count,
  defaults,
  header,
  mock,
  mount,
  rows,
  sent,
  settle,
  text,
} from "../support/panel.js"

const EMAILS = { association: { kind: "hasMany", src: "/api/emails", foreignKey: "user_id" } }
const USERS = { listFields: ["login", "emails"], fieldConfig: { emails: EMAILS } }

// The link of a cell, and the view that it opens below the row.
const link = (panel, row, name = "emails") =>
  rows(panel)[row].querySelector(`:scope > td > [data-action="nested-${name}"]`)
const viewOf = (panel, row) =>
  rows(panel)[row].nextElementSibling?.querySelector(":scope > td > .dp-view") ?? null
const nestedOf = (panel, row) =>
  viewOf(panel, row)?.querySelector(":scope > .dp-nested > data-panel") ?? null
// Press the element itself, as `click` presses a button that it finds by its name.
async function press(panel, element) {
  assert.ok(element, "nothing to press")
  element.click()
  await settle(panel)
}
// No DOM node goes to `assert.equal`: the report of a failure would take a minute.
const none = (node, message) => assert.ok(node === null || node === undefined, message)

test("opens a panel of the associated records below the row, from a link in the cell", async () => {
  const panel = await mount("/api/users", USERS)
  const opener = link(panel, 1)
  assert.equal(text(opener), "bob2@example.com, bob2@work.example")
  assert.equal(opener.getAttribute("aria-expanded"), "false")
  none(viewOf(panel, 1))

  await press(panel, opener)
  const view = viewOf(panel, 1)
  assert.ok(view.classList.contains("dp-nested"))
  assert.equal(text(view.querySelector(":scope > .dp-view-head > .dp-view-title")), "Emails")
  assert.equal(link(panel, 1).getAttribute("aria-expanded"), "true")

  // The nested panel asks the API of the association, for the records of this row.
  const nested = nestedOf(panel, 1)
  assert.equal(sent(), "GET /api/emails?user_id=2")
  assert.equal(count(nested), "2 of 2 total")
  none(
    nested.querySelector(".dp-heading .dp-title"),
    "the heading of the view is the heading of the panel",
  )
  assert.equal(rows(panel).length, 10, "the rows of the nested panel are its own")

  // A change in the nested panel shows in the cell, and the nested panel stays.
  await click(nested, rows(nested)[1], "Delete")
  await settle(panel)
  assert.equal(text(link(panel, 1)), "bob2@example.com")
  assert.ok(nestedOf(panel, 1) === nested)
  assert.equal(count(nested), "1 of 1 total")

  // The link closes the panel that it opened.
  await press(panel, link(panel, 1))
  none(viewOf(panel, 1))
  assert.equal(link(panel, 1).getAttribute("aria-expanded"), "false")
})

test("gives the focus back to the link when the nested panel closes", async () => {
  const panel = await mount("/api/users", USERS)
  await press(panel, link(panel, 2))
  const close = button(viewOf(panel, 2).querySelector(":scope > .dp-view-head"), "Close")
  // A click of a user gives the focus to the button first.
  close.focus()
  await press(panel, close)
  none(viewOf(panel, 2))
  assert.ok(document.activeElement === link(panel, 2))
})

test("has one view below a row: the nested panel, the record or the form", async () => {
  const teams = { association: { kind: "hasMany", src: "/api/emails", foreignKey: "user_id" } }
  const panel = await mount("/api/users", {
    listFields: ["login", "emails", "other"],
    fieldConfig: { emails: EMAILS, other: { label: "Other", ...teams } },
  })
  // The API does not give the records of this field: the link has the name of the field.
  assert.equal(text(link(panel, 0, "other")), "Other")

  await press(panel, link(panel, 0))
  assert.equal(text(viewOf(panel, 0).querySelector(".dp-view-title")), "Emails")
  await press(panel, link(panel, 0, "other"))
  assert.equal(text(viewOf(panel, 0).querySelector(".dp-view-title")), "Other")
  assert.equal(link(panel, 0).getAttribute("aria-expanded"), "false")
  assert.equal(link(panel, 0, "other").getAttribute("aria-expanded"), "true")

  await click(panel, rows(panel)[0], "Show")
  assert.ok(viewOf(panel, 0).classList.contains("dp-show"))
  assert.equal(link(panel, 0, "other").getAttribute("aria-expanded"), "false")
  // Another row keeps its own view.
  await press(panel, link(panel, 1))
  assert.ok(viewOf(panel, 0).classList.contains("dp-show"))
  assert.ok(viewOf(panel, 1).classList.contains("dp-nested"))
})

test("asks for the record again when a detail view opens after a nested panel", async () => {
  const panel = await mount("/api/users", { ...USERS, showFields: ["login"], fetchRecord: true })
  const gets = () => mock.calls.filter((call) => call.path === "/api/users/2").length
  const shown = () => text(viewOf(panel, 1).querySelector("dd"))

  await click(panel, rows(panel)[1], "Show")
  assert.equal(shown(), "bob2")
  await press(panel, link(panel, 1))
  mock.api.users[1].login = "robert"
  await click(panel, panel, "Refresh")
  assert.equal(text(rows(panel)[1].querySelector("td")), "robert")

  // The record that the first view loaded is old by now.
  const before = gets()
  await click(panel, rows(panel)[1], "Show")
  assert.equal(gets(), before + 1)
  assert.equal(shown(), "robert")
})

test("names the records of a cell up to the limit of the association, and counts the rest", async () => {
  const limited = (limit) => ({
    listFields: ["login", "emails"],
    fieldConfig: { emails: { association: { ...EMAILS.association, limit } } },
  })
  const one = await mount("/api/users", limited(1))
  assert.equal(text(link(one, 1)), "bob2@example.com +1 more")

  // With no name, the count alone. It is a link too, so a record with no emails can get one.
  const zero = await mount("/api/users", limited(0))
  assert.equal(text(link(zero, 1)), "2")
  mock.api.emails.splice(0, 2)
  await click(zero, zero, "Refresh")
  assert.equal(text(link(zero, 0)), "0")
  await press(zero, link(zero, 0))
  assert.equal(count(nestedOf(zero, 0)), "0 of 0 total")
})

test("leaves a value with no nested panel, and one with a renderer, as they are", async () => {
  const panel = await mount("/api/users", {
    listFields: ["login", "teams", "emails", "mails"],
    fieldConfig: {
      emails: { association: { ...EMAILS.association, panel: false } },
      mails: { ...EMAILS, type: "virtual", render: (record) => `${record.login} mail` },
    },
  })
  assert.equal(rows(panel)[1].querySelector("td .dp-link"), null)
  assert.deepEqual(cells(rows(panel)[1]).slice(0, 4), [
    "bob2",
    "Sales",
    "bob2@example.com, bob2@work.example",
    "bob2 mail",
  ])
})

test("does not open the input of a value for a click on its link", async () => {
  // The user can choose the records of this association in place, and it has a panel too.
  const config = {
    listFields: ["login", "teams"],
    fieldConfig: { teams: { association: { src: "/api/teams", panel: {} } } },
    inlineEdit: true,
  }
  const panel = await mount("/api/users", config)
  const cell = () => rows(panel)[1].querySelector(':scope > td[data-inline="teams"]')
  const form = () => panel.querySelector("form.dp-inline")
  assert.ok(cell().contains(link(panel, 1, "teams")))

  await press(panel, link(panel, 1, "teams"))
  assert.ok(viewOf(panel, 1).classList.contains("dp-nested"))
  none(form())

  // A click beside the link opens the input, and the focus comes back to the value.
  await press(panel, cell())
  assert.ok(form())
  button(form(), "Cancel").focus()
  await click(panel, form(), "Cancel")
  none(form())
  assert.ok(document.activeElement === cell())

  // With a pencil, the focus comes back to the pencil: the link is a button too.
  const pencil = await mount("/api/users", { ...config, inlinePencil: true })
  const edit = () => button(rows(pencil)[1], "Edit Teams")
  edit().focus()
  await click(pencil, rows(pencil)[1], "Edit Teams")
  const open = pencil.querySelector("form.dp-inline")
  button(open, "Cancel").focus()
  await click(pencil, open, "Cancel")
  assert.ok(document.activeElement === edit())
})

test("gives a resource what the page registered for it, in every panel", async (t) => {
  const registry = {
    "/api/emails": {
      title: "Mail addresses",
      recordTitle: "Mail",
      listFields: ["email"],
      canDelete: false,
    },
  }
  // The registry of the page: `defaults.resources`.
  defaults.resources = registry
  t.after(() => delete defaults.resources)

  // A panel of the resource itself.
  const emails = await mount("/api/emails")
  assert.equal(text(header(emails).querySelector(".dp-title")), "Mail addresses")
  assert.deepEqual(
    [...emails.querySelectorAll("thead th")].map(text),
    ["Email", "Actions Refresh"],
    "one column: no Columns button",
  )
  none(button(rows(emails)[0], "Delete"))

  // The panel's own configuration goes over it.
  const own = await mount("/api/emails", { title: "Mine", canDelete: true })
  assert.equal(text(header(own).querySelector(".dp-title")), "Mine")
  assert.ok(button(rows(own)[0], "Delete"))
  assert.deepEqual([...own.querySelectorAll("thead th")].map(text), ["Email", "Actions Refresh"])

  // The nested panel of another resource.
  const users = await mount("/api/users", USERS)
  await press(users, link(users, 1))
  const nested = nestedOf(users, 1)
  assert.equal(text(viewOf(users, 1).querySelector(".dp-view-title")), "Mail addresses")
  assert.deepEqual([...nested.querySelectorAll("thead th")].map(text), ["Email", "Actions Refresh"])
  none(button(rows(nested)[0], "Delete"))
  await click(nested, header(nested), "New")
  assert.equal(text(nested.querySelector(".dp-new .dp-view-title")), "New Mail")
})

test("takes the registry of a panel, and hands it down to the panels that it makes", async () => {
  const panel = await mount("/api/users", {
    listFields: ["login", "emails", "teams"],
    updateFields: ["login", "teams"],
    resources: {
      "/api/emails": { recordTitle: "Mail", listFields: ["email"] },
      "/api/teams": { recordTitle: "Squad" },
    },
    fieldConfig: {
      emails: { association: { ...EMAILS.association, panel: { listFields: ["id", "email"] } } },
      teams: { association: { src: "/api/teams", create: true } },
    },
  })

  // The panel of the association goes over the registry.
  await press(panel, link(panel, 1))
  const nested = nestedOf(panel, 1)
  assert.deepEqual([...nested.querySelectorAll("thead th")].map(text), [
    "ID",
    "Email",
    "Actions Columns Refresh",
  ])
  await click(nested, header(nested), "New")
  assert.equal(text(nested.querySelector(".dp-new .dp-view-title")), "New Mail")

  // The form that makes an associated record reads the registry too.
  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  await click(panel, form, "New Squad")
  const dialog = panel.querySelector("dialog.dp-dialog data-panel")
  assert.equal(text(dialog.querySelector(".dp-view-title, .dp-title")), "New Squad")
})

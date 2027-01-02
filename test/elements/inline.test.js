// The edit of one value in place: what opens its input (a click on the value, or a pencil), where
// the input shows (in the place of the value, or in a dialog), and what the write does.

import assert from "node:assert/strict"
import { test } from "node:test"

import {
  button,
  cells,
  click,
  createMockApi,
  fill,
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

// The cell of a value that the user can change in place, in a row of the table.
const cell = (panel, row, name) => rows(panel)[row].querySelector(`td[data-inline="${name}"]`)
const form = (panel) => panel.querySelector("form.dp-inline")
const dialog = (panel) => panel.querySelector(":scope > dialog.dp-inline-dialog")
// A node in an `assert.equal` that fails takes a minute to print.
const none = (node, message = undefined) => assert.ok(node === null, message)
const writes = () => mock.calls.filter((call) => call.method !== "GET" && call.method !== "OPTIONS")
const detail = (panel) => panel.querySelector(".dp-view-row .dp-show")
const value = (panel, name) => detail(panel).querySelector(`dd[data-inline="${name}"]`)

// A click of the mouse: the pointer goes down, and comes up at the same place or at another.
async function press(panel, node, { from = [10, 10], to = from, held = 0 } = {}) {
  const at = ([clientX, clientY]) => ({ bubbles: true, cancelable: true, clientX, clientY })
  node.dispatchEvent(new PointerEvent("pointerdown", at(from)))
  if (held) {
    await wait(held)
  }
  node.dispatchEvent(new MouseEvent("click", at(to)))
  await settle(panel)
}

async function key(panel, node, name) {
  node.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }))
  await settle(panel)
}

test("edits a value of the table after a click on it", async () => {
  const panel = await mount("/api/users", { inlineEdit: true })

  // A value that the form can change says so, and has no button.
  const name = cell(panel, 1, "name")
  assert.equal(name.classList.contains("dp-editable"), true)
  assert.equal(name.getAttribute("tabindex"), "-1")
  none(rows(panel)[1].querySelector("td button[data-action^=edit-]"))
  // The key of the record is no such value.
  const id = rows(panel)[1].querySelector('td[data-label="ID"]')
  assert.equal(id.hasAttribute("data-inline"), false)
  assert.equal(id.hasAttribute("class"), false)
  await press(panel, id)
  none(form(panel))

  await press(panel, name)
  const input = form(panel).querySelector("[name=name]")
  assert.ok(cell(panel, 1, "name").contains(input), "the input is in the place of the value")
  assert.equal(cell(panel, 1, "name").className, "dp-editing")
  assert.equal(input.value, "Bob Jones")
  assert.equal(input.getAttribute("aria-label"), "Name")
  assert.ok(document.activeElement === input)
  assert.equal(panel.querySelectorAll("form").length, 1)
  assert.deepEqual(
    [...form(panel).querySelectorAll("button")].map((item) => item.title),
    ["Save", "Cancel"],
  )

  input.value = "Bobby"
  await submit(panel, form(panel))
  assert.equal(sent(-2), "PATCH /api/users/2")
  assert.deepEqual(mock.calls.at(-2).body, { name: "Bobby" })
  none(form(panel))
  assert.equal(cells(rows(panel)[1])[2], "Bobby")
  assert.ok(document.activeElement === cell(panel, 1, "name"), "the focus goes back to the value")

  // From there, the keyboard opens the input again, and closes it.
  await key(panel, cell(panel, 1, "name"), "Enter")
  assert.ok(document.activeElement === form(panel).querySelector("[name=name]"))
  const before = writes().length
  await key(panel, form(panel), "Escape")
  none(form(panel))
  assert.equal(writes().length, before)
  assert.ok(document.activeElement === cell(panel, 1, "name"))

  // A save with no change sends nothing.
  await press(panel, cell(panel, 1, "login"))
  await submit(panel, form(panel))
  none(form(panel))
  assert.equal(writes().length, before)
})

test("shows the new value at once, before the list comes again", async () => {
  const panel = await mount("/api/users", { inlineEdit: true })

  await press(panel, cell(panel, 0, "name"))
  fill(form(panel), "name", "Alicia")
  const release = hold((call) => call.method === "GET")
  form(panel).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  await tick(panel, 10)

  assert.equal(sent(), "GET /api/users", "the list is on its way")
  none(form(panel))
  assert.equal(cells(rows(panel)[0])[2], "Alicia")
  release()
  mock.gate = null
  await settle(panel)
  assert.equal(cells(rows(panel)[0])[2], "Alicia")
})

test("shows what the API refuses beside the input of the cell", async () => {
  const panel = await mount("/api/users", { inlineEdit: true })

  await press(panel, cell(panel, 1, "login"))
  fill(form(panel), "login", "")
  await submit(panel, form(panel))

  const open = form(panel)
  assert.ok(cell(panel, 1, "login").contains(open))
  assert.equal(open.classList.contains("dp-invalid"), true)
  assert.equal(text(open.querySelector(".dp-invalid-text")), "can't be blank")
  assert.equal(open.querySelector("[type=submit]").disabled, false)
  await click(panel, open, "Cancel")
  assert.equal(cells(rows(panel)[1])[1], "bob2")
})

test("takes no click that does other work for a click on the value", async (t) => {
  const panel = await mount("/api/users", {
    inlineEdit: true,
    fieldConfig: {
      name: { render: (record) => html`<a href="#user">${record.name}</a> <em>user</em>` },
    },
  })
  const name = () => cell(panel, 1, "name")

  // A link of the value goes where it goes.
  await press(panel, name().querySelector("a"))
  none(form(panel))
  // The end of a drag, which selects text, is no click.
  await press(panel, name().querySelector("em"), { from: [10, 10], to: [40, 12] })
  none(form(panel))
  // A small move of the hand is still a click.
  await press(panel, name().querySelector("em"), { from: [10, 10], to: [12, 11] })
  assert.ok(form(panel))
  await click(panel, form(panel), "Cancel")

  // A long press of a finger selects text, and a browser can send a click after it.
  await press(panel, name(), { held: 520 })
  none(form(panel))
  let touches = true
  const selection = { isCollapsed: false, toString: () => "Bob", containsNode: () => touches }
  t.mock.method(document, "getSelection", () => selection)
  await press(panel, name())
  none(form(panel))
  // Text that is selected in another part of the page does not keep the click away.
  touches = false
  await press(panel, name())
  assert.ok(form(panel))
})

test("does not take the click that closed the input for a click on the value", async () => {
  const panel = await mount("/api/users", { inlineEdit: true })
  await press(panel, cell(panel, 1, "name"))
  const cancel = button(form(panel), "Cancel")
  cancel.click()
  await settle(panel)
  none(form(panel))

  // A browser shows the value again between the button and the cell, on the way up of the
  // one click. The cell then gets a click from a button that is gone.
  const click = new MouseEvent("click", { bubbles: true, cancelable: true })
  Object.defineProperty(click, "target", { value: cancel })
  cell(panel, 1, "name").dispatchEvent(click)
  await settle(panel)
  none(form(panel))

  // The two buttons are in one row with the input, which does not wrap.
  await press(panel, cell(panel, 1, "name"))
  const row = form(panel).querySelector(":scope > .dp-inline-row")
  assert.deepEqual(
    [...row.children].map((item) => item.title || item.name),
    ["name", "Save", "Cancel"],
  )
})

test("keeps one input open at a time, and keeps what the user typed in it", async () => {
  const panel = await mount("/api/users", { inlineEdit: true })

  await press(panel, cell(panel, 0, "name"))
  // With no change in the first input, the second takes its place.
  await press(panel, cell(panel, 1, "login"))
  assert.equal(panel.querySelectorAll("form.dp-inline").length, 1)
  assert.equal(form(panel).querySelector("[name]").name, "login")

  // With a change, the first input stays and takes the focus again.
  const input = form(panel).querySelector("[name=login]")
  input.value = "bobby"
  input.dispatchEvent(new Event("input", { bubbles: true }))
  await press(panel, cell(panel, 0, "name"))
  assert.equal(panel.querySelectorAll("form.dp-inline").length, 1)
  assert.equal(form(panel).querySelector("[name=login]").value, "bobby")
  assert.ok(document.activeElement === form(panel).querySelector("[name=login]"))

  await submit(panel, form(panel))
  assert.deepEqual(writes().at(-1).body, { login: "bobby" })
  await press(panel, cell(panel, 0, "name"))
  assert.equal(form(panel).querySelector("[name]").name, "name")
})

test("keeps the input, and what the user typed, when the columns change", async () => {
  const panel = await mount("/api/users", {
    inlineEdit: true,
    listFields: ["id", "login", "name", "age"],
  })
  const headings = () =>
    [...panel.querySelectorAll("thead th")].map((th) => text(th)).filter((name) => name !== "")
  const column = (name) =>
    [...panel.querySelectorAll(".dp-columns li")]
      .find((item) => text(item.querySelector("label")) === name)
      .querySelector("input")
  const hide = async (name) => {
    column(name).checked = false
    column(name).dispatchEvent(new Event("change", { bubbles: true }))
    await settle(panel)
  }

  await press(panel, cell(panel, 1, "name"))
  const input = form(panel).querySelector("[name=name]")
  input.value = "Draft"
  input.dispatchEvent(new Event("input", { bubbles: true }))
  panel.querySelector("thead [data-action=columns]").click()
  await settle(panel)

  // A column before the input goes: the input is the same one, with its text.
  await hide("Login")
  assert.ok(form(panel).querySelector("[name=name]") === input)
  assert.equal(input.value, "Draft")

  // The column of the input stays until the input closes.
  await hide("Name")
  assert.deepEqual(headings().slice(0, 3), ["ID", "Name", "Age"])
  assert.equal(form(panel).querySelector("[name=name]").value, "Draft")
  await click(panel, form(panel), "Cancel")
  none(form(panel))
  assert.deepEqual(headings().slice(0, 2), ["ID", "Age"])
  // Another value opens its input again.
  await press(panel, cell(panel, 1, "age"))
  assert.equal(form(panel).querySelector("[name]").name, "age")
})

test("counts a choice of records as a change of the input", async () => {
  const panel = await mount("/api/users", {
    inlineEdit: true,
    listFields: ["login", "name", "teams"],
    fieldConfig: { teams: { association: { src: "/api/teams" } } },
  })
  const tags = () =>
    [...form(panel).querySelectorAll(".dp-tag")].map((tag) => text(tag.querySelector("span")))

  await press(panel, cell(panel, 1, "teams"))
  const before = tags()
  assert.ok(before.length > 0, "the record has teams")
  form(panel).querySelector(".dp-tag button").click()
  await settle(panel)
  assert.deepEqual(tags(), before.slice(1))

  // Another value does not take the place of the input: the choice would be lost.
  await press(panel, cell(panel, 1, "name"))
  assert.ok(form(panel).querySelector(".dp-picker"), "the input of the teams is open")
  assert.deepEqual(tags(), before.slice(1))

  await submit(panel, form(panel))
  assert.equal(writes().length, 1)
  none(form(panel))
})

test("counts a record that the user makes from the input as a change of the input", async () => {
  const teams = { association: { src: "/api/teams", create: { recordTitle: "Team" } } }
  const panel = await mount("/api/users", { inlineEdit: true, fieldConfig: { teams } })

  await press(panel, cell(panel, 1, "teams"))
  await click(panel, form(panel), "New Team")
  const made = panel.querySelector("dialog.dp-dialog data-panel")
  fill(made.querySelector("form"), "name", "Operations")
  await submit(made, made.querySelector("form"))
  await settle(panel)

  // A click on another value does not take the place of the input now.
  await press(panel, cell(panel, 0, "name"))
  assert.equal(panel.querySelectorAll("form.dp-inline").length, 1)
  assert.ok(form(panel).closest("td") === cell(panel, 1, "teams"))
  assert.ok(text(form(panel)).includes("Operations"))
})

test("edits a value of the detail view after a click on it, or with the pencil of the keyboard", async () => {
  const panel = await mount("/api/users", { inlineEdit: true })
  await click(panel, rows(panel)[1], "Show")

  // The pencil shows only with the focus: it is the way in for the keyboard.
  const pencil = value(panel, "name").querySelector("[data-action=edit-name]")
  assert.equal(pencil.className.includes("dp-pencil-quiet"), true)
  assert.equal(value(panel, "name").classList.contains("dp-editable"), true)
  none(detail(panel).querySelector('dd:not([data-inline]) [data-action^="edit-"]'))

  await press(panel, value(panel, "name"))
  assert.ok(value(panel, "name").contains(form(panel)))
  none(cell(panel, 1, "name").querySelector("form"), "not in the table too")
  fill(form(panel), "name", "Bobby")
  await submit(panel, form(panel))
  assert.deepEqual(writes().at(-1).body, { name: "Bobby" })
  none(form(panel))
  assert.equal(cells(rows(panel)[1])[2], "Bobby")

  // The input of a value goes away with its detail view.
  await press(panel, value(panel, "login"))
  assert.ok(form(panel))
  await click(panel, rows(panel)[1], "Show")
  none(form(panel))
  await click(panel, rows(panel)[1], "Show")
  none(form(panel))
})

test("edits a value of a singular resource after a click on it", async () => {
  const panel = await mount("/api/account", { inlineEdit: true })
  const age = () => panel.querySelector('.dp-show dd[data-inline="age"]')

  await press(panel, age())
  fill(form(panel), "age", "35")
  await submit(panel, form(panel))

  assert.equal(writes().at(-1).method + " " + writes().at(-1).path, "PATCH /api/account")
  assert.deepEqual(writes().at(-1).body, { age: 35 })
  none(form(panel))
  assert.ok(document.activeElement === age().querySelector("[data-action=edit-age]"))

  // The full form takes the place of the input of one value.
  await press(panel, age())
  assert.ok(form(panel))
  await click(panel, panel.querySelector(":scope > .dp-header"), "Edit")
  none(form(panel))
  assert.ok(panel.querySelector(".dp-edit form"))
})

test("opens the input with a pencil, and not with a click, when the page says so", async () => {
  const panel = await mount("/api/users", { inlineEdit: true, inlinePencil: true })
  const pencil = () => cell(panel, 1, "name").querySelector("[data-action=edit-name]")

  assert.equal(pencil().title, "Edit Name")
  assert.equal(pencil().className.includes("dp-pencil"), true)
  assert.equal(pencil().className.includes("dp-pencil-quiet"), false)
  assert.equal(cell(panel, 1, "name").classList.contains("dp-editable"), false)
  assert.equal(cell(panel, 1, "name").hasAttribute("tabindex"), false)
  await press(panel, cell(panel, 1, "name"))
  none(form(panel), "a click on the value does nothing")

  pencil().click()
  await settle(panel)
  assert.ok(cell(panel, 1, "name").contains(form(panel)))
  await key(panel, form(panel), "Escape")
  assert.ok(document.activeElement === pencil(), "the focus goes back to the pencil")

  await click(panel, rows(panel)[1], "Show")
  const inDetail = value(panel, "name").querySelector("[data-action=edit-name]")
  assert.equal(inDetail.className.includes("dp-pencil-quiet"), false)
  await press(panel, value(panel, "name"))
  none(form(panel))
})

test("lets a field have its own answer to each option of the edit in place", async () => {
  const panel = await mount("/api/users", {
    inlinePencil: true,
    fieldConfig: {
      name: { inlineEdit: true },
      login: { inlineEdit: true, inlinePencil: false },
    },
  })

  // Only the two fields, each with its own way in.
  assert.deepEqual(
    [...rows(panel)[0].querySelectorAll("td[data-inline]")].map((item) => [
      item.dataset.inline,
      item.classList.contains("dp-editable"),
      Boolean(item.querySelector("button")),
    ]),
    [
      ["login", true, false],
      ["name", false, true],
    ],
  )

  const all = await mount("/api/users", {
    inlineEdit: true,
    fieldConfig: { name: { inlineEdit: false } },
  })
  none(cell(all, 0, "name"))
  assert.ok(cell(all, 0, "login"))
  await click(all, rows(all)[0], "Show")
  none(value(all, "name"))
  assert.ok(value(all, "login"))
})

test("shows the input in a dialog, with a message, when the page says so", async () => {
  const panel = await mount("/api/users", {
    inlineEdit: true,
    inlineModal: "Take care.",
    fieldConfig: {
      login: {
        inlineModal: {
          message: (record, { field }) => `${field.label} of ${record.name}: others see it.`,
          alert: true,
        },
      },
      age: { inlineModal: false },
      status: { inlineModal: { alert: "info" } },
      worth: { inlineModal: true },
    },
  })

  await press(panel, cell(panel, 1, "name"))
  let box = dialog(panel)
  assert.equal(box.getAttribute("aria-label"), "Edit Name")
  assert.equal(text(box.querySelector(".dp-view-title")), "Edit Name")
  // A plain message, which the dialog names as its description.
  const message = box.querySelector("p.dp-inline-message")
  assert.equal(text(message), "Take care.")
  assert.equal(box.getAttribute("aria-describedby"), message.id)
  none(box.querySelector(".dp-alert"))
  // The input has its label, and the value stays in the table.
  const input = box.querySelector("[name=name]")
  assert.equal(text(box.querySelector(`label[for="${input.id}"]`)), "Name")
  assert.ok(document.activeElement === input)
  assert.equal(cells(rows(panel)[1])[2], "Bob Jones")
  none(rows(panel)[1].querySelector("form"))
  assert.deepEqual(
    [...box.querySelectorAll(".dp-confirm-actions button")].map((item) => text(item)),
    ["Save", "Cancel"],
  )

  input.value = "Bobby"
  await submit(panel, box.querySelector("form"))
  assert.deepEqual(writes().at(-1).body, { name: "Bobby" })
  none(dialog(panel))
  assert.equal(cells(rows(panel)[1])[2], "Bobby")
  assert.ok(document.activeElement === cell(panel, 1, "name"))

  // The field has its own message, from the record, as an alert. True is a warning.
  await press(panel, cell(panel, 1, "login"))
  box = dialog(panel)
  const alert = box.querySelector(".dp-alert")
  assert.equal(alert.className, "dp-alert dp-alert-warning")
  assert.equal(text(alert), "Login of Bobby: others see it.")
  assert.equal(box.getAttribute("aria-describedby"), alert.id)
  // What the API refuses shows in the dialog, which stays.
  fill(box, "login", "")
  await submit(panel, box.querySelector("form"))
  assert.equal(text(dialog(panel).querySelector(".dp-invalid-text")), "can't be blank")
  await click(panel, dialog(panel), "Cancel")
  none(dialog(panel))
  assert.equal(cells(rows(panel)[1])[1], "bob2")

  // The close of the dialog by the browser (the Escape key) is a cancel.
  await press(panel, cell(panel, 1, "login"))
  dialog(panel).close()
  dialog(panel).dispatchEvent(new Event("close"))
  await settle(panel)
  none(dialog(panel))

  // A field can say no to the dialog of the panel.
  await press(panel, cell(panel, 1, "age"))
  none(dialog(panel))
  assert.ok(cell(panel, 1, "age").contains(form(panel)))
  await click(panel, form(panel), "Cancel")

  // With no message of its own, and with none at all.
  await press(panel, cell(panel, 1, "status"))
  none(dialog(panel).querySelector(".dp-alert, .dp-inline-message"))
  assert.equal(dialog(panel).hasAttribute("aria-describedby"), false)
  await click(panel, dialog(panel), "Cancel")
  await press(panel, cell(panel, 1, "worth"))
  none(dialog(panel).querySelector(".dp-alert, .dp-inline-message"))
})

test("opens the dialog from the pencil of a detail view too", async () => {
  const panel = await mount("/api/users", {
    inlineEdit: true,
    inlinePencil: true,
    inlineModal: { message: html`Read the <b>rules</b> first.`, alert: "error" },
  })
  await click(panel, rows(panel)[1], "Show")

  value(panel, "name").querySelector("[data-action=edit-name]").click()
  await settle(panel)
  none(detail(panel).querySelector("form"))
  const alert = dialog(panel).querySelector(".dp-alert-error")
  assert.equal(text(alert), "Read the rules first.")
  assert.equal(text(alert.querySelector("b")), "rules")

  fill(dialog(panel), "name", "Bobby")
  await submit(panel, dialog(panel).querySelector("form"))
  none(dialog(panel))
  assert.equal(text(value(panel, "name")).startsWith("Bobby"), true)
})

test("offers no edit in place where the write cannot go", async () => {
  mock.api = createMockApi()
  mock.api.users[1]["can_update?"] = false
  const panel = await mount("/api/users", { inlineEdit: true })

  // A record that refuses the update.
  none(rows(panel)[1].querySelector("td[data-inline]"))
  assert.ok(cell(panel, 0, "name"))

  // The row with its full form open: the form changes the same values.
  await click(panel, rows(panel)[0], "Edit")
  none(rows(panel)[0].querySelector("td[data-inline]"))
  await click(panel, panel.querySelector(".dp-view-row form"), "Cancel")
  assert.ok(cell(panel, 0, "name"))
  // And that form takes the place of an input that is open.
  await press(panel, cell(panel, 0, "name"))
  assert.ok(form(panel))
  await click(panel, rows(panel)[0], "Edit")
  none(form(panel))
  mock.api = null

  // A panel that cannot update, and one that has no such option.
  const fixed = await mount("/api/users", { inlineEdit: true, canUpdate: false })
  none(fixed.querySelector("[data-inline]"))
  const plain = await mount("/api/users")
  none(plain.querySelector("[data-inline], td[data-label][class], td[tabindex]"))
})

test("leaves the table alone when a write needs more of the record than the list has", async () => {
  const config = { inlineEdit: true, fetchRecord: true }
  const put = { endpoints: { update: { method: "PUT" } } }

  // A write of the one value goes from the table.
  const patch = await mount("/api/users", config)
  assert.ok(cell(patch, 0, "name"))

  // A write of the whole record waits for the detail view, which asks for the record.
  const panel = await mount("/api/users", { ...config, ...put })
  none(panel.querySelector("td[data-inline]"))
  await click(panel, rows(panel)[1], "Show")
  await press(panel, value(panel, "name"))
  fill(form(panel), "name", "Bobby")
  await submit(panel, form(panel))
  const write = writes().at(-1)
  assert.equal(`${write.method} ${write.path}`, "PUT /api/users/2")
  assert.equal(write.body.name, "Bobby")
  assert.equal(write.body.login, "bob2")
})

test("leaves the records of a subform out of a write of the whole record", async () => {
  const emails = { input: "form", src: "/api/emails", foreignKey: "user_id", panel: false }
  const panel = await mount("/api/users", {
    inlineEdit: true,
    endpoints: { update: { method: "PUT" } },
    updateFields: ["login", "name", "emails"],
    fieldConfig: { emails: { association: emails } },
  })

  await press(panel, cell(panel, 1, "name"))
  fill(form(panel), "name", "Bobby")
  await submit(panel, form(panel))
  // The full form sends the records of a subform only when the user changed them.
  assert.deepEqual(writes().at(-1).body, { login: "bob2", name: "Bobby" })
})

test("closes the input of a record that leaves the list", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/users", { inlineEdit: true })

  await press(panel, cell(panel, 1, "name"))
  assert.ok(form(panel))
  mock.api.users.splice(1, 1)
  await panel.refresh()
  await settle(panel)

  none(form(panel))
  assert.equal(cells(rows(panel)[1])[1], "carol3")
  // The next click opens an input as before.
  await press(panel, cell(panel, 1, "name"))
  assert.equal(form(panel).querySelector("[name=name]").value, "Carol Nguyen")
  mock.api = null
})

test("closes the input of a record that refuses the update after a load", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/users", { inlineEdit: true, inlineModal: false })

  // What the user typed keeps the input open, but not when the input has no place.
  await press(panel, cell(panel, 1, "name"))
  fill(form(panel), "name", "Bobby")
  mock.api.users[1]["can_update?"] = false
  assert.ok(form(panel).contains(document.activeElement))
  await panel.refresh()
  await settle(panel)
  none(form(panel))
  none(rows(panel)[1].querySelector("td[data-inline]"))
  assert.ok(panel.contains(document.activeElement), "the focus stays in the panel")

  // The other values open as before.
  await press(panel, cell(panel, 0, "name"))
  assert.equal(form(panel).querySelector("[name=name]").value, "Alice Smith")
  await click(panel, form(panel), "Cancel")

  // The same for an input of a detail view, which keeps its own copy of the record.
  const full = await mount("/api/users", { inlineEdit: true, fetchRecord: true })
  await click(full, rows(full)[2], "Show")
  await press(full, value(full, "name"))
  fill(form(full), "name", "Caroline")
  mock.api.users[2]["can_update?"] = false
  await full.refresh()
  await settle(full)
  none(form(full))
  assert.ok(detail(full), "the view stays")

  // The same for an input in a dialog.
  const modal = await mount("/api/users", { inlineEdit: true, inlineModal: true })
  await press(modal, cell(modal, 0, "name"))
  fill(dialog(modal), "name", "Alicia")
  mock.api.users[0]["can_update?"] = false
  await modal.refresh()
  await settle(modal)
  none(dialog(modal))
  mock.api = null
})

test("names the input by the text of a label that is a template", async () => {
  const label = html`<i>Full</i> name`
  const config = { inlineEdit: true, inlinePencil: true, fieldConfig: { name: { label } } }
  const panel = await mount("/api/users", config)

  assert.equal(cell(panel, 1, "name").dataset.label, "Full name")
  assert.equal(button(rows(panel)[1], "Edit Full name").title, "Edit Full name")
  await click(panel, rows(panel)[1], "Edit Full name")
  assert.equal(form(panel).getAttribute("aria-label"), "Edit Full name")
  assert.equal(form(panel).querySelector("[name=name]").getAttribute("aria-label"), "Full name")

  const modal = await mount("/api/users", { ...config, inlineModal: true })
  await click(modal, rows(modal)[1], "Edit Full name")
  assert.equal(dialog(modal).getAttribute("aria-label"), "Edit Full name")
  assert.equal(text(dialog(modal).querySelector(".dp-view-title")), "Edit Full name")
})

test("says why a write failed when the record refuses the update by then", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/users", { inlineEdit: true })

  // The API refuses a login with no text.
  await press(panel, cell(panel, 1, "login"))
  fill(form(panel), "login", "")
  const release = hold((call) => call.method === "PATCH")
  form(panel).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  await tick(panel)
  // The list comes again during the write, and the record now refuses the update.
  mock.api.users[1]["can_update?"] = false
  await panel.refresh()

  release()
  await settle(panel)
  none(form(panel))
  assert.match(text(panel.querySelector(".dp-alert-error")), /Validation failed/)
  assert.ok(panel.contains(document.activeElement))
  mock.api = null
})

test("changes a boolean and a choice in place", async () => {
  const panel = await mount("/api/users", { inlineEdit: true })

  // The box that shows the value takes no click of its own.
  await press(panel, cell(panel, 1, "is_admin"))
  const box = form(panel).querySelector("input[type=checkbox][name=is_admin]")
  assert.ok(document.activeElement === box)
  box.checked = !box.checked
  const expected = box.checked
  await submit(panel, form(panel))
  assert.deepEqual(writes().at(-1).body, { is_admin: expected })

  await press(panel, cell(panel, 1, "status"))
  const select = form(panel).querySelector("select[name=status]")
  select.value = [...select.options].find((option) => text(option) === "Busy").value
  await submit(panel, form(panel))
  assert.deepEqual(writes().at(-1).body, { status: "busy" })
  assert.equal(cells(rows(panel)[1])[6], "Busy")
  assert.equal(button(rows(panel)[1], "Edit") !== undefined, true)
})

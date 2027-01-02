import assert from "node:assert/strict"
import { test } from "node:test"

import {
  button,
  cells,
  change,
  click,
  count,
  createMockApi,
  fill,
  header,
  mock,
  mount,
  rows,
  sent,
  settle,
  submit,
  text,
  wait,
} from "../support/panel.js"

const alertText = (panel, type) => text(panel.querySelector(`.dp-alert-${type} span`))

// The value in a cell of the detail view, without the words of its pencil button.
function shown(cell) {
  const copy = cell.cloneNode(true)
  copy.querySelectorAll("button").forEach((item) => item.remove())

  return text(copy)
}

test("puts the extra actions of the API in menus", async () => {
  const panel = await mount("/api/users")

  const opener = header(panel).querySelector("[data-action=menu]")
  const menu = header(panel).querySelector(".dp-menu")
  // The same name as the menu of a record.
  assert.equal(text(opener), "More")
  assert.equal(opener.getAttribute("aria-haspopup"), "menu")
  assert.equal(opener.getAttribute("popovertarget"), menu.id)
  assert.equal(menu.getAttribute("role"), "menu")
  assert.deepEqual([...menu.querySelectorAll("[role=menuitem]")].map(text), ["Ping"])

  // A `GET` changes nothing, so the list does not load again.
  const requests = mock.calls.length
  await click(panel, menu, "Ping")
  assert.equal(sent(), "GET /api/users/ping")
  assert.equal(mock.calls.length, requests + 1)
  assert.equal(alertText(panel, "info"), "pong")

  const row = rows(panel)[1]
  assert.equal(text(row.querySelector("[data-action=menu]")), "More")
  await click(panel, row.querySelector(".dp-menu"), "Promote")
  assert.equal(sent(-2), "POST /api/users/2/promote")
  assert.equal(sent(-1), "GET /api/users")
  assert.equal(alertText(panel, "success"), "bob2 is now an admin.")
  assert.ok(rows(panel)[1].querySelector("td:nth-child(4) input").checked)
})

test("gives each record a menu of its own", async () => {
  const panel = await mount("/api/users")
  const ids = [...panel.querySelectorAll(".dp-menu")].map((menu) => menu.id)

  assert.equal(ids.length, 11)
  assert.equal(new Set(ids).size, 11)
})

test("lets the configuration change, add and remove the actions", async (t) => {
  const panel = await mount("/api/users", {
    collectionActions: [
      { name: "ping", hidden: true },
      {
        name: "count",
        label: "Count",
        inline: true,
        run: ({ panel }) => `${panel.records.length} shown`,
      },
    ],
    memberActions: [{ name: "promote", label: "Make admin", inline: true, confirm: "Sure?" }],
  })

  assert.equal(header(panel).querySelector(".dp-menu"), null, "no menu with nothing in it")
  await click(panel, header(panel), "Count")
  assert.equal(alertText(panel, "success"), "10 shown")

  const row = rows(panel)[1]
  assert.equal(row.querySelector(".dp-menu"), null)
  const promote = row.querySelector(".dp-row-actions > [data-action=promote]")
  assert.equal(text(promote), "Make admin")

  const confirm = t.mock.method(globalThis, "confirm", () => false)
  const requests = mock.calls.length
  promote.click()
  await settle(panel)
  assert.deepEqual(confirm.mock.calls[0].arguments, ["Sure?"])
  assert.equal(mock.calls.length, requests, "a refusal does nothing")

  confirm.mock.mockImplementation(() => true)
  rows(panel)[1].querySelector("[data-action=promote]").click()
  await settle(panel)
  assert.equal(sent(-2), "POST /api/users/2/promote")
})

test("shows only the configured actions when it must not look for others", async () => {
  const panel = await mount("/api/users", {
    discoverActions: false,
    memberActions: [{ name: "promote", label: "Promote" }],
  })

  assert.equal(header(panel).querySelector(".dp-menu"), null)
  assert.deepEqual([...rows(panel)[0].querySelectorAll(".dp-menu [role=menuitem]")].map(text), [
    "Promote",
  ])
})

test("reports an action that fails", async () => {
  const panel = await mount("/api/users", {
    memberActions: [
      { name: "explode", label: "Explode" },
      {
        name: "throw",
        label: "Throw",
        run: () => {
          throw new Error("Not today.")
        },
      },
    ],
  })

  await click(panel, rows(panel)[0], "Explode")
  assert.match(alertText(panel, "error"), /404/)
  assert.equal(panel.querySelector(".dp-title .dp-spinner"), null)

  await click(panel, rows(panel)[0], "Throw")
  assert.equal(alertText(panel, "error"), "Not today.")
})

test("moves through a menu with the arrow keys", async () => {
  const run = () => null
  const panel = await mount("/api/users", {
    collectionActions: [
      { name: "one", run },
      { name: "two", run },
    ],
  })

  const items = [...header(panel).querySelectorAll(".dp-menu [role=menuitem]")]
  assert.deepEqual(items.map(text), ["One", "Two", "Ping"])
  const press = (key) =>
    document.activeElement.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    )

  items[0].focus()
  press("ArrowDown")
  assert.equal(document.activeElement, items[1])
  press("End")
  assert.equal(document.activeElement, items[2])
  press("ArrowDown")
  assert.equal(document.activeElement, items[0], "the end goes on to the start")
  press("ArrowUp")
  assert.equal(document.activeElement, items[2])
})

test("selects records, and deletes them together", async () => {
  const panel = await mount("/api/users", { selectable: true })
  const boxes = () => rows(panel).map((row) => row.querySelector("td.dp-select input"))
  assert.equal(panel.querySelector(".dp-batch"), null)

  await change(panel, boxes()[0], true)
  await change(panel, boxes()[2], true)
  assert.match(text(panel.querySelector(".dp-batch")), /^2 selected/)
  assert.deepEqual(
    panel.selected.map((record) => record.id),
    [1, 3],
  )

  await click(panel, panel.querySelector(".dp-batch"), "Delete")
  assert.deepEqual(
    mock.calls.slice(-3).map((call) => `${call.method} ${call.path}`),
    ["DELETE /api/users/1", "DELETE /api/users/3", "GET /api/users"],
  )
  assert.equal(alertText(panel, "success"), "Deleted 2 records.")
  assert.equal(panel.querySelector(".dp-batch"), null)
  assert.equal(count(panel), "10 of 55 total")

  await change(panel, panel.querySelector("th.dp-select input"), true)
  assert.equal(panel.selected.length, 10)
  await click(panel, panel.querySelector(".dp-batch"), "Clear")
  assert.equal(panel.selected.length, 0)
  assert.ok(boxes().every((box) => !box.checked))
})

// Select the records at these places, and press Delete.
async function deleteRows(panel, places) {
  for (const place of places) {
    await change(panel, rows(panel)[place].querySelector("td.dp-select input"), true)
  }
  await click(panel, panel.querySelector(".dp-batch"), "Delete")
}
const lastCalls = (count) =>
  mock.calls.slice(-count).map((call) => [`${call.method} ${call.path}`, call.body])

test("deletes the selected records with one request when the API says that it can", async () => {
  mock.api = createMockApi({ bulk: true })
  const panel = await mount("/api/users", { selectable: true })
  const gone = []
  panel.addEventListener("dp-change", (event) => gone.push(event.detail.record.id))

  await deleteRows(panel, [0, 2])
  assert.deepEqual(lastCalls(2), [
    ["DELETE /api/users", [1, 3]],
    ["GET /api/users", null],
  ])
  assert.equal(alertText(panel, "success"), "Deleted 2 records.")
  assert.deepEqual(gone, [1, 3])
  assert.equal(count(panel), "10 of 55 total")
  assert.equal(panel.selected.length, 0)

  // The API deletes all of the records or none. It says why, and the list shows what is true.
  mock.api.users.splice(1, 1)
  await deleteRows(panel, [0, 1])
  assert.deepEqual(lastCalls(2), [
    ["DELETE /api/users", [2, 4]],
    ["GET /api/users", null],
  ])
  assert.match(alertText(panel, "error"), /Missing id: 4/)
  assert.deepEqual(gone, [1, 3])
  assert.equal(count(panel), "10 of 54 total")
})

test("deletes each selected record by itself when the page says so", async () => {
  mock.api = createMockApi({ bulk: true })
  const panel = await mount("/api/users", {
    selectable: true,
    endpoints: { deleteMany: { method: false } },
  })

  await deleteRows(panel, [0, 2])
  assert.deepEqual(
    lastCalls(3).map(([call]) => call),
    ["DELETE /api/users/1", "DELETE /api/users/3", "GET /api/users"],
  )
})

test("deletes the selected records with the request that the page describes", async () => {
  mock.api = createMockApi()
  // The answer says which records the API could not delete.
  let answer = () => new Response(null, { status: 204 })
  mock.api.handle = ((handle) => (request) =>
    request.method === "POST" && new URL(request.url).pathname === "/api/users/remove"
      ? answer()
      : handle(request))(mock.api.handle)
  const panel = await mount("/api/users", {
    selectable: true,
    endpoints: {
      deleteMany: { method: "post", path: "remove", body: (keys, records) => ({ keys, records }) },
    },
  })
  const gone = []
  panel.addEventListener("dp-change", (event) => gone.push(event.detail.record.id))

  await deleteRows(panel, [1, 2])
  const [[call, body]] = lastCalls(2)
  assert.equal(call, "POST /api/users/remove")
  assert.deepEqual(body.keys, [2, 3])
  assert.deepEqual(
    body.records.map((record) => record.login),
    ["bob2", "carol3"],
  )
  assert.equal(alertText(panel, "success"), "Deleted 2 records.")
  assert.deepEqual(gone, [2, 3])

  const records = [{ id: 2 }, { id: 3, errors: { base: ["Carol stays."] } }]
  answer = () => Response.json({ message: "Done.", records })
  await deleteRows(panel, [])
  assert.equal(alertText(panel, "error"), "Deleted 1 of 2 records. Carol stays.")
  assert.deepEqual(gone, [2, 3, 2])

  // An empty set of errors is no error.
  const fine = [
    { id: 2, errors: {} },
    { id: 3, errors: [] },
  ]
  answer = () => Response.json({ records: fine })
  await deleteRows(panel, [])
  assert.equal(alertText(panel, "success"), "Deleted 2 records.")
  assert.deepEqual(gone, [2, 3, 2, 2, 3])

  const alsoFine = [
    { id: 2, errors: false },
    { id: 3, errors: { base: [], name: [""] } },
  ]
  answer = () => Response.json({ records: alsoFine })
  await deleteRows(panel, [])
  assert.equal(alertText(panel, "success"), "Deleted 2 records.")
  assert.deepEqual(gone, [2, 3, 2, 2, 3, 2, 3])
})

test("sends no request when the body of the page for a delete of many fails", async () => {
  const panel = await mount("/api/users", {
    selectable: true,
    endpoints: {
      deleteMany: {
        method: "DELETE",
        body: () => {
          throw new Error("No body.")
        },
      },
    },
  })
  const before = mock.calls.length

  await deleteRows(panel, [0])
  assert.equal(alertText(panel, "error"), "No body.")
  // The list is as it was, so it does not load.
  assert.equal(mock.calls.length, before)
  assert.equal(header(panel).querySelector(".dp-spinner"), null)
  assert.equal(panel.selected.length, 1)
})

test("runs an action on each selected record", async () => {
  const panel = await mount("/api/users", {
    selectable: true,
    memberActions: [{ name: "promote", batch: true }],
  })

  await change(panel, rows(panel)[1].querySelector("td.dp-select input"), true)
  await change(panel, rows(panel)[2].querySelector("td.dp-select input"), true)
  await click(panel, panel.querySelector(".dp-batch"), "Promote")

  assert.deepEqual(
    mock.calls.slice(-3).map((call) => `${call.method} ${call.path}`),
    ["POST /api/users/2/promote", "POST /api/users/3/promote", "GET /api/users"],
  )
  assert.equal(panel.selected.length, 2, "the records stay selected")
})

test("edits one field in the detail view, after the user presses its pencil", async () => {
  const panel = await mount("/api/users", { inlineEdit: true })

  await click(panel, rows(panel)[1], "Show")
  const view = () => panel.querySelector(".dp-view-row .dp-show")
  assert.equal(view().querySelector("form"), null, "no input until the user asks")
  assert.equal(view().querySelector("[data-action=edit-id]"), null, "not for a read-only field")

  const pencil = view().querySelector("[data-action=edit-name]")
  assert.equal(pencil.title, "Edit Name")
  pencil.click()
  await settle(panel)
  let form = view().querySelector("form.dp-inline")
  assert.equal(form.querySelector("[name=name]").value, "Bob Jones")
  assert.equal(view().querySelectorAll("form").length, 1)

  form.querySelector("[name=name]").value = "Bobby"
  await submit(panel, form)
  assert.equal(sent(-2), "PATCH /api/users/2")
  assert.deepEqual(mock.calls.at(-2).body, { name: "Bobby" })
  assert.equal(view().querySelector("form"), null)
  assert.equal(shown(view().querySelector("dd:nth-of-type(3)")), "Bobby")

  // The server's refusal shows beside the input.
  view().querySelector("[data-action=edit-login]").click()
  await settle(panel)
  form = view().querySelector("form.dp-inline")
  form.querySelector("[name=login]").value = ""
  await submit(panel, form)
  form = view().querySelector("form.dp-inline")
  assert.equal(text(form.querySelector(".dp-invalid-text")), "can't be blank")

  const requests = mock.calls.length
  form.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
  await settle(panel)
  assert.equal(view().querySelector("form"), null)
  assert.equal(mock.calls.length, requests)
  assert.equal(shown(view().querySelector("dd:nth-of-type(2)")), "bob2")
})

test("edits one field of a singular resource in place", async () => {
  const panel = await mount("/api/account", { inlineEdit: true })

  panel.querySelector("[data-action=edit-age]").click()
  await settle(panel)
  const form = panel.querySelector("form.dp-inline")
  form.querySelector("[name=age]").value = "35"
  await submit(panel, form)

  assert.equal(sent(-2), "PATCH /api/account")
  assert.deepEqual(mock.calls.at(-2).body, { age: 35 })
  assert.equal(mock.api.account.age, 35)
})

test("shows what a button does after a long press, and does not do it", async (t) => {
  // The emulator has no popovers.
  HTMLElement.prototype.showPopover = function () {
    this.dataset.open = ""
  }
  HTMLElement.prototype.hidePopover = function () {
    delete this.dataset.open
  }
  t.after(() => {
    delete HTMLElement.prototype.showPopover
    delete HTMLElement.prototype.hidePopover
  })

  const panel = await mount("/api/users", { compact: true })
  const show = button(rows(panel)[0], "Show")
  const touch = (type) =>
    show.dispatchEvent(new PointerEvent(type, { pointerType: "touch", bubbles: true }))
  const tip = panel.querySelector(":scope > .dp-tip")

  touch("pointerdown")
  await wait(550)
  assert.equal(tip.textContent, "Show")
  assert.ok("open" in tip.dataset)
  touch("pointerup")
  show.click()
  await settle(panel)
  assert.equal(panel.querySelector(".dp-view-row"), null)
  assert.ok("open" in tip.dataset, "the tooltip stays for a moment")
  await wait(1600)
  assert.equal("open" in tip.dataset, false)

  touch("pointerdown")
  await wait(550)
  touch("pointerup")
  assert.ok("open" in tip.dataset)
  touch("pointerdown")
  assert.equal("open" in tip.dataset, false, "the next touch hides it")
  touch("pointerup")
  show.click()
  await settle(panel)
  assert.ok(panel.querySelector(".dp-view-row .dp-show"), "a short press does the action")
  assert.equal(cells(rows(panel)[0])[1], "alice1")
})

test("keeps the menu of the browser away only for a long press", async () => {
  const panel = await mount("/api/users", { compact: true })
  const show = button(rows(panel)[0], "Show")
  const touch = (type) =>
    show.dispatchEvent(new PointerEvent(type, { pointerType: "touch", bubbles: true }))
  const menu = () => {
    const event = new Event("contextmenu", { bubbles: true, cancelable: true })
    show.dispatchEvent(event)

    return event.defaultPrevented
  }

  assert.equal(menu(), false, "a click of the right button of a mouse")
  touch("pointerdown")
  assert.equal(menu(), true, "a finger that stays on the button")
  touch("pointerup")
  assert.equal(menu(), false)
})

test("offers no write for a record that has no key", async () => {
  const panel = await mount("/api/plain/users?limit=3", {
    schema: false,
    // The records do not have this field.
    pkField: "uuid",
    selectable: true,
    inlineEdit: true,
    memberActions: [
      { name: "promote", label: "Promote" },
      { name: "local", label: "Local", run: ({ record }) => `This is ${record.login}.` },
    ],
  })
  const row = rows(panel)[1]

  assert.equal(button(row, "Edit"), undefined)
  assert.equal(button(row, "Delete"), undefined)
  assert.equal(button(row, "Promote"), undefined)
  assert.ok(row.querySelector("td.dp-select input").disabled)
  assert.ok(panel.querySelector("th.dp-select input").disabled)

  // What needs no request still works.
  const requests = mock.calls.length
  await click(panel, row, "Local")
  assert.equal(alertText(panel, "success"), "This is bob2.")
  await click(panel, rows(panel)[1], "Show")
  assert.equal(shown(panel.querySelector(".dp-show dd:nth-of-type(2)")), "bob2")
  assert.equal(panel.querySelector(".dp-show [data-action^=edit-]"), null)
  assert.equal(
    mock.calls.slice(requests).some((call) => call.method !== "GET"),
    false,
  )
})

test("does nothing to a selection that holds a record which refuses", async () => {
  mock.api = createMockApi()
  mock.api.users[1]["can_delete?"] = false
  mock.api.users[2]["can_promote?"] = false
  const panel = await mount("/api/users", {
    selectable: true,
    memberActions: [{ name: "promote", batch: true }],
  })
  const batch = () => panel.querySelector(".dp-batch")
  const requests = mock.calls.length

  await change(panel, panel.querySelector("th.dp-select input"), true)
  for (const label of ["Delete", "Promote"]) {
    assert.ok(button(batch(), label).disabled)
    assert.match(button(batch(), label).title, /do not permit/)
  }
  await panel._deleteSelected()
  await panel._runAction(panel.resource.memberActions[0], panel.selected)
  assert.equal(mock.calls.length, requests, "not for the other records either")

  await change(panel, rows(panel)[1].querySelector("td.dp-select input"), false)
  assert.equal(button(batch(), "Delete").disabled, false)
  assert.ok(button(batch(), "Promote").disabled)
})

test("says how far an action got on a selection, and loads the records again", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/users", {
    selectable: true,
    memberActions: [{ name: "promote", batch: true }],
  })
  const changes = []
  panel.addEventListener("dp-change", (event) => changes.push(event.detail))

  await change(panel, rows(panel)[1].querySelector("td.dp-select input"), true)
  await change(panel, rows(panel)[2].querySelector("td.dp-select input"), true)
  // The second record goes away before its turn.
  mock.gate = (call) => {
    if (call.path === "/api/users/2/promote") {
      mock.api.users.splice(2, 1)
    }
  }
  await click(panel, panel.querySelector(".dp-batch"), "Promote")

  assert.match(alertText(panel, "error"), /^Done for 1 of 2 records\. /)
  assert.equal(sent(), "GET /api/users")
  assert.deepEqual(
    changes.map((detail) => [detail.action, detail.records.map((record) => record.id)]),
    [["promote", [2]]],
  )
})

test("names every record of an action in its event", async () => {
  const panel = await mount("/api/users", { selectable: true })
  const changes = []
  panel.addEventListener("dp-change", (event) => changes.push(event.detail))

  await click(panel, rows(panel)[1], "Promote")
  assert.equal(changes[0].record.id, 2)
  assert.deepEqual(
    changes[0].records.map((record) => record.id),
    [2],
  )
})

test("names the boxes that select records, and shows a partial selection", async () => {
  const panel = await mount("/api/users", { selectable: true, recordTitle: "User" })
  const all = panel.querySelector("th.dp-select input")
  const second = rows(panel)[1].querySelector("td.dp-select input")

  assert.equal(text(all.closest("label")), "Select all records")
  assert.equal(second.getAttribute("aria-label"), "Select User 2")

  await change(panel, second, true)
  assert.equal(all.checked, false)
  assert.equal(all.indeterminate, true)

  await click(panel, panel.querySelector(".dp-batch"), "Clear")
  assert.equal(all.indeterminate, false)
  assert.equal(panel.selected.length, 0)
})

test("tells a screen reader whether a menu is open, and closes it on Tab", async (t) => {
  // The emulator has no popovers.
  HTMLElement.prototype.hidePopover = function () {
    this.dataset.closed = ""
  }
  t.after(() => delete HTMLElement.prototype.hidePopover)

  const panel = await mount("/api/users")
  const trigger = header(panel).querySelector("[data-action=menu]")
  const menu = trigger.nextElementSibling
  const toggle = (state) => {
    const event = new Event("toggle")
    event.newState = state
    menu.dispatchEvent(event)
  }

  assert.equal(trigger.getAttribute("aria-expanded"), "false")
  toggle("open")
  assert.equal(trigger.getAttribute("aria-expanded"), "true")

  menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }))
  assert.ok("closed" in menu.dataset)
  toggle("closed")
  assert.equal(trigger.getAttribute("aria-expanded"), "false")
})

test("names the input of a field under edit in place, and goes back to its pencil", async () => {
  const panel = await mount("/api/users", { inlineEdit: true })
  await click(panel, rows(panel)[1], "Show")
  const pencil = () => panel.querySelector(".dp-show [data-action=edit-name]")

  pencil().click()
  await settle(panel)
  const input = panel.querySelector("form.dp-inline [name=name]")
  assert.equal(input.getAttribute("aria-label"), "Name")
  assert.equal(document.activeElement, input)

  await click(panel, panel.querySelector("form.dp-inline"), "Cancel")
  assert.equal(document.activeElement, pencil())
})

test("edits an association in place", async () => {
  const panel = await mount("/api/users", {
    inlineEdit: true,
    fieldConfig: {
      manager: { association: { src: "/api/users" } },
      teams: { association: { src: "/api/teams", input: "list" } },
    },
  })
  await click(panel, rows(panel)[1], "Show")
  const form = () => panel.querySelector("form.dp-inline")

  panel.querySelector(".dp-show [data-action=edit-manager]").click()
  await settle(panel)
  const select = form().querySelector("select[name=manager]")
  assert.equal(document.activeElement, select)
  select.value = "3"
  await submit(panel, form())
  assert.deepEqual(mock.calls.findLast((call) => call.method === "PATCH").body, { manager_id: 3 })

  // A group of checkboxes gives the focus to a box: the first one that it has at that time.
  panel.querySelector(".dp-show [data-action=edit-teams]").click()
  await settle(panel)
  const boxes = [...form().querySelectorAll("input[type=checkbox]")]
  assert.equal(boxes.length, 4)
  assert.ok(boxes.includes(document.activeElement))
})

test("does not start a long press when the finger moves", async (t) => {
  HTMLElement.prototype.showPopover = function () {
    this.dataset.open = ""
  }
  HTMLElement.prototype.hidePopover = function () {
    delete this.dataset.open
  }
  t.after(() => {
    delete HTMLElement.prototype.showPopover
    delete HTMLElement.prototype.hidePopover
  })

  const panel = await mount("/api/users", { compact: true })
  const show = button(rows(panel)[0], "Show")
  const touch = (type, y) =>
    show.dispatchEvent(
      new PointerEvent(type, { pointerType: "touch", bubbles: true, clientX: 5, clientY: y }),
    )

  touch("pointerdown", 5)
  touch("pointermove", 40)
  await wait(550)
  assert.equal("open" in panel.querySelector(":scope > .dp-tip").dataset, false)
  touch("pointerup", 40)
})

test("keeps a value that is none of the choices of its field", async () => {
  mock.api = createMockApi()
  mock.api.users[1].status = "retired"
  const panel = await mount("/api/plain/users?limit=5", {
    schema: false,
    fieldConfig: {
      status: {
        options: [
          { value: "online", label: "On" },
          { value: "", label: "None" },
        ],
      },
    },
  })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const select = form.querySelector("select[name=status]")
  assert.deepEqual(
    [...select.options].map((option) => text(option)),
    ["retired", "On", "None"],
  )
  assert.equal(select.value, "")

  fill(form, "name", "Bobby")
  await submit(panel, form)
  assert.deepEqual(mock.calls.findLast((call) => call.method !== "GET").body, { name: "Bobby" })
})

test("asks in a dialog of its own before it deletes a record", async () => {
  const panel = await mount("/api/users", { confirm: null })
  const question = () => panel.querySelector(":scope > dialog.dp-confirm")
  const writes = () => mock.calls.filter((call) => call.method === "DELETE").length

  const remove = button(rows(panel)[1], "Delete")
  remove.focus()
  remove.click()
  await settle(panel)
  assert.equal(question().getAttribute("role"), "alertdialog")
  assert.equal(question().open, true)
  assert.match(text(question()), /Are you sure you want to delete this record\?/)
  assert.ok(document.activeElement === button(question(), "Cancel"), "a slip does not delete")

  // No: nothing goes to the API.
  button(question(), "Cancel").click()
  await settle(panel)
  assert.ok(!question())
  assert.equal(writes(), 0)

  // The Escape key closes the dialog, which is a "no" too.
  remove.click()
  await settle(panel)
  question().close()
  await settle(panel)
  assert.ok(!question())
  assert.equal(writes(), 0)

  remove.click()
  await settle(panel)
  button(question(), "Delete").click()
  await settle(panel)
  assert.ok(!question())
  assert.equal(sent(-2), "DELETE /api/users/2")
})

test("asks the question of an action in the dialog, with the name of the action", async () => {
  const panel = await mount("/api/users", {
    confirm: null,
    memberActions: [{ name: "promote", label: "Make admin", inline: true, confirm: "Sure?" }],
  })

  button(rows(panel)[1], "Make admin").click()
  await settle(panel)
  const question = panel.querySelector(":scope > dialog.dp-confirm")
  assert.match(text(question), /^Sure\?/)
  assert.ok(document.activeElement === button(question, "Make admin"))

  button(question, "Make admin").click()
  await settle(panel)
  assert.equal(mock.calls.findLast((call) => call.method === "POST").path, "/api/users/2/promote")
})

test("gives the question to the function of the page, when there is one", async () => {
  const asked = []
  const panel = await mount("/api/users", {
    selectable: true,
    confirm: async (message, context) => {
      asked.push([message, context.action, context.records.map((record) => record.id)])
      return false
    },
  })

  await click(panel, rows(panel)[1], "Delete")
  assert.ok(!panel.querySelector("dialog"))
  assert.deepEqual(asked, [["Are you sure you want to delete this record?", "delete", [2]]])
  assert.equal(mock.calls.filter((call) => call.method === "DELETE").length, 0)
})

import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

import {
  button,
  change,
  click,
  createMockApi,
  fetch,
  fill,
  hold,
  mock,
  mount,
  place,
  rows,
  sent,
  settle,
  submit,
  text,
  tick,
} from "../support/panel.js"

// A node in an `assert.equal` that fails takes a minute to print.
const none = (node, message = undefined) => assert.ok(node === null, message)
const all = (root, selector) => [...root.querySelectorAll(selector)]
const texts = (root, selector) => all(root, selector).map(text)
// The addresses that the panel asked for, with no query.
const gets = () =>
  mock.calls.filter((call) => call.method === "GET").map((call) => call.path.split("?")[0])
const writes = () =>
  mock.calls
    .filter((call) => !["GET", "OPTIONS"].includes(call.method))
    .map((call) => `${call.method} ${call.path}`)

// The view of a record below its row, and the dialog of a record.
const below = (panel) => panel.querySelector(".dp-view-row .dp-show")
const dialog = (panel) => panel.querySelector(":scope > dialog.dp-show-dialog")
// The value of a field in a detail view, by the label of the field.
function valueOf(view, label) {
  const term = all(view, "dt").find((item) => text(item) === label)
  if (!term) {
    return null
  }

  // The pencil of a value has words that are not the value.
  const value = term.nextElementSibling.cloneNode(true)
  value.querySelectorAll("button").forEach((item) => item.remove())

  return text(value)
}

const EMAILS = { emails: { association: { src: "/api/emails", foreignKey: "user_id" } } }
const named = (panel) => (panel.id = "users")

afterEach(() => history.replaceState(null, "", "/"))

test("shows the values of a record in sections, with a side panel", async () => {
  const panel = await mount("/api/users", {
    showFields: ["login", "name", { Account: ["age", "balance"] }],
    showSide: ["id", "created_at"],
  })

  await click(panel, rows(panel)[1], "Show")
  const view = below(panel)
  const main = all(view, ".dp-detail-main > .dp-section")
  assert.equal(main.length, 2)
  none(main[0].querySelector(".dp-section-title"), "the first fields have no title")
  assert.deepEqual(texts(main[0], "dt"), ["Login", "Name"])
  assert.equal(text(main[1].querySelector(".dp-section-title")), "Account")
  assert.deepEqual(texts(main[1], "dt"), ["Age", "Balance"])
  // A section with a title is a group that has the title as its name.
  assert.equal(main[1].getAttribute("role"), "group")
  assert.equal(
    main[1].getAttribute("aria-labelledby"),
    main[1].querySelector(".dp-section-title").id,
  )
  assert.equal(main[0].hasAttribute("role"), false)

  const side = all(view, ".dp-detail-side > .dp-section")
  assert.equal(side.length, 1)
  assert.equal(text(side[0].querySelector(".dp-section-title")), "Meta")
  assert.deepEqual(texts(side[0], "dt"), ["ID", "Created At"])
  assert.ok(view.querySelector(".dp-detail-body").classList.contains("dp-detail-sided"))
  none(view.querySelector("[role=tablist]"), "no tabs with no field that has one")
})

test("has one section, and no side panel, with no such options", async () => {
  const panel = await mount("/api/users")

  await click(panel, rows(panel)[1], "Show")
  const view = below(panel)
  assert.equal(all(view, ".dp-section").length, 1)
  none(view.querySelector(".dp-detail-side"))
  assert.equal(view.querySelector(".dp-detail-body").classList.contains("dp-detail-sided"), false)
  assert.equal(valueOf(view, "Login"), "bob2")
})

test("says in the detail view that a value is not there", async () => {
  const panel = await mount("/api/users", { listFields: ["login", "manager", "status"] })

  await click(panel, rows(panel)[0], "Show")
  const view = below(panel)
  assert.equal(valueOf(view, "Manager"), "Empty")
  assert.ok(
    all(view, "dt")
      .find((item) => text(item) === "Manager")
      .nextElementSibling.querySelector(".dp-blank"),
  )
  // The first user has no status. That choice has a label.
  assert.equal(valueOf(view, "Status"), "Unknown")
  // A box that is not checked is a value.
  assert.equal(valueOf(view, "Is Admin"), "")
  // The table has an empty cell.
  assert.equal(text(rows(panel)[0].querySelectorAll("td")[1]), "")
  none(rows(panel)[0].querySelector(".dp-blank"))

  // A choice with no label for no value is not there.
  const other = await mount("/api/users", {
    fieldConfig: { status: { options: [{ value: "online", label: "Online" }] } },
  })
  await click(other, rows(other)[0], "Show")
  assert.equal(valueOf(below(other), "Status"), "Empty")
  await click(other, rows(other)[1], "Show")
  assert.equal(valueOf(all(other, ".dp-view-row .dp-show")[1], "Status"), "Online")
})

test("gives the panel of a field a section with its title", async () => {
  const panel = await mount("/api/users", {
    showFields: ["login", "emails", { Teams: ["teams"] }, { "Mail of the user": ["emails"] }],
    fieldConfig: EMAILS,
  })

  await click(panel, rows(panel)[1], "Show")
  const sections = all(below(panel), ".dp-detail-main > .dp-section")
  // The values of the first fields, the panel of the emails, then the section of the teams.
  // A field is in one section.
  assert.deepEqual(
    sections.map((section) => text(section.querySelector(".dp-section-title") ?? section)),
    ["Login bob2", "Emails", "Teams"],
  )
  const nested = sections[1].querySelector(":scope > .dp-nested > data-panel")
  assert.ok(nested)
  assert.equal(text(nested.querySelector(".dp-title")), "", "the section has the title")
  assert.equal(rows(nested).length, 2)
})

test("gives the title of a section of one panel to that panel", async () => {
  const panel = await mount("/api/users", {
    showFields: ["login", { "Mail of the user": ["emails"] }],
    fieldConfig: EMAILS,
  })

  await click(panel, rows(panel)[1], "Show")
  assert.deepEqual(texts(below(panel), ".dp-section-title"), ["Mail of the user"])
})

test("gives a tab to a panel, and loads its records when the tab opens", async () => {
  const panel = await mount("/api/users", { showTabs: ["emails"], fieldConfig: EMAILS })

  await click(panel, rows(panel)[1], "Show")
  const view = below(panel)
  const tabs = all(view, "[role=tablist] > [role=tab]")
  const panels = all(view, ":scope > .dp-detail > [role=tabpanel]")
  assert.deepEqual(tabs.map(text), ["Details", "Emails"])
  assert.deepEqual(
    tabs.map((tab) => tab.getAttribute("aria-selected")),
    ["true", "false"],
  )
  assert.deepEqual(
    tabs.map((tab) => tab.tabIndex),
    [0, -1],
  )
  assert.deepEqual(
    tabs.map((tab) => tab.getAttribute("aria-controls")),
    panels.map((item) => item.id),
  )
  assert.deepEqual(
    panels.map((item) => item.getAttribute("aria-labelledby")),
    tabs.map((tab) => tab.id),
  )
  assert.deepEqual(
    panels.map((item) => item.hidden),
    [false, true],
  )
  none(view.querySelector("dt + dd data-panel"), "the field has no value in the sections")
  assert.equal(valueOf(view, "Emails"), null)
  assert.deepEqual(gets(), ["/api/users"], "a tab that did not open asks for nothing")

  tabs[1].click()
  await settle(panel)
  assert.equal(sent(), "GET /api/emails?user_id=2")
  assert.deepEqual(
    panels.map((item) => item.hidden),
    [true, false],
  )
  assert.equal(tabs[1].getAttribute("aria-selected"), "true")
  const nested = panels[1].querySelector("data-panel")
  assert.equal(rows(nested).length, 2)
  assert.equal(text(nested.querySelector(".dp-title")), "", "the tab has the title")

  // The panel of a tab stays when another tab shows.
  const count = mock.calls.length
  tabs[0].click()
  await settle(panel)
  tabs[1].click()
  await settle(panel)
  assert.ok(panels[1].querySelector("data-panel") === nested)
  assert.equal(mock.calls.length, count)
})

test("moves from tab to tab with the arrow keys", async () => {
  const panel = await mount("/api/users", { showTabs: ["emails"], fieldConfig: EMAILS })
  await click(panel, rows(panel)[1], "Show")
  const list = below(panel).querySelector("[role=tablist]")
  const tabs = all(list, "[role=tab]")
  const key = async (name) => {
    const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })
    document.activeElement.dispatchEvent(event)
    await settle(panel)

    return event.defaultPrevented
  }
  const selected = () => tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true")

  tabs[0].focus()
  assert.equal(await key("ArrowRight"), true)
  assert.equal(selected(), 1)
  assert.ok(document.activeElement === tabs[1])
  // After the last tab comes the first one.
  await key("ArrowRight")
  assert.equal(selected(), 0)
  await key("ArrowLeft")
  assert.equal(selected(), 1)
  await key("Home")
  assert.equal(selected(), 0)
  await key("End")
  assert.equal(selected(), 1)
  assert.ok(document.activeElement === tabs[1])
  assert.equal(await key("a"), false, "another key is for the page")
  assert.equal(selected(), 1)
})

test("has a list of the tabs for a narrow view", async () => {
  const panel = await mount("/api/users", { showTabs: ["emails"], fieldConfig: EMAILS })
  await click(panel, rows(panel)[1], "Show")
  const view = below(panel)
  const list = view.querySelector("select.dp-tabs-select")
  assert.deepEqual(texts(list, "option"), ["Details", "Emails"])
  assert.equal(list.getAttribute("aria-label"), "Section")

  await change(panel, list, "emails")
  assert.equal(view.querySelector("[role=tab][aria-selected=true]").dataset.tab, "emails")
  assert.equal(sent(), "GET /api/emails?user_id=2")

  await change(panel, list, "")
  assert.equal(text(view.querySelector("[role=tab][aria-selected=true]")), "Details")
})

test("starts at the first tab when the view opens again", async () => {
  const panel = await mount("/api/users", { showTabs: ["emails"], fieldConfig: EMAILS })
  await click(panel, rows(panel)[1], "Show")
  below(panel).querySelectorAll("[role=tab]")[1].click()
  await settle(panel)

  await click(panel, rows(panel)[1], "Show")
  await click(panel, rows(panel)[1], "Show")
  assert.equal(text(below(panel).querySelector("[role=tab][aria-selected=true]")), "Details")
  none(below(panel).querySelector("data-panel"))
})

test("shows a record in a dialog, one at a time", async () => {
  const panel = await mount("/api/users", { showModal: true, recordTitle: "User" })

  const show = button(rows(panel)[1], "Show")
  show.focus()
  show.click()
  await settle(panel)
  const shown = dialog(panel)
  assert.ok(shown.open)
  none(panel.querySelector(".dp-view-row"), "no view below the row")
  assert.equal(shown.getAttribute("aria-label"), "Show User")
  assert.equal(text(shown.querySelector(".dp-view-title")), "Show User")
  assert.equal(valueOf(shown, "Login"), "bob2")
  assert.deepEqual(
    all(shown, ".dp-view-head button").map((item) => item.dataset.action),
    ["edit", "delete", "menu", "promote", "close"],
    "the actions of the record, then the button that closes",
  )
  assert.equal(shown.style.getPropertyValue("--dp-show-width"), "")
  assert.deepEqual(gets(), ["/api/users"], "the list has all of the record")

  // The dialog of another record takes the place of this one.
  panel._openRecord(3)
  await settle(panel)
  assert.equal(panel.querySelectorAll(":scope > dialog.dp-show-dialog").length, 1)
  assert.equal(valueOf(dialog(panel), "Login"), "carol3")

  // The focus goes back to the row of the record.
  button(dialog(panel), "Close").focus()
  await click(panel, dialog(panel), "Close")
  none(dialog(panel))
  none(panel.querySelector(".dp-view-row"))
  assert.ok(document.activeElement === button(rows(panel)[2], "Show"))
})

test("gives the dialog the width of the page's choice, and the title of the record", async () => {
  const panel = await mount("/api/users", {
    showModal: { width: "48em" },
    showTitle: "name",
    recordTitle: "User",
  })

  await click(panel, rows(panel)[1], "Show")
  assert.equal(dialog(panel).style.getPropertyValue("--dp-show-width"), "48em")
  assert.equal(text(dialog(panel).querySelector(".dp-view-title")), "Bob Jones")
  assert.equal(dialog(panel).getAttribute("aria-label"), "Bob Jones")

  // The form has its own title.
  await click(panel, dialog(panel), "Edit")
  assert.equal(text(dialog(panel).querySelector(".dp-view-title")), "Edit User")
})

test("makes the title of a record with a function, also below the row", async () => {
  const panel = await mount("/api/users", {
    recordTitle: "User",
    showTitle: (record) => `${record.name} (${record.login})`,
  })

  await click(panel, rows(panel)[1], "Show")
  assert.equal(text(below(panel).querySelector(".dp-view-title")), "Bob Jones (bob2)")
  // A record with no such value has the title of every record.
  panel.config = { ...panel.config, showTitle: "missing" }
  await settle(panel)
  await click(panel, rows(panel)[1], "Show")
  assert.equal(text(below(panel).querySelector(".dp-view-title")), "Show User")
})

test("edits the record in the dialog, and shows its values again", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/users", { showModal: true })
  await click(panel, rows(panel)[1], "Show")

  const edit = button(dialog(panel), "Edit")
  edit.focus()
  edit.click()
  await settle(panel)
  const form = dialog(panel).querySelector("form")
  assert.ok(form)
  none(panel.querySelector(".dp-view-row"), "the form is not below the row")
  assert.deepEqual(
    all(dialog(panel), ".dp-view-head button").map((item) => item.dataset.action),
    ["close"],
  )

  fill(form, "name", "Robert")
  form.querySelector("[name=name]").focus()
  // The answer of the write has the record: the dialog shows it before the list comes.
  const release = hold((call) => call.method === "GET")
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  await tick(panel, 10)
  const early = valueOf(dialog(panel), "Name")
  release()
  await settle(panel)
  assert.equal(early, "Robert")
  assert.deepEqual(writes(), ["PATCH /api/users/2"])
  assert.ok(dialog(panel).open, "the dialog stays")
  none(dialog(panel).querySelector("form"))
  assert.equal(valueOf(dialog(panel), "Name"), "Robert")
  assert.ok(document.activeElement === button(dialog(panel), "Edit"))

  // Cancel goes back to the values too. So does the Escape key, and the dialog stays open.
  await click(panel, dialog(panel), "Edit")
  await click(panel, dialog(panel), "Cancel")
  none(dialog(panel).querySelector("form"))
  assert.equal(valueOf(dialog(panel), "Name"), "Robert")

  await click(panel, dialog(panel), "Edit")
  const escape = new Event("cancel", { cancelable: true })
  dialog(panel).dispatchEvent(escape)
  await settle(panel)
  assert.equal(escape.defaultPrevented, true)
  none(dialog(panel).querySelector("form"))
  assert.ok(dialog(panel).open)

  // With the values, the key closes the dialog: the browser does that.
  const again = new Event("cancel", { cancelable: true })
  dialog(panel).dispatchEvent(again)
  assert.equal(again.defaultPrevented, false)
  dialog(panel).close()
  await settle(panel)
  none(dialog(panel))
  mock.api = null
})

test("waits for the list when the answer of a save is not the record", async () => {
  mock.api = createMockApi()
  // An API that answers a write with a part of the record, and no key.
  const partial = async (url, init) => {
    const response = await fetch(url, init)
    if (init.method !== "PATCH") {
      return response
    }

    const body = JSON.stringify({ name: "Not the record" })
    return { ok: true, status: 200, statusText: "OK", text: async () => body }
  }
  const panel = await mount("/api/users", { showModal: true, fetch: partial })
  await click(panel, rows(panel)[1], "Show")
  await click(panel, dialog(panel), "Edit")

  const form = dialog(panel).querySelector("form")
  fill(form, "name", "Robert")
  const release = hold((call) => call.method === "GET")
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  await tick(panel, 10)
  const early = valueOf(dialog(panel), "Name")
  release()
  await settle(panel)
  assert.equal(early, "Bob Jones")
  assert.equal(valueOf(dialog(panel), "Name"), "Robert")
  mock.api = null
})

test("closes the dialog with its form when the user closes it", async () => {
  const panel = await mount("/api/users", { showModal: true })
  await click(panel, rows(panel)[1], "Show")
  await click(panel, dialog(panel), "Edit")

  await click(panel, dialog(panel), "Close")
  none(dialog(panel))
  none(panel.querySelector(".dp-view-row"), "the form does not go below the row")
  assert.deepEqual(writes(), [])
})

test("keeps the form of a row below the row", async () => {
  const panel = await mount("/api/users", { showModal: true })

  await click(panel, rows(panel)[1], "Edit")
  assert.ok(panel.querySelector(".dp-view-row .dp-edit form"))
  none(dialog(panel))
})

test("puts the record of the dialog in the address of the page", async () => {
  history.replaceState(null, "", "/people?tab=2")
  const entries = history.length
  const panel = await mount("/api/users", { showModal: true, urlState: true }, named)

  await click(panel, rows(panel)[1], "Show")
  assert.equal(location.search, "?tab=2&users.show=2")
  await click(panel, dialog(panel), "Edit")
  assert.equal(location.search, "?tab=2&users.show=2")
  await click(panel, dialog(panel), "Close")
  assert.equal(location.search, "?tab=2")
  assert.equal(history.length, entries)

  // A record below its row is not in the address.
  const plain = await mount("/api/users", { urlState: "plain" })
  await click(plain, rows(plain)[1], "Show")
  assert.equal(location.search, "?tab=2")
})

test("opens the record that the address of the page names", async () => {
  history.replaceState(null, "", "/people?users.show=3")
  const panel = await mount("/api/users", { showModal: true, urlState: true }, named)

  assert.ok(dialog(panel).open)
  assert.equal(valueOf(dialog(panel), "Login"), "carol3")
  assert.deepEqual(gets(), ["/api/users"], "the list has the record")
  assert.equal(location.search, "?users.show=3")

  // The list can load again: the record stays.
  await panel.refresh()
  await settle(panel)
  assert.equal(valueOf(dialog(panel), "Login"), "carol3")
  assert.equal(location.search, "?users.show=3")
})

test("keeps the record of the address while the list loads", async () => {
  history.replaceState(null, "", "/people?users.show=3")
  const release = hold((call) => call.method === "GET")
  const panel = place("/api/users", { showModal: true, urlState: true, clientSide: true }, named)
  await tick(panel, 10)
  // The search box writes the address before the list is there.
  panel._saveUrl()
  const early = location.search
  release()
  await settle(panel)

  assert.equal(early, "?users.show=3")
  assert.ok(dialog(panel).open)
  assert.equal(valueOf(dialog(panel), "Login"), "carol3")
  assert.equal(location.search, "?users.show=3")
})

test("opens a record of the address that is not on the page", async () => {
  mock.api = createMockApi()
  history.replaceState(null, "", "/people?users.show=23")
  const panel = await mount(
    "/api/users",
    { showModal: true, urlState: true, inlineEdit: true, pagination: { pageSize: 4 } },
    named,
  )

  assert.equal(rows(panel).length, 4)
  assert.equal(sent(), "GET /api/users/23")
  assert.ok(dialog(panel).open)
  assert.equal(valueOf(dialog(panel), "Login"), "erin23")
  assert.equal(location.search, "?users.show=23")
  // The key is the number that the list would give.
  assert.equal(panel._opened, 23)

  // The form of the dialog writes to the record.
  await click(panel, dialog(panel), "Edit")
  fill(dialog(panel).querySelector("form"), "name", "Walter")
  await submit(panel, dialog(panel).querySelector("form"))
  assert.deepEqual(writes(), ["PATCH /api/users/23"])
  assert.ok(dialog(panel).open)
  assert.equal(valueOf(dialog(panel), "Name"), "Walter", "the record loads again")

  // A value changes in place.
  const age = () => dialog(panel).querySelector('dd[data-inline="age"]')
  age().querySelector("[data-action=edit-age]").click()
  await settle(panel)
  const input = dialog(panel).querySelector("form.dp-inline")
  fill(input, "age", "77")
  await submit(panel, input)
  assert.deepEqual(writes().slice(1), ["PATCH /api/users/23"])
  assert.equal(valueOf(dialog(panel), "Age"), "77")
  none(dialog(panel).querySelector("form.dp-inline"))
  assert.ok(dialog(panel).open)

  // The list loads again, and the record with it. The ids of the dialog stay.
  const before = mock.calls.length
  const id = panel._idOf(23)
  await panel.refresh()
  await settle(panel)
  assert.equal(panel._idOf(23), id)
  assert.deepEqual(gets().slice(-2).sort(), ["/api/users", "/api/users/23"])
  assert.ok(mock.calls.length > before)
  assert.ok(dialog(panel).open)

  await click(panel, dialog(panel), "Delete")
  assert.deepEqual(writes().slice(2), ["DELETE /api/users/23"])
  none(dialog(panel))
  assert.equal(location.search, "")
  mock.api = null
})

test("shows the record of the address while it loads, and says when it does not", async () => {
  history.replaceState(null, "", "/people?users.show=999")
  const panel = await mount(
    "/api/users",
    { showModal: true, urlState: true, pagination: { pageSize: 4 } },
    named,
  )

  assert.ok(dialog(panel).open)
  assert.equal(sent(), "GET /api/users/999")
  assert.ok(dialog(panel).querySelector("[role=alert]"))
  none(dialog(panel).querySelector("dl"))
  assert.deepEqual(
    all(dialog(panel), ".dp-view-head button").map((item) => item.dataset.action),
    ["close"],
    "no record, so nothing to do with it",
  )

  const release = hold((call) => call.path === "/api/users/999")
  button(dialog(panel), "Try again").click()
  await tick(panel)
  assert.ok(dialog(panel).querySelector(".dp-loading[role=status]"))
  release()
  await settle(panel)
  assert.ok(dialog(panel).querySelector("[role=alert]"))

  await click(panel, dialog(panel), "Close")
  none(dialog(panel))
  assert.equal(location.search, "")
})

test("opens no record of the address with no dialog for it", async () => {
  history.replaceState(null, "", "/people?users.show=3")
  const panel = await mount("/api/users", { urlState: true }, named)

  none(dialog(panel))
  none(panel.querySelector(".dp-view-row"))
  assert.deepEqual(gets(), ["/api/users"])
  assert.equal(location.search, "", "the parameter is the panel's, and it names nothing")
})

test("keeps the dialog of a record that leaves the page of the list", async () => {
  const panel = await mount("/api/users", { showModal: true, pagination: { pageSize: 4 } })
  await click(panel, rows(panel)[1], "Show")
  assert.deepEqual(gets(), ["/api/users"])

  // The next page of the list does not have the record.
  panel._wantPage = 2
  await panel.refresh()
  await settle(panel)
  assert.equal(text(rows(panel)[0].querySelector("td")), "5")
  assert.ok(dialog(panel).open)
  assert.equal(valueOf(dialog(panel), "Login"), "bob2")
  assert.equal(gets().at(-1), "/api/users/2", "the dialog asks for its record")

  // The list has the record again: the dialog shows what the list has.
  panel._wantPage = 1
  await panel.refresh()
  await settle(panel)
  assert.equal(panel._full.has(2), false)
  assert.equal(valueOf(dialog(panel), "Login"), "bob2")
})

test("loads the record of the dialog again when the server says that it changed", async () => {
  history.replaceState(null, "", "/people?users.show=23")
  const panel = await mount(
    "/api/users",
    { showModal: true, urlState: true, pagination: { pageSize: 4 } },
    named,
  )
  const before = gets().length

  await panel._liveOne("23", null)
  await settle(panel)
  assert.deepEqual(gets().slice(before), ["/api/users/23"])
  // A record that the panel does not show needs nothing.
  await panel._liveOne("24", null)
  await settle(panel)
  assert.deepEqual(gets().slice(before), ["/api/users/23"])
})

test("runs an action of the dialog on a record that is not on the page", async () => {
  mock.api = createMockApi()
  history.replaceState(null, "", "/people?users.show=23")
  const ran = []
  const panel = await mount(
    "/api/users",
    {
      showModal: true,
      urlState: true,
      pagination: { pageSize: 4 },
      memberActions: [
        { name: "greet", label: "Greet", run: ({ record }) => ran.push(record.login) },
      ],
    },
    named,
  )

  await click(panel, dialog(panel), "Greet")
  assert.deepEqual(ran, ["erin23"])
  assert.ok(dialog(panel).open)
  mock.api = null
})

// An API that changes what it answers for one path.
const answering = (matches, change) => async (url, init) => {
  const response = await fetch(url, init)
  const { pathname } = new URL(url, "http://localhost:8080/")
  if (init.method !== "GET" || !matches(pathname)) {
    return response
  }

  const body = JSON.stringify(change(JSON.parse(await response.text())))
  return { ok: true, status: 200, statusText: "OK", text: async () => body }
}

test("keeps the form of the dialog when the list loads again without its record", async () => {
  const panel = await mount("/api/users", { showModal: true, pagination: { pageSize: 4 } })
  await click(panel, rows(panel)[1], "Show")
  await click(panel, dialog(panel), "Edit")
  fill(dialog(panel).querySelector("form"), "name", "DRAFT")

  // The next page of the list does not have the record.
  panel._wantPage = 2
  await panel.refresh()
  await settle(panel)
  const form = dialog(panel).querySelector("form")
  assert.ok(form, "the form stays")
  assert.equal(form.querySelector("[name=name]").value, "DRAFT")
  assert.equal(gets().includes("/api/users/2"), false, "a form takes no newer record")

  // The values of the record come again when the form closes.
  await click(panel, dialog(panel), "Cancel")
  assert.equal(gets().at(-1), "/api/users/2")
  assert.equal(valueOf(dialog(panel), "Name"), "Bob Jones")
})

test("loads the record again when a form of the dialog had nothing to save", async () => {
  const panel = await mount("/api/users", { showModal: true, pagination: { pageSize: 4 } })
  await click(panel, rows(panel)[1], "Show")
  await click(panel, dialog(panel), "Edit")
  panel._wantPage = 2
  await panel.refresh()
  await settle(panel)
  const before = gets().length

  await submit(panel, dialog(panel).querySelector("form"))
  assert.deepEqual(writes(), [])
  assert.deepEqual(gets().slice(before), ["/api/users/2"])
  assert.equal(valueOf(dialog(panel), "Name"), "Bob Jones")
})

test("keeps the input of one value when the list loads again without its record", async () => {
  const panel = await mount("/api/users", {
    showModal: true,
    inlineEdit: true,
    pagination: { pageSize: 4 },
  })
  await click(panel, rows(panel)[1], "Show")
  dialog(panel).querySelector('dd[data-inline="name"] [data-action=edit-name]').click()
  await settle(panel)
  fill(dialog(panel).querySelector("form.dp-inline"), "name", "DRAFT")

  panel._wantPage = 2
  await panel.refresh()
  await settle(panel)
  const input = dialog(panel).querySelector("form.dp-inline [name=name]")
  assert.ok(input, "the input stays")
  assert.equal(input.value, "DRAFT")
})

test("opens no record of the address that refuses to show", async () => {
  // The record of the list refuses.
  history.replaceState(null, "", "/people?users.show=3")
  const listed = answering(
    (path) => path === "/api/users",
    (body) => ({
      ...body,
      results: body.results.map((user) => (user.id === 3 ? { ...user, "can_show?": false } : user)),
    }),
  )
  const panel = await mount("/api/users", { showModal: true, urlState: true, fetch: listed }, named)
  none(dialog(panel))
  assert.equal(location.search, "")

  // The record that the API gives for the address refuses.
  history.replaceState(null, "", "/people?users.show=23")
  const away = answering(
    (path) => path === "/api/users/23",
    (user) => ({ ...user, "can_show?": false }),
  )
  const other = await mount(
    "/api/users",
    { showModal: true, urlState: true, pagination: { pageSize: 4 }, fetch: away },
    named,
  )
  assert.equal(gets().at(-1), "/api/users/23")
  none(dialog(other))
  assert.equal(location.search, "")

  // A list in the browser has the record on another page.
  history.replaceState(null, "", "/people?users.show=23")
  const every = answering(
    (path) => path === "/api/users",
    (body) => ({
      ...body,
      results: body.results.map((user) =>
        user.id === 23 ? { ...user, "can_show?": false } : user,
      ),
    }),
  )
  const local = await mount(
    "/api/users",
    {
      showModal: true,
      urlState: true,
      clientSide: true,
      pagination: { pageSize: 4 },
      fetch: every,
    },
    named,
  )
  none(dialog(local))
  assert.equal(location.search, "")
})

test("asks once for the record of the address", async () => {
  history.replaceState(null, "", "/people?users.show=23")
  await mount("/api/users", { showModal: true, urlState: true, pagination: { pageSize: 4 } }, named)

  assert.deepEqual(gets(), ["/api/users", "/api/users/23"])
})

test("shows a record that a change moved to another page of a list in the browser", async () => {
  const panel = await mount("/api/users", {
    showModal: true,
    clientSide: true,
    initialSort: "name",
    pagination: { pageSize: 4 },
  })
  await click(panel, rows(panel)[0], "Show")
  const id = panel._opened
  const before = mock.calls.length

  // The server says that the name changed: the record goes to the last page.
  await panel._liveOne(String(id), { name: "Zzzz" })
  await settle(panel)
  assert.equal(
    panel.records.some((record) => record.id === id),
    false,
  )
  assert.ok(dialog(panel).open)
  none(dialog(panel).querySelector(".dp-loading"))
  assert.equal(valueOf(dialog(panel), "Name"), "Zzzz")
  assert.equal(mock.calls.length, before, "the list in the browser has the record")
})

test("opens a record of the address from a list in the browser with no request", async () => {
  history.replaceState(null, "", "/people?users.show=23")
  const panel = await mount(
    "/api/users",
    { showModal: true, urlState: true, clientSide: true, pagination: { pageSize: 4 } },
    named,
  )

  assert.equal(valueOf(dialog(panel), "Login"), "erin23")
  assert.equal(gets().includes("/api/users/23"), false)
})

test("shows a value that the dialog saved for a record of another page", async () => {
  mock.api = createMockApi()
  const panel = await mount("/api/users", {
    showModal: true,
    inlineEdit: true,
    clientSide: true,
    initialSort: "name",
    pagination: { pageSize: 4 },
  })
  await click(panel, rows(panel)[0], "Show")
  await panel._liveOne(String(panel._opened), { name: "Zzzz" })
  await settle(panel)

  dialog(panel).querySelector('dd[data-inline="name"] [data-action=edit-name]').click()
  await settle(panel)
  const form = dialog(panel).querySelector("form.dp-inline")
  fill(form, "name", "Zora")
  // The list comes again after the save. The value must not wait for it.
  const release = hold((call) => call.method === "GET")
  let shown
  try {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    await tick(panel, 12)
    shown = valueOf(dialog(panel), "Name")
  } finally {
    release()
  }
  await settle(panel)
  mock.api = null
  assert.equal(shown, "Zora")
  assert.equal(valueOf(dialog(panel), "Name"), "Zora")
})

test("gives the menu of the dialog an id of its own", async () => {
  const panel = await mount("/api/users", { showModal: true })
  await click(panel, rows(panel)[1], "Show")

  const more = dialog(panel).querySelector(".dp-view-head [popovertarget]")
  const id = more.getAttribute("popovertarget")
  assert.equal(panel.querySelectorAll(`[id="${id}"]`).length, 1)
  assert.ok(dialog(panel).querySelector(`[id="${id}"]`), "the menu is in the dialog")
  assert.ok(rows(panel)[1].querySelector("[popovertarget]").getAttribute("popovertarget") !== id)
})

test("says in the dialog what an action of the dialog did", async () => {
  const panel = await mount("/api/users", {
    showModal: true,
    memberActions: [
      {
        name: "fail",
        label: "Fail",
        run: () => {
          throw new Error("No such luck")
        },
      },
    ],
  })
  await click(panel, rows(panel)[1], "Show")

  await click(panel, dialog(panel), "Fail")
  const alert = dialog(panel).querySelector(":scope > .dp-view > .dp-alert[role=alert]")
  assert.match(text(alert), /No such luck/)
  none(panel.querySelector(":scope > .dp-body > .dp-alert"), "not behind the dialog too")

  // The focus stays in the dialog when the message goes.
  button(alert, "Dismiss").focus()
  await click(panel, alert, "Dismiss")
  none(dialog(panel).querySelector(".dp-alert"))
  assert.ok(document.activeElement === button(dialog(panel), "Close"))

  // A message that is there when the dialog closes shows in the panel.
  await click(panel, dialog(panel), "Fail")
  await click(panel, dialog(panel), "Close")
  assert.match(text(panel.querySelector(":scope > .dp-body > .dp-alert")), /No such luck/)
})

test("waits for the record before it makes the title of the record", async () => {
  // The list has no name for each user. The record itself has it.
  const brief = answering(
    (path) => path === "/api/users",
    (body) => ({ ...body, results: body.results.map(({ name, ...user }) => user) }),
  )
  const config = {
    fetchRecord: true,
    fetch: brief,
    recordTitle: "User",
    showTitle: (record) => record.name.toUpperCase(),
  }
  const title = (view) => text(view.querySelector(".dp-view-title"))

  // The title during the load, and the title with the record.
  const titles = async (panel, view) => {
    const release = hold((call) => call.path === "/api/users/2")
    try {
      rows(panel)[1].querySelector("[data-action=show]").click()
      await tick(panel)
      return [title(view(panel))]
    } finally {
      release()
    }
  }

  const panel = await mount("/api/users", { ...config, showModal: true })
  const early = await titles(panel, dialog)
  await settle(panel)
  assert.deepEqual([...early, title(dialog(panel))], ["Show User", "BOB JONES"])

  // The view below a row waits too.
  const plain = await mount("/api/users", config)
  const first = await titles(plain, below)
  await settle(plain)
  assert.deepEqual([...first, title(below(plain))], ["Show User", "BOB JONES"])
})

test("starts a singular resource at its first tab after its form", async () => {
  const panel = await mount("/api/account", {
    showTabs: ["reports"],
    fieldConfig: {
      reports: {
        label: "Reports",
        type: "virtual",
        association: { kind: "hasMany", src: "/api/users", foreignKey: "manager_id" },
      },
    },
  })
  const selected = () => text(panel.querySelector("[role=tab][aria-selected=true]"))

  panel.querySelectorAll("[role=tab]")[1].click()
  await settle(panel)
  assert.equal(selected(), "Reports")
  await click(panel, panel.querySelector(":scope > .dp-header"), "Edit")
  await click(panel, panel, "Cancel")
  assert.equal(selected(), "Details")
})

test("closes the input of one value with the Escape key, and not the dialog", async () => {
  const panel = await mount("/api/users", { showModal: true, inlineEdit: true })
  await click(panel, rows(panel)[1], "Show")
  dialog(panel).querySelector('dd[data-inline="name"] [data-action=edit-name]').click()
  await settle(panel)

  // The browser closes a dialog for an Escape key that nothing took.
  const key = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
  dialog(panel).querySelector("form.dp-inline [name=name]").dispatchEvent(key)
  await settle(panel)
  assert.equal(key.defaultPrevented, true)
  none(dialog(panel).querySelector("form.dp-inline"))
  assert.equal(valueOf(dialog(panel), "Name"), "Bob Jones")
})

test("keeps the focus in the dialog", async () => {
  const panel = await mount("/api/users", { showModal: true, confirm: null })
  await click(panel, rows(panel)[1], "Show")
  const head = () => dialog(panel).querySelector(".dp-view-head")

  // The Edit button goes away with the values: the form takes the focus.
  button(head(), "Edit").focus()
  await click(panel, head(), "Edit")
  assert.ok(document.activeElement === dialog(panel).querySelector("form [name=login]"))
  await click(panel, dialog(panel), "Cancel")

  // The panel behind the dialog cannot take the focus after a question.
  button(head(), "Delete").focus()
  await click(panel, head(), "Delete")
  const question = panel.querySelector(":scope > dialog.dp-confirm")
  button(question, "Cancel").focus()
  // The browser gives the focus back. This page does not.
  document.activeElement.blur()
  button(question, "Cancel").click()
  await settle(panel)
  assert.ok(dialog(panel).open)
  assert.ok(document.activeElement === button(head(), "Edit"))
})

test("opens no record for a text of the address that is no key", async () => {
  for (const want of ["..", "."]) {
    history.replaceState(null, "", `/people?users.show=${want}`)
    const panel = await mount("/api/users", { showModal: true, urlState: true }, named)
    none(dialog(panel))
    assert.deepEqual(gets(), ["/api/users"], want)
  }

  // A record with no key is not the record that the text "null" names: the API tells if
  // it has a record with that key.
  history.replaceState(null, "", "/people?users.show=null")
  const keyless = answering(
    (path) => path === "/api/users",
    (body) => ({
      ...body,
      results: body.results.map((user) => (user.id === 2 ? { ...user, id: null } : user)),
    }),
  )
  const panel = await mount(
    "/api/users",
    { showModal: true, urlState: true, fetch: keyless },
    named,
  )
  assert.equal(panel._opened, "null")
  assert.equal(gets().at(-1), "/api/users/null")
  assert.equal(valueOf(dialog(panel), "Login"), null)
})

test("closes the dialog of a record with no key when the list has it no more", async () => {
  const keyless = answering(
    (path) => path === "/api/users",
    (body) => ({
      ...body,
      results: body.results.map((user) => (user.id === 2 ? { ...user, id: null } : user)),
    }),
  )
  const panel = await mount("/api/users", {
    showModal: true,
    fetch: keyless,
    pagination: { pageSize: 4 },
  })
  await click(panel, rows(panel)[1], "Show")
  assert.equal(valueOf(dialog(panel), "Login"), "bob2")

  panel._wantPage = 2
  await panel.refresh()
  await settle(panel)
  none(dialog(panel))
})

test("moves from tab to tab with the arrow keys, also from right to left", async () => {
  const panel = await mount("/api/users", {
    showTabs: ["emails", "notes"],
    fieldConfig: {
      ...EMAILS,
      notes: {
        label: "Notes",
        type: "virtual",
        association: { kind: "hasMany", src: "/api/emails", foreignKey: "user_id" },
      },
    },
  })
  await click(panel, rows(panel)[1], "Show")
  const list = below(panel).querySelector("[role=tablist]")
  const selected = () => text(list.querySelector("[aria-selected=true]"))
  const press = async (key) => {
    list.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
    await settle(panel)
  }

  await press("ArrowRight")
  assert.equal(selected(), "Emails")
  await press("ArrowLeft")
  assert.equal(selected(), "Details")

  // The second tab is on the left of the first.
  list.style.direction = "rtl"
  await press("ArrowLeft")
  assert.equal(selected(), "Emails")
  await press("ArrowRight")
  assert.equal(selected(), "Details")
  await press("End")
  assert.equal(selected(), "Notes")
})

test("gives a panel of the side panel its own title", async () => {
  const panel = await mount("/api/users", {
    showSide: ["emails"],
    fieldConfig: {
      emails: { label: "Mail addresses", association: EMAILS.emails.association },
    },
  })

  await click(panel, rows(panel)[1], "Show")
  assert.deepEqual(texts(below(panel), ".dp-detail-side .dp-section-title"), ["Mail addresses"])
})

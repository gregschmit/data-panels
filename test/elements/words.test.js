import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

import { phrase, WORDS } from "../../src/core/words.js"
import {
  cells,
  change,
  count,
  defaults,
  footer,
  header,
  mock,
  mount,
  rows,
  settle,
  submit,
  text,
} from "../support/panel.js"

afterEach(() => delete defaults.words)

// Every entry of the table, with a mark in place of its words.
const MARKED = Object.fromEntries(Object.keys(WORDS).map((key) => [key, `«${key}»`]))

const escape = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
// The English of each entry that is text, with anything in the place of a value.
const ENGLISH = Object.entries(WORDS)
  .filter(([, value]) => typeof value === "string")
  .map(([key, value]) => [key, new RegExp(`^${escape(value).replace(/\\\{\w+\\\}/g, ".+")}$`)])

// The words of the panel that did not come from the table.
function english(panel) {
  const strings = []
  const visit = (node) => {
    if (node.nodeType === 3) {
      strings.push(node.textContent)
    }
    if (node.nodeType === 1) {
      for (const name of ["title", "aria-label", "placeholder", "data-tip"]) {
        if (node.hasAttribute(name)) {
          strings.push(node.getAttribute(name))
        }
      }
    }
    node.childNodes.forEach(visit)
  }
  visit(panel)

  return strings
    .map((string) => string.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .flatMap((string) =>
      ENGLISH.filter(([, pattern]) => pattern.test(string)).map(([key]) => `${key}: "${string}"`),
    )
}

const press = async (panel, root, action) => {
  const button = root.querySelector(`[data-action="${action}"]`)
  assert.ok(button, `no "${action}" button`)
  button.click()
  await settle(panel)
}

test("takes every word from the table of words", async () => {
  // The check finds the English words of a panel that has no table of its own.
  const plain = await mount("/api/users")
  assert.ok(english(plain).length > 20, "the check can see English words")
  plain.remove()

  const panel = await mount("/api/users", {
    words: MARKED,
    confirm: null,
    selectable: true,
    inlineEdit: true,
    autoRefreshSeconds: 600,
    filterFields: ["status", "is_admin", "login"],
    pagination: { pageSize: [5, 10] },
    help: "Hilfe",
    listFields: ["login", "name", "is_admin", "teams", "emails"],
    showFields: ["login", "name", "is_admin", "manager"],
    updateFields: ["login", "manager", "teams", "emails"],
    createFields: ["login", "manager", "teams", "emails"],
    fieldConfig: {
      is_admin: { format: { style: "text" } },
      manager: { association: { src: "/api/users", input: "search" } },
      teams: { association: { src: "/api/teams", create: {} } },
      emails: {
        association: { input: "form", src: "/api/emails", foreignKey: "user_id", panel: false },
      },
    },
    memberActions: [{ name: "promote", confirm: "Sicher?", batch: true }],
  })
  const check = (where) => assert.deepEqual(english(panel), [], where)

  check("the list")
  assert.equal(count(panel), "«countOf»")
  assert.equal(header(panel).querySelector(".dp-search").placeholder, "«search»")
  assert.equal(rows(panel)[0].querySelector("[data-action=show]").textContent.trim(), "«show»")

  // A selection, the filters and the help.
  await change(panel, rows(panel)[0].querySelector("td.dp-select input"), true)
  await press(panel, header(panel), "filter")
  await press(panel, header(panel), "help")
  check("the selection, the filters and the help")
  assert.match(text(panel.querySelector(".dp-batch")), /^«selected»/)
  await press(panel, panel.querySelector(".dp-help"), "close")

  // The detail view, and the input of one field in it.
  await press(panel, rows(panel)[1], "show")
  check("the detail view")
  await press(panel, panel.querySelector(".dp-show"), "edit-login")
  check("the input of one field")
  await press(panel, rows(panel)[1], "show")

  // A form, with an input that searches, a list with a New button, and a subform.
  await press(panel, rows(panel)[1], "edit")
  const form = panel.querySelector(".dp-edit form")
  check("the form")
  const sub = form.querySelector("[data-dp-sub=emails]")
  sub.querySelector(".dp-subform-add button").click()
  await settle(panel)
  sub.querySelector("[data-dp-item] .dp-btn.dp-danger").click()
  await settle(panel)
  check("the subform")
  assert.match(text(sub), /«toBeRemoved»/)
  assert.match(text(sub), /«undo»/)

  // The dialog of a new associated record.
  const create = [...form.querySelectorAll("button")].find(
    (button) => text(button) === "«newRecord»",
  )
  create.click()
  await settle(panel)
  const dialog = panel.querySelector(":scope > dialog.dp-create")
  await settle(dialog.querySelector("data-panel"))
  check("the dialog of a new associated record")
  assert.equal(dialog.getAttribute("aria-label"), "«newRecord»")
  assert.equal(text(dialog.querySelector("button[type=submit]")), "«create»")
  dialog.querySelector("form button[type=button].dp-button").click()
  await settle(panel)

  // The form of a new record.
  await press(panel, header(panel), "new")
  check("the form of a new record")
  assert.equal(text(panel.querySelector(".dp-new .dp-view-title")), "«newRecord»")

  // A question.
  await press(panel, rows(panel)[3], "delete")
  const question = panel.querySelector(":scope > dialog.dp-confirm")
  check("the question")
  assert.equal(text(question.querySelector("p")), "«deleteQuestion»")
  assert.equal(question.getAttribute("aria-label"), "«delete»")
  assert.equal(text(question.querySelector("[data-action=no]")), "«cancel»")
  question.querySelector("[data-action=no]").click()
  await settle(panel)

  // The footer.
  assert.match(text(footer(panel)), /«perPage»/)
  assert.equal(footer(panel).querySelector(".dp-jump").placeholder, "«page»")
})

test("says its messages with the words of the table", async () => {
  const panel = await mount("/api/users", {
    selectable: true,
    schema: false,
    fieldConfig: { age: { type: "integer" } },
    words: {
      deleteManyQuestion: ({ count }) => `${count} löschen?`,
      deleted: "{count} gelöscht.",
      mustBeWhole: "muss eine ganze Zahl sein",
      noRecords: "Keine Einträge.",
    },
    confirm: (message) => {
      asked.push(message)
      return true
    },
  })
  const asked = []

  await press(panel, rows(panel)[1], "edit")
  const form = panel.querySelector(".dp-edit form")
  form.querySelector("[name=age]").value = "1.5"
  await submit(panel, form)
  assert.equal(text(panel.querySelector(".dp-edit .dp-invalid-text")), "muss eine ganze Zahl sein")
  await press(panel, panel.querySelector(".dp-edit"), "close")

  await change(panel, rows(panel)[0].querySelector("td.dp-select input"), true)
  await change(panel, rows(panel)[1].querySelector("td.dp-select input"), true)
  await press(panel, panel.querySelector(".dp-batch"), "delete")
  assert.deepEqual(asked, ["2 löschen?"])
  assert.equal(text(panel.querySelector(".dp-alert-success span")), "2 gelöscht.")

  mock.api.users.length = 0
  await panel.refresh()
  await settle(panel)
  assert.equal(text(panel.querySelector("td.dp-empty")), "Keine Einträge.")
})

test("takes the words of every panel of the page, and those of one panel over them", async () => {
  defaults.words = { new: "Neu", refresh: "Neu laden" }
  const panel = await mount("/api/users", { words: { new: "Anlegen" } })

  assert.equal(text(header(panel).querySelector("[data-action=new]")), "Anlegen")
  assert.equal(text(header(panel).querySelector("[data-action=refresh]")), "Neu laden")
  assert.equal(text(rows(panel)[0].querySelector("[data-action=show]")), "Show")
})

test("gives its words and its locale to the panels inside it", async () => {
  const panel = await mount("/api/users", {
    locale: "de-DE",
    words: { new: "Neu", newRecord: "{record} anlegen", create: "Anlegen", true: "Ja" },
    listFields: ["login", "balance", "is_admin"],
    fieldConfig: {
      balance: { format: { minimumFractionDigits: 2 } },
      is_admin: { format: { style: "text" } },
      emails: {
        association: {
          kind: "hasMany",
          src: "/api/emails",
          foreignKey: "user_id",
          panel: { recordTitle: "E-Mail", listFields: ["email", "is_primary"] },
        },
      },
    },
  })

  // 2552.05 with the marks of Germany.
  const balances = rows(panel).map((row) => cells(row)[1])
  assert.ok(
    balances.some((balance) => /^\d{1,3}(\.\d{3})*,\d{2}$/.test(balance)),
    `a German number in ${balances.join(" ")}`,
  )
  assert.equal(cells(rows(panel)[0])[2], "Ja")

  await press(panel, rows(panel)[1], "show")
  const nested = panel.querySelector(".dp-nested data-panel")
  await settle(nested)
  await settle(panel)
  assert.equal(text(header(nested).querySelector("[data-action=new]")), "Neu")
  await press(nested, header(nested), "new")
  assert.equal(text(nested.querySelector(".dp-new .dp-view-title")), "E-Mail anlegen")
  assert.equal(text(nested.querySelector(".dp-new button[type=submit]")), "Anlegen")
})

test("uses its own words for an entry that is no text and no function", () => {
  const words = { save: {}, cancel: 7, close: "Fermer", count: ({ shown }) => `${shown} en tout` }

  assert.equal(phrase(words, "save"), "Save")
  assert.equal(phrase(words, "cancel"), "Cancel")
  assert.equal(phrase(words, "close"), "Fermer")
  assert.equal(phrase(words, "count", { shown: 3 }), "3 en tout")
})

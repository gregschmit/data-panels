import assert from "node:assert/strict"
import { afterEach, test } from "node:test"

import { phrase, phraseCount } from "../../src/core/words.js"
import de from "../../src/words/de.js"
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

// The English texts of the panel: a table of another language has an entry for each.
const TEXTS = Object.keys(de)
// A text as the table of the test says it: with a mark around it, and with no value in it.
const marked = (text) => `«${text.replace(/[{}]/g, "")}»`
// Every text of the panel, marked.
const MARKED = Object.fromEntries(TEXTS.map((text) => [text, marked(text)]))

const escape = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
// Each English text, with anything in the place of a value.
const ENGLISH = TEXTS.map((text) => [
  text,
  new RegExp(`^${escape(text).replace(/\\\{\w+\\\}/g, ".+")}$`),
])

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
    .flatMap((string) => ENGLISH.filter(([, pattern]) => pattern.test(string)).map(() => string))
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
  assert.equal(count(panel), marked("{shown} of {count} total"))
  assert.equal(header(panel).querySelector(".dp-search").placeholder, marked("Search"))
  assert.equal(text(rows(panel)[0].querySelector("[data-action=show]")), marked("Show"))

  // A selection, the filters and the help.
  await change(panel, rows(panel)[0].querySelector("td.dp-select input"), true)
  await press(panel, header(panel), "filter")
  await press(panel, header(panel), "help")
  check("the selection, the filters and the help")
  assert.ok(text(panel.querySelector(".dp-batch")).startsWith(marked("{count} selected")))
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
  assert.ok(text(sub).includes(marked("To be removed when you save.")))
  assert.ok(text(sub).includes(marked("Undo")))

  // The dialog of a new associated record.
  const create = [...form.querySelectorAll("button")].find(
    (button) => text(button) === marked("New {record}"),
  )
  create.click()
  await settle(panel)
  const dialog = panel.querySelector(":scope > dialog.dp-create")
  await settle(dialog.querySelector("data-panel"))
  check("the dialog of a new associated record")
  assert.equal(dialog.getAttribute("aria-label"), marked("New {record}"))
  assert.equal(text(dialog.querySelector("button[type=submit]")), marked("Create"))
  dialog.querySelector("form button[type=button].dp-button").click()
  await settle(panel)

  // The form of a new record.
  await press(panel, header(panel), "new")
  check("the form of a new record")
  assert.equal(text(panel.querySelector(".dp-new .dp-view-title")), marked("New {record}"))

  // A question.
  await press(panel, rows(panel)[3], "delete")
  const question = panel.querySelector(":scope > dialog.dp-confirm")
  check("the question")
  assert.equal(
    text(question.querySelector("p")),
    marked("Are you sure you want to delete this record?"),
  )
  assert.equal(question.getAttribute("aria-label"), marked("Delete"))
  assert.equal(text(question.querySelector("[data-action=no]")), marked("Cancel"))
  question.querySelector("[data-action=no]").click()
  await settle(panel)

  // The footer.
  assert.ok(text(footer(panel)).includes(marked("per page")))
  assert.equal(footer(panel).querySelector(".dp-jump").placeholder, marked("page"))
})

test("says its messages with the words of the table", async () => {
  const panel = await mount("/api/users", {
    selectable: true,
    schema: false,
    fieldConfig: { age: { type: "integer" } },
    words: {
      "Are you sure you want to delete {count} records?": ({ count }) => `${count} löschen?`,
      "Deleted {count} records.": "{count} gelöscht.",
      "must be a whole number": "muss eine ganze Zahl sein",
      "No records.": "Keine Einträge.",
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
  defaults.words = { New: "Neu", Refresh: "Neu laden" }
  const panel = await mount("/api/users", { words: { New: "Anlegen" } })

  assert.equal(text(header(panel).querySelector("[data-action=new]")), "Anlegen")
  assert.equal(text(header(panel).querySelector("[data-action=refresh]")), "Neu laden")
  assert.equal(text(rows(panel)[0].querySelector("[data-action=show]")), "Show")
})

test("gives its words and its locale to the panels inside it", async () => {
  const panel = await mount("/api/users", {
    locale: "de-DE",
    words: { New: "Neu", "New {record}": "{record} anlegen", Create: "Anlegen", True: "Ja" },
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

test("says the English text for an entry that is no text and no function", () => {
  const words = {
    Save: {},
    Cancel: 7,
    Close: "Fermer",
    "{shown} total": ({ shown }) => `${shown} en tout`,
  }

  assert.equal(phrase(words, "Save"), "Save")
  assert.equal(phrase(words, "Cancel"), "Cancel")
  assert.equal(phrase(words, "Close"), "Fermer")
  assert.equal(phrase(words, "{shown} total", { shown: 3 }), "3 en tout")
  assert.equal(phrase(null, "{shown} total", { shown: 3 }), "3 total")
  // A value that the panel does not give stays a mark, so the mistake shows.
  assert.equal(phrase(null, "{shown} of {count} total", { shown: 3 }), "3 of {count} total")
  // A name that every object has is no entry of a table, and no value.
  assert.equal(phrase({}, "constructor"), "constructor")
  assert.equal(phrase({}, "{constructor} {toString}", {}), "{constructor} {toString}")
})

test("has a form for one and a form for many in English, and one entry in a table", () => {
  const [one, many] = ["Deleted 1 record.", "Deleted {count} records."]

  assert.equal(phraseCount(null, one, many, { count: 1 }), "Deleted 1 record.")
  assert.equal(phraseCount(null, one, many, { count: 0 }), "Deleted 0 records.")
  assert.equal(phraseCount({}, one, many, { count: 2 }), "Deleted 2 records.")
  // The entry of a table is for every count.
  assert.equal(phraseCount({ [many]: "{count} gelöscht." }, one, many, { count: 1 }), "1 gelöscht.")
  const forms = { [many]: ({ count }) => (count === 1 ? "Einer weg." : `${count} weg.`) }
  assert.equal(phraseCount(forms, one, many, { count: 1 }), "Einer weg.")
  assert.equal(phraseCount(forms, one, many, { count: 5 }), "5 weg.")
})

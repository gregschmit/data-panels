// The options of the README that the other tests do not use.

import assert from "node:assert/strict"
import { test } from "node:test"

import {
  button,
  click,
  createMockApi,
  fetch,
  fill,
  footer,
  header,
  html,
  mock,
  mount,
  rows,
  sent,
  settle,
  submit,
  text,
} from "../support/panel.js"

test("removes the Show, Edit and Refresh actions that the configuration refuses", async () => {
  const panel = await mount("/api/users", {
    canShow: false,
    canUpdate: false,
    canRefresh: false,
    inlineEdit: true,
  })

  const row = rows(panel)[1]
  assert.equal(button(row, "Show"), undefined)
  assert.equal(button(row, "Edit"), undefined)
  assert.ok(button(row, "Delete"))
  assert.equal(button(header(panel), "Refresh"), undefined)
  assert.ok(button(header(panel), "New"))
})

test("edits no field in place when the panel cannot update", async () => {
  const panel = await mount("/api/users", { canUpdate: false, inlineEdit: true })

  await click(panel, rows(panel)[1], "Show")
  assert.equal(panel.querySelector(".dp-show [data-action^=edit-]"), null)
})

test("reads the permission of a record from the field that the configuration names", async () => {
  mock.api = createMockApi()
  mock.api.users[0].may_update = false
  mock.api.users[1].may_delete = false
  // The default field says the opposite, and must not count.
  mock.api.users[2]["can_update?"] = false
  const panel = await mount("/api/users", { actionPermissionField: "may_$action" })

  assert.equal(button(rows(panel)[0], "Edit"), undefined)
  assert.ok(button(rows(panel)[0], "Delete"))
  assert.ok(button(rows(panel)[1], "Edit"))
  assert.equal(button(rows(panel)[1], "Delete"), undefined)
  assert.ok(button(rows(panel)[2], "Edit"))
})

test("finds the errors of a response under the keys that the configuration names", async () => {
  const refuse = async (url, init) => {
    if (init.method !== "PATCH") {
      return fetch(url, init)
    }

    const body = { problems: { login: ["is taken"], general: ["The record is locked."] } }
    return { ok: false, status: 422, statusText: "", text: async () => JSON.stringify(body) }
  }
  const panel = await mount("/api/users", {
    fetch: refuse,
    errorsKey: "problems",
    nonFieldErrorKeys: ["general"],
  })

  await click(panel, rows(panel)[1], "Edit")
  const form = () => panel.querySelector(".dp-edit form")
  fill(form(), "login", "alice1")
  await submit(panel, form())

  assert.match(text(form().querySelector(".dp-alert-error")), /The record is locked\./)
  assert.equal(text(form().querySelector(".dp-invalid-text")), "is taken")
})

test("starts at the page, and shows as many page links, as the configuration says", async () => {
  const panel = await mount("/api/users", {
    pagination: { pageSize: 5, initialPage: 6, window: 2 },
  })
  assert.equal(sent(), "GET /api/users?page=6&page_size=5")

  // The window is 2 pages at each end, and 2 on each side of the page.
  const pages = [...footer(panel).querySelectorAll(".dp-pages > *")].map(text)
  assert.deepEqual(pages.slice(0, 11), "1 2 3 4 5 6 7 8 … 11 12".split(" "))
  assert.equal(text(panel.querySelector("[aria-current=page]")), "6")
})

test("renders a field with its own function in the detail view only", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: {
      name: { renderShow: (record, { value, html }) => html`<em>${value} (${record.login})</em>` },
    },
  })

  assert.equal(rows(panel)[1].querySelector("em"), null, "not in the table")
  await click(panel, rows(panel)[1], "Show")
  assert.equal(text(panel.querySelector(".dp-show em")), "Bob Jones (bob2)")
})

test("takes the input of a field from the function of the configuration", async () => {
  const seen = []
  const panel = await mount("/api/users", {
    fieldConfig: {
      name: {
        renderInput: (context) => {
          seen.push([context.record?.id, context.inputValue, context.errors])
          return html`<label for=${context.id}>Full name</label>
            <input id=${context.id} name="name" class="mine" .value=${context.inputValue} />`
        },
      },
    },
  })

  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  const input = form.querySelector("input.mine")
  assert.equal(input.value, "Bob Jones")
  assert.equal(form.querySelectorAll("[name=name]").length, 1, "no input of the panel beside it")
  assert.deepEqual(seen.at(-1), [2, "Bob Jones", null])

  input.value = "Robert Jones"
  await submit(panel, form)
  assert.deepEqual(mock.calls.findLast((call) => call.method === "PATCH").body, {
    name: "Robert Jones",
  })
})

test("marks a dangerous action, and does not put the focus on its yes", async () => {
  const panel = await mount("/api/users", {
    confirm: null,
    memberActions: [
      { name: "ban", confirm: "Ban this user?", danger: true },
      { name: "wipe", confirm: "Wipe?", danger: true, inline: true },
    ],
  })

  const row = rows(panel)[1]
  assert.ok(row.querySelector(".dp-menu [data-action=ban]").classList.contains("dp-danger"))
  assert.ok(button(row, "Wipe").classList.contains("dp-danger"))

  button(row, "Wipe").click()
  await settle(panel)
  const question = panel.querySelector(":scope > dialog.dp-confirm")
  assert.ok(button(question, "Wipe").classList.contains("dp-button-danger"))
  assert.ok(document.activeElement === button(question, "Cancel"))
})

test("gives the search box the width that the page says", async () => {
  const width = (panel) =>
    header(panel).querySelector(".dp-search").style.getPropertyValue("--dp-search-width")

  // With no such option, the theme gives the width.
  assert.equal(width(await mount("/api/users")), "")
  assert.equal(width(await mount("/api/users", { searchWidth: "24em" })), "24em")
  // A number is pixels.
  assert.equal(width(await mount("/api/users", { searchWidth: 320 })), "320px")
  assert.equal(width(await mount("/api/users", { searchWidth: "" })), "")
})

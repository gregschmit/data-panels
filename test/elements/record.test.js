import assert from "node:assert/strict"
import { test } from "node:test"

import {
  click,
  fetch,
  fill,
  hold,
  mock,
  mount,
  rows,
  sent,
  settle,
  submit,
  text,
  tick,
} from "../support/panel.js"

// An API whose list has no name for each user. The record itself has it.
async function brief(url, init) {
  const response = await fetch(url, init)
  const { pathname } = new URL(url, "http://localhost:8080/")
  if (pathname !== "/api/users" || init.method !== "GET") {
    return response
  }

  const body = JSON.parse(await response.text())
  for (const user of body.results) {
    delete user.name
  }

  return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
}

const gets = () => mock.calls.filter((call) => call.method === "GET").map((call) => call.path)
const shown = (panel) => panel.querySelector(".dp-view-row .dp-show")
const nameOf = (panel) => text(shown(panel).querySelector("dd:nth-of-type(3)"))

test("asks for no record when the list has it all", async () => {
  const panel = await mount("/api/users")

  await click(panel, rows(panel)[1], "Show")
  await click(panel, rows(panel)[2], "Edit")

  assert.deepEqual(gets(), ["/api/users"])
})

test("loads the record for the detail view", async () => {
  const panel = await mount("/api/users", { fetchRecord: true, fetch: brief })
  const release = hold((call) => call.path === "/api/users/2")

  rows(panel)[1].querySelector("[data-action=show]").click()
  await tick(panel)
  assert.equal(sent(), "GET /api/users/2")
  assert.ok(shown(panel).querySelector(".dp-loading[role=status]"))
  assert.equal(shown(panel).querySelector("dl"), null, "no blank values during the load")

  release()
  await settle(panel)
  assert.equal(shown(panel).querySelector(".dp-loading"), null)
  assert.equal(nameOf(panel), "Bob Jones")

  // The record stays while the view changes.
  await click(panel, rows(panel)[1], "Edit")
  assert.equal(panel.querySelector(".dp-edit form [name=name]").value, "Bob Jones")
  assert.deepEqual(gets(), ["/api/users", "/api/users/2"])
})

test("fills the form from the loaded record, and sends only the changes", async () => {
  const panel = await mount("/api/users", { fetchRecord: true, fetch: brief })

  await click(panel, rows(panel)[2], "Edit")
  const form = panel.querySelector(".dp-edit form")
  assert.equal(form.querySelector("[name=name]").value, "Carol Nguyen")

  fill(form, "login", "carol")
  await submit(panel, form)
  assert.equal(sent(-2), "PATCH /api/users/3")
  assert.deepEqual(mock.calls.at(-2).body, { login: "carol" })
  assert.equal(panel.querySelector(".dp-view-row"), null)
})

test("reports a record that does not load, and tries again", async () => {
  const panel = await mount("/api/users", { fetchRecord: true, fetch: brief })
  const kept = mock.api.users.splice(1, 1)

  await click(panel, rows(panel)[1], "Edit")
  const view = panel.querySelector(".dp-view-row .dp-edit")
  assert.match(text(view.querySelector(".dp-alert-error span")), /404/)
  assert.equal(view.querySelector("form"), null, "no form with blank values")

  mock.api.users.splice(1, 0, ...kept)
  await click(panel, view, "Try again")
  assert.equal(view.querySelector(".dp-alert-error"), null)
  assert.equal(view.querySelector("form [name=name]").value, "Bob Jones")
})

test("loads the record of a detail view again with the list, but not that of a form", async () => {
  const panel = await mount("/api/users", { fetchRecord: true, fetch: brief })

  await click(panel, rows(panel)[1], "Show")
  await click(panel, rows(panel)[2], "Edit")
  fill(panel.querySelector(".dp-edit form"), "name", "Typed")

  mock.api.users[1].name = "Robert Jones"
  mock.api.users[2].name = "From Server"
  await panel.refresh()
  await settle(panel)

  assert.equal(nameOf(panel), "Robert Jones")
  assert.equal(panel.querySelector(".dp-edit form [name=name]").value, "Typed")
  assert.deepEqual(gets().slice(-2), ["/api/users", "/api/users/2"])
})

test("shows a value that the user changed in the detail view", async () => {
  const panel = await mount("/api/users", { fetchRecord: true, inlineEdit: true, fetch: brief })

  await click(panel, rows(panel)[1], "Show")
  shown(panel).querySelector("[data-action=edit-name]").click()
  await settle(panel)
  const form = shown(panel).querySelector("form.dp-inline")
  assert.equal(form.querySelector("[name=name]").value, "Bob Jones")

  form.querySelector("[name=name]").value = "Bobby"
  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-3).body, { name: "Bobby" })
  assert.equal(nameOf(panel), "Bobby Edit Name", "the value, then its pencil")
  assert.deepEqual(gets().slice(-2), ["/api/users", "/api/users/2"])
})

test("drops the record of a row that goes away", async () => {
  const panel = await mount("/api/users", { fetchRecord: true, fetch: brief })
  const release = hold((call) => call.path === "/api/users/2")

  rows(panel)[1].querySelector("[data-action=show]").click()
  await tick(panel)
  mock.api.users.splice(1, 1)
  await panel.refresh()
  release()
  await settle(panel)

  assert.equal(panel.querySelector(".dp-view-row"), null)
  assert.equal(panel.querySelector(".dp-alert-error"), null)
})

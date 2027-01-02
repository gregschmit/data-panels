import assert from "node:assert/strict"
import { test } from "node:test"

import {
  button,
  click,
  fill,
  header,
  mock,
  mount,
  rows,
  settle,
  text,
  wait,
} from "../support/panel.js"

// The head of the last column has the buttons for the refresh of the records.
const head = (panel) => panel.querySelector(":scope > .dp-body thead th.dp-actions-head")
const actions = (root) => [...root.querySelectorAll("button")].map((item) => item.dataset.action)
const status = (panel) => panel.querySelector("[data-action=status]")
const stateOf = (panel) => /dp-status-(\w+)/.exec(status(panel).className)[1]
const said = (panel) => text(panel.querySelector(".dp-status-text"))
const gets = () => mock.calls.filter((call) => call.method === "GET").length
// No answer comes from the server, as with no network.
const cut = () => (mock.gate = () => Promise.reject(new TypeError("Failed to fetch")))
const join = () => (mock.gate = null)
// The events of the panel that tell the state of the server.
function heard(panel) {
  const events = []
  panel.addEventListener("dp-connection", (event) => events.push(event.detail.up))

  return events
}
// A refresh at a short interval. The panel asks a server with no answer at that interval too.
const AUTO = { autoRefreshSeconds: 0.02 }

test("has a Refresh button with no word after the Columns button", async () => {
  const panel = await mount("/api/users")

  assert.deepEqual(actions(head(panel)), ["columns", "refresh"])
  const refresh = button(head(panel), "Refresh")
  assert.ok(refresh.classList.contains("dp-icon-only"))
  assert.equal(refresh.title, "Refresh")
  assert.equal(button(header(panel), "Refresh"), undefined, "one place for the refresh")
  assert.ok(!status(panel), "no state of the server without automatic updates")

  const before = gets()
  await click(panel, head(panel), "Refresh")
  assert.equal(gets(), before + 1)
})

test("has the Refresh button in the header when the panel has no table", async () => {
  const one = await mount("/api/account")
  assert.deepEqual(actions(header(one)).slice(-1), ["refresh"])

  // After a load that failed, the user can try again.
  cut()
  const panel = await mount("/api/users")
  assert.ok(button(header(panel), "Refresh"))
  assert.ok(panel.querySelector("[role=alert]"))
  join()
  await click(panel, header(panel), "Refresh")
  assert.equal(rows(panel).length > 0, true)
  assert.equal(button(header(panel), "Refresh"), undefined)
  assert.ok(button(head(panel), "Refresh"))
})

test("shows the state of the server in the place of Refresh with automatic updates", async () => {
  const panel = await mount("/api/users", { autoRefreshSeconds: 60 })

  assert.deepEqual(actions(head(panel)), ["columns", "status"])
  assert.equal(stateOf(panel), "up")
  assert.equal(status(panel).title, "The server answers. Click to pause the automatic updates.")
  assert.ok(status(panel).classList.contains("dp-icon-only"))
  assert.equal(said(panel), "")

  // The page can ask for the Refresh button too.
  const both = await mount("/api/users", { autoRefreshSeconds: 60, canRefresh: true })
  assert.deepEqual(actions(head(both)), ["columns", "refresh", "status"])
  const none = await mount("/api/users", { canRefresh: false })
  assert.deepEqual(actions(head(none)), ["columns"])
  const live = await mount("/api/users", { live: { url: "/cable", type: "sse" } })
  assert.deepEqual(actions(head(live)), ["columns", "status"])
})

test("pauses the automatic updates with a click on the state, and says so", async () => {
  const panel = await mount("/api/users", AUTO)
  await wait(80)
  assert.ok(gets() > 2)

  status(panel).click()
  await settle(panel)
  assert.equal(stateOf(panel), "paused")
  assert.equal(status(panel).title, "The automatic updates are paused. Click to continue them.")
  assert.equal(
    text(panel.querySelector(".dp-header .dp-sr[role=status]")),
    "Automatic updates paused.",
  )
  const paused = gets()
  await wait(80)
  assert.equal(gets(), paused)

  // The records are as old as the pause, so they load at once.
  status(panel).click()
  await settle(panel)
  assert.equal(gets(), paused + 1)
  assert.equal(stateOf(panel), "up")
  assert.equal(text(panel.querySelector(".dp-header .dp-sr[role=status]")), "Automatic updates on.")
})

test("says that the server does not answer, and stops the buttons until it does", async () => {
  const panel = await mount("/api/users", { ...AUTO, scopes: ["admins"], inlineEdit: true })
  const events = heard(panel)
  const errors = []
  panel.addEventListener("dp-error", (event) => errors.push(event.detail.error))
  const off = () =>
    [...panel.querySelectorAll("button:disabled")].map((item) => item.dataset.action ?? text(item))

  assert.deepEqual(off(), [])
  assert.ok(rows(panel)[1].querySelector("td.dp-editable"))

  cut()
  await wait(80)
  await panel.updateComplete
  assert.equal(stateOf(panel), "down")
  assert.equal(status(panel).title, "The server does not answer. Click to try again now.")
  assert.equal(said(panel), "The server does not answer.")
  assert.deepEqual(events, [false])
  assert.deepEqual(errors, [], "each try does not say the same again")
  assert.ok(!panel.querySelector("[role=alert]"))
  // The records stay. The buttons that need the server stop.
  assert.equal(rows(panel).length > 0, true)
  for (const action of ["new", "menu", "show", "edit", "delete", "scope", "all-scopes"]) {
    assert.ok(off().includes(action), `${action} is off`)
  }
  assert.ok(panel.querySelector("button.dp-sort").disabled)
  assert.ok(button(panel.querySelector(".dp-footer"), "2").disabled)
  assert.ok(!rows(panel)[1].querySelector("td.dp-editable"), "no value opens an input")
  // Those that need no server go on.
  for (const action of ["columns", "status", "filter"]) {
    assert.ok(!off().includes(action), `${action} is on`)
  }
  const calls = gets()
  await wait(80)
  assert.ok(gets() > calls + 1, "the panel asks again and again")

  join()
  await wait(80)
  await panel.updateComplete
  assert.equal(stateOf(panel), "up")
  assert.equal(said(panel), "Connected again.")
  assert.deepEqual(events, [false, true])
  assert.deepEqual(off(), [])
  assert.ok(rows(panel)[1].querySelector("td.dp-editable"))
})

test("asks the server at once with a click on the state that is down", async () => {
  // A long interval: only the click asks.
  const panel = await mount("/api/users", { autoRefreshSeconds: 60 })
  cut()
  await panel.refresh({ quiet: true })
  await settle(panel)
  assert.equal(stateOf(panel), "down")

  const before = gets()
  status(panel).click()
  await settle(panel)
  assert.equal(gets(), before + 1)
  assert.equal(stateOf(panel), "down")
  assert.equal(text(panel.querySelector(".dp-header .dp-sr[role=status]")), "Trying again…")

  join()
  status(panel).click()
  await settle(panel)
  assert.equal(stateOf(panel), "up")
  assert.ok(!button(rows(panel)[0], "Edit").disabled)
})

test("does not ask a server that is down during a pause", async () => {
  const panel = await mount("/api/users", { ...AUTO, canRefresh: true })
  status(panel).click()
  await settle(panel)

  // A request of the user finds that the server is down.
  cut()
  await click(panel, head(panel), "Refresh")
  assert.equal(stateOf(panel), "down")
  assert.equal(
    status(panel).title,
    "The server does not answer, and the automatic updates are paused. Click to continue them.",
  )
  assert.equal(said(panel), "The server does not answer.")
  const paused = gets()
  await wait(80)
  assert.equal(gets(), paused)

  // The click lets the updates go on, and asks at once.
  join()
  status(panel).click()
  await settle(panel)
  assert.equal(stateOf(panel), "up")
  assert.ok(gets() > paused)
})

test("keeps a form and its text while the server is down", async () => {
  const panel = await mount("/api/users", { autoRefreshSeconds: 60 })
  await click(panel, rows(panel)[1], "Edit")
  const form = panel.querySelector(".dp-edit form")
  fill(form, "name", "Typed")

  cut()
  await panel.refresh({ quiet: true })
  await settle(panel)
  assert.ok(panel.querySelector(".dp-edit form") === form)
  assert.equal(form.querySelector("[name=name]").value, "Typed")
  assert.ok(form.querySelector("button[type=submit]").disabled, "nothing can be saved")
  assert.ok(!button(form, "Cancel").disabled)

  join()
  status(panel).click()
  await settle(panel)
  assert.ok(!form.querySelector("button[type=submit]").disabled)
  assert.equal(form.querySelector("[name=name]").value, "Typed")
})

test("takes the answer of a proxy with no server behind it as no answer", async () => {
  const answers = { status: 200 }
  const fetch = async (url, init) => {
    const response = await mock.api.handle(
      new Request(new URL(url, "http://localhost:8080/"), init),
    )

    return answers.status === 200
      ? response
      : { ok: false, status: answers.status, statusText: "", text: async () => "" }
  }
  const panel = await mount("/api/users", { autoRefreshSeconds: 60, fetch })

  for (const code of [502, 503, 504]) {
    answers.status = code
    await panel.refresh({ quiet: true })
    await settle(panel)
    assert.equal(stateOf(panel), "down", String(code))
    answers.status = 200
    await panel.refresh({ quiet: true })
    await settle(panel)
    assert.equal(stateOf(panel), "up", String(code))
  }

  // An error of the server is an answer.
  answers.status = 500
  await panel.refresh({ quiet: true })
  await settle(panel)
  assert.equal(stateOf(panel), "up")
  assert.ok(panel.querySelector("[role=alert]"))
})

test("does not follow the state of the server with no automatic updates", async () => {
  const panel = await mount("/api/users")
  const events = heard(panel)

  cut()
  await click(panel, head(panel), "Refresh")
  assert.ok(panel.querySelector("[role=alert]"))
  assert.deepEqual(events, [])
  assert.equal(panel.querySelectorAll("button:disabled").length, 0)
})

test("leaves the pages and the order of a list in the browser with no server", async () => {
  const panel = await mount("/api/users", {
    autoRefreshSeconds: 60,
    clientSide: true,
    pagination: { pageSize: 5 },
  })
  cut()
  await panel.refresh({ quiet: true })
  await settle(panel)
  assert.equal(stateOf(panel), "down")

  assert.ok(!panel.querySelector("button.dp-sort").disabled)
  const next = button(panel.querySelector(".dp-footer"), "2")
  assert.ok(!next.disabled)
  const first = text(rows(panel)[0])
  next.click()
  await settle(panel)
  assert.notEqual(text(rows(panel)[0]), first)
})

test("starts with no records and the state when the server is down at first", async () => {
  cut()
  const panel = await mount("/api/users", AUTO)
  await wait(40)
  await panel.updateComplete

  assert.equal(said(panel), "The server does not answer.")
  assert.deepEqual(actions(header(panel)).slice(-1), ["status"])
  assert.equal(stateOf(panel), "down")
  assert.ok(!panel.querySelector("[role=alert]"))

  // The panel asked again by itself.
  join()
  await wait(80)
  await settle(panel)
  assert.equal(rows(panel).length > 0, true)
  assert.equal(stateOf(panel), "up")
  assert.deepEqual(actions(head(panel)), ["columns", "status"])
})

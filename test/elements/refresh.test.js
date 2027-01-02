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
  tick,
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
// A long interval: only the test asks.
const SLOW = { autoRefreshSeconds: 60 }

// Each request waits until the test gives it the answer of the API, or none.
function byHand(t) {
  const waiting = []
  // A test that fails must not leave a request with no end: the next tests wait for each one.
  t.after(() => waiting.forEach((request) => request.answer()))
  mock.gate = () =>
    new Promise((answer, reject) => {
      waiting.push({ answer, lose: () => reject(new TypeError("Failed to fetch")) })
    })

  return waiting
}

// The API behind a proxy: with a status that is not 200, the proxy answers in its place.
function proxy(answers) {
  return async (url, init) => {
    const response = await mock.api.handle(
      new Request(new URL(url, "http://localhost:8080/"), init),
    )

    return answers.status === 200
      ? response
      : { ok: false, status: answers.status, statusText: "", text: async () => "" }
  }
}

// The emulator has no popovers.
function popovers(t) {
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
}

// The server gives no answer to the next load.
async function lose(panel) {
  cut()
  await panel.refresh({ quiet: true })
  await settle(panel)
  assert.equal(stateOf(panel), "down")
}

test("has a Refresh button with no word after the Columns button", async () => {
  const panel = await mount("/api/users")

  assert.deepEqual(actions(head(panel)), ["columns", "refresh"])
  // One group, so that a narrow table can show it as one piece.
  assert.equal(head(panel).querySelectorAll(":scope > .dp-head-buttons > button").length, 2)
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
  // The page took the button away, so it stays away.
  const bare = await mount("/api/users", { canRefresh: false })
  assert.ok(bare.querySelector("[role=alert]"))
  assert.equal(button(header(bare), "Refresh"), undefined)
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

  status(panel).click()
  await settle(panel)
  assert.ok(gets() > paused)
  assert.equal(stateOf(panel), "up")
  assert.equal(text(panel.querySelector(".dp-header .dp-sr[role=status]")), "Automatic updates on.")
})

test("loads the records at once when a pause ends", async () => {
  const panel = await mount("/api/users", SLOW)
  status(panel).click()
  await settle(panel)
  const paused = gets()

  // The records are as old as the pause.
  status(panel).click()
  await settle(panel)
  assert.equal(gets(), paused + 1)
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
  // Not between the buttons: they must not move when the words come and go.
  assert.ok(panel.querySelector(".dp-header > .dp-toolbar > .dp-status-text"))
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

  // The click lets the updates go on: the panel asks at once, and again and again.
  status(panel).click()
  await settle(panel)
  assert.equal(stateOf(panel), "down")
  const resumed = gets()
  assert.ok(resumed > paused)
  await wait(80)
  assert.ok(gets() > resumed + 1)

  join()
  await wait(80)
  await settle(panel)
  assert.equal(stateOf(panel), "up")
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
  const panel = await mount("/api/users", { ...SLOW, fetch: proxy(answers) })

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
    pagination: { pageSize: [2, 5] },
  })
  await lose(panel)

  assert.ok(!panel.querySelector("button.dp-sort").disabled)
  assert.ok(!panel.querySelector(".dp-footer input.dp-jump").disabled)
  assert.ok(!panel.querySelector(".dp-footer .dp-page-size select").disabled)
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

test("does not let an answer that comes late change the state of the server", async (t) => {
  const panel = await mount("/api/users", SLOW)
  const events = heard(panel)

  // The newer request gets no answer. Then the answer of the older one comes.
  let waiting = byHand(t)
  let older = panel.refresh({ quiet: true })
  let newer = panel.refresh({ quiet: true })
  await tick(panel)
  assert.equal(waiting.length, 2)
  waiting[1].lose()
  await newer
  waiting[0].answer()
  await older
  await settle(panel)
  assert.equal(stateOf(panel), "down", "the server was there before it went away")
  assert.deepEqual(events, [false])
  assert.ok(button(rows(panel)[0], "Edit").disabled)

  // The server is back. Then the older request ends with no answer.
  waiting = byHand(t)
  older = panel.refresh({ quiet: true })
  newer = panel.refresh({ quiet: true })
  await tick(panel)
  assert.equal(waiting.length, 2)
  waiting[1].answer()
  await newer
  waiting[0].lose()
  await older
  await settle(panel)
  assert.equal(stateOf(panel), "up")
  assert.deepEqual(events, [false, true])
})

test("stops the choice of a page, and of the size of the pages, with no server", async () => {
  const panel = await mount("/api/users", { ...SLOW, pagination: { pageSize: [2, 5] } })
  const jump = () => panel.querySelector(".dp-footer input.dp-jump")
  const size = () => panel.querySelector(".dp-footer .dp-page-size select")
  assert.ok(!jump().disabled)
  assert.ok(!size().disabled)

  await lose(panel)
  assert.ok(jump().disabled)
  assert.ok(size().disabled)

  join()
  status(panel).click()
  await settle(panel)
  assert.ok(!jump().disabled)
  assert.ok(!size().disabled)
})

test("asks for the schema again when the server gave no answer at first", async () => {
  const described = await mount("/api/users")
  const head = (panel) => text(panel.querySelector("thead"))
  const methods = () => mock.calls.map((call) => call.method).join(" ")

  mock.calls.length = 0
  cut()
  const panel = await mount("/api/users")
  assert.equal(methods(), "OPTIONS GET", "the setup asks once")

  join()
  await click(panel, header(panel), "Refresh")
  assert.equal(methods(), "OPTIONS GET OPTIONS GET")
  // The labels and the actions are those of the schema.
  assert.equal(head(panel), head(described))
  assert.deepEqual(actions(rows(panel)[0]), actions(rows(described)[0]))
  assert.ok(actions(rows(panel)[0]).includes("menu"))

  // The schema is there: the panel does not ask for it again.
  await click(panel, panel.querySelector("thead"), "Refresh")
  assert.equal(methods(), "OPTIONS GET OPTIONS GET GET")
})

test("asks for the schema again by itself, with automatic updates", async () => {
  const described = await mount("/api/users")
  cut()
  const panel = await mount("/api/users", AUTO)

  join()
  await wait(80)
  await settle(panel)
  assert.deepEqual(actions(rows(panel)[0]), actions(rows(described)[0]))
})

test("goes on with no schema when only the schema gets no answer", async () => {
  // The API of another site can refuse the request for the schema, and give the records.
  mock.gate = (call) =>
    call.method === "OPTIONS" ? Promise.reject(new TypeError("Failed to fetch")) : undefined
  const panel = await mount("/api/users")
  const options = () => mock.calls.filter((call) => call.method === "OPTIONS").length
  assert.equal(rows(panel).length > 0, true)
  const before = options()

  await click(panel, head(panel), "Refresh")
  await click(panel, head(panel), "Refresh")
  assert.equal(options(), before, "each load does not ask again")
})

test("has a Refresh button after a load that failed, also with automatic updates", async () => {
  const answers = { status: 500 }
  const panel = await mount("/api/users", { ...SLOW, fetch: proxy(answers) })
  assert.ok(panel.querySelector("[role=alert]"))
  assert.equal(stateOf(panel), "up", "an error is an answer")
  // The next automatic load is far away.
  assert.deepEqual(actions(header(panel)).slice(-2), ["refresh", "status"])

  answers.status = 200
  button(header(panel), "Refresh").focus()
  await click(panel, header(panel), "Refresh")
  assert.equal(rows(panel).length > 0, true)
  assert.deepEqual(actions(head(panel)), ["columns", "status"])
  assert.ok(document.activeElement === status(panel), "the table has no Refresh button")

  // So it is when the records are there.
  answers.status = 500
  await panel.refresh({ quiet: true })
  await settle(panel)
  assert.deepEqual(actions(head(panel)), ["columns", "refresh", "status"])
  answers.status = 200
  await click(panel, head(panel), "Refresh")
  assert.deepEqual(actions(head(panel)), ["columns", "status"])
})

test("closes an open menu, and stops its actions, when the server goes away", async (t) => {
  popovers(t)
  const panel = await mount("/api/users", SLOW)
  const menu = rows(panel)[0].querySelector(".dp-menu")
  const items = () => [...menu.querySelectorAll("[role=menuitem]")]
  menu.showPopover()
  assert.ok(items().length > 0)
  assert.ok(items().every((item) => !item.disabled))

  await lose(panel)
  assert.equal("open" in menu.dataset, false)
  assert.ok(items().every((item) => item.disabled))

  join()
  status(panel).click()
  await settle(panel)
  assert.ok(items().every((item) => !item.disabled))
})

test("keeps the focus in the panel when the button that has it stops", async () => {
  const panel = await mount("/api/users", SLOW)
  button(header(panel), "New").focus()
  await lose(panel)
  assert.ok(document.activeElement === status(panel))

  join()
  status(panel).click()
  await settle(panel)

  // An input goes on, so it keeps the focus.
  const search = panel.querySelector("input.dp-search")
  search.focus()
  await lose(panel)
  assert.ok(document.activeElement === search)

  // The focus was out of the panel: it stays there.
  join()
  status(panel).click()
  await settle(panel)
  search.blur()
  await lose(panel)
  assert.ok(!panel.contains(document.activeElement))
})

test("keeps the focus in an open dialog when the button that has it stops", async () => {
  const panel = await mount("/api/users", { ...SLOW, showModal: true })
  await click(panel, rows(panel)[1], "Show")
  const dialog = panel.querySelector(":scope > dialog.dp-show-dialog")
  const edit = button(dialog, "Edit")
  edit.focus()

  await lose(panel)
  assert.ok(edit.disabled)
  // The state button is behind the dialog.
  assert.ok(dialog.contains(document.activeElement))
  assert.ok(!document.activeElement.disabled)
})

test("says what a click on the state did before the first records are there", async (t) => {
  popovers(t)
  cut()
  const panel = await mount("/api/users", SLOW)
  const tip = panel.querySelector(":scope > .dp-tip")
  assert.ok(tip, "the tooltip is there with no table")

  status(panel).click()
  await settle(panel)
  assert.equal(tip.textContent, "Trying again…")
  assert.ok("open" in tip.dataset)
})

test("closes the message of a click when the page scrolls, and at a new press", async (t) => {
  popovers(t)
  const panel = await mount("/api/users", { ...SLOW, compact: true })
  const tip = panel.querySelector(":scope > .dp-tip")
  const shows = () => "open" in tip.dataset
  const spoken = () => text(panel.querySelector(".dp-header .dp-sr[role=status]"))

  status(panel).click()
  await settle(panel)
  assert.ok(shows())
  // The button moves away from its message.
  window.dispatchEvent(new Event("scroll"))
  assert.ok(!shows())

  // The time of an old message must not close a newer one.
  status(panel).click()
  await wait(1300)
  status(panel).click()
  await wait(1400)
  assert.ok(shows(), "the second message has its own time")
  assert.equal(spoken(), "Automatic updates paused.")

  // Nor the tooltip of a long press.
  const create = button(header(panel), "New")
  create.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }))
  assert.ok(!shows(), "a new press starts with no tooltip")
  await wait(550)
  assert.equal(tip.textContent, "New")
  await wait(800)
  assert.ok(shows())
  assert.equal(spoken(), "", "the words for a screen reader go away after their time")
  create.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }))

  // A message closes by itself, and not at the end of the time of the long press. The click
  // that ends a long press does nothing, so this one comes after a moment.
  await wait(450)
  status(panel).click()
  await wait(1700)
  assert.ok(shows())
  await wait(900)
  assert.ok(!shows())
})

test("does not let the user confirm a question with no server", async () => {
  const panel = await mount("/api/users", { ...SLOW, confirm: null })
  const count = mock.api.users.length
  button(rows(panel)[1], "Delete").click()
  await settle(panel)
  const dialog = panel.querySelector(":scope > dialog.dp-confirm")
  const yes = dialog.querySelector("[data-action=yes]")
  const no = dialog.querySelector("[data-action=no]")
  yes.focus()

  await lose(panel)
  assert.ok(yes.disabled)
  assert.ok(!no.disabled)
  assert.ok(document.activeElement === no, "the focus stays in the dialog")

  join()
  status(panel).click()
  await settle(panel)
  assert.ok(!yes.disabled)
  no.click()
  await settle(panel)
  assert.equal(mock.api.users.length, count)
})

test("keeps the button that tries again during the load, and its focus after it", async (t) => {
  cut()
  const panel = await mount("/api/users")
  const refresh = button(header(panel), "Refresh")
  refresh.focus()

  // The schema, then the records.
  const waiting = byHand(t)
  const load = panel.refresh()
  await tick(panel)
  assert.ok(button(header(panel), "Refresh") === refresh, "the button stays with the spinner")
  waiting[0].answer()
  await tick(panel)
  waiting[1].answer()
  await load
  await settle(panel)

  // The table has the button now.
  assert.equal(button(header(panel), "Refresh"), undefined)
  assert.ok(document.activeElement === button(head(panel), "Refresh"))
})

test("takes the focus of the state button to the table with the first records", async () => {
  cut()
  const panel = await mount("/api/users", SLOW)
  status(panel).focus()

  join()
  status(panel).click()
  await settle(panel)
  assert.equal(rows(panel).length > 0, true)
  assert.ok(head(panel).contains(status(panel)))
  assert.ok(document.activeElement === status(panel))
})

test("keeps the focus on the button that tries again for a resource that is one record", async () => {
  cut()
  const panel = await mount("/api/account")
  button(header(panel), "Refresh").focus()

  join()
  await click(panel, header(panel), "Refresh")
  assert.ok(panel.querySelector(".dp-view.dp-show"))
  assert.ok(document.activeElement === button(header(panel), "Refresh"))
})

test("leaves the focus where the user put it during the first load", async () => {
  cut()
  const panel = await mount("/api/users")
  const outside = document.createElement("button")
  document.body.append(outside)
  button(header(panel), "Refresh").focus()

  join()
  const load = panel.refresh()
  outside.focus()
  await load
  await settle(panel)
  assert.ok(document.activeElement === outside)
  outside.remove()
})

test("goes on asking after a click that found no server", async () => {
  const panel = await mount("/api/users", AUTO)
  cut()
  await wait(80)
  await panel.updateComplete
  assert.equal(stateOf(panel), "down")

  status(panel).click()
  await settle(panel)
  const before = gets()
  await wait(80)
  assert.ok(gets() > before + 1)

  join()
  await wait(80)
  await settle(panel)
  assert.equal(stateOf(panel), "up")
})

test("asks the server at once when the browser says that the network is back", async () => {
  const panel = await mount("/api/users", SLOW)
  await lose(panel)

  join()
  const before = gets()
  window.dispatchEvent(new Event("online"))
  await settle(panel)
  assert.equal(gets(), before + 1)
  assert.equal(stateOf(panel), "up")

  // With the server there, the event asks nothing.
  window.dispatchEvent(new Event("online"))
  await settle(panel)
  assert.equal(gets(), before + 1)
})

test("asks a server that is down again when the panel returns to the page", async () => {
  const panel = await mount("/api/users", AUTO)
  cut()
  await wait(80)
  await panel.updateComplete
  assert.equal(stateOf(panel), "down")

  const parent = panel.parentNode
  panel.remove()
  await wait(40)
  const away = gets()
  await wait(80)
  assert.equal(gets(), away, "a panel that is out of the page asks nothing")

  parent.append(panel)
  await wait(80)
  assert.ok(gets() > away + 1)
  join()
  await wait(80)
  await settle(panel)
  assert.equal(stateOf(panel), "up")
})

test("does not take the answer for an old configuration for the state of the server", async (t) => {
  const panel = await mount("/api/users", SLOW)
  const events = heard(panel)
  const waiting = byHand(t)
  const old = panel.refresh({ quiet: true })
  await tick(panel)

  // The new configuration asks for its schema. Then the old request ends with no answer.
  panel.config = { ...panel.config, recordTitle: "Person" }
  await tick(panel)
  assert.equal(waiting.length, 2)
  waiting[0].lose()
  await old
  join()
  waiting[1].answer()
  await settle(panel)
  assert.deepEqual(events, [])
  assert.equal(stateOf(panel), "up")
  assert.equal(rows(panel).length > 0, true)
})

test("does not take a request to another site for the state of its server", async () => {
  // The schema is at a site that gives no answer. The API is there.
  mock.gate = (call) =>
    call.origin === "http://localhost:8080"
      ? undefined
      : Promise.reject(new TypeError("Failed to fetch"))
  let events
  const panel = await mount(
    "/api/users",
    { ...SLOW, schema: "https://schema.example/users.json" },
    (made) => (events = heard(made)),
  )

  assert.equal(rows(panel).length > 0, true)
  assert.deepEqual(events, [])
  assert.equal(stateOf(panel), "up")
})

test("has the buttons for the refresh first in the header of a narrow panel", async () => {
  const buttons = (panel) => actions(panel.querySelector(":scope > .dp-header .dp-buttons"))
  const filters = { filterFields: ["status"] }
  const panel = await mount("/api/users", { ...filters, compact: true })
  assert.deepEqual(buttons(panel).slice(0, 2), ["refresh", "filter"])
  // The head of the last column has one button.
  assert.deepEqual(actions(head(panel)), ["columns"])

  const auto = await mount("/api/users", { ...SLOW, ...filters, compact: true, canRefresh: true })
  assert.deepEqual(buttons(auto).slice(0, 3), ["refresh", "status", "filter"])
  assert.deepEqual(actions(head(auto)), ["columns"])

  // Once only, also with no table.
  cut()
  const failed = await mount("/api/users", { ...SLOW, compact: true })
  assert.equal(buttons(failed).filter((name) => name === "status").length, 1)
  assert.equal(buttons(failed)[0], "status")
  join()
  const one = await mount("/api/account", { ...SLOW, compact: true })
  assert.equal(buttons(one)[0], "status")
  assert.equal(buttons(one).filter((name) => name === "status").length, 1)
})

test("keeps the focus on the state button of a narrow panel with the first records", async () => {
  cut()
  const panel = await mount("/api/users", { ...SLOW, compact: true })
  status(panel).focus()

  join()
  status(panel).click()
  await settle(panel)
  assert.equal(rows(panel).length > 0, true)
  assert.ok(header(panel).contains(status(panel)))
  assert.ok(document.activeElement === status(panel))
})

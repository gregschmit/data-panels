import assert from "node:assert/strict"
import { afterEach, beforeEach, mock as stubs, test } from "node:test"

import {
  button,
  createMockApi,
  fetch,
  fill,
  header,
  hold,
  mock,
  mount,
  place,
  rows,
  settle,
  text,
  tick,
  wait,
} from "../support/panel.js"

// The parts of a WebSocket that the panel uses.
class FakeSocket {
  static all = []

  constructor(url) {
    Object.assign(this, { url, sent: [] })
    FakeSocket.all.push(this)
  }

  send(message) {
    this.sent.push(message)
  }

  close() {
    this.closed = true
    this.onclose?.()
  }

  say(data) {
    this.onmessage({ data: JSON.stringify(data) })
  }
}

const newest = () => FakeSocket.all.at(-1)
const loads = () => mock.calls.filter((call) => call.method === "GET").length
// The button that shows the state of the server, and pauses the updates.
const status = (panel) => panel.querySelector("[data-action=status]")
// Longer than the wait that collects a burst of messages.
const pause = () => wait(300)

// The connection opens, and the panel loads the records that it may have missed.
async function open(panel) {
  newest().onopen()
  await pause()
  await settle(panel)
}

beforeEach(() => {
  FakeSocket.all = []
  globalThis.WebSocket = FakeSocket
  // The shortest wait before a new connection.
  stubs.method(Math, "random", () => 0)
})

afterEach(() => {
  stubs.restoreAll()
  delete globalThis.WebSocket
})

test("loads the records again when the server says that they changed", async () => {
  const panel = await mount("/api/users", {
    live: { url: "/cable", subscribe: { command: "subscribe" } },
  })
  const socket = newest()
  assert.equal(socket.url, "ws://localhost:8080/cable")
  await open(panel)
  assert.deepEqual(socket.sent, ['{"command":"subscribe"}'])
  const before = loads()

  // A message that keeps the connection alive is not a change.
  socket.say({ type: "ping" })
  await pause()
  assert.equal(loads(), before)

  // A burst of messages is one load.
  mock.api.users[0].name = "Changed"
  socket.say({ id: 1 })
  socket.say({ id: 2 })
  await pause()
  await settle(panel)
  assert.equal(loads(), before + 1)
  assert.match(text(panel.querySelector("tbody tr")), /Changed/)
})

test("shows a lost connection on the status button, and connects at once with a click", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)
  assert.ok(status(panel).classList.contains("dp-status-up"))

  newest().onclose()
  await settle(panel)
  assert.ok(status(panel).classList.contains("dp-status-lost"))
  assert.equal(status(panel).title, "The connection for updates is lost. Click to try again now.")
  // The buttons go on: the API can be there with no connection for updates.
  assert.equal(panel.querySelectorAll("button:disabled").length, 0)

  // The panel would wait before it connects again.
  status(panel).click()
  await settle(panel)
  assert.equal(FakeSocket.all.length, 2)
  assert.equal(text(panel.querySelector(".dp-header .dp-sr[role=status]")), "Trying again…")
  await open(panel)
  assert.ok(status(panel).classList.contains("dp-status-up"))
})

test("connects again at once when the server answers after it was away", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)

  // The server goes away: the connection closes, and a request gets no answer.
  mock.gate = () => Promise.reject(new TypeError("Failed to fetch"))
  newest().onclose()
  await panel.refresh({ quiet: true })
  mock.gate = null
  await settle(panel)
  assert.ok(status(panel).classList.contains("dp-status-down"))
  const sockets = FakeSocket.all.length

  // The panel would wait longer and longer before it connects again.
  await panel.refresh({ quiet: true })
  await settle(panel)
  assert.ok(status(panel).classList.contains("dp-status-lost"), "the API answers")
  assert.equal(FakeSocket.all.length, sockets + 1)
})

test("lets the user pause the live updates", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)
  const before = loads()

  status(panel).click()
  await settle(panel)
  newest().say({ id: 1 })
  await pause()
  assert.equal(loads(), before)

  // The change that came during the pause shows when the updates go on.
  status(panel).click()
  await pause()
  await settle(panel)
  assert.equal(loads(), before + 1)
})

test("loads the records when the live updates go on, also with no change missed", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)

  status(panel).click()
  await settle(panel)
  const before = loads()
  // No change came, but the panel cannot know what it missed with a connection that was lost.
  status(panel).click()
  await settle(panel)
  assert.equal(loads(), before + 1)
})

test("loads the records while messages come without end, and not during a pause", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)
  const before = loads()

  // A message each 100 ms, for longer than the wait of a burst.
  for (let i = 0; i < 6; i++) {
    newest().say({ id: i })
    await wait(100)
  }
  await settle(panel)
  assert.ok(loads() > before, "the messages do not hold off the load")

  // The user pauses while a load waits for its time.
  await pause()
  await settle(panel)
  const paused = loads()
  newest().say({ id: 1 })
  status(panel).click()
  await pause()
  await settle(panel)
  assert.equal(loads(), paused)

  status(panel).click()
  await pause()
  await settle(panel)
  assert.equal(loads(), paused + 1)
})

test("says that the connection is lost, and loads the records when it is back", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  const states = []
  panel.addEventListener("dp-live", (event) => states.push(event.detail.state))
  await open(panel)
  // The element is there from the start, so that a screen reader says each change of it.
  const status = panel.querySelector(".dp-status-text")
  assert.equal(status.getAttribute("role"), "status")
  assert.equal(text(status), "")
  const before = loads()

  newest().onclose()
  await pause()
  await settle(panel)
  assert.equal(text(status), "Reconnecting…")
  // The server can be gone with the connection. The answer says that it is not.
  assert.equal(loads(), before + 1)

  await wait(850)
  assert.equal(FakeSocket.all.length, 2)
  await open(panel)
  assert.ok(panel.querySelector(".dp-status-text") === status)
  assert.equal(text(status), "Connected again.")
  assert.equal(loads(), before + 2, "a change can be lost with the connection")
  assert.deepEqual(states, ["open", "lost", "open"])
})

test("finds out that the server is gone when the connection for updates goes", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)
  const events = []
  panel.addEventListener("dp-connection", (event) => events.push(event.detail.up))

  mock.gate = () => Promise.reject(new TypeError("Failed to fetch"))
  newest().onclose()
  await pause()
  await settle(panel)
  mock.gate = null
  assert.ok(status(panel).classList.contains("dp-status-down"))
  assert.deepEqual(events, [false])
  assert.ok(button(rows(panel)[0], "Edit").disabled)

  // The server is back: a try finds it.
  status(panel).click()
  await settle(panel)
  assert.deepEqual(events, [false, true])
  assert.ok(!button(rows(panel)[0], "Edit").disabled)
})

test("does not ask for the records when the connection goes during a pause", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)
  status(panel).click()
  await settle(panel)
  const before = loads()

  newest().onclose()
  await pause()
  await settle(panel)
  assert.equal(loads(), before)
})

test("asks for the records once for a connection that fails again and again", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)
  const before = loads()

  newest().onclose()
  await pause()
  await settle(panel)
  assert.equal(loads(), before + 1)
  // The next try to connect fails too.
  await wait(850)
  assert.equal(FakeSocket.all.length, 2)
  newest().onclose()
  await pause()
  await settle(panel)
  assert.equal(loads(), before + 1)
})

test("asks for the records when the page shows again after a connection went", async (t) => {
  let hidden = false
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden })
  t.after(() => delete document.hidden)
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)
  const before = loads()

  hidden = true
  mock.gate = () => Promise.reject(new TypeError("Failed to fetch"))
  newest().onclose()
  await pause()
  assert.equal(loads(), before)

  hidden = false
  document.dispatchEvent(new Event("visibilitychange"))
  await pause()
  await settle(panel)
  mock.gate = null
  assert.equal(loads(), before + 1)
  assert.ok(status(panel).classList.contains("dp-status-down"))
})

test("waits for an action in progress before it asks for the records of a lost connection", async () => {
  const panel = await mount("/api/users", {
    live: "/cable",
    memberActions: [{ name: "promote", label: "Promote" }],
  })
  await open(panel)
  const before = loads()
  const release = hold((call) => call.method === "POST")
  try {
    // No wait for the end of the request: the test holds it.
    button(rows(panel)[0].querySelector(".dp-menu"), "Promote").click()
    await tick(panel)
    newest().onclose()
    await pause()
    await tick(panel)
    assert.equal(loads(), before, "the action is still on its way")
  } finally {
    release()
  }
  await pause()
  await pause()
  await settle(panel)
  assert.ok(loads() > before)
})

test("loads the records when the connection opens after the first load", async () => {
  // The description of the API is not asked for, so the list loads before the socket opens.
  const panel = await mount("/api/users", { live: "/cable", schema: false })
  assert.equal(loads(), 1)

  await open(panel)
  assert.equal(loads(), 2, "a change can come between the load and the connection")
})

test("needs no second load when the connection opens before the first load", async () => {
  const release = hold((call) => call.method === "OPTIONS")
  const panel = place("/api/users", { live: "/cable" })
  await tick(panel)
  newest().onopen()
  release()
  await pause()
  await settle(panel)

  assert.equal(loads(), 1)
})

test("waits for a write to end, and lets its load show the change", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)

  button(rows(panel)[1], "Edit").click()
  await settle(panel)
  const form = panel.querySelector(".dp-edit form")
  fill(form, "login", "bobby")
  const release = hold((call) => call.method === "PATCH")
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  await tick(panel)
  const before = loads()

  // The server tells of the write before it answers it.
  newest().say({ id: 2 })
  await pause()
  assert.equal(loads(), before, "no load during the write")

  release()
  await pause()
  await settle(panel)
  assert.equal(loads(), before + 1, "the load of the write has the change")
})

test("waits for the write of one value to end", async () => {
  const panel = await mount("/api/users", { live: "/cable", inlineEdit: true })
  await open(panel)

  rows(panel)[1].querySelector('td[data-inline="name"]').click()
  await settle(panel)
  const form = panel.querySelector("form.dp-inline")
  fill(form, "name", "Bobby")
  const release = hold((call) => call.method === "PATCH")
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  await tick(panel)
  const before = loads()

  newest().say({ id: 2 })
  await pause()
  assert.equal(loads(), before, "no load during the write")

  release()
  await pause()
  await settle(panel)
  assert.equal(loads(), before + 1, "the load of the write has the change")
})

test("loads the records after a write that failed, when a change came during it", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)

  button(rows(panel)[1], "Edit").click()
  await settle(panel)
  const form = panel.querySelector(".dp-edit form")
  fill(form, "login", "")
  const release = hold((call) => call.method === "PATCH")
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
  await tick(panel)
  const before = loads()

  newest().say({ id: 3 })
  release()
  await pause()
  await pause()
  await settle(panel)
  assert.ok(panel.querySelector(".dp-edit form"), "the form stays, with the error")
  assert.equal(loads(), before + 1)
})

test("loads nothing when the page removes the panel as the connection opens", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)
  panel.remove()
  document.body.append(panel)
  await settle(panel)

  panel.addEventListener("dp-live", () => panel.remove(), { once: true })
  const before = loads()
  newest().onopen()
  await pause()
  assert.equal(panel.isConnected, false)
  assert.equal(loads(), before)
})

test("closes the connection when the panel leaves the page", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  const socket = newest()
  await open(panel)

  panel.remove()
  assert.equal(socket.closed, true)
  await wait(850)
  assert.equal(FakeSocket.all.length, 1, "no new connection")

  // The records can have changed while the panel was away.
  const before = loads()
  document.body.append(panel)
  await settle(panel)
  assert.equal(FakeSocket.all.length, 2)
  await open(panel)
  assert.equal(loads(), before + 1)
})

test("has no connection and no status button without the option", async () => {
  const panel = await mount("/api/users")

  assert.equal(FakeSocket.all.length, 0)
  assert.ok(!status(panel))
})

test("stops for good when the page removes the panel at the first failure", async () => {
  let made = 0
  globalThis.WebSocket = class {
    constructor() {
      made++
      throw new Error("no sockets here")
    }
  }

  const panel = document.createElement("data-panel")
  panel.addEventListener("dp-live", () => panel.remove())
  panel.src = "/api/users"
  mock.api = createMockApi()
  panel.config = { fetch, live: "/cable" }
  document.body.append(panel)
  await wait(1300)

  assert.equal(made, 1, "no second connection for a panel that is gone")
})

test("asks the function of the page whether a message is a change", async () => {
  const panel = await mount("/api/users", {
    live: { url: "/cable", changed: (data, from) => data.resource === from.resource.title },
  })
  await open(panel)
  const before = loads()

  newest().say({ resource: "Teams" })
  await pause()
  await settle(panel)
  assert.equal(loads(), before)

  newest().say({ resource: "Users" })
  await pause()
  await settle(panel)
  assert.equal(loads(), before + 1)
})

test("subscribes with a list of messages, or with a function", async () => {
  await mount("/api/users", { live: { url: "/cable", subscribe: ["one", { two: 2 }] } })
  newest().onopen()
  assert.deepEqual(newest().sent, ["one", '{"two":2}'])

  await mount("/api/users", {
    live: { url: "/cable", subscribe: (socket) => socket.send("mine") },
  })
  newest().onopen()
  assert.deepEqual(newest().sent, ["mine"])
})

test("hears a stream of server-sent events", async (t) => {
  class FakeSource {
    static all = []

    constructor(url, options) {
      Object.assign(this, { url, options, listeners: {} })
      FakeSource.all.push(this)
    }

    addEventListener(name, listener) {
      this.listeners[name] = listener
    }

    close() {
      this.closed = true
    }
  }
  globalThis.EventSource = FakeSource
  t.after(() => delete globalThis.EventSource)

  const panel = await mount("/api/users", {
    live: { url: "/api/events", type: "sse", events: ["changed", "message"] },
  })
  const source = FakeSource.all.at(-1)
  assert.equal(source.url, "http://localhost:8080/api/events")
  assert.deepEqual(Object.keys(source.listeners), ["changed"], "`onmessage` hears the others")
  source.onopen()
  await pause()
  await settle(panel)
  const before = loads()

  source.listeners.changed({ data: '{"path":"/api/users"}' })
  source.onmessage({ data: "again" })
  await pause()
  await settle(panel)
  assert.equal(loads(), before + 1)

  panel.remove()
  assert.equal(source.closed, true)
})

test("connects at once when the browser is online again", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)

  newest().onclose()
  assert.equal(FakeSocket.all.length, 1)
  window.dispatchEvent(new Event("online"))
  assert.equal(FakeSocket.all.length, 2)
})

test("loads the changes of the time that the page was hidden when it shows again", async (t) => {
  let hidden = false
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden })
  t.after(() => delete document.hidden)

  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)
  const before = loads()

  hidden = true
  newest().say({ id: 1 })
  await pause()
  assert.equal(loads(), before)

  hidden = false
  document.dispatchEvent(new Event("visibilitychange"))
  await pause()
  await settle(panel)
  assert.equal(loads(), before + 1)
})

// A message names the record that changed, and can have the record.
const named = {
  url: "/cable",
  changed: (data) => (data.id ? { id: data.id, record: data.record } : Boolean(data.all)),
}
const requests = (from) => mock.calls.slice(from).map((call) => `${call.method} ${call.path}`)
const say = async (panel, ...messages) => {
  messages.forEach((message) => newest().say(message))
  await pause()
  await settle(panel)
}

test("loads only the record that a message names", async () => {
  const panel = await mount("/api/users", { live: named })
  await open(panel)
  const before = mock.calls.length
  const loaded = []
  panel.addEventListener("dp-load", (event) => loaded.push(event.detail.records[1].name))

  mock.api.users[1].name = "Changed"
  await say(panel, { id: 2 })
  assert.deepEqual(requests(before), ["GET /api/users/2"])
  assert.match(text(rows(panel)[1]), /Changed/)
  assert.deepEqual(loaded, ["Changed"])

  // The panel does not have this record, so it asks nothing.
  assert.ok(rows(panel).length < 40)
  await say(panel, { id: 40 })
  assert.equal(mock.calls.length, before + 1)

  // Two messages about a record in one burst are one request.
  await say(panel, { id: 2 }, { id: "2" })
  assert.deepEqual(requests(before + 1), ["GET /api/users/2"])
})

test("loads the list for one record when a summary row reads the response of the list", async () => {
  const totals = (given) => ({ live: named, summary: { label: "All", fields: { age: given } } })
  const foot = (panel) => text(panel.querySelector("tfoot td[data-field=age]"))
  const panel = await mount("/api/users?totals=1", totals({ key: "totals.age.max" }))
  await open(panel)
  const before = mock.calls.length

  // The load of one record would leave the value of the whole list as it was.
  mock.api.users[1].age = 99
  await say(panel, { id: 2 })
  assert.deepEqual(requests(before), ["GET /api/users?totals=1"])
  assert.equal(foot(panel), "99")

  // A row of the page follows the record with no load of the list.
  panel.remove()
  const page = await mount("/api/users", totals("max"))
  await open(page)
  const start = mock.calls.length
  mock.api.users[1].age = 98
  await say(page, { id: 2 })
  assert.deepEqual(requests(start), ["GET /api/users/2"])
  assert.equal(foot(page), "98")
})

test("takes the record from the message, with no request", async () => {
  const panel = await mount("/api/users", { live: named })
  await open(panel)
  const before = mock.calls.length
  const login = mock.api.users[1].login

  // The message has only the field that changed.
  await say(panel, { id: 2, record: { name: "From the message" } })
  assert.equal(mock.calls.length, before)
  assert.match(text(rows(panel)[1]), /From the message/)
  assert.ok(text(rows(panel)[1]).includes(login), "the other fields stay")
  assert.equal(panel.records[1].id, 2)

  // A record with another key is not this record: the list tells what is true.
  await say(panel, { id: 2, record: { id: 3, name: "Another" } })
  await pause()
  await settle(panel)
  assert.deepEqual(requests(before), ["GET /api/users"])
  assert.doesNotMatch(text(rows(panel)[1]), /Another|From the message/)
})

test("adds up the parts of a record that come in one burst", async () => {
  const panel = await mount("/api/users", { live: named })
  await open(panel)
  const before = mock.calls.length

  await say(panel, { id: 2, record: { name: "New name" } }, { id: 2, record: { age: 66 } })
  assert.equal(mock.calls.length, before)
  assert.equal(panel.records[1].name, "New name")
  assert.equal(panel.records[1].age, 66)

  // One of the messages has no record, so the API gives all of it.
  mock.api.users[1].name = "From the API"
  await say(panel, { id: 2 }, { id: 2, record: { name: "A part" } })
  assert.deepEqual(requests(before), ["GET /api/users/2"])
  assert.equal(panel.records[1].name, "From the API")
})

test("loads one record once at a time, and once more for the changes of that time", async () => {
  const panel = await mount("/api/users", { live: named })
  await open(panel)
  const before = mock.calls.length
  const release = hold((call) => call.path === "/api/users/2")

  newest().say({ id: 2 })
  await pause()
  await tick(panel)
  // More changes come before the answer does.
  newest().say({ id: 2 })
  await pause()
  newest().say({ id: 2, record: { name: "A part" } })
  await pause()
  await tick(panel)
  assert.deepEqual(requests(before), ["GET /api/users/2"])

  // The answer shows, although the messages did not stop.
  mock.api.users[1].name = "First"
  release()
  await tick(panel)
  assert.match(text(rows(panel)[1]), /First/)

  mock.api.users[1].name = "Second"
  await pause()
  await settle(panel)
  assert.deepEqual(requests(before), ["GET /api/users/2", "GET /api/users/2"])
  assert.match(text(rows(panel)[1]), /Second/)
})

test("changes no more records when the page removes the panel at one of them", async () => {
  const panel = await mount("/api/users", { live: named })
  await open(panel)
  let heard = 0
  panel.addEventListener("dp-load", () => {
    heard++
    panel.remove()
  })

  newest().say({ id: 1, record: { name: "One" } })
  newest().say({ id: 2, record: { name: "Two" } })
  await pause()
  assert.equal(heard, 1)
  assert.equal(panel.records[0].name, "One")
  assert.notEqual(panel.records[1].name, "Two")
})

test("loads the list when the record of a message is gone", async () => {
  const panel = await mount("/api/users", { live: named })
  await open(panel)
  const before = mock.calls.length
  const second = text(rows(panel)[2])

  mock.api.users.splice(1, 1)
  await say(panel, { id: 2 })
  await pause()
  await settle(panel)
  assert.deepEqual(requests(before), ["GET /api/users/2", "GET /api/users"])
  assert.equal(text(rows(panel)[1]), second)
})

test("loads the list once when a burst names many records, or the list too", async () => {
  const panel = await mount("/api/users", { live: named })
  await open(panel)
  const before = mock.calls.length

  await say(panel, ...[1, 2, 3, 4, 5, 6].map((id) => ({ id })))
  assert.deepEqual(requests(before), ["GET /api/users"])

  await say(panel, { id: 1 }, { all: true }, { id: 2 })
  assert.deepEqual(requests(before + 1), ["GET /api/users"])
})

test("loads the list for the changes of single records that came during a pause", async () => {
  const panel = await mount("/api/users", { live: named })
  await open(panel)
  const before = mock.calls.length

  status(panel).click()
  await settle(panel)
  await say(panel, { id: 2 })
  assert.equal(mock.calls.length, before)

  status(panel).click()
  await pause()
  await settle(panel)
  assert.deepEqual(requests(before), ["GET /api/users"])
})

test("drops the load of one record when a load of the list started after it", async () => {
  const panel = await mount("/api/users", { live: named })
  await open(panel)
  const release = hold((call) => call.path === "/api/users/2")

  newest().say({ id: 2 })
  await pause()
  await tick(panel)
  assert.equal(mock.calls.at(-1).path, "/api/users/2")

  // The list is newer than the answer that is still on its way.
  mock.api.users[1].name = "List"
  mock.gate = null
  await panel.refresh()
  await tick(panel)
  assert.match(text(rows(panel)[1]), /List/)

  mock.api.users[1].name = "Late"
  release()
  await pause()
  await settle(panel)
  assert.match(text(rows(panel)[1]), /List/)
})

test("takes a later change of a record while an older load of it is on its way", async () => {
  const panel = await mount("/api/users", { live: named })
  await open(panel)
  const release = hold((call) => call.path === "/api/users/2")

  newest().say({ id: 2 })
  await pause()
  await tick(panel)
  assert.equal(mock.calls.at(-1).path, "/api/users/2")

  mock.gate = null
  await panel.refresh()
  await tick(panel)
  const before = mock.calls.length

  // The list has all that came before it, so the old load holds nothing back.
  newest().say({ id: 2, record: { name: "From the message" } })
  await pause()
  await tick(panel)
  assert.match(text(rows(panel)[1]), /From the message/)

  release()
  await pause()
  await settle(panel)
  assert.equal(mock.calls.length, before, "no load follows the old one")
  assert.match(text(rows(panel)[1]), /From the message/)
})

test("shows the change of a record when a load of the list fails in the meantime", async () => {
  const panel = await mount("/api/users", { live: named })
  await open(panel)
  const release = hold((call) => call.path === "/api/users/2")

  mock.api.users[1].name = "Changed"
  newest().say({ id: 2 })
  await pause()
  await tick(panel)
  assert.equal(mock.calls.at(-1).path, "/api/users/2")

  // The list has nothing to show, so the load of the record is still the newest word.
  const held = mock.gate
  mock.gate = () => Promise.reject(new TypeError("Failed to fetch"))
  await panel.refresh()
  await tick(panel)
  mock.gate = held
  assert.equal(text(panel.querySelector(".dp-status-text")), "The server does not answer.")

  release()
  await pause()
  await settle(panel)
  assert.match(text(rows(panel)[1]), /Changed/)
})

test("puts a changed record in its new place in a list that the browser sorts", async () => {
  const panel = await mount("/api/plain/users", {
    schema: false,
    clientSide: true,
    fields: ["id", "login", "age"],
    initialSort: "age",
    pagination: { pageSize: [10] },
    live: named,
  })
  await open(panel)
  const before = mock.calls.length
  const first = panel.records[0]

  // The record is on a later page: the panel has it all the same.
  const last = panel._all.at(-1)
  assert.ok(!panel.records.includes(last))
  await say(panel, { id: last.id, record: { age: 1 } })
  assert.equal(mock.calls.length, before)
  assert.deepEqual(panel.records[0], { ...last, age: 1 })
  assert.equal(panel.records[1].id, first.id)
})

test("loads the whole of a resource that is one record", async () => {
  const panel = await mount("/api/account", { live: named })
  await open(panel)
  const before = mock.calls.length

  await say(panel, { id: 1 })
  assert.deepEqual(requests(before), ["GET /api/account"])
})

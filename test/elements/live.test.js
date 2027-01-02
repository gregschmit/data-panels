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

test("lets the user pause the live updates", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  await open(panel)
  const before = loads()

  button(header(panel), "Pause").click()
  await settle(panel)
  newest().say({ id: 1 })
  await pause()
  assert.equal(loads(), before)

  // The change that came during the pause shows when the updates go on.
  button(header(panel), "Resume").click()
  await pause()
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
  button(header(panel), "Pause").click()
  await pause()
  await settle(panel)
  assert.equal(loads(), paused)

  button(header(panel), "Resume").click()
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
  const status = panel.querySelector(".dp-live-lost")
  assert.equal(status.getAttribute("role"), "status")
  assert.equal(text(status), "")
  const before = loads()

  newest().onclose()
  await settle(panel)
  assert.equal(text(status), "Reconnecting…")

  await wait(850)
  assert.equal(FakeSocket.all.length, 2)
  await open(panel)
  assert.ok(panel.querySelector(".dp-live-lost") === status)
  assert.equal(text(status), "Connected again.")
  assert.equal(loads(), before + 1, "a change can be lost with the connection")
  assert.deepEqual(states, ["open", "lost", "open"])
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

test("has no connection and no Pause button without the option", async () => {
  const panel = await mount("/api/users")

  assert.equal(FakeSocket.all.length, 0)
  assert.ok(!button(header(panel), "Pause"))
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

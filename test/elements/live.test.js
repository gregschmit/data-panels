import assert from "node:assert/strict"
import { afterEach, beforeEach, mock as stubs, test } from "node:test"

import {
  button,
  createMockApi,
  fetch,
  header,
  mock,
  mount,
  settle,
  text,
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
  socket.onopen()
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
  newest().onopen()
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
  newest().onopen()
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
  newest().onopen()
  await settle(panel)
  assert.ok(!panel.querySelector(".dp-live-lost"))
  const before = loads()

  newest().onclose()
  await settle(panel)
  assert.equal(text(panel.querySelector(".dp-live-lost")), "Reconnecting…")
  assert.equal(panel.querySelector(".dp-live-lost").getAttribute("role"), "status")

  await wait(850)
  assert.equal(FakeSocket.all.length, 2)
  newest().onopen()
  await pause()
  await settle(panel)
  assert.ok(!panel.querySelector(".dp-live-lost"))
  assert.equal(loads(), before + 1, "a change can be lost with the connection")
  assert.deepEqual(states, ["open", "lost", "open"])
})

test("closes the connection when the panel leaves the page", async () => {
  const panel = await mount("/api/users", { live: "/cable" })
  const socket = newest()
  socket.onopen()

  panel.remove()
  assert.equal(socket.closed, true)
  await wait(850)
  assert.equal(FakeSocket.all.length, 1, "no new connection")

  // The records can have changed while the panel was away.
  const before = loads()
  document.body.append(panel)
  await settle(panel)
  assert.equal(FakeSocket.all.length, 2)
  newest().onopen()
  await pause()
  await settle(panel)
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

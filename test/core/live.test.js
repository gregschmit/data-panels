import assert from "node:assert/strict"
import { afterEach, beforeEach, mock, test } from "node:test"

import { liveUrl, normalizeLive, watchLive } from "../../src/core/live.js"

// The parts of a WebSocket and of an EventSource that the code uses.
class FakeSocket {
  static all = []

  constructor(url, protocols) {
    Object.assign(this, { url, protocols, sent: [], listeners: {} })
    FakeSocket.all.push(this)
  }

  send(message) {
    this.sent.push(message)
  }

  addEventListener(name, listener) {
    this.listeners[name] = listener
  }

  close() {
    this.closed = true
    this.onclose?.()
  }
}

const newest = () => FakeSocket.all.at(-1)

beforeEach(() => {
  FakeSocket.all = []
  globalThis.WebSocket = FakeSocket
  globalThis.EventSource = FakeSocket
  mock.timers.enable({ apis: ["setTimeout"] })
  // The top of the random part of a wait: the wait is the plain number.
  mock.method(Math, "random", () => 1)
})

afterEach(() => {
  mock.timers.reset()
  mock.restoreAll()
  delete globalThis.WebSocket
  delete globalThis.EventSource
})

function watch(config) {
  const log = []
  const watcher = watchLive(normalizeLive(config), {
    message: (data) => log.push(["message", data]),
    state: (state, again) => log.push([state, again]),
  })

  return { log, watcher }
}

test("reads the `live` option", () => {
  assert.equal(normalizeLive(null), null)
  assert.equal(normalizeLive({}), null)

  const live = normalizeLive("/cable")
  assert.equal(live.type, "websocket")
  assert.equal(liveUrl(live, "https://example.com/users"), "wss://example.com/cable")
  assert.equal(
    liveUrl(normalizeLive("ws://other.example/x"), "https://example.com/"),
    "ws://other.example/x",
  )

  const stream = normalizeLive({ url: "/events", type: "sse", events: "change" })
  assert.equal(liveUrl(stream, "https://example.com/users"), "https://example.com/events")
  assert.deepEqual(stream.events, ["change"])

  // A message that only keeps the connection alive is not a change.
  assert.equal(live.changed({ type: "ping", message: 1 }), false)
  // A change can come before the subscription is there, so its confirmation counts.
  assert.equal(live.changed({ type: "confirm_subscription" }), true)
  assert.equal(live.changed({ message: { id: 1 } }), true)
  assert.equal(live.changed("changed"), true)
})

test("subscribes when the socket opens, and gives each message", () => {
  const subscribe = { command: "subscribe", identifier: '{"channel":"UsersChannel"}' }
  const { log } = watch({ url: "ws://example.com/cable", protocols: "v1", subscribe })

  const socket = newest()
  assert.equal(socket.url, "ws://example.com/cable")
  assert.deepEqual(socket.protocols, ["v1"])
  assert.deepEqual(socket.sent, [], "not before the connection is open")

  socket.onopen()
  assert.deepEqual(socket.sent, [JSON.stringify(subscribe)])
  socket.onmessage({ data: '{"id": 7}' })
  socket.onmessage({ data: "not JSON" })
  assert.deepEqual(log, [
    ["open", false],
    ["message", { id: 7 }],
    ["message", "not JSON"],
  ])
})

test("connects again after a loss, with a longer wait after each failure", () => {
  const { log } = watch("ws://example.com/cable")
  newest().onopen()
  newest().onclose()
  assert.deepEqual(log.at(-1), ["lost", false])
  assert.equal(FakeSocket.all.length, 1)

  mock.timers.tick(999)
  assert.equal(FakeSocket.all.length, 1)
  mock.timers.tick(1)
  assert.equal(FakeSocket.all.length, 2)

  // The server is still away: the next waits are 2 and 4 seconds.
  newest().onerror()
  mock.timers.tick(1999)
  assert.equal(FakeSocket.all.length, 2)
  mock.timers.tick(1)
  newest().onclose()
  mock.timers.tick(4000)
  assert.equal(FakeSocket.all.length, 4)

  // It is back, and the page may have missed messages. A server that closes the connection
  // at once is still in trouble, so the waits go on: 8 seconds now.
  newest().onopen()
  assert.deepEqual(log.at(-1), ["open", true])
  newest().onclose()
  mock.timers.tick(7999)
  assert.equal(FakeSocket.all.length, 4)
  mock.timers.tick(1)
  assert.equal(FakeSocket.all.length, 5)

  // A connection that stays is the end of the trouble: the wait is 1 second again.
  newest().onopen()
  mock.timers.tick(5000)
  newest().onclose()
  mock.timers.tick(1000)
  assert.equal(FakeSocket.all.length, 6)
})

test("waits no longer than half a minute, and a random part less", () => {
  watch("ws://example.com/cable")
  for (let i = 0; i < 8; i++) {
    newest().onerror()
    mock.timers.tick(30_000)
  }
  assert.equal(FakeSocket.all.length, 9, "each wait was 30 seconds at the most")

  Math.random.mock.mockImplementation(() => 0)
  newest().onerror()
  mock.timers.tick(22_499)
  assert.equal(FakeSocket.all.length, 9)
  mock.timers.tick(1)
  assert.equal(FakeSocket.all.length, 10)
})

test("says that messages may be lost when the first connection fails", () => {
  const { log } = watch("ws://example.com/cable")
  newest().onerror()
  mock.timers.tick(1000)
  newest().onopen()

  assert.deepEqual(log, [
    ["lost", false],
    ["open", true],
  ])
})

test("does not connect again when the handler of a loss stops it", () => {
  const watcher = watchLive(normalizeLive("ws://example.com/cable"), {
    message: () => {},
    state: (state) => state === "lost" && watcher.stop(),
  })
  newest().onopen()
  newest().onclose()

  mock.timers.tick(60_000)
  assert.equal(FakeSocket.all.length, 1)
})

test("stops, and connects at once on request", () => {
  const { log, watcher } = watch("ws://example.com/cable")
  newest().onclose()
  watcher.retry()
  assert.equal(FakeSocket.all.length, 2, "no wait")
  watcher.retry()
  assert.equal(FakeSocket.all.length, 2, "nothing to do while it connects")

  watcher.stop()
  assert.equal(newest().closed, true)
  mock.timers.tick(60_000)
  assert.equal(FakeSocket.all.length, 2)
  assert.deepEqual(log, [["lost", false]], "the end of a stopped connection is not a loss")
})

test("hears a stream of server-sent events", () => {
  const { log } = watch({ url: "http://example.com/events", type: "sse", events: ["change"] })
  const source = newest()
  assert.equal(source.url, "http://example.com/events")

  source.onopen()
  source.onmessage({ data: '{"id": 1}' })
  source.listeners.change({ data: '{"id": 2}' })
  assert.deepEqual(log, [
    ["open", false],
    ["message", { id: 1 }],
    ["message", { id: 2 }],
  ])

  source.onerror()
  assert.equal(source.closed, true)
  assert.deepEqual(log.at(-1), ["lost", false])
  mock.timers.tick(1000)
  assert.equal(FakeSocket.all.length, 2)
})

test("gives nothing after it stops, though the socket still talks", () => {
  const { log, watcher } = watch({ url: "ws://example.com/cable", subscribe: "hello" })
  const socket = newest()
  watcher.stop()

  socket.onopen()
  socket.onmessage({ data: "1" })
  assert.deepEqual(log, [])
  assert.deepEqual(socket.sent, [])
})

test("sends cookies to an event stream at another origin only on request", () => {
  watch({ url: "http://example.com/events", type: "sse" })
  assert.deepEqual(newest().protocols, { withCredentials: false })

  watch({ url: "http://example.com/events", type: "sse", withCredentials: true })
  assert.deepEqual(newest().protocols, { withCredentials: true })
})

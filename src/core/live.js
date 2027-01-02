// Keep a connection to a server that says when records change: a WebSocket, or a stream of
// server-sent events. A lost connection comes back by itself.

/**
 * What the developer writes in the `live` option. A string is the `url`.
 *
 * @typedef {object} LiveConfig
 * @property {string} url  The URL of the socket or of the event stream. It can be relative to
 *   the page. `http:` becomes `ws:` for a socket.
 * @property {"websocket"|"sse"} [type]  Default `websocket`.
 * @property {string|string[]} [protocols]  The subprotocols of a socket.
 * @property {string|object|Array<string|object>|((socket: WebSocket) => void)} [subscribe]  For
 *   a socket: what to send when the
 *   connection opens. A message, a list of messages, or a function. An object goes as JSON.
 * @property {string[]} [events]  For an event stream: the names of the events to hear, beside
 *   those with no name.
 * @property {boolean} [withCredentials]  For an event stream at another origin: send the
 *   cookies. The stream of the page's own origin always gets them.
 * @property {(data: *, panel: import("../elements/data-panel.js").DataPanel) =>
 *   boolean|LiveChange} [changed]  Does this message
 *   say that the records changed? `data` is the message, read as JSON when it is JSON. Default:
 *   every message, but not the ones that only keep the connection alive.
 */

/**
 * An answer of `changed` that names the one record that changed. The panel loads that record
 * only, and only when it has the record.
 *
 * @typedef {object} LiveChange
 * @property {string|number} id  The primary key of the record.
 * @property {object} [record]  The record as it is now, or the fields of it that changed. With
 *   it, the panel sends no request.
 */

/**
 * @typedef {object} Live  The `live` option, normalized.
 * @property {string} url
 * @property {"websocket"|"sse"} type
 * @property {string[]} protocols
 * @property {(socket: WebSocket) => void} subscribe
 * @property {string[]} events
 * @property {boolean} withCredentials
 * @property {(data: *, panel: *) => boolean|LiveChange} changed
 */

// Action Cable, Phoenix and others send these to keep the connection alive. The message that
// confirms a subscription is not one of them: a change can come before the subscription.
const KEEP_ALIVE = ["ping", "pong", "heartbeat", "welcome"]

/** @param {*} data */
function isNews(data) {
  const type = data && typeof data === "object" ? (data.type ?? data.event) : null

  return !KEEP_ALIVE.includes(type)
}

/**
 * @param {string|LiveConfig|null|undefined} config
 * @returns {Live|null}
 */
export function normalizeLive(config) {
  const given = typeof config === "string" ? { url: config } : config
  if (!given || typeof given.url !== "string" || !given.url) {
    return null
  }

  const messages = /** @type {any[]} */ ([]).concat(given.subscribe ?? [])
  const subscribe =
    typeof given.subscribe === "function"
      ? /** @type {Live["subscribe"]} */ (given.subscribe)
      : (/** @type {WebSocket} */ socket) =>
          messages.forEach((message) =>
            socket.send(typeof message === "string" ? message : JSON.stringify(message)),
          )

  return {
    url: given.url,
    type: given.type === "sse" ? "sse" : "websocket",
    protocols: /** @type {string[]} */ ([]).concat(given.protocols ?? []),
    subscribe,
    events: /** @type {string[]} */ ([]).concat(given.events ?? []),
    withCredentials: Boolean(given.withCredentials),
    changed: typeof given.changed === "function" ? given.changed : isNews,
  }
}

/** @param {string} text */
function parse(text) {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/**
 * The URL to connect to.
 *
 * @param {Live} live
 * @param {string} [base]  The URL of the page.
 */
export function liveUrl(live, base = globalThis.location?.href) {
  const url = new URL(live.url, base)
  if (live.type === "websocket") {
    url.protocol = { "http:": "ws:", "https:": "wss:" }[url.protocol] ?? url.protocol
  }

  return url.href
}

/**
 * One connection. `ended` runs once, when the connection is gone for any reason.
 *
 * @param {Live} live
 * @param {{opened: () => void, message: (data: *) => void, ended: () => void}} handlers
 * @returns {() => void}  Call this to close the connection.
 */
function open(live, { opened, message, ended }) {
  let over = false
  const end = () => {
    if (!over) {
      over = true
      ended()
    }
  }
  /**
   * A connection that is over can still give a message: a socket takes time to close.
   *
   * @param {MessageEvent} event
   */
  const hear = (event) => over || message(parse(event.data))

  if (live.type === "sse") {
    const source = new globalThis.EventSource(liveUrl(live), {
      withCredentials: live.withCredentials,
    })
    source.onopen = () => over || opened()
    source.onmessage = hear
    // `onmessage` hears the events with no name, and those with the name "message".
    live.events
      .filter((name) => name !== "message")
      .forEach((name) => source.addEventListener(name, hear))
    // The browser tries again by itself, but not after every kind of failure. One way to come
    // back is easier to reason about, so close and let the caller connect again.
    source.onerror = () => {
      source.close()
      end()
    }

    return () => {
      over = true
      source.close()
    }
  }

  const socket = new globalThis.WebSocket(liveUrl(live), live.protocols)
  socket.onopen = () => {
    if (over) {
      return
    }

    live.subscribe(socket)
    // The function of the page can close the socket.
    if (!over) {
      opened()
    }
  }
  socket.onmessage = hear
  socket.onclose = end
  socket.onerror = () => {
    socket.close()
    end()
  }

  return () => {
    over = true
    socket.close()
  }
}

const RETRY_MS = 1000
const RETRY_MAX_MS = 30_000
// A connection that stays open this long is the end of the trouble.
const STABLE_MS = 5000

/**
 * Connect, and connect again each time the connection is lost. The wait doubles after each
 * failure, up to half a minute, and a part of it is random so that many pages do not come back
 * at the same moment.
 *
 * @param {Live} live
 * @param {object} handlers
 * @param {(data: *) => void} handlers.message
 * @param {(state: "open"|"lost", missed: boolean) => void} handlers.state  `missed` is true
 *   for an open that follows a loss, or a failure to connect: the page may have missed messages.
 * @returns {{stop: () => void, retry: () => void}}  `retry` connects now if a wait is in
 *   progress.
 */
export function watchLive(live, handlers) {
  /** @type {(() => void)|null} */
  let close = null
  // The wait for the next connection, when one is in progress.
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let timer
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let stable
  let failures = 0
  let missed = false
  let stopped = false

  const connect = () => {
    timer = undefined
    if (stopped) {
      return
    }

    try {
      close = open(live, {
        opened: () => {
          // A server that closes each connection at once must not get a new one each second,
          // so the waits start again only when the connection stays.
          stable = setTimeout(() => (failures = 0), STABLE_MS)
          // The handler can lose the connection, which sets `missed` again.
          const before = missed
          missed = false
          handlers.state("open", before)
        },
        message: handlers.message,
        ended: lost,
      })
    } catch {
      // A bad URL, or a browser with no such connection.
      lost()
    }
  }

  function lost() {
    close = null
    clearTimeout(stable)
    if (stopped) {
      return
    }

    missed = true
    handlers.state("lost", false)
    // The handler can stop the watcher.
    if (stopped) {
      return
    }
    const wait = Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** failures++)
    timer = setTimeout(connect, wait * (0.75 + Math.random() * 0.25))
  }

  connect()

  return {
    stop() {
      stopped = true
      clearTimeout(timer)
      clearTimeout(stable)
      close?.()
    },
    retry() {
      if (timer !== undefined && !stopped) {
        clearTimeout(timer)
        failures = 0
        connect()
      }
    },
  }
}

// Shared setup for the tests of the `<data-panel>` element: a DOM emulator, and the mock API in
// place of `fetch`.

import { afterEach } from "node:test"

import { GlobalRegistrator } from "@happy-dom/global-registrator"

// Load the mock API before the DOM emulator replaces `Request` and `Response`.
import { createMockApi } from "../../dev/mock-api.js"
import { syncSelects, userActions, wait } from "./dom.js"

export * from "./dom.js"

const NativeRequest = globalThis.Request

GlobalRegistrator.register({ url: "http://localhost:8080/" })
// The emulator has no dialogs.
globalThis.confirm = () => true

export const { html, defaults } = await import("../../src/index.js")

/**
 * The server side of a test.
 *
 * @property {ReturnType<typeof createMockApi>} api  Set this before `mount` to change the data.
 * @property {Array<{method: string, path: string, origin: string, headers: object, body: *}>} calls
 * @property {((call: object) => Promise<void>|void)|null} gate  Called before each answer. A test
 *   can return a promise to hold a response back.
 */
export const mock = { api: null, calls: [], gate: null }

let pending = 0

// Send the panel's requests to the mock API, and keep a record of them.
export async function fetch(url, init) {
  const request = new NativeRequest(new URL(url, "http://localhost:8080/").href, init)
  const { origin, pathname, search } = new URL(request.url)
  const call = { method: request.method, path: pathname + search, origin, headers: init.headers }
  call.body = init.body ? JSON.parse(init.body) : null
  mock.calls.push(call)

  pending++
  try {
    await mock.gate?.(call)
    return await mock.api.handle(request)
  } finally {
    pending--
  }
}

/** The request at the given place in the list of calls, as `METHOD /path`. */
export function sent(index = -1) {
  const call = mock.calls.at(index)

  return call ? `${call.method} ${call.path}` : null
}

/**
 * Hold back the responses to the requests that match, until the returned function is called.
 *
 * @param {(call: object) => boolean} matches
 */
export function hold(matches) {
  let release
  const held = new Promise((resolve) => (release = resolve))
  const before = mock.gate
  mock.gate = async (call) => {
    await before?.(call)
    if (matches(call)) {
      await held
    }
  }

  return release
}

// Let the pending work of the page run, but do not wait for a response that a test holds back.
export async function tick(panel, turns = 5) {
  for (let i = 0; i < turns; i++) {
    await wait(0)
    await panel.updateComplete
  }
}

// Wait until the panel has no request in progress and has rendered the result.
export async function settle(panel) {
  for (let i = 0; i < 5 || pending; i++) {
    await wait(0)
    await panel.updateComplete
  }

  syncSelects(panel)
}

export const { click, change, submit } = userActions(settle)

/** Open the filters, and add the filter of the field with this label. */
export async function addFilter(panel, label) {
  if (!panel.querySelector(":scope > .dp-body > .dp-filters")) {
    await click(panel, panel.querySelector(":scope > .dp-header"), "Filter")
  }
  const box = panel.querySelector(":scope > .dp-body > .dp-filters > .dp-filter-add")
  if (!box.querySelector("[role=listbox]")) {
    box.querySelector("input").click()
    await settle(panel)
  }
  await click(panel, box, label)
}

/**
 * Put a panel in the page, and wait for its first load.
 *
 * @param {string} src
 * @param {object} [config]
 * @param {(panel: HTMLElement) => void} [prepare]  Runs before the panel is in the page.
 */
export async function mount(src, config = {}, prepare = null) {
  const panel = place(src, config, prepare)
  await settle(panel)

  return panel
}

/** Put a panel in the page, and do not wait for it. */
export function place(src, config = {}, prepare = null) {
  mock.api ??= createMockApi()
  mock.calls = []

  const panel = document.createElement("data-panel")
  panel.src = src
  // The tests answer a question of the panel with the `confirm` of the page.
  panel.config = { fetch, confirm: (message) => globalThis.confirm(message), ...config }
  prepare?.(panel)
  document.body.append(panel)

  return panel
}

export { createMockApi }

afterEach(() => {
  document.body.replaceChildren()
  document.head.replaceChildren()
  document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT"
  mock.api = null
  mock.gate = null
})

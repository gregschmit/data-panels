// Shared setup for the live tests: a DOM emulator whose page is at the origin of the harness
// application, and the network of Node for the panel's requests.

import { afterEach } from "node:test"

import { GlobalRegistrator } from "@happy-dom/global-registrator"

import { syncSelects, userActions, wait } from "../test/support/dom.js"
import { nativeForm } from "../test/support/native.js"

export * from "../test/support/dom.js"

export const origin = process.env.HARNESS_URL
if (!origin) {
  throw new Error("Start the live tests with `npm run test:rrf` or `npm run test:drf`.")
}

// Keep the network of Node. The emulator brings its own, with the rules of a browser.
const nativeFetch = globalThis.fetch

GlobalRegistrator.register({ url: `${origin}/` })
export const { html } = await import("../src/index.js")

/** The requests of the panels: `{ method, path, body }`. */
export const calls = []

let pending = 0

async function fetch(url, init) {
  const target = new URL(url, origin)
  const call = { method: init.method, path: target.pathname + target.search, status: 0 }
  const form = typeof init.body === "object" && init.body !== null
  call.body = init.body && !form ? JSON.parse(init.body) : null
  calls.push(call)

  pending++
  try {
    let sent = init.body
    if (form) {
      // A write with a file: `form` has its parts.
      const { data, parts } = await nativeForm(init.body)
      sent = data
      call.form = parts
    }
    const response = await nativeFetch(target, { ...init, body: sent })
    // Read the body here, so that `settle` knows when the answer is complete.
    const body = await response.text()
    call.status = response.status
    call.answer = body

    return {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      text: async () => body,
    }
  } finally {
    pending--
  }
}

/** The request at the given place in the list of calls, as `METHOD /path`. */
export function sent(index = -1) {
  const call = calls.at(index)

  return call ? `${call.method} ${call.path}` : null
}

/** The last request with the given method. */
export const last = (method) => calls.findLast((call) => call.method === method)

/** Ask the application directly, without a panel. */
export async function api(path, { method = "GET", body } = {}) {
  const response = await nativeFetch(new URL(path, origin), {
    method,
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.text()

  return data ? JSON.parse(data) : null
}

/** The content of a file of the application, as text. */
export async function download(url) {
  const response = await nativeFetch(new URL(url, origin))

  return { status: response.status, text: await response.text() }
}

// Wait until the panel has no request in progress and has rendered the result.
export async function settle(panel) {
  for (let i = 0; i < 5 || pending; i++) {
    await wait(pending ? 5 : 0)
    await panel.updateComplete
  }

  syncSelects(panel)
}

export const { click, change, submit, addFilter } = userActions(settle)

/** Wait until the condition holds: a message of the server comes in its own time. */
export async function until(condition, ms = 5000) {
  for (let spent = 0; !condition(); spent += 20) {
    if (spent >= ms) {
      throw new Error("The wait ended before the condition held.")
    }
    await wait(20)
  }
}

/** Put a panel in the page, and wait for its first load. */
export async function mount(src, config = {}) {
  calls.length = 0

  const panel = document.createElement("data-panel")
  panel.src = src
  panel.config = { fetch, confirm: () => true, ...config }
  document.body.append(panel)
  await settle(panel)

  return panel
}

/** Type into a search box or a text filter, and wait for the list. */
export async function type(panel, input, value) {
  input.value = value
  input.dispatchEvent(new Event("change", { bubbles: true }))
  await settle(panel)
}

// The column of a field in the table, by its label.
export function column(panel, label) {
  const heads = [
    ...panel.querySelectorAll(":scope > .dp-body > .dp-table-wrapper > table > thead th"),
  ]

  return heads.findIndex((head) => head.textContent.replace(/\s+/g, " ").trim() === label)
}

afterEach(() => {
  document.body.replaceChildren()
  localStorage.clear()
})

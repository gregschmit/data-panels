// What the panel does when it leaves the page, returns to it, or gets another source while work
// is on its way.

import assert from "node:assert/strict"
import { test } from "node:test"

import {
  button,
  cells,
  change,
  click,
  fill,
  footer,
  header,
  hold,
  mock,
  mount,
  place,
  rows,
  sent,
  settle,
  text,
  tick,
  wait,
} from "../support/panel.js"

const paths = (method) =>
  mock.calls.filter((call) => call.method === method).map((call) => call.path)

test("stops the deletion of a selection when the page gives the panel another source", async () => {
  const panel = await mount("/api/users", { selectable: true })
  for (const i of [0, 1, 2]) {
    await change(panel, rows(panel)[i].querySelector("td.dp-select input"), true)
  }
  panel.addEventListener("dp-change", () => (panel.src = "/api/teams"), { once: true })

  await click(panel, panel.querySelector(".dp-batch"), "Delete")
  assert.deepEqual(paths("DELETE"), ["/api/users/1"])
  assert.equal(text(panel.querySelector(".dp-title")), "Teams")
})

test("stops the deletion of a selection when the panel leaves the page", async () => {
  const panel = await mount("/api/users", { selectable: true })
  for (const i of [0, 1, 2]) {
    await change(panel, rows(panel)[i].querySelector("td.dp-select input"), true)
  }
  panel.addEventListener("dp-change", () => panel.remove(), { once: true })

  button(panel.querySelector(".dp-batch"), "Delete").click()
  await settle(panel)
  assert.deepEqual(paths("DELETE"), ["/api/users/1"])
  const gets = paths("GET").length

  // The panel has the list as it is now when it returns.
  document.body.append(panel)
  await settle(panel)
  assert.equal(paths("GET").length, gets + 1)
  assert.equal(cells(rows(panel)[0])[1], "2")
  assert.equal(header(panel).querySelector(".dp-spinner"), null)
})

test("stops an action on a selection when the panel leaves the page", async () => {
  const panel = await mount("/api/users", {
    selectable: true,
    memberActions: [{ name: "promote", batch: true }],
    // The code of the page runs for each request.
    headers: ({ url }) => {
      if (url.endsWith("/2/promote")) {
        panel.remove()
      }
      return {}
    },
  })
  for (const i of [1, 2, 3]) {
    await change(panel, rows(panel)[i].querySelector("td.dp-select input"), true)
  }

  button(panel.querySelector(".dp-batch"), "Promote").click()
  await settle(panel)
  assert.deepEqual(paths("POST"), ["/api/users/2/promote"])
})

test("has a source and a configuration when the page takes the attributes away", async () => {
  const panel = await mount("/api/users", { fields: ["id", "login"] })
  const before = mock.calls.length

  panel.setAttribute("src", "/api/teams")
  panel.removeAttribute("src")
  panel.setAttribute("config", '{"title":"People"}')
  panel.removeAttribute("config")
  await settle(panel)
  assert.equal(panel.src, "")
  assert.deepEqual(panel.config, {})
  assert.equal(mock.calls.length, before, "nothing to ask with no source")
  assert.equal(rows(panel).length, 0)
})

test("loads nothing while it is out of the page, and loads again when it returns", async () => {
  const config = { schema: false, clientSide: true, fields: ["id"] }
  const panel = await mount("/api/drf/users/", config)
  assert.equal(rows(panel).length > 0, true)

  mock.calls.length = 0
  const release = hold((call) => call.path === "/api/drf/users/")
  panel.refresh()
  await tick(panel)
  panel.remove()
  release()
  await settle(panel)
  assert.deepEqual(paths("GET"), ["/api/drf/users/"], "no more pages for a panel that left")
  assert.equal(panel._loading, false)

  let loads = 0
  panel.addEventListener("dp-load", () => loads++)
  document.body.append(panel)
  await settle(panel)
  assert.equal(paths("GET").length, 7, "every page, from the first")
  assert.equal(loads, 1)
})

test("ends the load and the export of a panel that leaves the page at its first load", async () => {
  const release = hold((call) => call.method === "GET")
  const panel = place("/api/users", { schema: false, canExport: true })
  await tick(panel)
  const exported = panel._export()
  await tick(panel)
  panel.remove()
  release()
  await exported
  await settle(panel)

  assert.equal(panel._loading, false)
  assert.equal(panel._loadWaiters.length, 0)

  // The setup starts again when the panel returns.
  document.body.append(panel)
  await settle(panel)
  assert.equal(rows(panel).length, 10)
  assert.equal(button(header(panel), "Export").disabled, false)
})

test("sends a search that waited for a pause when the panel moves in the page", async () => {
  const panel = await mount("/api/users")
  const search = header(panel).querySelector(".dp-search")
  search.value = "bob"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  await tick(panel)

  const other = document.createElement("div")
  document.body.append(other)
  other.append(panel)
  await settle(panel)
  assert.equal(sent(), "GET /api/users?search=bob")
  assert.ok(rows(panel).every((row) => cells(row)[1].startsWith("bob")))
})

test("says nothing of an action that fails after the panel got another source", async () => {
  let fail
  const panel = await mount("/api/users", {
    collectionActions: [{ name: "sync", run: () => new Promise((_, reject) => (fail = reject)) }],
  })
  button(header(panel), "Sync").click()
  await tick(panel)

  const release = hold((call) => call.method === "OPTIONS")
  panel.src = "/api/teams"
  await tick(panel)
  fail(new Error("Too late"))
  await tick(panel)
  assert.equal(panel.querySelector(".dp-alert-error"), null)
  assert.ok(header(panel).querySelector(".dp-spinner"), "the new source still loads")

  release()
  await settle(panel)
  assert.equal(panel.querySelector(".dp-alert-error"), null)
  assert.equal(rows(panel).length, 4)
})

test("leaves the refresh at an interval to the setup of the new source", async () => {
  const panel = await mount("/api/users", { autoRefreshSeconds: 0.03 })
  const users = hold((call) => call.method === "GET" && call.path === "/api/users")
  await wait(60)
  await tick(panel)

  const schema = hold((call) => call.method === "OPTIONS")
  panel.src = "/api/teams"
  await tick(panel)
  users()
  await wait(100)
  await tick(panel)
  assert.deepEqual(
    mock.calls.filter((call) => call.path.startsWith("/api/teams")).map((call) => call.method),
    ["OPTIONS"],
    "no records before the description",
  )

  schema()
  await settle(panel)
  assert.equal(rows(panel).length, 4)
  panel.remove()
})

test("starts one setup when a panel returns with a new source", async () => {
  const panel = await mount("/api/users")
  panel.remove()
  panel.src = "/api/emails"
  await panel.updateComplete
  panel.src = "/api/teams"
  document.body.append(panel)
  await settle(panel)

  assert.deepEqual(paths("OPTIONS").slice(1), ["/api/teams"])
  assert.equal(text(panel.querySelector(".dp-title")), "Teams")
})

test("keeps a number only for the rows that it shows", async () => {
  const panel = await mount("/api/users", { pagination: { pageSize: 5 } })
  for (const page of ["2", "3"]) {
    await click(panel, footer(panel), page)
  }

  assert.equal(panel._rowIds.size, 5)
  await click(panel, footer(panel), "1")
  await click(panel, rows(panel)[0], "Show")
  const ids = [...panel.querySelectorAll("[id]")].map((element) => element.id)
  assert.equal(new Set(ids).size, ids.length, "each id once")
})

test("stops the deletion of a selection when the panel left the page and is back", async () => {
  const panel = await mount("/api/users", { selectable: true })
  for (const i of [0, 1, 2]) {
    await change(panel, rows(panel)[i].querySelector("td.dp-select input"), true)
  }
  const release = hold((call) => call.method === "DELETE")
  button(panel.querySelector(".dp-batch"), "Delete").click()
  await tick(panel)

  panel.remove()
  document.body.append(panel)
  release()
  await settle(panel)
  assert.deepEqual(paths("DELETE"), ["/api/users/1"])
  assert.equal(cells(rows(panel)[0])[1], "2", "the list as it is now")
  assert.equal(header(panel).querySelector(".dp-spinner"), null)
})

test("gives no file when the panel left the page during the export, and is back", async (t) => {
  let files = 0
  t.mock.method(URL, "createObjectURL", () => `blob:${files++}`)
  t.mock.method(URL, "revokeObjectURL", () => {})
  const panel = await mount("/api/users", { canExport: true })
  mock.calls.length = 0
  const release = hold((call) => call.method === "GET")
  button(header(panel), "Export").click()
  await tick(panel)

  panel.remove()
  document.body.append(panel)
  release()
  await settle(panel)
  assert.equal(files, 0)
  assert.equal(mock.calls.length, 1, "no more pages")
  assert.equal(button(header(panel), "Export").disabled, false)
})

test("loads the list when the panel returns, after a save that ended while it was away", async () => {
  const panel = await mount("/api/users")
  await click(panel, header(panel), "New")
  const form = panel.querySelector(".dp-new form")
  fill(form, "login", "zed")
  const release = hold((call) => call.method === "POST")
  form.requestSubmit()
  await tick(panel)

  let loads = 0
  panel.addEventListener("dp-load", () => loads++)
  panel.remove()
  mock.calls.length = 0
  release()
  await settle(panel)
  assert.deepEqual(paths("GET"), [], "no load while the panel is away")
  assert.equal(loads, 0)

  document.body.append(panel)
  await settle(panel)
  assert.deepEqual(paths("GET"), ["/api/users"])
  assert.equal(text(panel.querySelector(".dp-count")), "10 of 58 Total")
})

test("loads again, with the new search, when both waited for the panel to return", async () => {
  const config = { schema: false, clientSide: true, searchable: true, fields: ["id", "login"] }
  const panel = await mount("/api/plain/users", config)
  const release = hold((call) => call.method === "GET")
  panel.refresh()
  await tick(panel)
  const search = header(panel).querySelector(".dp-search")
  search.value = "bob"
  search.dispatchEvent(new Event("input", { bubbles: true }))
  await tick(panel)

  panel.remove()
  release()
  await settle(panel)
  mock.calls.length = 0
  document.body.append(panel)
  await settle(panel)
  assert.deepEqual(paths("GET"), ["/api/plain/users"], "the load that the panel owed")
  assert.ok(rows(panel).length > 0)
  assert.ok(rows(panel).every((row) => cells(row)[1].startsWith("bob")))
})

test("does not load its old source when it returns with a new one", async () => {
  const panel = await mount("/api/users")
  const release = hold((call) => call.method === "GET")
  panel.refresh()
  await tick(panel)

  panel.remove()
  panel.src = "/api/teams"
  document.body.append(panel)
  release()
  await settle(panel)
  assert.deepEqual(paths("GET").slice(2), ["/api/teams"])
  assert.equal(text(panel.querySelector(".dp-title")), "Teams")
})

test("keeps every record of an association that came whole", async () => {
  const panel = await mount("/api/users")
  const entry = panel._optionsOf("/teams")
  for (let id = 1; id <= 1200; id++) {
    entry.known.set(String(id), { id })
  }

  panel._trimKnown(entry)
  assert.equal(entry.known.size, 1200)
  entry.long = true
  panel._trimKnown(entry)
  assert.equal(entry.known.size, 1000)
  assert.ok(!entry.known.has("1") && entry.known.has("1200"), "the oldest go first")
})

// The page can take the panel away just after it answers a question.
const leavesAfterYes = (panel) => () => {
  queueMicrotask(() => queueMicrotask(() => panel().remove()))
  return true
}

test("writes nothing when the panel leaves the page just after the answer to its question", async () => {
  const panel = await mount("/api/users", {
    selectable: true,
    memberActions: [{ name: "promote", batch: true, confirm: "Promote them?" }],
    confirm: leavesAfterYes(() => panel),
  })
  const select = async () => {
    for (const i of [0, 1, 2]) {
      await change(panel, rows(panel)[i].querySelector("td.dp-select input"), true)
    }
  }

  await select()
  button(panel.querySelector(".dp-batch"), "Delete").click()
  await wait(20)
  assert.equal(panel.isConnected, false)
  assert.deepEqual(paths("DELETE"), [])

  document.body.append(panel)
  await settle(panel)
  button(panel.querySelector(".dp-batch"), "Promote").click()
  await wait(20)
  assert.equal(panel.isConnected, false)
  assert.deepEqual(paths("POST"), [])

  // The delete of one record, too.
  document.body.append(panel)
  await settle(panel)
  button(rows(panel)[0], "Delete").click()
  await wait(20)
  assert.equal(panel.isConnected, false)
  assert.deepEqual(paths("DELETE"), [])
})

test("opens one connection when the panel leaves and returns two times in a row", async (t) => {
  const sockets = []
  const given = globalThis.WebSocket
  t.after(() => (globalThis.WebSocket = given))
  globalThis.WebSocket = class {
    constructor() {
      sockets.push(this)
    }

    close() {
      this.closed = true
    }
  }
  const panel = await mount("/api/users", { live: "/cable" })
  assert.equal(sockets.length, 1)

  for (const _ of [1, 2]) {
    panel.remove()
    document.body.append(panel)
  }
  await settle(panel)
  assert.equal(sockets.length, 2)
  assert.deepEqual(
    sockets.map((socket) => Boolean(socket.closed)),
    [true, false],
  )
})

test("frees the Export button of a panel that left the page during an export", async () => {
  const panel = await mount("/api/users", { canExport: true })
  const release = hold((call) => call.method === "GET")
  button(header(panel), "Export").click()
  await tick(panel)
  assert.equal(button(header(panel), "Export").disabled, true)

  panel.remove()
  document.body.append(panel)
  await tick(panel)
  assert.equal(button(header(panel), "Export").disabled, false)
  assert.equal(header(panel).querySelector(".dp-spinner"), null)
  release()
  await settle(panel)
})

import assert from "node:assert/strict"
import { mock as stubs, test } from "node:test"

import {
  button,
  cells,
  change,
  click,
  createMockApi,
  fetch,
  mock,
  mount,
  rows,
  settle,
  text,
} from "../support/panel.js"

const alertText = (panel, type) => text(panel.querySelector(`.dp-alert-${type} span`))
const question = (panel) => panel.querySelector(":scope > dialog.dp-confirm")
const deletes = () => mock.calls.filter((call) => call.method === "DELETE").map((call) => call.path)

// A function of the page that answers when the test says so.
function ask() {
  const answers = []
  const confirm = () => new Promise((resolve) => answers.push(resolve))

  return { answers, confirm }
}

// An API that refuses every delete.
async function refusing(url, init) {
  const response = await fetch(url, init)
  if (init.method !== "DELETE") {
    return response
  }

  return { ok: false, status: 500, statusText: "Server Error", text: async () => "" }
}

test("does nothing with a yes that comes after the panel got another source", async () => {
  const { answers, confirm } = ask()
  const panel = await mount("/api/users", { confirm })

  button(rows(panel)[1], "Delete").click()
  panel.src = "/api/teams"
  await settle(panel)
  answers[0](true)
  await settle(panel)

  assert.deepEqual(deletes(), [], "team 2 is not user 2")
})

test("takes only the answer to the newest question", async () => {
  const { answers, confirm } = ask()
  const panel = await mount("/api/users", { confirm })

  button(rows(panel)[1], "Delete").click()
  button(rows(panel)[2], "Delete").click()
  await settle(panel)
  answers[0](true)
  answers[1](true)
  await settle(panel)

  assert.deepEqual(deletes(), ["/api/users/3"])
})

test("reports a function of the page that fails, and does nothing", async () => {
  const panel = await mount("/api/users", {
    confirm: async () => {
      throw new Error("No dialog here")
    },
  })

  await click(panel, rows(panel)[1], "Delete")
  assert.equal(alertText(panel, "error"), "No dialog here")
  assert.deepEqual(deletes(), [])
})

test("says no to its question when it leaves the page", async () => {
  const panel = await mount("/api/users", { confirm: null })

  button(rows(panel)[1], "Delete").click()
  await settle(panel)
  assert.ok(question(panel).open)

  panel.remove()
  document.body.append(panel)
  await settle(panel)
  assert.equal(question(panel), null)
  assert.deepEqual(deletes(), [])
})

test("does nothing when the record is gone at the time of the answer", async () => {
  const panel = await mount("/api/users", { confirm: null })

  button(rows(panel)[1], "Delete").click()
  await settle(panel)
  mock.api.users.splice(1, 1)
  await panel.refresh()
  await click(panel, question(panel), "Delete")

  assert.deepEqual(deletes(), [])
  assert.equal(alertText(panel, "warning"), "The records changed, so nothing was done.")
  assert.equal(question(panel), null)
})

test("does nothing when a record refuses the action at the time of the answer", async () => {
  const panel = await mount("/api/users", { confirm: null, selectable: true })
  const boxes = rows(panel).map((row) => row.querySelector("td.dp-select input"))
  await change(panel, boxes[0], true)
  await change(panel, boxes[1], true)

  button(panel.querySelector(".dp-batch"), "Delete").click()
  await settle(panel)
  assert.match(text(question(panel)), /delete 2 records\?/)
  mock.api.users[1]["can_delete?"] = false
  await panel.refresh()
  await click(panel, question(panel), "Delete")

  assert.deepEqual(deletes(), [])
  assert.equal(alertText(panel, "warning"), "The records changed, so nothing was done.")
})

test("acts on the record as the list has it at the time of the answer", async () => {
  const seen = []
  const panel = await mount("/api/users", {
    confirm: null,
    memberActions: [
      {
        name: "greet",
        inline: true,
        confirm: "Greet?",
        run: ({ record }) => seen.push(record.name),
      },
    ],
  })

  button(rows(panel)[1], "Greet").click()
  await settle(panel)
  mock.api.users[1].name = "Robert Jones"
  await panel.refresh()
  await click(panel, question(panel), "Greet")

  assert.deepEqual(seen, ["Robert Jones"])
})

test("keeps a new question when the dialog of the old one tells late that it closed", async (t) => {
  // A browser sends the `close` event after the code that closed the dialog is done.
  const close = HTMLDialogElement.prototype.close
  t.after(() => (HTMLDialogElement.prototype.close = close))
  HTMLDialogElement.prototype.close = function () {
    if (this.open) {
      this.removeAttribute("open")
      setTimeout(() => this.dispatchEvent(new Event("close")), 0)
    }
  }

  const panel = await mount("/api/users", { confirm: null })
  button(rows(panel)[1], "Delete").click()
  await settle(panel)
  button(rows(panel)[2], "Delete").click()
  await settle(panel)
  assert.ok(question(panel)?.open, "the second question is still there")

  await click(panel, question(panel), "Delete")
  assert.deepEqual(deletes(), ["/api/users/3"])
})

test("names its dialog with the action, and describes it with the question", async () => {
  const panel = await mount("/api/users", { confirm: null })

  button(rows(panel)[1], "Delete").click()
  await settle(panel)
  const dialog = question(panel)
  assert.equal(dialog.getAttribute("aria-label"), "Delete")
  const described = document.getElementById(dialog.getAttribute("aria-describedby"))
  assert.equal(text(described), "Are you sure you want to delete this record?")
})

test("leaves the list alone when no record of a selection was deleted", async () => {
  const panel = await mount("/api/users", { selectable: true, fetch: refusing })
  const boxes = rows(panel).map((row) => row.querySelector("td.dp-select input"))
  await change(panel, boxes[0], true)
  await change(panel, boxes[1], true)
  const loads = mock.calls.filter((call) => call.method === "GET").length

  await click(panel, panel.querySelector(".dp-batch"), "Delete")
  assert.equal(alertText(panel, "error"), "Deleted 0 of 2 records. [500 Server Error]")
  assert.equal(mock.calls.filter((call) => call.method === "GET").length, loads)
  assert.equal(panel.querySelector(".dp-spinner"), null)
  assert.equal(panel.selected.length, 2, "the user can try again")
})

test("counts one record as one record", async () => {
  const asked = []
  const panel = await mount("/api/users", {
    selectable: true,
    confirm: (message) => asked.push(message),
  })
  await change(panel, rows(panel)[0].querySelector("td.dp-select input"), true)

  await click(panel, panel.querySelector(".dp-batch"), "Delete")
  assert.deepEqual(asked, ["Are you sure you want to delete 1 record?"])
  assert.equal(alertText(panel, "success"), "Deleted 1 record.")
})

test("asks again, after a wait, for an associated record that the server failed to give", async (t) => {
  stubs.timers.enable({ apis: ["Date"], now: 1_000_000 })
  t.after(() => stubs.timers.reset())

  mock.api = createMockApi()
  mock.api.users[1].manager_id = 37
  let failures = 1
  const flaky = async (url, init) => {
    const response = await fetch(url, init)
    if (!String(url).includes("/users/37/") || !failures) {
      return response
    }

    failures--
    return { ok: false, status: 503, statusText: "Unavailable", text: async () => "" }
  }
  const panel = await mount("/api/drf/users/", {
    schema: false,
    fetch: flaky,
    fields: ["id", "login", "manager"],
    fieldConfig: {
      manager: { displayFields: ["login"], association: { src: "/api/drf/users/" } },
    },
  })
  const lookups = () => mock.calls.filter((call) => call.path === "/api/drf/users/37/").length
  assert.equal(lookups(), 1)
  assert.notEqual(cells(rows(panel)[1])[2], "alice37")

  // A render soon after the failure does not ask again.
  panel.requestUpdate()
  await settle(panel)
  assert.equal(lookups(), 1)

  stubs.timers.tick(6000)
  panel.requestUpdate()
  await settle(panel)
  assert.equal(lookups(), 2)
  assert.equal(cells(rows(panel)[1])[2], "alice37")
})

test("does nothing when a record refuses an action of the page at the time of the answer", async () => {
  const seen = []
  const panel = await mount("/api/users", {
    confirm: null,
    memberActions: [
      {
        name: "greet",
        inline: true,
        confirm: "Greet?",
        run: ({ record }) => seen.push(record.name),
      },
    ],
  })

  button(rows(panel)[1], "Greet").click()
  await settle(panel)
  mock.api.users[1]["can_greet?"] = false
  await panel.refresh()
  assert.equal(button(rows(panel)[1], "Greet"), undefined, "the row offers it no longer")
  await click(panel, question(panel), "Greet")

  assert.deepEqual(seen, [])
  assert.equal(alertText(panel, "warning"), "The records changed, so nothing was done.")
})

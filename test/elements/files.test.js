// A field that holds a file: the links that a record shows, the input of the form, and the
// write that carries the file.

import assert from "node:assert/strict"
import { test } from "node:test"

import {
  cells,
  choose,
  click,
  createMockApi,
  fetch,
  fill,
  header,
  mock,
  mount,
  rows,
  sent,
  settle,
  submit,
  text,
} from "../support/panel.js"

const file = (content, name, type = "text/plain") => new File([content], name, { type })
const base64 = (content) => Buffer.from(content).toString("base64")
const write = () =>
  mock.calls.findLast((call) => call.method !== "GET" && call.method !== "OPTIONS")
const editForm = (panel) => panel.querySelector(".dp-view-row .dp-edit form")
const contentOf = (key) => new TextDecoder().decode(mock.api.files.get(key).bytes)
// The files that a form shows for a field, each with the state of its box.
function old(form, name) {
  return [...form.querySelectorAll(`[data-dp-files="${name}"] .dp-files-old > li`)].map((item) => [
    text(item.querySelector(".dp-file")),
    item.querySelector("[data-dp-remove]")?.getAttribute("aria-label") ?? null,
  ])
}
const remove = (form, name, index) =>
  (form.querySelector(`[data-dp-files="${name}"] [data-dp-remove="${index}"]`).checked = true)

test("shows the files of a record as links", async () => {
  const panel = await mount("/api/documents")
  assert.deepEqual(cells(rows(panel)[0]).slice(1, 4), ["Manual", "manual.txt", "one.txt, two.txt"])
  assert.deepEqual(cells(rows(panel)[1]).slice(1, 4), ["Empty", "", ""])

  const links = [...rows(panel)[0].querySelectorAll("a.dp-file")]
  assert.deepEqual(
    links.map((link) => [link.getAttribute("href"), link.target, link.rel]),
    [
      ["/api/files/file-1/manual.txt", "_blank", "noopener"],
      ["/api/files/file-2/one.txt", "_blank", "noopener"],
      ["/api/files/file-3/two.txt", "_blank", "noopener"],
    ],
  )
  // The API sorts by the text of a record, not by a file.
  const heads = [...rows(panel)[0].closest("table").querySelectorAll("thead th")]
  assert.deepEqual(
    heads.map((head) => [text(head), head.hasAttribute("aria-sort")]),
    [
      ["ID", true],
      ["Title", true],
      ["File", false],
      ["Pages", false],
      ["Actions Columns Refresh", false],
    ],
  )

  await click(panel, rows(panel)[0], "Show")
  const shown = panel.querySelector(".dp-view-row .dp-show")
  assert.equal(shown.querySelectorAll("a.dp-file").length, 3)
})

test("makes no link from an address that can run a script", async () => {
  const answer = async (url, init) => {
    const response = await fetch(url, init)
    if (init.method !== "GET") {
      return response
    }
    const body = JSON.parse(await response.text())
    body.results[0].file.url = "java\nscript:alert(1)"
    body.results[0].pages[0].url = null

    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
  }
  const panel = await mount("/api/documents", { fetch: answer })

  const shown = [...rows(panel)[0].querySelectorAll(".dp-file")]
  assert.deepEqual(
    shown.map((item) => [item.localName, text(item)]),
    [
      ["span", "manual.txt"],
      ["span", "one.txt"],
      ["a", "two.txt"],
    ],
  )
})

test("makes a record with files, in the form that the API says it takes", async () => {
  const panel = await mount("/api/documents")

  await click(panel, header(panel), "New")
  const form = panel.querySelector(".dp-new form")
  const inputs = [...form.querySelectorAll("input[type=file]")]
  assert.deepEqual(
    inputs.map((input) => [input.name, input.multiple]),
    [
      ["file", false],
      ["pages", true],
    ],
  )
  assert.equal(form.querySelector(".dp-files-old"), null)
  assert.equal(form.querySelector(`label[for="${inputs[0].id}"]`).textContent.trim(), "File")
  assert.equal(form.querySelector(`label[for="${inputs[1].id}"]`).textContent.trim(), "Pages")

  fill(form, "title", "Report")
  choose(form, "file", file("The report.", "report.txt"))
  choose(form, "pages", file("One.", "1.txt"), file("Two.", "2.bin", ""))
  await submit(panel, form)

  // Rails REST Framework takes the content of a file in the JSON of the write.
  assert.equal(sent(-2), "POST /api/documents")
  assert.deepEqual(mock.calls.at(-2).body, {
    title: "Report",
    file: { io: base64("The report."), content_type: "text/plain", filename: "report.txt" },
    pages: [
      { io: base64("One."), content_type: "text/plain", filename: "1.txt" },
      { io: base64("Two."), content_type: "application/octet-stream", filename: "2.bin" },
    ],
  })
  assert.equal(panel.querySelector(".dp-new"), null, "the form closes")
  assert.deepEqual(cells(rows(panel)[2]).slice(1, 4), ["Report", "report.txt", "1.txt, 2.bin"])
  assert.equal(contentOf(mock.api.documents[2].file), "The report.")
})

test("keeps, removes and adds the files of a record", async () => {
  const panel = await mount("/api/documents")
  const requests = () => mock.calls.length

  // With no change of a file, the write has no file.
  await click(panel, rows(panel)[0], "Edit")
  let form = editForm(panel)
  assert.deepEqual(old(form, "file"), [["manual.txt", "Remove manual.txt"]])
  assert.deepEqual(old(form, "pages"), [
    ["one.txt", "Remove one.txt"],
    ["two.txt", "Remove two.txt"],
  ])
  fill(form, "title", "Manual 2")
  await submit(panel, form)
  assert.deepEqual(write().body, { title: "Manual 2" })

  // With no change at all, there is no write.
  let before = requests()
  await click(panel, rows(panel)[0], "Edit")
  await submit(panel, editForm(panel))
  assert.equal(requests(), before)

  // One page goes, one stays, and one is new.
  await click(panel, rows(panel)[0], "Edit")
  form = editForm(panel)
  remove(form, "pages", 0)
  choose(form, "pages", file("Three.", "three.txt"))
  await submit(panel, form)
  assert.equal(sent(-2), "PATCH /api/documents/1")
  assert.deepEqual(write().body, {
    pages: ["file-3", { io: base64("Three."), content_type: "text/plain", filename: "three.txt" }],
  })
  assert.deepEqual(cells(rows(panel)[0]).slice(2, 4), ["manual.txt", "two.txt, three.txt"])

  // The one file goes.
  await click(panel, rows(panel)[0], "Edit")
  form = editForm(panel)
  remove(form, "file", 0)
  await submit(panel, form)
  assert.deepEqual(write().body, { file: null })
  assert.deepEqual(cells(rows(panel)[0]).slice(2, 4), ["", "two.txt, three.txt"])

  // Every page goes.
  await click(panel, rows(panel)[0], "Edit")
  form = editForm(panel)
  assert.deepEqual(old(form, "file"), [])
  remove(form, "pages", 0)
  remove(form, "pages", 1)
  await submit(panel, form)
  assert.deepEqual(write().body, { pages: [] })
  assert.deepEqual(cells(rows(panel)[0]).slice(2, 4), ["", ""])
})

test("names the files that stay in a write that replaces the record", async () => {
  const panel = await mount("/api/documents", { endpoints: { update: { method: "PUT" } } })

  await click(panel, rows(panel)[0], "Edit")
  const form = editForm(panel)
  fill(form, "title", "Manual 2")
  await submit(panel, form)

  assert.equal(sent(-2), "PUT /api/documents/1")
  assert.deepEqual(write().body, {
    title: "Manual 2",
    file: "file-1",
    pages: ["file-2", "file-3"],
  })
  assert.deepEqual(cells(rows(panel)[0]).slice(1, 4), [
    "Manual 2",
    "manual.txt",
    "one.txt, two.txt",
  ])
})

test("sends a file as a part of a form when the page says so", async () => {
  const fieldConfig = { file: { upload: "multipart" }, pages: { upload: "multipart" } }
  const panel = await mount("/api/documents", { fieldConfig })

  await click(panel, header(panel), "New")
  let form = panel.querySelector(".dp-new form")
  fill(form, "title", "Parts")
  choose(form, "file", file("The parts.", "parts.txt"))
  choose(form, "pages", file("One.", "1.txt"), file("Two.", "2.txt"))
  await submit(panel, form)

  const made = mock.calls.at(-2)
  assert.equal(sent(-2), "POST /api/documents")
  assert.equal(made.body, null, "no JSON")
  assert.deepEqual(made.form, [
    ["title", "Parts"],
    ["file", { name: "parts.txt", type: "text/plain", text: "The parts." }],
    ["pages", { name: "1.txt", type: "text/plain", text: "One." }],
    ["pages", { name: "2.txt", type: "text/plain", text: "Two." }],
  ])
  assert.equal("Content-Type" in made.headers, false, "the network names the type of a form")
  assert.deepEqual(cells(rows(panel)[2]).slice(1, 4), ["Parts", "parts.txt", "1.txt, 2.txt"])
  assert.equal(contentOf(mock.api.documents[2].pages[1]), "Two.")

  // A file that stays is a part with its key, beside the part of the new file.
  await click(panel, rows(panel)[2], "Edit")
  form = editForm(panel)
  remove(form, "pages", 0)
  choose(form, "pages", file("Three.", "3.txt"))
  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-2).form, [
    ["pages", mock.api.documents[2].pages[0]],
    ["pages", { name: "3.txt", type: "text/plain", text: "Three." }],
  ])
  assert.deepEqual(cells(rows(panel)[2])[3], "2.txt, 3.txt")

  // Every page goes, in a write that has a file: a blank part says that the list is empty.
  await click(panel, rows(panel)[2], "Edit")
  form = editForm(panel)
  remove(form, "pages", 0)
  remove(form, "pages", 1)
  choose(form, "file", file("New.", "new.txt"))
  await submit(panel, form)
  assert.deepEqual(mock.calls.at(-2).form, [
    ["file", { name: "new.txt", type: "text/plain", text: "New." }],
    ["pages", ""],
  ])
  assert.deepEqual(cells(rows(panel)[2]).slice(2, 4), ["new.txt", ""])

  // A write with no file is JSON, as any other.
  await click(panel, rows(panel)[2], "Edit")
  form = editForm(panel)
  remove(form, "file", 0)
  await submit(panel, form)
  assert.deepEqual(write().body, { file: null })
})

test("sends a file as text, or as what a function of the page gives for it", async () => {
  const seen = []
  const panel = await mount("/api/documents", {
    fieldConfig: {
      file: { upload: "base64" },
      pages: {
        upload: async (chosen, { field, record }) => {
          seen.push([chosen.name, field.name, record?.id ?? null])
          // The page puts the file in a store, and the write names it.
          return { io: base64(await chosen.text()), filename: `stored-${chosen.name}` }
        },
      },
    },
  })

  await click(panel, rows(panel)[1], "Edit")
  const form = editForm(panel)
  choose(form, "file", file("Text.", "text.txt"))
  choose(form, "pages", file("A.", "a.txt"))
  await submit(panel, form)

  assert.deepEqual(write().body, {
    file: `data:text/plain;base64,${base64("Text.")}`,
    pages: [{ io: base64("A."), filename: "stored-a.txt" }],
  })
  assert.deepEqual(seen, [["a.txt", "pages", 2]])
  assert.equal(cells(rows(panel)[1])[3], "stored-a.txt")
})

test("keeps the form, and sends nothing, when a file cannot go", async () => {
  const panel = await mount("/api/documents", {
    fieldConfig: {
      file: {
        upload: async () => {
          throw new Error("The store is full.")
        },
      },
    },
  })
  const before = mock.calls.length

  await click(panel, rows(panel)[1], "Edit")
  let form = editForm(panel)
  fill(form, "title", "Kept")
  choose(form, "file", file("A.", "a.txt"))
  await submit(panel, form)

  assert.equal(mock.calls.length, before)
  form = editForm(panel)
  assert.match(text(panel.querySelector(".dp-view-row [role=alert]")), /The store is full\./)
  assert.equal(form.querySelector("[name=title]").value, "Kept")
  assert.equal(form.querySelector("[type=submit]").disabled, false)
})

test("sends nothing when the user closes the form while a file is read", async () => {
  let stored
  const store = new Promise((resolve) => (stored = resolve))
  const panel = await mount("/api/documents", { fieldConfig: { file: { upload: () => store } } })
  const before = mock.calls.length

  await click(panel, rows(panel)[1], "Edit")
  const form = editForm(panel)
  choose(form, "file", file("A.", "a.txt"))
  await submit(panel, form)
  assert.equal(form.querySelector("[type=submit]").disabled, true)
  await click(panel, form, "Cancel")
  assert.equal(editForm(panel), null)

  stored("file-1")
  await settle(panel)
  assert.equal(mock.calls.length, before, "no write, and so no new list")
  assert.equal(panel.querySelector("[role=alert]"), null)
  assert.equal(cells(rows(panel)[1])[2], "")
})

test("takes the box of a file away with the file, when the record changes below the form", async () => {
  const panel = await mount("/api/documents")
  const requests = () => mock.calls.length

  await click(panel, rows(panel)[0], "Edit")
  let form = editForm(panel)
  remove(form, "pages", 0)
  // Another user removes the same page, and the list loads again.
  mock.api.documents[0].pages.shift()
  await panel.refresh()
  await settle(panel)

  form = editForm(panel)
  assert.deepEqual(old(form, "pages"), [["two.txt", "Remove two.txt"]])
  assert.equal(form.querySelector('[data-dp-files="pages"] [data-dp-remove]').checked, false)
  // The page that stays was not the choice of the user, so the write leaves it.
  const before = requests()
  await submit(panel, form)
  assert.equal(requests(), before)
  assert.equal(cells(rows(panel)[0])[3], "two.txt")
})

test("shows what the API says of a file beside its input", async () => {
  const panel = await mount("/api/documents")

  await click(panel, rows(panel)[1], "Edit")
  const form = editForm(panel)
  choose(form, "file", file(new Uint8Array(1024 * 1024 + 1), "large.bin", ""))
  await submit(panel, form)

  const field = editForm(panel).querySelector(".dp-field-file.dp-invalid")
  assert.match(text(field.querySelector(".dp-invalid-text")), /is too large/)
  const input = field.querySelector("input[type=file]")
  assert.equal(input.getAttribute("aria-invalid"), "true")
  assert.equal(input.getAttribute("aria-describedby"), field.querySelector(".dp-invalid-text").id)
})

test("changes a file in the detail view, with the pencil of its field", async () => {
  const panel = await mount("/api/documents", { inlineEdit: true })
  const view = () => panel.querySelector(".dp-view-row .dp-show")

  await click(panel, rows(panel)[0], "Show")
  view().querySelector("[data-action=edit-file]").click()
  await settle(panel)
  let form = view().querySelector("form.dp-inline")
  assert.deepEqual(old(form, "file"), [["manual.txt", "Remove manual.txt"]])
  assert.equal(form.querySelector("input[type=file]").getAttribute("aria-label"), "File")

  // With no change, the input closes and nothing goes.
  const before = mock.calls.length
  await submit(panel, form)
  assert.equal(mock.calls.length, before)
  assert.equal(view().querySelector("form"), null)

  view().querySelector("[data-action=edit-file]").click()
  await settle(panel)
  form = view().querySelector("form.dp-inline")
  choose(form, "file", file("New.", "new.txt"))
  await submit(panel, form)
  assert.deepEqual(write().body, {
    file: { io: base64("New."), content_type: "text/plain", filename: "new.txt" },
  })
  assert.equal(view().querySelector("form"), null)
  assert.equal(cells(rows(panel)[0])[2], "new.txt")
})

test("gives no box to remove a file that the record must have, or cannot name", async () => {
  // The API of the users gives no file: the page says what the fields hold.
  const answer = async (url, init) => {
    const response = await fetch(url, init)
    if (init.method !== "GET") {
      return response
    }
    const body = JSON.parse(await response.text())
    for (const user of body.results) {
      user.photo = `/media/${user.login}.png`
      user.scans = [`/media/${user.login}-1.png`, `/media/${user.login}-2.png`]
      user.card = { name: "card.pdf", url: `/media/${user.login}.pdf`, id: 9 }
    }

    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
  }
  const panel = await mount("/api/users", {
    fetch: answer,
    fields: ["id", "login", "photo", "scans", "card"],
    fieldConfig: {
      photo: { type: "file", inputOptions: { accept: "image/*" } },
      scans: { type: "file", multiple: true },
      card: { type: "file", required: true },
    },
  })
  assert.deepEqual(cells(rows(panel)[0]).slice(2, 5), [
    "alice1.png",
    "alice1-1.png, alice1-2.png",
    "card.pdf",
  ])

  await click(panel, rows(panel)[0], "Edit")
  const form = editForm(panel)
  assert.deepEqual(old(form, "photo"), [["alice1.png", "Remove alice1.png"]])
  // A write cannot name the scans that stay, so it cannot take one of them away.
  assert.deepEqual(old(form, "scans"), [
    ["alice1-1.png", null],
    ["alice1-2.png", null],
  ])
  assert.deepEqual(old(form, "card"), [["card.pdf", null]])
  assert.equal(form.querySelector("[name=photo]").getAttribute("accept"), "image/*")

  // A file of this API goes as a part of a form, which is the default.
  choose(form, "photo", file("P", "new.png", "image/png"))
  await submit(panel, form)
  assert.deepEqual(write().form, [["photo", { name: "new.png", type: "image/png", text: "P" }]])
})

test("leaves a file out of a subform when the write carries it as a part of a form", async () => {
  const panel = await mount("/api/users", {
    fieldConfig: {
      emails: {
        association: {
          input: "form",
          form: {
            fields: ["id", "email", "scan"],
            fieldConfig: { scan: { type: "file" } },
          },
        },
      },
    },
  })

  await click(panel, rows(panel)[0], "Edit")
  const subform = editForm(panel).querySelector("[data-dp-item]")
  assert.ok(subform.querySelector("[name=email]"))
  assert.equal(subform.querySelector("input[type=file]"), null)
})

test("sends the file of a record of a subform as a part with brackets in its name", async () => {
  const panel = await mount("/api/users", {
    partNames: "brackets",
    fieldConfig: {
      emails: {
        association: {
          input: "form",
          form: {
            recordTitle: "Email",
            fields: ["id", "email", "scan"],
            fieldConfig: { scan: { type: "file" } },
          },
        },
      },
    },
  })
  const items = () => [...editForm(panel).querySelectorAll("[data-dp-item]")]

  await click(panel, rows(panel)[1], "Edit")
  assert.equal(items().length, 2)
  assert.ok(items()[0].querySelector("input[type=file][name=scan]"))
  choose(items()[1], "scan", file("Scan.", "scan.txt"))
  await click(panel, editForm(panel), "Add Email")
  fill(items()[2], "email", "new@example.com")
  choose(items()[2], "scan", file("New.", "new.txt"))
  fill(editForm(panel), "name", "Bobby")
  await submit(panel, editForm(panel))

  assert.equal(write().body, null, "no JSON")
  assert.deepEqual(write().form, [
    ["name", "Bobby"],
    ["emails_attributes[0][id]", "4"],
    ["emails_attributes[0][scan]", { name: "scan.txt", type: "text/plain", text: "Scan." }],
    ["emails_attributes[1][email]", "new@example.com"],
    ["emails_attributes[1][scan]", { name: "new.txt", type: "text/plain", text: "New." }],
  ])
})

test("sends the file of a record of a subform as a value of JSON", async () => {
  const seen = []
  const subform = (upload) => ({
    fieldConfig: {
      emails: {
        association: {
          input: "form",
          form: {
            recordTitle: "Email",
            fields: ["id", "email", "scan"],
            fieldConfig: { scan: { type: "file", upload } },
          },
        },
      },
    },
  })
  const items = (panel) => [...editForm(panel).querySelectorAll("[data-dp-item]")]

  // As text.
  const panel = await mount("/api/users", subform("base64"))
  await click(panel, rows(panel)[1], "Edit")
  assert.equal(items(panel).length, 2)
  choose(items(panel)[1], "scan", file("Scan.", "scan.txt"))
  await submit(panel, editForm(panel))
  assert.equal(
    write().headers["content-type"] ?? write().headers["Content-Type"],
    "application/json",
  )
  assert.deepEqual(write().body, {
    emails_attributes: [{ id: 4, scan: `data:text/plain;base64,${base64("Scan.")}` }],
  })

  // As what a function of the page gives. The function gets the record of the subform, and a
  // new record has none.
  const stored = await mount(
    "/api/users",
    subform(async (chosen, { field, record }) => {
      seen.push([chosen.name, field.name, record?.email ?? null])
      return `stored-${chosen.name}`
    }),
  )
  await click(stored, rows(stored)[1], "Edit")
  choose(items(stored)[0], "scan", file("A.", "a.txt"))
  await click(stored, editForm(stored), "Add Email")
  fill(items(stored)[2], "email", "new@example.com")
  choose(items(stored)[2], "scan", file("B.", "b.txt"))
  await submit(stored, editForm(stored))
  assert.deepEqual(write().body.emails_attributes, [
    { id: 3, scan: "stored-a.txt" },
    { email: "new@example.com", scan: "stored-b.txt" },
  ])
  assert.deepEqual(seen, [
    ["a.txt", "scan", "bob2@example.com"],
    ["b.txt", "scan", null],
  ])
})

// The images that an element shows, each with the text that a screen reader says for it.
const images = (root) =>
  [...root.querySelectorAll("img.dp-file-image")].map((image) => [
    image.getAttribute("src"),
    image.getAttribute("alt"),
  ])

test("shows a file that is an image, in the detail view and in the form", async () => {
  mock.api = createMockApi({ images: true })
  const panel = await mount("/api/documents")
  const row = () => rows(panel)[2]

  // The table has the names only.
  assert.deepEqual(cells(row()).slice(1, 4), ["Logo", "logo.svg", "light.svg, dark.svg, notes.txt"])
  assert.deepEqual(images(row()), [])

  await click(panel, row(), "Show")
  const shown = panel.querySelector(".dp-view-row .dp-show")
  assert.deepEqual(images(shown), [
    ["/api/files/file-4/logo.svg", ""],
    ["/api/files/file-5/light.svg", ""],
    ["/api/files/file-6/dark.svg", ""],
  ])
  // The image is in the link of its file, before the name. A file that is no image is a link.
  const links = [...shown.querySelectorAll(".dp-files-shown")[1].querySelectorAll("a.dp-file")]
  assert.deepEqual(
    links.map((link) => [text(link), link.firstElementChild?.localName ?? null]),
    [
      ["light.svg", "img"],
      ["dark.svg", "img"],
      ["notes.txt", null],
    ],
  )

  // An image that does not come shows nothing, and shows again when it comes.
  const [image] = shown.querySelectorAll("img")
  image.dispatchEvent(new Event("error"))
  assert.equal(image.hidden, true)
  image.dispatchEvent(new Event("load"))
  assert.equal(image.hidden, false)

  await click(panel, row(), "Edit")
  const form = editForm(panel)
  assert.deepEqual(images(form.querySelector(".dp-files-old")), [
    ["/api/files/file-4/logo.svg", ""],
  ])
  assert.equal(images(form).length, 3)
})

test("shows no image of a file that is none, or when the page says so", async () => {
  mock.api = createMockApi({ images: true })
  const plain = await mount("/api/documents", { fieldConfig: { file: { preview: false } } })
  await click(plain, rows(plain)[2], "Show")
  const shown = plain.querySelector(".dp-view-row .dp-show")
  assert.deepEqual(
    images(shown).map(([src]) => src),
    ["/api/files/file-5/light.svg", "/api/files/file-6/dark.svg"],
  )
  await click(plain, rows(plain)[2], "Edit")
  assert.equal(editForm(plain).querySelector("[data-dp-files=file] .dp-files-new"), null)
  assert.ok(editForm(plain).querySelector("[data-dp-files=pages] .dp-files-new"))

  // A record with no image has its files as before, with no place for images.
  const panel = await mount("/api/documents")
  await click(panel, rows(panel)[0], "Show")
  const texts = panel.querySelector(".dp-view-row .dp-show")
  assert.equal(texts.querySelector(".dp-files-shown"), null)
  assert.equal(texts.querySelectorAll("a.dp-file").length, 3)
})

test("knows an image by the type that the API tells, else by its name or its address", async () => {
  const values = {
    file: { filename: "scan", url: "/files/9", content_type: "image/png" },
    pages: [
      "/media/photo.JPG?size=2",
      { name: "report.png", url: "/files/10", content_type: "application/pdf" },
      { filename: "picture.webp", url: null },
      { filename: "script.svg", url: "javascript:alert(1)" },
      { url: "/files/11/chart.gif" },
    ],
  }
  const answer = async (url, init) => {
    const response = await fetch(url, init)
    if (init.method !== "GET") {
      return response
    }
    const body = JSON.parse(await response.text())
    Object.assign(body.results[0], values)

    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
  }
  const panel = await mount("/api/documents", { fetch: answer })

  await click(panel, rows(panel)[0], "Show")
  const shown = panel.querySelector(".dp-view-row .dp-show")
  assert.deepEqual(
    images(shown).map(([src]) => src),
    ["/files/9", "/media/photo.JPG?size=2", "/files/11/chart.gif"],
  )
  assert.deepEqual(
    [...shown.querySelectorAll(".dp-file")].map((item) => [item.localName, text(item)]),
    [
      ["a", "scan"],
      ["a", "photo.JPG"],
      ["a", "report.png"],
      ["span", "picture.webp"],
      ["span", "script.svg"],
      ["a", "chart.gif"],
    ],
  )
})

test("shows the images that the user chose, below the input", async (t) => {
  const made = []
  const gone = []
  t.mock.method(URL, "createObjectURL", (blob) => {
    made.push(blob.name)
    return `blob:test/${made.length}`
  })
  t.mock.method(URL, "revokeObjectURL", (url) => gone.push(url))
  const panel = await mount("/api/documents")
  await click(panel, header(panel), "New")
  const form = panel.querySelector("form")
  const input = form.querySelector("input[type=file][name=pages]")
  const place = form.querySelector("[data-dp-files=pages] .dp-files-new")
  const change = () => input.dispatchEvent(new Event("change", { bubbles: true }))

  choose(
    form,
    "pages",
    file("a", "a.png", "image/png"),
    file("b", "b.txt"),
    file("c", "c.svg", "image/svg+xml"),
  )
  change()
  assert.deepEqual(images(place), [
    ["blob:test/1", "a.png"],
    ["blob:test/2", "c.svg"],
  ])
  assert.deepEqual(made, ["a.png", "c.svg"])

  // The address goes when the browser has the picture. A picture that it cannot read goes too.
  const [first, second] = place.querySelectorAll("img")
  first.dispatchEvent(new Event("load"))
  second.dispatchEvent(new Event("error"))
  assert.deepEqual(gone, ["blob:test/1", "blob:test/2"])
  assert.deepEqual(images(place), [["blob:test/1", "a.png"]])

  // Another choice takes the place of the first.
  choose(form, "pages", file("d", "d.gif", "image/gif"))
  change()
  assert.deepEqual(images(place), [["blob:test/3", "d.gif"]])

  // The address of an image that did not load yet goes with the image. A browser that does
  // not know the type of a file gives a blank: the name tells then.
  gone.length = 0
  choose(form, "pages", file("e", "e.PNG", ""), file("f", "f.txt", ""))
  change()
  assert.deepEqual(gone, ["blob:test/3"])
  assert.deepEqual(images(place), [["blob:test/4", "e.PNG"]])
  choose(form, "pages")
  change()
  assert.deepEqual(images(place), [])
})

test("shows the files as a list when no image has an address to load", async () => {
  const pages = [
    { filename: "script.png", url: "javascript:alert(1)" },
    { filename: "notes.txt", url: "/files/12" },
  ]
  const answer = async (url, init) => {
    const response = await fetch(url, init)
    if (init.method !== "GET") {
      return response
    }
    const body = JSON.parse(await response.text())
    Object.assign(body.results[0], { pages })

    return { ok: true, status: 200, statusText: "OK", text: async () => JSON.stringify(body) }
  }
  const panel = await mount("/api/documents", { fetch: answer })

  await click(panel, rows(panel)[0], "Show")
  const shown = panel.querySelector(".dp-view-row .dp-show")
  assert.equal(shown.querySelector(".dp-files-shown"), null)
  assert.equal(shown.querySelector("img"), null)
  assert.match(text(shown), /script\.png, notes\.txt/)
})

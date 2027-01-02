// The functions that put an editor of another project in the form. The editors themselves
// are not here: each test has a stand-in with the parts that the function uses. Lexical is
// the exception: it runs in the DOM of the tests, so its test has the library itself.

import assert from "node:assert/strict"
import { test } from "node:test"

import "../support/panel.js"

const { codemirror, editors, lexical, lexxy, quill, tinymce, trix } =
  await import("../../src/index.js")

// What the panel gives to a function of an editor.
function context(more = {}) {
  const host = document.createElement("div")
  document.body.append(host)
  const changes = []

  return {
    host,
    value: "<p>Text</p>",
    change: (value) => changes.push(value),
    changes,
    format: "html",
    id: "field-1",
    label: "Notes",
    attributes: {},
    field: {},
    record: null,
    panel: null,
    ...more,
  }
}

test("says which editor the page does not have", () => {
  for (const [name, needs] of [
    ["trix", "the script of Trix"],
    ["lexxy", "the script of Lexxy"],
    ["tinymce", "the script of TinyMCE"],
    ["quill", "the script of Quill 2"],
    ["codemirror", "the parts of CodeMirror 6, or the script of CodeMirror 5,"],
  ]) {
    const given = context()
    assert.throws(() => editors[name](given), {
      message: `data-panels: the editor "${name}" needs ${needs} in the page`,
    })
    assert.equal(given.host.childNodes.length, 0, name)
  }
  for (const parts of [undefined, {}, { core: {}, richText: {} }]) {
    assert.throws(() => lexical(parts)(context()), /the parts `core`, `richText` and `html`/)
  }
  assert.deepEqual(Object.keys(editors), ["trix", "lexxy", "tinymce", "quill", "codemirror"])
})

test("puts Trix in the form", () => {
  customElements.define("trix-editor", class extends HTMLElement {})
  const given = context({ attributes: { "aria-invalid": "true", placeholder: "Write" } })
  const handle = trix({ class: "wide", placeholder: "Other", onclick: "x", id: "mine" })(given)
  const [input, editor] = given.host.children

  assert.equal(input.type, "hidden")
  assert.equal(input.value, "<p>Text</p>")
  assert.equal(input.getAttribute("name"), null, "the form does not send this input")
  assert.equal(editor.localName, "trix-editor")
  assert.equal(editor.id, "field-1")
  assert.equal(editor.getAttribute("input"), input.id)
  assert.equal(editor.getAttribute("aria-label"), "Notes")
  assert.equal(editor.getAttribute("aria-invalid"), "true")
  assert.equal(editor.className, "wide")
  // The attributes of the field are over those of the function, and a handler is none.
  assert.equal(editor.getAttribute("placeholder"), "Write")
  assert.equal(editor.getAttribute("onclick"), null)

  input.value = "<p>New</p>"
  editor.dispatchEvent(new Event("trix-change", { bubbles: true }))
  assert.deepEqual(given.changes, ["<p>New</p>"])

  let focused = 0
  editor.focus = () => focused++
  handle.focus()
  assert.equal(focused, 1)
})

test("takes a file in Trix only when it has a place to go to", () => {
  const accepts = (attributes) => {
    const given = context({ attributes })
    trix()(given)
    const event = new Event("trix-file-accept", { cancelable: true })
    given.host.querySelector("trix-editor").dispatchEvent(event)

    return !event.defaultPrevented
  }

  assert.ok(!accepts({}))
  assert.ok(accepts({ "data-direct-upload-url": "/uploads" }))
})

test("puts Lexxy in the form", () => {
  const seen = []
  customElements.define(
    "lexxy-editor",
    class extends HTMLElement {
      connectedCallback() {
        // The element reads its text and its options when it comes into the page.
        seen.push([this.value, this.getAttribute("attachments")])
      }
    },
  )
  const given = context()
  const handle = lexxy({ toolbar: "false" })(given)
  const editor = given.host.querySelector("lexxy-editor")

  assert.deepEqual(seen, [["<p>Text</p>", "false"]])
  assert.equal(editor.id, "field-1")
  assert.equal(editor.getAttribute("aria-label"), "Notes")
  assert.equal(editor.getAttribute("toolbar"), "false")
  editor.value = "<p>New</p>"
  editor.dispatchEvent(new Event("lexxy:change", { bubbles: true }))
  assert.deepEqual(given.changes, ["<p>New</p>"])
  assert.equal(typeof handle.focus, "function")

  // With a place for the files, or with its own answer, the editor keeps its attachments.
  for (const attributes of [{ "data-direct-upload-url": "/uploads" }, { attachments: "true" }]) {
    const other = context({ attributes })
    lexxy()(other)
    const made = other.host.querySelector("lexxy-editor")
    assert.equal(made.getAttribute("attachments"), attributes.attachments ?? null)
  }
})

test("puts TinyMCE in the form", (t) => {
  const made = {
    handlers: {},
    content: "<p>Text</p>",
    focused: 0,
    removed: 0,
    on(names, handler) {
      this.handlers[names] = handler
    },
    getContent() {
      return this.content
    },
    focus() {
      this.focused++
    },
    remove() {
      this.removed++
    },
  }
  const calls = []
  globalThis.tinymce = { init: (options) => calls.push(options) }
  t.after(() => delete globalThis.tinymce)
  const own = []
  const given = context({ attributes: { "aria-describedby": "errors" } })
  const handle = tinymce({
    plugins: "link",
    menubar: true,
    target: "no",
    setup: (editor) => own.push(["setup", editor]),
    init_instance_callback: (editor) => own.push(["ready", editor]),
  })(given)
  const [options] = calls
  const target = given.host.querySelector("textarea")

  assert.ok(options.target === target, "the editor is for the text box of the function")
  assert.equal(target.id, "field-1")
  assert.equal(target.value, "<p>Text</p>")
  assert.equal(target.getAttribute("aria-label"), "Notes")
  assert.equal(target.getAttribute("aria-describedby"), "errors")
  assert.equal(target.getAttribute("name"), null)
  assert.deepEqual(
    [options.plugins, options.menubar, options.branding, options.promotion],
    ["link", true, false, false],
  )

  options.setup(made)
  made.content = "<p>New</p>"
  made.handlers["change input undo redo ExecCommand"]()
  assert.deepEqual(given.changes, ["<p>New</p>"])

  // The focus waits for an editor that is not ready.
  handle.focus()
  assert.equal(made.focused, 0)
  options.init_instance_callback(made)
  assert.equal(made.focused, 1)
  handle.focus()
  assert.equal(made.focused, 2)
  assert.deepEqual(own, [
    ["setup", made],
    ["ready", made],
  ])
  handle.destroy()
  assert.equal(made.removed, 1)
})

test("takes TinyMCE away when the form goes before the editor is ready", (t) => {
  const made = {
    removed: 0,
    focused: 0,
    on() {},
    remove: () => made.removed++,
    focus: () => made.focused++,
  }
  let options
  globalThis.tinymce = { init: (given) => (options = given) }
  t.after(() => delete globalThis.tinymce)
  const handle = tinymce()(context())

  options.setup(made)
  handle.focus()
  handle.destroy()
  assert.equal(made.removed, 1)
  options.init_instance_callback(made)
  assert.equal(made.removed, 2)
  assert.equal(made.focused, 0)
})

// Quill, as far as the function uses it.
function fakeQuill() {
  return class Quill {
    static made = []

    constructor(holder, options) {
      this.holder = holder
      this.options = options
      this.root = document.createElement("div")
      holder.append(this.root)
      this.handlers = {}
      this.pasted = []
      this.cleared = 0
      this.html = ""
      this.length = 1
      this.clipboard = { dangerouslyPasteHTML: (...given) => this.pasted.push(given) }
      this.history = { clear: () => this.cleared++ }
      Quill.made.push(this)
    }

    on(name, handler) {
      this.handlers[name] = handler
    }

    getSemanticHTML() {
      return this.html
    }

    getLength() {
      return this.length
    }

    focus() {
      this.focused = true
    }
  }
}

test("puts Quill in the form", (t) => {
  const Quill = (globalThis.Quill = fakeQuill())
  t.after(() => delete globalThis.Quill)
  const given = context({ attributes: { "aria-invalid": "true" } })
  const handle = quill({ placeholder: "Write" })(given)
  const [editor] = Quill.made

  assert.ok(editor.holder.parentElement === given.host)
  assert.deepEqual(editor.options, { theme: "snow", placeholder: "Write" })
  assert.deepEqual(editor.pasted, [["<p>Text</p>", "silent"]])
  assert.equal(editor.cleared, 1, "the first text is no step to undo")
  assert.equal(editor.root.id, "field-1")
  assert.equal(editor.root.getAttribute("aria-label"), "Notes")
  assert.equal(editor.root.getAttribute("aria-invalid"), "true")

  editor.html = "<p>Two&nbsp;words</p>"
  editor.length = 10
  editor.handlers["text-change"]()
  // An editor with no text has one line end.
  editor.html = "<p></p>"
  editor.length = 1
  editor.handlers["text-change"]()
  assert.deepEqual(given.changes, ["<p>Two words</p>", ""])
  handle.focus()
  assert.ok(editor.focused)
  assert.deepEqual(new Quill(document.createElement("div"), {}).pasted, [])
})

test("does not give HTML to Quill 1, which puts it in the page as it came", (t) => {
  const Quill = (globalThis.Quill = fakeQuill())
  delete Quill.prototype.getSemanticHTML
  t.after(() => delete globalThis.Quill)
  const given = context()

  assert.throws(() => quill()(given), /needs the script of Quill 2 in the page/)
  assert.deepEqual(Quill.made, [])
})

test("puts CodeMirror 6 in the form, with the parts of the page", () => {
  class EditorView {
    static updateListener = { of: (listener) => ({ listener }) }
    static contentAttributes = { of: (attributes) => ({ attributes }) }

    constructor(options) {
      Object.assign(this, options)
      this.contentDOM = document.createElement("div")
      options.parent.append(this.contentDOM)
    }

    focus() {
      this.focused = true
    }

    destroy() {
      this.destroyed = true
    }
  }
  const mine = { name: "mine" }
  const given = context({ value: "# Title", format: "markdown", attributes: { spellcheck: true } })
  let view
  const handle = codemirror({
    EditorView: class extends EditorView {
      constructor(options) {
        super(options)
        view = this
      }
    },
    extensions: [mine],
  })(given)
  const [extensions, update, content] = view.extensions

  assert.equal(view.doc, "# Title")
  assert.ok(view.parent === given.host)
  assert.deepEqual(extensions, [mine])
  assert.deepEqual(content.attributes, { id: "field-1", "aria-label": "Notes" })
  assert.equal(view.contentDOM.getAttribute("spellcheck"), "")

  update.listener({ docChanged: false, state: { doc: "no" } })
  update.listener({ docChanged: true, state: { doc: { toString: () => "# New" } } })
  assert.deepEqual(given.changes, ["# New"])
  handle.focus()
  handle.destroy()
  assert.ok(view.focused && view.destroyed)
})

test("puts CodeMirror 5 in the form, from the script of the page", (t) => {
  const made = []
  globalThis.CodeMirror = (host, options) => {
    const input = document.createElement("textarea")
    host.append(input)
    const editor = {
      host,
      options,
      handlers: {},
      value: options.value,
      getInputField: () => input,
      on: (name, handler) => (editor.handlers[name] = handler),
      getValue: () => editor.value,
      focus: () => (editor.focused = true),
    }
    made.push(editor)

    return editor
  }
  t.after(() => delete globalThis.CodeMirror)
  const given = context({ value: "text" })
  const handle = codemirror({ mode: "markdown", lineWrapping: false })(given)
  const [editor] = made

  assert.ok(editor.host === given.host)
  assert.deepEqual(editor.options, { value: "text", lineWrapping: false, mode: "markdown" })
  assert.equal(editor.getInputField().id, "field-1")
  assert.equal(editor.getInputField().getAttribute("aria-label"), "Notes")
  editor.value = "new"
  editor.handlers.change()
  assert.deepEqual(given.changes, ["new"])
  handle.focus()
  assert.ok(editor.focused)
})

test("puts Lexical in the form, with the parts of the page", async () => {
  const core = await import("lexical")
  const parts = {
    core,
    richText: await import("@lexical/rich-text"),
    html: await import("@lexical/html"),
    history: await import("@lexical/history"),
  }
  const given = context({
    value: "<h2>Title</h2><p>Text <b>bold</b></p>loose",
    attributes: { "aria-invalid": "true" },
  })
  const handle = lexical(parts)(given)
  const [root] = given.host.children

  assert.equal(given.host.children.length, 1)
  assert.equal(root.id, "field-1")
  assert.equal(root.getAttribute("role"), "textbox")
  assert.equal(root.getAttribute("aria-label"), "Notes")
  assert.equal(root.getAttribute("aria-invalid"), "true")
  assert.equal(root.contentEditable, "true")
  // Text with no block around it is in a paragraph.
  assert.deepEqual(
    [...root.children].map((node) => `${node.localName}: ${node.textContent}`),
    ["h2: Title", "p: Text bold", "p: loose"],
  )
  assert.ok(root.querySelector("p > strong"))
  assert.deepEqual(given.changes, [], "the text of the record is no change")

  const editor = root.__lexicalEditor
  const write = (text) =>
    core.$getRoot().append(core.$createParagraphNode().append(core.$createTextNode(text)))
  editor.update(() => write("More"), { discrete: true })
  assert.equal(given.changes.length, 1)
  assert.match(given.changes[0], /^<h2[^>]*>.*Title.*<\/h2>.*bold.*loose.*More/)
  // A move of the cursor is no change.
  editor.update(() => core.$getRoot().selectEnd(), { discrete: true })
  assert.equal(given.changes.length, 1)

  // An editor with no words has no text, whatever elements it still has.
  editor.update(() => core.$getRoot().clear().append(core.$createParagraphNode()), {
    discrete: true,
  })
  assert.equal(given.changes.length, 2)
  assert.equal(given.changes[1], "")

  handle.destroy()
  editor.update(() => write("Late"), { discrete: true })
  assert.equal(given.changes.length, 2, "an editor that is gone changes nothing")
  assert.ok(!root.__lexicalEditor)
})

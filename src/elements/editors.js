// Editors of other projects, for the text of a field. The panel brings none of them: each
// function here uses an editor that the page has loaded, and puts it in the form.

import { AsyncDirective, directive, noChange } from "../lit.js"

/**
 * What a function that puts an editor in the page gets.
 *
 * @typedef {object} EditorContext
 * @property {HTMLElement} host  An empty element of the form, for the editor.
 * @property {string} value  The text of the field when the editor starts.
 * @property {(value: string) => void} change  Tells the panel the text of the editor. Call it
 *   at each change.
 * @property {"markdown"|"html"|"text"} format  What the text is: the type of the field, or
 *   `"text"` for a field that is no rich text.
 * @property {string} id  An id for the element of the editor that takes the focus: the label
 *   of the field points at it.
 * @property {string} label  The name of the field, as text.
 * @property {Record<string, *>} attributes  The attributes of the input: `inputOptions` of the
 *   field, and `aria-invalid` with `aria-describedby` when the field has an error.
 * @property {import("../core/resource.js").Field} field
 * @property {Record<string, *>|null} record  The record of the form. Null for a new record.
 * @property {HTMLElement} panel
 */

/**
 * What such a function gives back. Each part is optional.
 *
 * @typedef {object} EditorHandle
 * @property {() => void} [destroy]  Called when the form goes away.
 * @property {() => void} [focus]  Puts the focus in the editor.
 */

/** @typedef {(context: EditorContext) => EditorHandle|void} EditorMount */

// Attributes that an editor must not take from the configuration (see `applyAttributes`).
const KEPT = ["id", "name", "form", "formaction", "type"]

/**
 * @param {Element} element
 * @param {Record<string, *>|null|undefined} attributes
 */
function setAttributes(element, attributes) {
  for (const [key, value] of Object.entries(attributes ?? {})) {
    const name = key.toLowerCase()
    if (/^on/.test(name) || KEPT.includes(name)) {
      continue
    }

    if (value === false || value === null || value === undefined) {
      element.removeAttribute(name)
    } else {
      element.setAttribute(name, value === true ? "" : String(value))
    }
  }
}

/**
 * @param {string} name
 * @param {string} what
 */
function missing(name, what) {
  throw new Error(`data-panels: the editor "${name}" needs ${what} in the page`)
}

/**
 * Trix, the editor of Action Text: the page has its script and its style sheet.
 *
 * @param {Record<string, *>} [given]  Attributes for the `trix-editor` element.
 * @returns {EditorMount}
 */
export function trix(given = {}) {
  return ({ host, value, change, id, label, attributes }) => {
    if (!customElements.get("trix-editor")) {
      missing("trix", "the script of Trix")
    }

    // Trix reads its first text from an input, and writes each change to it.
    const input = document.createElement("input")
    input.type = "hidden"
    input.id = `${id}-trix`
    input.value = value
    const editor = document.createElement("trix-editor")
    editor.id = id
    editor.setAttribute("input", input.id)
    editor.setAttribute("aria-label", label)
    setAttributes(editor, { ...given, ...attributes })
    editor.addEventListener("trix-change", () => change(input.value))
    // A file needs a place to go to: Action Text gives the address of it in this attribute.
    if (!editor.hasAttribute("data-direct-upload-url")) {
      editor.addEventListener("trix-file-accept", (event) => event.preventDefault())
    }
    host.append(input, editor)

    return { focus: () => editor.focus() }
  }
}

/**
 * Lexxy, the editor of Rails after Trix: the page has its script and its style sheet.
 *
 * @param {Record<string, *>} [given]  Attributes for the `lexxy-editor` element, which are
 *   its options.
 * @returns {EditorMount}
 */
export function lexxy(given = {}) {
  return ({ host, value, change, id, label, attributes }) => {
    if (!customElements.get("lexxy-editor")) {
      missing("lexxy", "the script of Lexxy")
    }

    const editor = /** @type {*} */ (document.createElement("lexxy-editor"))
    editor.id = id
    editor.setAttribute("aria-label", label)
    setAttributes(editor, { ...given, ...attributes })
    // A file needs a place to go to: Action Text gives the address of it in this attribute.
    if (!editor.hasAttribute("data-direct-upload-url") && !editor.hasAttribute("attachments")) {
      editor.setAttribute("attachments", "false")
    }
    // The element keeps a text that it gets before it is in the page.
    editor.value = value
    editor.addEventListener("lexxy:change", () => change(editor.value))
    host.append(editor)

    return { focus: () => editor.focus() }
  }
}

/**
 * TinyMCE: the page has its script, which gives `tinymce`.
 *
 * @param {Record<string, *>} [options]  More options of `tinymce.init`.
 * @returns {EditorMount}
 */
export function tinymce(options = {}) {
  return ({ host, value, change, id, label, attributes }) => {
    const library = /** @type {*} */ (globalThis).tinymce
    if (!library) {
      missing("tinymce", "the script of TinyMCE")
    }

    const target = document.createElement("textarea")
    target.id = id
    target.value = value
    target.setAttribute("aria-label", label)
    setAttributes(target, attributes)
    host.append(target)

    /** @type {*} */
    let editor = null
    let ready = false
    let gone = false
    let wanted = false
    library.init({
      menubar: false,
      branding: false,
      promotion: false,
      ...options,
      target,
      setup: (/** @type {*} */ made) => {
        editor = made
        made.on("change input undo redo ExecCommand", () => change(made.getContent()))
        options.setup?.(made)
      },
      init_instance_callback: (/** @type {*} */ made) => {
        ready = true
        // The form can go away before the editor is ready.
        if (gone) {
          made.remove()
        } else if (wanted) {
          made.focus()
        }
        options.init_instance_callback?.(made)
      },
    })

    return {
      // The editor takes a moment to start: the focus waits for it.
      focus: () => (ready ? editor.focus() : (wanted = true)),
      destroy: () => {
        gone = true
        editor?.remove()
      },
    }
  }
}

/**
 * Quill 2: the page has its script, which gives `Quill`, and a style sheet of it.
 *
 * @param {Record<string, *>} [options]  The options of the editor. The default is the theme
 *   `snow`.
 * @returns {EditorMount}
 */
export function quill(options = {}) {
  return ({ host, value, change, id, label, attributes }) => {
    const Quill = /** @type {*} */ (globalThis).Quill
    // Version 1 reads HTML by putting it in the page as it came, where a handler in it runs.
    if (typeof Quill?.prototype?.getSemanticHTML !== "function") {
      missing("quill", "the script of Quill 2")
    }

    const holder = document.createElement("div")
    host.append(holder)
    const editor = new Quill(holder, { theme: "snow", ...options })
    editor.root.id = id
    editor.root.setAttribute("aria-label", label)
    setAttributes(editor.root, attributes)
    // Quill reads HTML into its own document. It is the one that cleans it.
    editor.clipboard.dangerouslyPasteHTML(value, "silent")
    editor.history?.clear()
    editor.on("text-change", () => {
      // Quill writes each space of its HTML as a space that does not break.
      const text = editor.getSemanticHTML().replaceAll("&nbsp;", " ")
      // An editor with no text has one empty paragraph.
      change(editor.getLength() > 1 ? text : "")
    })

    return { focus: () => editor.focus() }
  }
}

/**
 * CodeMirror, for a text that stays text: Markdown, HTML, JSON. The page gives the parts of
 * version 6, because CodeMirror has no script that makes them global:
 * `codemirror({ EditorView, extensions: [basicSetup, markdown()] })`. With no parts, the
 * function uses `CodeMirror` of version 5.
 *
 * @param {{EditorView?: *, extensions?: *[]} & Record<string, *>} [parts]  For version 5: the
 *   options of the editor.
 * @returns {EditorMount}
 */
export function codemirror(parts = {}) {
  return ({ host, value, change, id, label, attributes }) => {
    const { EditorView, extensions = [], ...options } = parts
    if (EditorView) {
      const view = new EditorView({
        doc: value,
        parent: host,
        extensions: [
          extensions,
          EditorView.updateListener.of((/** @type {*} */ update) => {
            if (update.docChanged) {
              change(update.state.doc.toString())
            }
          }),
          EditorView.contentAttributes.of({ id, "aria-label": label }),
        ],
      })
      setAttributes(view.contentDOM, attributes)

      return { focus: () => view.focus(), destroy: () => view.destroy() }
    }

    const CodeMirror = /** @type {*} */ (globalThis).CodeMirror
    if (!CodeMirror) {
      missing("codemirror", "the parts of CodeMirror 6, or the script of CodeMirror 5,")
    }

    const editor = CodeMirror(host, { value, lineWrapping: true, ...options })
    editor.getInputField().id = id
    editor.getInputField().setAttribute("aria-label", label)
    setAttributes(editor.getInputField(), attributes)
    editor.on("change", () => change(editor.getValue()))

    return { focus: () => editor.focus() }
  }
}

/**
 * Lexical, the framework under Lexxy. It has no editor that is ready to use, and no script
 * that makes its parts global, so the page gives them:
 *
 *     import * as core from "lexical"
 *     import * as richText from "@lexical/rich-text"
 *     import * as html from "@lexical/html"
 *     import * as history from "@lexical/history"
 *     lexical({ core, richText, html, history })
 *
 * The editor has the keys of rich text (Ctrl+B, Ctrl+I), and no bar of buttons.
 *
 * @param {{core: *, richText: *, html: *, history?: *, config?: Record<string, *>}} parts
 *   `config` has more options of `createEditor`, such as the nodes of lists and links.
 * @returns {EditorMount}
 */
export function lexical(parts) {
  return ({ host, value, change, id, label, attributes }) => {
    const { core, richText, html, history, config = {} } = parts ?? {}
    if (!core || !richText || !html) {
      missing("lexical", "the parts `core`, `richText` and `html` of Lexical")
    }

    const root = document.createElement("div")
    root.id = id
    root.contentEditable = "true"
    root.className = "dp-control dp-rich dp-editor-input"
    root.setAttribute("role", "textbox")
    root.setAttribute("aria-multiline", "true")
    root.setAttribute("aria-label", label)
    setAttributes(root, attributes)
    host.append(root)

    const editor = core.createEditor({
      namespace: "data-panels",
      onError: (/** @type {unknown} */ error) => console.error(error),
      ...config,
      nodes: [richText.HeadingNode, richText.QuoteNode, ...(config.nodes ?? [])],
    })
    editor.setRootElement(root)
    const stops = [richText.registerRichText(editor)]
    if (history) {
      stops.push(history.registerHistory(editor, history.createEmptyHistoryState(), 300))
    }

    editor.update(
      () => {
        const parsed = new DOMParser().parseFromString(`<!doctype html><body>${value}`, "text/html")
        const nodes = html.$generateNodesFromDOM(editor, parsed)
        const top = core.$getRoot()
        top.clear()
        // Text with no block around it needs a paragraph to be in.
        for (const node of nodes) {
          if (core.$isElementNode(node) || core.$isDecoratorNode(node)) {
            top.append(node)
          } else if (node.getTextContent().trim()) {
            top.append(core.$createParagraphNode().append(node))
          }
        }
      },
      { discrete: true, tag: "history-merge" },
    )
    stops.push(
      editor.registerUpdateListener(
        (/** @type {*} */ { editorState, dirtyElements, dirtyLeaves }) => {
          if (!dirtyElements.size && !dirtyLeaves.size) {
            return
          }

          editorState.read(() => {
            const empty = !core.$getRoot().getTextContent().trim()
            change(empty ? "" : html.$generateHtmlFromNodes(editor, null))
          })
        },
      ),
    )

    return {
      focus: () => editor.focus(),
      destroy: () => {
        stops.forEach((stop) => stop())
        editor.setRootElement(null)
      },
    }
  }
}

/**
 * The editors by name, for the `editors` option and for `editor` of a field. A page can add
 * its own: `editors.mine = ({ host, value, change }) => { … }`.
 *
 * @type {Record<string, EditorMount>}
 */
export const editors = {
  trix: trix(),
  lexxy: lexxy(),
  tinymce: tinymce(),
  quill: quill(),
  codemirror: codemirror(),
}

/**
 * The function that puts the editor of a field in the page.
 *
 * @param {import("../core/resource.js").Field} field
 * @returns {EditorMount|null}  Null: the field has the input of the panel.
 */
export function editorOf(field) {
  const given = field.editor
  if (typeof given === "function") {
    return /** @type {EditorMount} */ (given)
  }
  if (typeof given !== "string") {
    return null
  }
  if (!Object.hasOwn(editors, given)) {
    console.warn(`data-panels: "${given}" is no editor of \`editors\``)
    return null
  }

  return editors[given]
}

class MountedEditor extends AsyncDirective {
  /** @param {{element?: Element}} part */
  constructor(part) {
    super(part)
    /** @type {HTMLElement|null} */
    // The first update gives the element, the editor and its context, before any other work.
    /** @type {HTMLElement} */
    this.host = /** @type {*} */ (null)
    /** @type {EditorHandle|null} */
    this.handle = null
    /** @type {*} */
    this.mount = null
    /** @type {*} */
    this.context = null
    this.live = false
    // True when the user changed the text: the editor keeps it when the record changes.
    this.touched = false
    // True when the panel put the focus on the host before the editor was there.
    this.wanted = false
    this.turn = 0
    /** @type {HTMLLabelElement|null} */
    this.label = null
    this.toEditor = () => this.focus()
  }

  /**
   * @param {EditorMount} _mount
   * @param {Omit<EditorContext, "host"|"change">} _context
   */
  render(_mount, _context) {
    return noChange
  }

  /**
   * @param {{element?: Element}} part
   * @param {[EditorMount, Omit<EditorContext, "host"|"change">]} values
   */
  update(part, [mount, context]) {
    const host = /** @type {HTMLElement} */ (part.element)
    const same = this.host === host && this.mount === mount
    const fresh = same && !this.touched && this.context.value !== context.value
    this.mount = mount
    this.context = context
    if (!same || fresh) {
      this.stop()
      this.host = host
      this.touched = false
      // What puts the focus on the host puts it in the editor.
      host.focus = () => this.focus()
      this.later()
    } else if (this.live) {
      this.mark()
    }

    return noChange
  }

  // An editor needs its element in the page. A new part of a template is not there yet when
  // its values come, so the editor starts after the panel has put the part in.
  later() {
    const turn = ++this.turn
    queueMicrotask(() => {
      if (turn === this.turn && !this.live && this.isConnected && this.host.isConnected) {
        this.start()
      }
    })
  }

  // The text box that holds the text of the field for the form.
  get store() {
    return /** @type {HTMLTextAreaElement} */ (
      this.host.parentElement?.querySelector(":scope > textarea")
    )
  }

  // An error of the field shows on the element of the editor that has the id of the field, or
  // on the text box that is there when the editor did not start.
  mark() {
    const { id, attributes = {} } = this.context
    const target = this.host.hidden
      ? this.store
      : [...this.host.querySelectorAll("[id]")].find((element) => element.id === id)
    for (const name of ["aria-invalid", "aria-describedby"]) {
      if (target && attributes[name]) {
        target.setAttribute(name, attributes[name])
      } else {
        target?.removeAttribute(name)
      }
    }
  }

  focus() {
    if (!this.live) {
      this.wanted = true
    } else if (this.handle?.focus) {
      this.handle.focus()
    } else if (!this.store.hidden) {
      this.store.focus()
    }
  }

  start() {
    const { host, store, context, turn } = this
    /** @param {*} value  An editor can give a value that is no text. */
    const change = (value) => {
      const text = value === null || value === undefined ? "" : String(value)
      // An editor that the panel took away can still tell of a change. The text is of the
      // editor that is there now.
      if (!this.live || turn !== this.turn || text === store.value) {
        return
      }

      store.value = text
      this.touched = true
      store.dispatchEvent(new Event("input", { bubbles: true }))
    }

    this.live = true
    host.hidden = false
    store.hidden = true
    store.removeAttribute("id")
    try {
      this.handle = this.mount({ ...context, host, value: store.value, change }) ?? null
    } catch (error) {
      // With no editor, the user still has the text, in a plain text box. What the editor
      // that failed tells of later is not the text of that box.
      console.error(error)
      this.turn++
      this.handle = null
      host.replaceChildren()
      host.hidden = true
      store.hidden = false
      store.id = context.id
      setAttributes(store, context.attributes)
    }
    this.mark()
    // A label gives the focus to an input. Most editors are no input, so the panel does it.
    const labels = [...(host.closest("form")?.querySelectorAll("label") ?? [])]
    this.label = labels.find((label) => label.htmlFor === context.id) ?? null
    this.label?.addEventListener("click", this.toEditor)
    if (this.wanted) {
      this.wanted = false
      this.focus()
    }
  }

  stop() {
    this.turn++
    if (!this.live) {
      return
    }

    this.live = false
    this.label?.removeEventListener("click", this.toEditor)
    this.label = null
    try {
      this.handle?.destroy?.()
    } catch (error) {
      console.error(error)
    }
    this.handle = null
    this.host.replaceChildren()
  }

  disconnected() {
    this.stop()
  }

  // The editor starts again with the text that the form has: what the user typed stays.
  reconnected() {
    if (this.host) {
      this.later()
    }
  }
}

/**
 * Keeps an editor in an element of the form, from the time that the element is in the page
 * until it leaves.
 */
export const mountEditor = directive(MountedEditor)

// Templates for field values and for form inputs.

import { guard, html, live, nothing, ref, repeat } from "../lit.js"
import { renderEditor } from "./editor.js"
import { editorOf, mountEditor } from "./editors.js"
import { icon } from "./icons.js"
import { isRich, markdownParser, richContent, richText } from "./rich.js"
import {
  booleanText,
  fileRefs,
  formatValue,
  isBlank,
  isImage,
  linkUrl,
  summarize,
} from "../core/format.js"
import { joinRange, splitRange } from "../core/list.js"
import { phrase } from "../core/words.js"
import { toInput } from "../core/form.js"

/** @typedef {import("./data-panel.js").DataPanel} DataPanel */
/** @typedef {import("../core/resource.js").Association} Association */
/** @typedef {import("../core/resource.js").Field} Field */
/** @typedef {import("../core/resource.js").Resource} Resource */

// How many associated records to name in a table cell.
const LIST_LIMIT = 3

// How many characters of a rich text to show in a table cell.
const EXCERPT = 80

// The types whose input is a text box: an editor can take the place of it.
const TEXT_TYPES = ["string", "text", "markdown", "html", "json", "object", "array"]
// The types whose text has marks.
const RICH_TYPES = ["markdown", "html"]

/** @param {*} value */
function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

/**
 * What a custom renderer gets, after the record.
 *
 * @typedef {object} RenderContext
 * @property {Field} field
 * @property {object|null} record
 * @property {*} value  The field's value in the record.
 * @property {HTMLElement} panel
 * @property {typeof html} html  To build content: `html\`<b>${value}</b>\``.
 */

/**
 * @param {DataPanel} panel
 * @param {Field} field
 * @param {Record<string, *>|null} record
 * @returns {RenderContext}
 */
export function context(panel, field, record) {
  return { field, record, value: record?.[field.name], panel, html }
}

/**
 * @param {Field} field
 * @param {*} value
 * @param {import("../core/words.js").Words} words
 * @param {string} name  The label of the field, as text.
 */
function renderBoolean(field, value, words, name) {
  const style = field.format?.style
  if (style === "text") {
    return booleanText(field, value, words)
  }
  if (style === "badge") {
    const kind = value === null || value === undefined ? "warning" : value ? "success" : "error"
    return html`<span class="dp-badge dp-badge-${kind}">${booleanText(field, value, words)}</span>`
  }

  return html`<input type="checkbox" disabled aria-label=${name} .checked=${Boolean(value)} />`
}

/**
 * Name the first few associated records, then count the rest.
 *
 * @param {DataPanel} panel
 * @param {Field} field
 * @param {*[]} list  The records, or their primary keys.
 * @param {Record<string, *>} record
 * @param {boolean} detail
 */
function renderList(panel, field, list, record, detail) {
  const shown = detail ? list : list.slice(0, field.association?.limit ?? LIST_LIMIT)
  // An API can send the associated records, or only their primary keys.
  const text = shown
    .map((item) => (isObject(item) ? summarize(field, item) : panel._optionLabel(field, item)))
    .filter(Boolean)
    .join(", ")

  // Rails REST Framework limits the list, and sends the full count beside it.
  const count = record?.[`${field.name}.count`] ?? list.length
  const more = count - shown.length
  // With no name to show, the count alone says it.
  if (!text) {
    return count > 0 ? String(count) : ""
  }

  return more > 0 ? `${text} ${panel._t("+{count} more", { count: more })}` : text
}

/**
 * An image that does not load shows nothing: the name of the file is beside it.
 *
 * @param {Event & {target: HTMLImageElement}} event
 */
const hideImage = (event) => (event.target.hidden = true)
/** @param {Event & {target: HTMLImageElement}} event */
const showImage = (event) => (event.target.hidden = false)

/**
 * A file of a record: a link when the API gives an address for it.
 *
 * @param {import("../core/format.js").FileRef} file
 * @param {boolean} [preview]  An image shows above its name.
 */
function renderFile(file, preview = false) {
  const url = linkUrl(file.url)
  if (!url) {
    return html`<span class="dp-file">${file.name}</span>`
  }

  // The name is the text of the link, so the image says nothing more to a screen reader.
  const image =
    preview && isImage(file)
      ? html`<img
          class="dp-file-image"
          src=${url}
          alt=""
          loading="lazy"
          @error=${hideImage}
          @load=${showImage}
        />`
      : nothing
  return html`<a class="dp-file" href=${url} target="_blank" rel="noopener"
    >${image}${file.name}</a
  >`
}

/**
 * @param {Field} field
 * @param {*} value
 * @param {boolean} detail  True for the detail view: it has room for the images.
 */
function renderFiles(field, value, detail) {
  const files = fileRefs(value)
  if (detail && field.preview && files.some((file) => linkUrl(file.url) && isImage(file))) {
    return html`<div class="dp-files-shown">${files.map((file) => renderFile(file, true))}</div>`
  }

  return files.map((file, i) => html`${i ? ", " : nothing}${renderFile(file)}`)
}

/**
 * The images of the files that the user chose, below the input. The write has not sent them.
 *
 * @param {Event} event
 */
function showChosen(event) {
  const input = /** @type {HTMLInputElement} */ (event.target)
  const place = input.parentElement?.querySelector(".dp-files-new")
  if (!place) {
    return
  }

  // An image that did not load yet still has its address.
  for (const old of place.querySelectorAll("img")) {
    URL.revokeObjectURL(old.src)
  }

  const images = []
  for (const file of input.files ?? []) {
    // A browser that does not know the type of a file gives a blank.
    if (!isImage({ name: file.name, url: null, id: null, type: file.type || null })) {
      continue
    }

    const image = document.createElement("img")
    image.className = "dp-file-image"
    image.alt = file.name
    image.title = file.name
    // The browser keeps the picture that it has drawn, so the address can go at once.
    const done = () => URL.revokeObjectURL(image.src)
    image.addEventListener("load", done)
    image.addEventListener("error", () => {
      done()
      image.remove()
    })
    try {
      image.src = URL.createObjectURL(file)
    } catch {
      // No picture of the file: the input still has its name.
      continue
    }
    images.push(image)
  }
  place.replaceChildren(...images)
}

/**
 * The content of a field in the table, or in the detail view. A renderer can return text, a
 * template or a DOM node. Text is never read as HTML.
 *
 * @param {import("./data-panel.js").DataPanel} panel
 * @param {Resource} resource
 * @param {Field} field
 * @param {object} record
 * @param {boolean} [detail]  True for the detail view.
 */
export function renderValue(panel, resource, field, record, detail = false) {
  const ctx = context(panel, field, record)

  const custom = (detail && field.renderShow) || field.render
  if (custom) {
    return custom(record, ctx)
  }

  const byType = resource.renderers[field.type]
  if (byType) {
    return byType(ctx.value, ctx)
  }

  const value = ctx.value
  if (field.type === "boolean" && !field.options) {
    return renderBoolean(field, value, resource.words, panel._labelText(field))
  }
  // A detail view says that a value is not there: an empty place can also be a value that
  // the page failed to show. A choice can have a label for no value.
  const blank = () => html`<span class="dp-blank">${panel._t("Empty")}</span>`
  const none = isBlank(value) || (Array.isArray(value) && !value.length)
  if (detail && none && !field.options) {
    return blank()
  }
  if (Array.isArray(value) && !field.options && (field.type === "array" || field.association)) {
    return renderList(panel, field, value, record, detail)
  }
  if (field.association && !isBlank(value) && !isObject(value)) {
    return panel._optionLabel(field, value)
  }
  if (detail && field.type === "json" && value !== null && value !== undefined) {
    return html`<pre>${JSON.stringify(value, null, 2)}</pre>`
  }
  if (field.type === "file") {
    return renderFiles(field, value, detail)
  }
  // The label of a choice is the value to show, also for a choice of rich text.
  if (RICH_TYPES.includes(field.type) && !field.options && typeof value === "string") {
    const type = /** @type {"markdown"|"html"} */ (field.type)
    const { markdown } = resource
    // A cell of the table has the first words.
    if (!detail) {
      return richText(type, value, EXCERPT, markdown)
    }
    // Markdown that the page has no parser for is text, with its lines.
    if (!isRich(field, markdown)) {
      return html`<div class="dp-text">${value}</div>`
    }

    // The detail view has the text with its marks. A page can load its parser late.
    const parser = type === "markdown" ? markdownParser(markdown) : null

    return html`<div class="dp-rich">
      ${guard([type, value, parser], () => richContent(type, value, markdown))}
    </div>`
  }

  const text = formatValue(field, value, resource)

  return detail && text === "" ? blank() : text
}

// The form finds its inputs by these, so the configuration cannot change them.
const KEPT_ATTRIBUTES = ["id", "name", "form", "formaction"]

// An input of one of these types is a button.
const BUTTON_TYPES = ["button", "image", "reset", "submit"]

/**
 * Attributes from the configuration. The configuration can be JSON from an HTML attribute, so an
 * event handler is never taken from it.
 *
 * @param {Element} element
 * @param {Record<string, *>} attributes
 */
function applyAttributes(element, attributes) {
  for (const [key, value] of Object.entries(attributes)) {
    const name = key.toLowerCase()
    if (/^on/.test(name) || KEPT_ATTRIBUTES.includes(name)) {
      continue
    }
    if (name === "type" && BUTTON_TYPES.includes(String(value).toLowerCase())) {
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
 * The element with the focus. In a shadow tree, the document knows only the host of the tree.
 *
 * @param {Node} node  A node of the tree to look in.
 * @returns {HTMLElement|null}
 */
export function focused(node) {
  const root = /** @type {Document|ShadowRoot} */ (node.getRootNode())

  return /** @type {HTMLElement|null} */ (root.activeElement ?? null)
}

/**
 * The first element in `root` that matches the selector. An element of a page can take the
 * focus, which the type of `querySelector` does not say.
 *
 * @template {Element} [E=HTMLElement]
 * @param {ParentNode|null|undefined} root
 * @param {string} selector
 * @returns {E|null}
 */
export function find(root, selector) {
  return root?.querySelector(selector) ?? null
}

/**
 * Each element in `root` that matches the selector.
 *
 * @template {Element} [E=HTMLElement]
 * @param {ParentNode|null|undefined} root
 * @param {string} selector
 * @returns {E[]}
 */
export function findAll(root, selector) {
  return root ? /** @type {E[]} */ ([...root.querySelectorAll(selector)]) : []
}

/**
 * The Enter key in a search box must not send the form around it.
 *
 * @param {KeyboardEvent} event
 */
function keepEnter(event) {
  if (event.key === "Enter") {
    event.preventDefault()
  }
}

/**
 * A record that the input of an association offers.
 *
 * @typedef {object} Choice
 * @property {string} value  The primary key of the record, as JSON.
 * @property {string} label
 */

/**
 * What the input of an association offers (see `_pickerState` of the panel).
 *
 * @typedef {object} PickerState
 * @property {Choice[]} items  The records of the field, and those that the API lists.
 * @property {string} text  What the user typed in the search box.
 * @property {boolean} searchable
 * @property {boolean} loading
 * @property {Choice[]} chosen  For an input that searches: the records that the user chose.
 * @property {Choice[]} results  For an input that searches: the records that the API lists.
 * @property {boolean} open  For an input that searches: its results show.
 */

/**
 * An input that searches the records of an association. The chosen records show as tags, and the
 * results show below the search box while the user works in it.
 *
 * @param {DataPanel} panel
 * @param {Field} field
 * @param {string} id
 * @param {PickerState} state
 * @param {*} [extra]  The attributes of the search box (see `renderControl`).
 * @param {*} [create]  A button that makes a new record.
 */
export function renderSearchPicker(panel, field, id, state, extra = nothing, create = nothing) {
  const { many } = /** @type {Association} */ (field.association)
  const listId = `${id}-list`
  const chosen = new Set(state.chosen.map((item) => item.value))
  /** @param {Event} event */
  const boxOf = (event) =>
    /** @type {HTMLElement} */ (/** @type {Element} */ (event.currentTarget).closest(".dp-picker"))
  /**
   * The choice is in the panel, not in an input of the page. The form around it learns of a
   * change as it does from an input.
   *
   * @param {HTMLElement} box
   */
  const changed = (box) => box.dispatchEvent(new Event("change", { bubbles: true }))

  /** @param {KeyboardEvent} event */
  const onSearchKey = (event) => {
    const box = boxOf(event)
    if (event.key === "ArrowDown" || event.key === "Enter") {
      // Go into the results. The Enter key must not send the form.
      event.preventDefault()
      panel._openPicker(id, true)
      panel.updateComplete.then(() =>
        /** @type {HTMLElement|null} */ (box.querySelector("[role=option]"))?.focus(),
      )
    } else if (event.key === "Escape" && state.open) {
      // Some browsers also take the text out of a search box: the key only closes the list.
      event.preventDefault()
      event.stopPropagation()
      panel._openPicker(id, false)
    } else if (
      event.key === "Backspace" &&
      many &&
      !(/** @type {HTMLInputElement} */ (event.target).value) &&
      state.chosen.length
    ) {
      panel._unchoose(id, /** @type {Choice} */ (state.chosen.at(-1)).value)
      changed(box)
    }
  }
  /** @param {KeyboardEvent} event */
  const onListKey = (event) => {
    const search = /** @type {HTMLElement} */ (boxOf(event).querySelector(".dp-picker-search"))
    const options = /** @type {HTMLElement[]} */ ([
      .../** @type {Element} */ (event.currentTarget).querySelectorAll("[role=option]"),
    ])
    const index = options.indexOf(
      /** @type {HTMLElement} */ (focused(/** @type {Element} */ (event.currentTarget))),
    )
    if (event.key === "Escape") {
      // The key closes the list, and not a dialog that the input is in.
      event.preventDefault()
      event.stopPropagation()
      panel._openPicker(id, false)
      search.focus()
    } else if (event.key === "ArrowDown") {
      event.preventDefault()
      options[Math.min(index + 1, options.length - 1)]?.focus()
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      ;(index <= 0 ? search : options[index - 1]).focus()
    }
  }
  /**
   * @param {Event} event
   * @param {Choice} item
   */
  const choose = (event, item) => {
    const box = boxOf(event)
    const search = /** @type {HTMLElement} */ (box.querySelector(".dp-picker-search"))
    panel._choose(field, id, item)
    changed(box)
    // The results of a single choice close, and the button that had the focus goes with them.
    if (!many) {
      search.focus()
    }
  }

  return html`<div
    class="dp-picker dp-record-select"
    id=${many ? id : nothing}
    role="group"
    aria-label=${panel._labelText(field)}
    data-dp-set=${many ? field.name : nothing}
    @focusout=${(
      /** @type {FocusEvent & {currentTarget: Element, relatedTarget: Node|null}} */ event,
    ) => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        panel._openPicker(id, false)
      }
    }}
  >
    ${
      many
        ? nothing
        : html`<input type="hidden" name=${field.name} .value=${state.chosen[0]?.value ?? ""} />`
    }
    ${repeat(
      state.chosen,
      (item) => item.value,
      (item) =>
        html`<span class="dp-tag">
          ${many ? html`<input type="checkbox" hidden checked value=${item.value} />` : nothing}
          <span>${item.label}</span>
          <button
            type="button"
            class="dp-btn dp-icon-only"
            title=${panel._t("Remove")}
            aria-label=${panel._t("Remove {record}", { record: item.label })}
            @click=${(/** @type {Event} */ event) => {
              // The button goes with its tag, so the search box takes the focus.
              const box = boxOf(event)
              ;/** @type {HTMLElement} */ (box.querySelector(".dp-picker-search")).focus()
              panel._unchoose(id, item.value)
              changed(box)
            }}
          >
            ${icon("close")}
          </button>
        </span>`,
    )}
    <input
      type="search"
      class="dp-control dp-picker-search"
      id=${many ? nothing : id}
      placeholder=${panel._t("Search")}
      role="combobox"
      aria-label=${panel._t("Search {field}", { field: panel._labelText(field) })}
      aria-expanded=${String(state.open)}
      aria-controls=${listId}
      aria-autocomplete="list"
      autocomplete="off"
      autocapitalize="off"
      autocorrect="off"
      spellcheck="false"
      .value=${state.text}
      @input=${(/** @type {Event} */ event) => {
        panel._searchPicker(id, /** @type {HTMLInputElement} */ (event.target).value)
        panel._openPicker(id, true)
      }}
      @click=${() => panel._openPicker(id, true)}
      @keydown=${onSearchKey}
      ${extra}
    />
    ${create}
    ${
      state.open
        ? html`<div
            class="dp-options"
            id=${listId}
            role="listbox"
            aria-label=${panel._labelText(field)}
            aria-multiselectable=${String(many)}
            @mousedown=${
              // The search box keeps the focus, so that the results stay open.
              (/** @type {Event} */ event) => event.preventDefault()
            }
            @keydown=${onListKey}
          >
            ${repeat(
              state.results,
              (item) => item.value,
              (item) =>
                html`<button
                  type="button"
                  class="dp-menu-item"
                  role="option"
                  tabindex="-1"
                  aria-selected=${String(chosen.has(item.value))}
                  @click=${(/** @type {Event} */ event) => choose(event, item)}
                >
                  ${chosen.has(item.value) ? icon("check", "dp-always") : nothing}
                  <span>${item.label}</span>
                </button>`,
            )}
            ${
              state.results.length
                ? nothing
                : html`<span class="dp-muted"
                    >${panel._t(state.loading ? "Loading…" : "No records.")}</span
                  >`
            }
          </div>`
        : nothing
    }
  </div>`
}

/**
 * The input of an association: the records to choose from, and a button to make a new one.
 *
 * @param {DataPanel} panel
 * @param {Field} field
 * @param {string} id
 * @param {string} value  The value of the input (see `toInput`).
 * @param {*} extra  The attributes of the input (see `renderControl`).
 * @param {Record<string, *>|null} record
 */
function renderPicker(panel, field, id, value, extra, record) {
  const association = /** @type {Association} */ (field.association)
  const state = panel._pickerState(field, id, record)
  /** @param {Event} event */
  const note = (event) =>
    panel._notePick(id, /** @type {HTMLSelectElement|HTMLInputElement} */ (event.target))
  const create = association.create ? panel._renderCreateButton(field, id) : nothing

  if (association.input === "search" && association.select) {
    return renderSearchPicker(panel, field, id, state, extra, create)
  }

  const search = state.searchable
    ? html`<input
        type="search"
        class="dp-control dp-picker-search"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        placeholder=${panel._t("Search")}
        aria-label=${panel._t("Search {field}", { field: panel._labelText(field) })}
        .value=${state.text}
        @input=${(/** @type {Event} */ event) =>
          panel._searchPicker(id, /** @type {HTMLInputElement} */ (event.target).value)}
        @keydown=${keepEnter}
      />`
    : nothing

  if (!association.many) {
    return html`<div class="dp-picker">
      ${search}
      <select class="dp-control" id=${id} name=${field.name} @change=${note} ${extra}>
        <option value=""></option>
        ${repeat(
          state.items,
          (item) => item.value,
          (item) =>
            html`<option value=${item.value} ?selected=${item.value === value}>
              ${item.label}
            </option>`,
        )}
      </select>
      ${create}
    </div>`
  }

  const chosen = new Set(JSON.parse(value).map((/** @type {*} */ item) => JSON.stringify(item)))

  return html`<div class="dp-picker">
    ${search} ${create}
    <div
      class="dp-checklist"
      id=${id}
      role="group"
      aria-label=${panel._labelText(field)}
      data-dp-set=${field.name}
      @change=${note}
      ${extra}
    >
      ${repeat(
        state.items,
        (item) => item.value,
        (item) =>
          html`<label>
            <input type="checkbox" value=${item.value} ?checked=${chosen.has(item.value)} />
            <span>${item.label}</span>
          </label>`,
      )}
      ${
        state.items.length
          ? nothing
          : html`<span class="dp-muted"
              >${panel._t(state.loading ? "Loading…" : "No records.")}</span
            >`
      }
    </div>
  </div>`
}

/**
 * The input of a file. The files that the record has show above it, each with a box that
 * takes the file away.
 *
 * @param {DataPanel} panel
 * @param {Field} field
 * @param {string} id
 * @param {Record<string, *>|null} record
 * @param {*} extra  The attributes of the input (see `renderControl`).
 */
function renderFileInput(panel, field, id, record, extra) {
  const old = fileRefs(record?.[field.name])
  // A list can lose one of its files only when the write can name the files that stay.
  const removable = field.multiple ? old.every((file) => file.id !== null) : !field.required
  // A box goes away with its file when the record changes below the form. Without a key, the
  // box of a file that is gone would stay checked beside the next file.
  const keys = old.map((file) => file.id ?? file.url)
  const distinct = keys.every((key) => key !== null) && new Set(keys).size === keys.length

  return html`<div class="dp-files" data-dp-files=${field.name}>
    ${
      old.length
        ? html`<ul class="dp-files-old">
            ${repeat(
              old,
              (file, i) => (distinct ? keys[i] : i),
              (file, i) =>
                html`<li>
                  ${renderFile(file, field.preview)}
                  ${
                    removable
                      ? html`<label>
                          <input
                            type="checkbox"
                            data-dp-remove=${i}
                            aria-label=${panel._t("Remove {record}", { record: file.name })}
                          />
                          <span>${panel._t("Remove")}</span>
                        </label>`
                      : nothing
                  }
                </li>`,
            )}
          </ul>`
        : nothing
    }
    <input
      type="file"
      class="dp-control"
      id=${id}
      name=${field.name}
      ?multiple=${field.multiple}
      @change=${field.preview ? showChosen : nothing}
      ${extra}
    />
    ${field.preview ? html`<div class="dp-files-new"></div>` : nothing}
  </div>`
}

/**
 * @param {DataPanel} panel
 * @param {Field} field
 * @param {string} id
 * @param {string|boolean} value  The value of the input (see `toInput`). Only a checkbox has a
 *   boolean.
 * @param {boolean} invalid
 * @param {Record<string, *>|null} record
 * @param {FormOptions} options
 */
function renderControl(panel, field, id, value, invalid, record, options) {
  const { labelled } = options
  if (field.association?.input === "form") {
    return panel._renderSubform(field, id, record, options.errors, options.subform)
  }

  const attributes = {
    ...(labelled ? { "aria-label": panel._labelText(field) } : {}),
    ...field.inputOptions,
    "aria-invalid": invalid ? "true" : false,
    "aria-describedby": invalid ? `${id}-errors` : false,
  }
  const extra = ref((element) => element && applyAttributes(element, attributes))

  if (field.association) {
    return renderPicker(panel, field, id, /** @type {string} */ (value), extra, record)
  }

  if (field.options && field.multiple) {
    const chosen = new Set(JSON.parse(/** @type {string} */ (value)).map(String))
    return html`<div
      class="dp-checklist"
      id=${id}
      role="group"
      aria-label=${panel._labelText(field)}
      data-dp-set=${field.name}
      ${extra}
    >
      ${field.options.map(
        (option, i) =>
          html`<label>
            <input type="checkbox" value=${i} ?checked=${chosen.has(String(i))} />
            <span>${option.label}</span>
          </label>`,
      )}
    </div>`
  }

  if (field.options) {
    // A blank choice among the options is the way to clear the field.
    const blank = field.options.some((option) => isBlank(option.value))
    // A value that is none of the choices stays until the user chooses another.
    const raw = record?.[field.name]
    const unknown = value === "" && !isBlank(raw)
    return html`<select class="dp-control" id=${id} name=${field.name} ${extra}>
      ${
        blank && !unknown
          ? nothing
          : html`<option value="" ?selected=${value === ""}>${unknown ? String(raw) : ""}</option>`
      }
      ${field.options.map(
        (option, i) =>
          html`<option value=${i} ?selected=${String(i) === value}>${option.label}</option>`,
      )}
    </select>`
  }

  const mount = TEXT_TYPES.includes(field.type) ? editorOf(field) : null
  if (mount) {
    const format = /** @type {"markdown"|"html"|"text"} */ (
      RICH_TYPES.includes(field.type) ? field.type : "text"
    )
    const label = panel._labelText(field)
    const context = {
      format,
      id,
      label,
      attributes,
      field,
      record,
      panel,
      value: /** @type {string} */ (value),
    }

    return html`<div class="dp-editor dp-editor-mounted" data-format=${format}>
      <textarea
        rows="8"
        class="dp-control"
        name=${field.name}
        aria-label=${label}
        .defaultValue=${value}
        hidden
      ></textarea>
      <div class="dp-editor-host" data-for=${id} ${mountEditor(mount, context)}></div>
    </div>`
  }

  if (RICH_TYPES.includes(field.type)) {
    // A record of a subform has the parser of its own resource.
    const { markdown } = options.subform?.resource ?? panel.resource ?? {}

    return renderEditor(panel, field, id, /** @type {string} */ (value), extra, markdown)
  }

  switch (field.type) {
    case "file":
      return renderFileInput(panel, field, id, record, extra)
    case "boolean":
      return html`<input type="checkbox" id=${id} name=${field.name} ?checked=${value} ${extra} />`
    case "date":
      return html`<input
        type="date"
        class="dp-control"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
    case "time":
      return html`<input
        type="time"
        class="dp-control"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
    case "datetime":
      return html`<input
        type="datetime-local"
        class="dp-control"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
    case "integer":
      return html`<input
        type="number"
        step="1"
        class="dp-control"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
    case "number":
    case "decimal":
      return html`<input
        type="number"
        step="any"
        class="dp-control"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
    case "text":
    case "json":
    case "object":
    case "array":
      // `defaultValue` keeps what the user typed when the record changes under the form.
      return html`<textarea
        rows="4"
        class="dp-control"
        id=${id}
        name=${field.name}
        .defaultValue=${value}
        ${extra}
      ></textarea>`
    default:
      return html`<input
        type="text"
        class="dp-control"
        id=${id}
        name=${field.name}
        value=${value}
        ${extra}
      />`
  }
}

/**
 * What a custom input renderer gets. The content must hold a control named after the field.
 *
 * @typedef {RenderContext & {
 *   id: string,
 *   inputValue: string|boolean,
 *   errors: string[]|null,
 * }} InputContext
 */

/**
 * @typedef {object} FormOptions
 * @property {Record<string, *>|null} record  The record under edit, or null for a new one.
 * @property {Record<string, string[]>} errors  By field name, or by the key of an association.
 * @property {string} idPrefix
 * @property {boolean} [labelled]  Give the input its own accessible name, for a place where it
 *   has no `label` element.
 * @property {import("./data-panel.js").SubformPlace} [subform]  For the inputs of a record of
 *   a subform: the place of that record.
 */

/**
 * The input of one field, with no label, and its errors.
 *
 * @param {import("./data-panel.js").DataPanel} panel
 * @param {Field} field
 * @param {FormOptions} options
 */
export function renderInput(panel, field, options) {
  const { record, idPrefix } = options
  const param = field.association?.param
  const errors = options.errors[field.name] || (param ? options.errors[param] : null) || null
  const id = `${idPrefix}-${field.name}`
  const value = toInput(field, record ? record[field.name] : field.default)

  const control = field.renderInput
    ? field.renderInput({ ...context(panel, field, record), id, inputValue: value, errors })
    : renderControl(panel, field, id, value, Boolean(errors), record, options)

  return {
    id,
    invalid: Boolean(errors),
    control,
    errors: errors
      ? html`<div class="dp-invalid-text" id="${id}-errors">
          ${errors.map((error) => html`<div>${error}</div>`)}
        </div>`
      : nothing,
  }
}

/**
 * The input of one field, with its label and its errors.
 *
 * @param {DataPanel} panel
 * @param {Field} field
 * @param {FormOptions} options
 */
export function renderField(panel, field, options) {
  const { id, invalid, control, errors } = renderInput(panel, field, options)
  if (field.renderInput) {
    return control
  }

  const kind = field.association ? "association" : field.options ? "select" : field.type
  const checkbox = kind === "boolean"
  // A group of checkboxes has no single control for a `label` element to point at.
  const group =
    (field.multiple && field.type !== "file") ||
    field.association?.many ||
    field.association?.input === "form"
  const required = field.required ? "dp-required" : ""

  /** @type {unknown} */
  let label = html`<label for=${id} class=${required}>${field.label}</label>`
  if (checkbox) {
    label = nothing
  } else if (group) {
    label = html`<span class="dp-field-label ${required}">${field.label}</span>`
  }

  // The mark colors the inputs of the field. Those of a subform are of other fields.
  const marked = invalid && field.association?.input !== "form"

  return html`<div class="dp-field dp-field-${kind} ${marked ? "dp-invalid" : ""}">
    ${label} ${checkbox ? html`<label>${control}<span>${field.label}?</span></label>` : control}
    ${errors}
  </div>`
}

/**
 * A new record gets some values from the panel, not from the user (`createValues`).
 *
 * @param {Resource} resource
 * @param {Field} field
 * @param {Record<string, *>|null} record
 */
function isFixed(resource, field, record) {
  if (record) {
    return false
  }

  const fixed = resource.createValues
  return field.name in fixed || (field.association?.param ?? field.name) in fixed
}

/**
 * The inputs of a form.
 *
 * @param {import("./data-panel.js").DataPanel} panel
 * @param {Resource} resource
 * @param {import("../core/resource.js").FieldList} list
 * @param {FormOptions} options
 * @param {string|null} [groupName]
 * @returns {import("../lit.js").TemplateResult}
 */
export function renderFields(panel, resource, list, options, groupName = null) {
  return html`<div class=${groupName ? "dp-group" : "dp-fields"}>
    ${groupName ? html`<span class="dp-group-name">${groupName}</span>` : nothing}
    ${list.map((item) => {
      if (isObject(item)) {
        return Object.entries(item).map(([name, sublist]) =>
          renderFields(panel, resource, sublist, options, name),
        )
      }

      const field = resource.fields[/** @type {string} */ (item)]
      if (!field || field.readonly || isFixed(resource, field, options.record)) {
        return nothing
      }

      return renderField(panel, field, options)
    })}
  </div>`
}

/**
 * The input of a filter: a list for a field with choices, two inputs for a range, else a text
 * box.
 *
 * @param {Field} field
 * @param {string} id
 * @param {string} raw  What the input holds now.
 * @param {(raw: string, typing: boolean) => void} onChange  `typing` is true while the user
 *   types, and false when the value is complete.
 * @param {import("../core/words.js").Words} [words]  The `words` of the panel.
 * @param {*} [remove]  A button that takes the filter away.
 * @param {Array<{value: string, label: string}>|null} [given]  The choices of the filter, when
 *   the field itself has none: the records of an association.
 * @param {*} [picker]  An input that searches the records of an association.
 * @param {boolean} [blank]  The list has a choice for the records with no value.
 * @param {string} [name]  The label of the field as text, for the names of the two ends.
 */
export function renderFilter(
  field,
  id,
  raw,
  onChange,
  words,
  remove = nothing,
  given = null,
  picker = null,
  blank = false,
  name = field.label,
) {
  /** @param {Event} event */
  const changed = (event) =>
    onChange(/** @type {HTMLInputElement|HTMLSelectElement} */ (event.target).value, false)
  /** @param {*} control */
  const wrap = (control) =>
    html`<div class="dp-filter" data-filter=${field.name}>
      <label for=${id}>${field.label}</label>
      <span class="dp-filter-control">${control}${remove}</span>
    </div>`

  if (field.filter === "range") {
    const ends = splitRange(raw)
    const numeric = !["date", "datetime"].includes(field.type)
    /** @param {number} i */
    const end = (i) => {
      /**
       * @param {Event} event
       * @param {boolean} typing
       */
      const set = (event, typing) => {
        // A number that is not complete, such as "-", has no value yet. To take it as an empty
        // end would write over what the user types.
        if (typing && /** @type {HTMLInputElement} */ (event.target).validity?.badInput) {
          return
        }
        /** @type {[string, string]} */
        const now = [...ends]
        now[i] = /** @type {HTMLInputElement} */ (event.target).value
        onChange(joinRange(...now), typing)
      }

      return html`<input
        type=${numeric ? "number" : "date"}
        step=${numeric ? "any" : nothing}
        class="dp-control"
        id=${i ? nothing : id}
        aria-label=${phrase(words, i ? "{field} to" : "{field} from", { field: name })}
        .value=${
          // "12." is "12" for the input: to write "12" into it again would take the point away.
          live(ends[i])
        }
        @input=${(/** @type {Event} */ event) => set(event, true)}
        @change=${(/** @type {Event} */ event) => set(event, false)}
      />`
    }

    return wrap(
      html`<span class="dp-range">${end(0)}<span aria-hidden="true">–</span>${end(1)}</span>`,
    )
  }

  if (picker) {
    return wrap(picker)
  }

  let choices = given
  if (field.options) {
    choices = field.options
      .map((option, i) => ({ value: String(i), label: option.label, blank: isBlank(option.value) }))
      // A choice with no name is the blank of the form: "Any" would sit beside an empty line.
      // A request takes no blank value, so only a list in the browser can filter by one.
      .filter((choice) => choice.label !== "" && (blank || !choice.blank))
  } else if (field.type === "boolean") {
    choices = [
      { value: "true", label: booleanText(field, true, words) },
      { value: "false", label: booleanText(field, false, words) },
    ]
  }

  const control = choices
    ? html`<select class="dp-control" id=${id} @change=${changed}>
        <option value="" ?selected=${raw === ""} .selected=${raw === ""}>
          ${phrase(words, "Any")}
        </option>
        ${choices.map(
          (choice) =>
            // The attribute is the choice at the start. After the user chooses, only the property
            // changes what the list shows.
            html`<option
              value=${choice.value}
              ?selected=${choice.value === raw}
              .selected=${choice.value === raw}
            >
              ${choice.label}
            </option>`,
        )}
      </select>`
    : html`<input
        type=${field.type === "date" ? "date" : "search"}
        class="dp-control"
        id=${id}
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="search"
        .value=${raw}
        @input=${(/** @type {Event} */ event) =>
          onChange(/** @type {HTMLInputElement} */ (event.target).value, true)}
        @change=${changed}
      />`

  return wrap(control)
}

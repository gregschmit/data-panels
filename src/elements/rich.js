// Rich text in the page: the HTML of a field, cleaned, and the Markdown of a field as HTML.
//
// The API is not the page. Its HTML is never put into the page as it came: the browser reads
// it into a document that runs nothing, and only the elements and the attributes that this
// module knows are made again for the page.

import { IMAGE_SCHEMES, markdownToHtml, safeUrl } from "../core/markdown.js"

const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml"

// The elements of rich text. An element that is not here is left out, and its content stays.
const ELEMENTS = new Set(
  (
    "a abbr b blockquote br caption cite code col colgroup dd del details div dl dt em " +
    "figcaption figure h1 h2 h3 h4 h5 h6 hr i img input ins kbd li mark ol p pre q s samp " +
    "small strike strong sub summary sup table tbody td tfoot th thead tr u ul var"
  ).split(" "),
)

// These are left out with their content, which is no text of the document.
const REMOVED = new Set(
  (
    "applet audio base button canvas datalist embed frame frameset head iframe link math " +
    "meta noembed noframes noscript object optgroup option script select style svg template " +
    "textarea title video"
  ).split(" "),
)

// Old names of the elements, and their names now.
const RENAMED = { b: "strong", i: "em", strike: "s" }

// Elements that start a line of their own: their words are apart from the words beside them.
const BLOCKS = new Set(
  (
    "blockquote br caption dd details div dl dt figcaption figure h1 h2 h3 h4 h5 h6 hr li ol " +
    "p pre summary table td th tr ul"
  ).split(" "),
)

const COUNT = /^\d{1,4}$/
const anyText = () => true
const oneOf =
  (...values) =>
  (value) =>
    values.includes(value.toLowerCase())

// The attributes that stay, by element, each with the test of its value. `*`: every element.
const ATTRIBUTES = {
  "*": { dir: oneOf("ltr", "rtl", "auto"), lang: (value) => /^[a-zA-Z0-9-]{1,35}$/.test(value) },
  a: { href: (value) => safeUrl(value) !== null, title: anyText },
  img: {
    src: (value) => safeUrl(value, IMAGE_SCHEMES) !== null,
    alt: anyText,
    title: anyText,
    width: (value) => COUNT.test(value),
    height: (value) => COUNT.test(value),
  },
  td: {
    colspan: (value) => COUNT.test(value),
    rowspan: (value) => COUNT.test(value),
    align: oneOf("left", "center", "right"),
  },
  th: {
    colspan: (value) => COUNT.test(value),
    rowspan: (value) => COUNT.test(value),
    align: oneOf("left", "center", "right"),
    scope: oneOf("row", "col", "rowgroup", "colgroup"),
  },
  ol: { start: (value) => /^-?\d{1,9}$/.test(value), reversed: anyText },
  col: { span: (value) => COUNT.test(value) },
  colgroup: { span: (value) => COUNT.test(value) },
  // The language of a block of code, for a page that colors code.
  code: { class: (value) => /^language-[\w+#.-]+$/.test(value) },
  details: { open: anyText },
}

// Attributes that say nothing to this page, which sets them itself or does not read them.
// The text that an editor writes back keeps them.
const STORED = {
  a: { rel: anyText, target: oneOf("_blank", "_self", "_parent", "_top") },
  img: { loading: oneOf("lazy", "eager") },
}

// Elements in elements, as deep as this. The text of a deeper one stays, with no elements.
const MAX_DEPTH = 64

/**
 * @param {Element} source
 * @param {boolean} page  True for content that the page shows. False for content that goes
 *   back to the API: it gets nothing that the source does not have.
 * @returns {HTMLElement|null}  Null: the element is left out, and its content stays.
 */
function cleanElement(source, page) {
  const tag = source.localName
  if (!ELEMENTS.has(tag)) {
    return null
  }

  // Only a box that shows a state: a task of a list. The user cannot change it.
  if (tag === "input") {
    if ((source.getAttribute("type") ?? "").toLowerCase() !== "checkbox") {
      return null
    }

    const box = document.createElement("input")
    box.type = "checkbox"
    box.disabled = page || source.hasAttribute("disabled")
    box.defaultChecked = source.hasAttribute("checked")
    return box
  }

  const element = document.createElement(RENAMED[tag] ?? tag)
  const permitted = { ...ATTRIBUTES["*"], ...ATTRIBUTES[tag], ...(page ? null : STORED[tag]) }
  for (const [name, permits] of Object.entries(permitted)) {
    const value = source.getAttribute(name)
    if (value !== null && permits(value)) {
      element.setAttribute(name, value)
    }
  }
  if (page && tag === "a" && element.hasAttribute("href")) {
    // The page of the link learns nothing of this page.
    element.setAttribute("rel", "noopener noreferrer")
  }
  if (page && tag === "img") {
    element.setAttribute("loading", "lazy")
  }

  return element
}

function copyClean(from, to, depth, page) {
  for (const node of from.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      to.append(document.createTextNode(node.data))
      continue
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      continue
    }

    const source = /** @type {Element} */ (node)
    if (source.namespaceURI !== HTML_NAMESPACE || REMOVED.has(source.localName)) {
      continue
    }
    if (depth >= MAX_DEPTH) {
      to.append(document.createTextNode(source.textContent))
      continue
    }

    const element = cleanElement(source, page)
    if (element && element.localName !== "input") {
      copyClean(source, element, depth + 1, page)
    } else if (!element) {
      copyClean(source, to, depth + 1, page)
    }
    if (element) {
      to.append(element)
    }
  }
}

/**
 * The content of HTML that is safe to show: the elements of rich text, with no script, no
 * style and no event handler. A link or an image stays only with an address that is safe.
 *
 * @param {*} html
 * @returns {DocumentFragment}  Nodes of the document of the page.
 */
export function cleanHtml(html) {
  return clean(html, true)
}

/**
 * The content of HTML that an editor of the panel gives back to the API: what `cleanHtml`
 * keeps, with nothing that the page adds for itself.
 *
 * @param {*} html
 * @returns {DocumentFragment}
 */
export function keptHtml(html) {
  return clean(html, false)
}

function clean(html, page) {
  const fragment = document.createDocumentFragment()
  if (html === null || html === undefined || html === "") {
    return fragment
  }

  // A document of the parser runs no script and loads no image.
  const parsed = new DOMParser().parseFromString(`<!doctype html><body>${html}`, "text/html")
  copyClean(parsed.body, fragment, 0, page)

  return fragment
}

function wordsOf(node, parts) {
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      parts.push(child.data)
      continue
    }

    const block = BLOCKS.has(child.localName)
    if (block) {
      parts.push(" ")
    }
    if (child.localName === "img") {
      parts.push(child.getAttribute("alt") ?? "")
    }
    wordsOf(child, parts)
    if (block) {
      parts.push(" ")
    }
  }
}

/** True for a field whose value is rich text: Markdown, or HTML. */
export function isRich(field) {
  return field.type === "markdown" || field.type === "html"
}

// The last values that the panel showed, and their clean content. A table makes each cell again
// when the panel changes.
const MEMORY = 200
const known = new Map()

/** @returns {{content: DocumentFragment, words: string}} */
function read(type, value) {
  const text = value === null || value === undefined ? "" : String(value)
  const key = `${type}\n${text}`
  let entry = known.get(key)
  if (!entry) {
    const content = cleanHtml(type === "markdown" ? markdownToHtml(text) : text)
    const parts = []
    wordsOf(content, parts)
    entry = { content, words: parts.join("").replace(/\s+/g, " ").trim() }
    if (known.size >= MEMORY) {
      known.delete(known.keys().next().value)
    }
    known.set(key, entry)
  }

  return entry
}

/**
 * The clean content of the value of a rich text field.
 *
 * @param {"markdown"|"html"} type
 * @param {*} value
 * @returns {DocumentFragment}  A copy: the caller can put it in the page.
 */
export function richContent(type, value) {
  return /** @type {DocumentFragment} */ (read(type, value).content.cloneNode(true))
}

/** @type {Intl.Segmenter|null|undefined} */
let segmenter

/**
 * The words of the value of a rich text field, with no marks, on one line.
 *
 * @param {"markdown"|"html"} type
 * @param {*} value
 * @param {number} [limit]  The most characters. A longer text ends with "…".
 */
export function richText(type, value, limit = Infinity) {
  const { words } = read(type, value)
  if (words.length <= limit) {
    return words
  }

  // What a reader sees as one character can be many units of the text: a letter with its
  // marks, an emoji of a family. The cut is between two of them, where the browser can tell.
  segmenter ??=
    typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null
  let end = 0
  let count = 0
  for (const part of segmenter ? segmenter.segment(words) : words) {
    if (count === limit) {
      return `${words.slice(0, end).trimEnd()}…`
    }
    end += (typeof part === "string" ? part : part.segment).length
    count++
  }

  return words
}

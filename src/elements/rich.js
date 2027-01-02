// Rich text in the page: the HTML of a field, cleaned, and the Markdown of a field as HTML.
//
// The API is not the page. Its HTML is never put into the page as it came: the browser reads
// it into a document that runs nothing, and only the elements and the attributes that this
// module knows are made again for the page.
//
// The package has no parser of Markdown. The page gives one (the `markdown` option), or loads
// markdown-it. With none, Markdown is text.

/** The schemes of a link in rich text. An address with no scheme is of the site of the page. */
const LINK_SCHEMES = ["http:", "https:", "mailto:", "tel:"]
/** The schemes of an image in rich text. */
const IMAGE_SCHEMES = ["http:", "https:"]

/**
 * The address, or null when its scheme is not one of the given: a link must never run a script
 * (`javascript:`).
 *
 * @param {*} url
 * @param {string[]} [schemes]
 * @returns {string|null}
 */
function safeUrl(url, schemes = LINK_SCHEMES) {
  if (typeof url !== "string") {
    return null
  }

  try {
    // The parser of the browser decides what the scheme is, as it does for the link.
    return schemes.includes(new URL(url, "http://localhost/").protocol) ? url : null
  } catch {
    return null
  }
}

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

/**
 * Old names of the elements, and their names now.
 *
 * @type {Record<string, string>}
 */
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
/** @param {...string} values */
const oneOf =
  (...values) =>
  (/** @type {string} */ value) =>
    values.includes(value.toLowerCase())

/**
 * The attributes that stay, by element, each with the test of its value. `*`: every element.
 *
 * @type {Record<string, Record<string, (value: string) => boolean>>}
 */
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

const SIDE = /(?:^|;)\s*text-align\s*:\s*(left|center|right)\s*(?:;|$)/i

// Elements in elements, as deep as this. The text of a deeper one stays, with no elements.
const MAX_DEPTH = 64

/**
 * @param {Element} source
 * @returns {HTMLElement|null}  Null: the element is left out, and its content stays.
 */
function cleanElement(source) {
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
    box.disabled = true
    box.defaultChecked = source.hasAttribute("checked")
    return box
  }

  const element = document.createElement(RENAMED[tag] ?? tag)
  const permitted = { ...ATTRIBUTES["*"], ...ATTRIBUTES[tag] }
  for (const [name, permits] of Object.entries(permitted)) {
    const value = source.getAttribute(name)
    if (value !== null && permits(value)) {
      element.setAttribute(name, value)
    }
  }
  if (tag === "a" && element.hasAttribute("href")) {
    // The page of the link learns nothing of this page.
    element.setAttribute("rel", "noopener noreferrer")
  }
  if (tag === "img") {
    element.setAttribute("loading", "lazy")
  }
  if ((tag === "th" || tag === "td") && !element.hasAttribute("align")) {
    // A parser of Markdown says the side of a column with a style, which does not stay.
    const side = SIDE.exec(source.getAttribute("style") ?? "")
    if (side) {
      element.setAttribute("align", side[1].toLowerCase())
    }
  }

  return element
}

/**
 * @param {Element} from
 * @param {Element|DocumentFragment} to
 * @param {number} depth
 */
function copyClean(from, to, depth) {
  for (const node of from.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      to.append(document.createTextNode(/** @type {Text} */ (node).data))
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

    const element = cleanElement(source)
    if (element && element.localName !== "input") {
      copyClean(source, element, depth + 1)
    } else if (!element) {
      copyClean(source, to, depth + 1)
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
  const fragment = document.createDocumentFragment()
  if (html === null || html === undefined || html === "") {
    return fragment
  }

  // A document of the parser runs no script and loads no image.
  const parsed = new DOMParser().parseFromString(`<!doctype html><body>${html}`, "text/html")
  copyClean(parsed.body, fragment, 0)

  return fragment
}

/**
 * @param {Node} node  Clean content: each node in it is a text or an element.
 * @param {string[]} parts
 */
function wordsOf(node, parts) {
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      parts.push(/** @type {Text} */ (child).data)
      continue
    }

    const block = BLOCKS.has(/** @type {Element} */ (child).localName)
    if (block) {
      parts.push(" ")
    }
    if (/** @type {Element} */ (child).localName === "img") {
      parts.push(/** @type {Element} */ (child).getAttribute("alt") ?? "")
    }
    wordsOf(child, parts)
    if (block) {
      parts.push(" ")
    }
  }
}

// The function for each parser that a page gave, and for what makes the parser of
// markdown-it. A function that a panel gives is not here: it reads the text itself.
const parsers = new WeakMap()

/**
 * The function that makes HTML of Markdown, or null when the page has none.
 *
 * @param {*} given  The `markdown` option: a function of the text that gives HTML, or a thing
 *   with such a function as its `render` (markdown-it). False: Markdown is text. Not set:
 *   markdown-it, when the page has loaded it.
 * @returns {((text: string) => string)|null}
 */
export function markdownParser(given) {
  if (given === false) {
    return null
  }

  const own = given === null || given === undefined
  const source = own ? /** @type {*} */ (globalThis).markdownit : given
  const renders = typeof source?.render === "function"
  if (!renders && typeof source !== "function") {
    return null
  }
  // A function that a panel gives reads the text.
  if (!renders && !own) {
    return source
  }

  if (!parsers.has(source)) {
    // The script of markdown-it gives the page `markdownit`, which makes a parser.
    parsers.set(
      source,
      renders ? (/** @type {string} */ text) => source.render(text) : parserOf(source),
    )
  }

  return parsers.get(source)
}

/**
 * @param {Function} make  A function of the page.
 * @returns {((text: string) => string)|null}  The parser that it makes, or null when it makes
 *   none.
 */
function parserOf(make) {
  try {
    const made = make()
    if (typeof made?.render === "function") {
      return (/** @type {string} */ text) => made.render(text)
    }
    throw new TypeError("`markdownit` made no parser")
  } catch (error) {
    console.warn("data-panels: the page has no parser of Markdown.", error)

    return null
  }
}

/**
 * True for a field whose value the panel shows as rich text: HTML, and Markdown when the page
 * has a parser for it.
 *
 * @param {{type: string}} field
 * @param {*} [markdown]  The `markdown` option.
 */
export function isRich(field, markdown) {
  return field.type === "html" || (field.type === "markdown" && markdownParser(markdown) !== null)
}

// The last values that the panel showed, and their clean content. A table makes each cell again
// when the panel changes. Each parser has its own values: two can read one text in two ways.
const MEMORY = 200
const ofHtml = new Map()
const ofText = new Map()
const ofParser = new WeakMap()
let warned = false

/**
 * The HTML of a Markdown text, or null for a parser that fails.
 *
 * @param {(text: string) => string} parser
 * @param {string} text
 */
function parsed(parser, text) {
  try {
    const result = parser(text)
    if (typeof result === "string") {
      return result
    }
    throw new TypeError("the parser gave no text")
  } catch (error) {
    if (!warned) {
      warned = true
      console.warn("data-panels: the parser of Markdown failed. The text shows as it is.", error)
    }

    return null
  }
}

/**
 * @param {"markdown"|"html"} type
 * @param {string} text
 * @param {((text: string) => string)|null} parser
 */
function contentOf(type, text, parser) {
  const source = type === "html" ? text : parser && parsed(parser, text)
  if (typeof source === "string") {
    return cleanHtml(source)
  }

  // Markdown that no parser read is text, with its lines.
  const fragment = document.createDocumentFragment()
  if (text) {
    const lines = document.createElement("div")
    lines.className = "dp-text"
    lines.textContent = text
    fragment.append(lines)
  }

  return fragment
}

/**
 * @param {"markdown"|"html"} type
 * @param {*} value
 * @param {*} markdown  The `markdown` option.
 * @returns {{content: DocumentFragment, words: string}}
 */
function read(type, value, markdown) {
  const text = value === null || value === undefined ? "" : String(value)
  const parser = type === "markdown" ? markdownParser(markdown) : null
  let values = type === "html" ? ofHtml : ofText
  if (parser) {
    values = ofParser.get(parser) ?? new Map()
    ofParser.set(parser, values)
  }

  let entry = values.get(text)
  if (!entry) {
    const content = contentOf(type, text, parser)
    /** @type {string[]} */
    const parts = []
    wordsOf(content, parts)
    entry = { content, words: parts.join("").replace(/\s+/g, " ").trim() }
    if (values.size >= MEMORY) {
      values.delete(values.keys().next().value)
    }
    values.set(text, entry)
  }

  return entry
}

/**
 * The clean content of the value of a rich text field.
 *
 * @param {"markdown"|"html"} type
 * @param {*} value
 * @param {*} [markdown]  The `markdown` option.
 * @returns {DocumentFragment}  A copy: the caller can put it in the page.
 */
export function richContent(type, value, markdown) {
  return /** @type {DocumentFragment} */ (read(type, value, markdown).content.cloneNode(true))
}

/** @type {Intl.Segmenter|null|undefined} */
let segmenter

/**
 * The words of the value of a rich text field, with no marks, on one line.
 *
 * @param {"markdown"|"html"} type
 * @param {*} value
 * @param {number} [limit]  The most characters. A longer text ends with "…".
 * @param {*} [markdown]  The `markdown` option.
 */
export function richText(type, value, limit = Infinity, markdown = undefined) {
  const { words } = read(type, value, markdown)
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

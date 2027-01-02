// What the pages of the demo share: the bar at the top with the menu of the pages, the language
// and the colors of the panels, the code of each example, and the mock API for a page with no
// server.

import { defaults } from "../src/index.js"
import ar from "../src/words/ar.js"
import de from "../src/words/de.js"
import es from "../src/words/es.js"
import fr from "../src/words/fr.js"
import ja from "../src/words/ja.js"
import pt from "../src/words/pt.js"
import zh from "../src/words/zh.js"
import { createMockApi } from "./mock-api.js"
import { PAGES } from "./pages.js"

/**
 * True when the development server has the mock API, and says so in the page. A copy of the
 * page with no server behind it (GitHub Pages) runs the same API in the page.
 */
export const server = document.documentElement.dataset.api === "server"

const ROOT = new URL("../", import.meta.url)
const LANGUAGES = {
  en: "English",
  ar: "العربية",
  de: "Deutsch",
  es: "Español",
  fr: "Français",
  ja: "日本語",
  pt: "Português",
  zh: "中文",
}
const MODES = { "light dark": "System", light: "Light", dark: "Dark" }

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)

  return node
}

function select(id, label, options) {
  const node = el(
    "select",
    { id },
    ...Object.entries(options).map(([value, text]) => el("option", { value }, text)),
  )
  node.setAttribute("aria-label", label)

  return node
}

// The menu of the pages: a link to each, with the page that shows marked.
function menu() {
  const here = location.pathname.replace(/index\.html$/, "")
  const links = PAGES.map(({ path, title, note }) => {
    const url = new URL(path, ROOT)
    const link = el("a", { href: url.href }, title)
    if (note) {
      link.append(el("small", {}, note))
    }
    if (url.pathname === here) {
      link.setAttribute("aria-current", "page")
    }

    return el("li", {}, link)
  })
  const summary = el("summary", {}, "Examples")
  const list = el("details", { className: "demo-menu" }, summary, el("ul", {}, ...links))

  // The menu closes as a menu does: with a click outside of it, and with Escape.
  document.addEventListener("click", (event) => {
    if (!list.contains(event.target)) {
      list.open = false
    }
  })
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && list.open) {
      list.open = false
      summary.focus()
    }
  })

  return list
}

// The words of the panels in another language. The text of the page, and the labels and
// messages of the mock API, stay in English. The panels read `defaults` when they start, so a
// new choice loads the page again.
function languages() {
  const tables = { ar, de, es, fr, ja, pt, zh }
  const language = select("language", "Language of the panels", LANGUAGES)
  language.value = localStorage.getItem("language") || "en"
  if (tables[language.value]) {
    defaults.words = tables[language.value]
    defaults.locale = language.value
    document.documentElement.lang = language.value
    document.documentElement.dir = language.value === "ar" ? "rtl" : "ltr"
  }
  language.addEventListener("change", () => {
    localStorage.setItem("language", language.value)
    location.reload()
  })

  return language
}

function modes() {
  const mode = select("mode", "Color mode", MODES)
  mode.value = localStorage.getItem("mode") || "light dark"
  const apply = () => {
    document.documentElement.style.colorScheme = mode.value
    localStorage.setItem("mode", mode.value)
  }
  mode.addEventListener("change", apply)
  apply()

  return mode
}

// The lines of a script in a page start with the spaces of the page.
function dedent(text) {
  const lines = text.replace(/^\s*\n|\s+$/g, "").split("\n")
  const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.search(/\S/)))

  return lines.map((line) => line.slice(indent)).join("\n")
}

// The code of an example shows below its panel. It is the text of the script (or of the
// styles) that the page runs, so the two cannot differ.
function showCode() {
  for (const source of document.querySelectorAll("script.shown, style.shown")) {
    const code = el("pre", { className: "demo-code", tabIndex: 0 })
    code.append(el("code", {}, dedent(source.textContent)))
    const name = source.localName === "style" ? "CSS" : "JavaScript"
    source.after(
      el("details", { className: "demo-source", open: true }, el("summary", {}, name), code),
    )
  }
}

// The lag of the API, in milliseconds: what the user set in the Advanced dialog.
function lag() {
  return Math.max(0, Number(localStorage.getItem("lag")) || 0)
}

// The user cut the connection in the Advanced dialog: no request gets an answer.
function cut() {
  return localStorage.getItem("cut") === "1"
}

// Wait as a slow server does. A request that the panel stops does not wait to the end.
function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener("abort", () => {
      clearTimeout(timer)
      reject(signal.reason)
    })
  })
}

// Each answer of the API comes late by the lag of the demo. With the connection cut, no
// answer comes: the request fails as it does in a browser with no network.
function slow(ask) {
  return async (url, init) => {
    if (cut()) {
      throw new TypeError("Failed to fetch")
    }

    const response = await ask(url, init)
    const ms = lag()
    if (ms) {
      await wait(ms, init?.signal)
    }

    return response
  }
}

// The stream of changes of the server stops with the connection, and cannot start again
// until the connection is back.
function cutStreams() {
  const Native = globalThis.EventSource
  if (!Native) {
    return
  }

  const open = new Set()
  globalThis.EventSource = class extends Native {
    constructor(url, init) {
      // No such address, so the stream fails as it does with no server.
      super(cut() ? new URL("api/no-connection", ROOT) : url, init)
      open.add(this)
    }

    close() {
      open.delete(this)
      super.close()
    }
  }
  window.addEventListener("demo-cut", () => {
    for (const source of cut() ? [...open] : []) {
      source.dispatchEvent(new Event("error"))
    }
  })
}

// With no server, the page runs the mock API in place of `fetch`.
function mockApi() {
  const api = createMockApi({ bulk: true, images: true })
  // No server answers the link of a file, so the page gives the file.
  document.addEventListener("click", async (event) => {
    const link = event.target.closest?.("a.dp-file")
    const target = link && new URL(link.href)
    if (target?.origin !== location.origin || !target.pathname.startsWith("/api/files/")) {
      return
    }

    event.preventDefault()
    const response = await api.handle(new Request(target))
    const save = document.createElement("a")
    save.href = URL.createObjectURL(await response.blob())
    save.download = link.textContent.trim()
    save.click()
    setTimeout(() => URL.revokeObjectURL(save.href), 1000)
  })
  // Nor the address of an image: the page gives the image in its place.
  const onError = async (event) => {
    const image = event.target
    const address = image.matches?.("img.dp-file-image") ? image.getAttribute("src") : null
    const target = address === null ? null : new URL(image.src)
    if (target?.origin !== location.origin || !target.pathname.startsWith("/api/files/")) {
      return
    }

    // The panel hides an image that does not load. This one can come.
    event.stopPropagation()
    const response = await api.handle(new Request(target))
    const blob = response?.ok ? await response.blob() : null
    // The image can be that of another file by now.
    if (image.getAttribute("src") !== address) {
      return
    }
    if (!blob) {
      image.hidden = true
      return
    }

    const url = URL.createObjectURL(blob)
    const done = () => URL.revokeObjectURL(url)
    image.addEventListener("load", done, { once: true })
    image.addEventListener("error", done, { once: true })
    image.src = url
  }
  document.addEventListener("error", onError, true)

  return async (url, init) => {
    const target = new URL(url, location.href)
    const mine = target.origin === location.origin && target.pathname.startsWith("/api/")

    return (mine && (await api.handle(new Request(target, init)))) || fetch(url, init)
  }
}

// The Advanced button, and its dialog: the lag of the API, and a connection that is cut.
function advanced() {
  const button = el("button", { type: "button", className: "demo-advanced" })
  const label = () => {
    const ms = lag()
    const state = [cut() ? "no connection" : "", ms ? `${ms} ms lag` : ""].filter(Boolean)
    button.textContent = state.length ? `Advanced: ${state.join(", ")}` : "Advanced"
    button.classList.toggle("demo-cut", cut())
  }
  const input = el("input", {
    id: "demo-lag",
    type: "number",
    min: "0",
    max: "60000",
    step: "100",
    placeholder: "0",
  })
  const hint = `Each answer of the API comes this much later, on every page of the demo, to
    show the panels with a slow API. 3000 is 3 seconds. Leave it blank for no lag.`
  const off = el("input", { id: "demo-cut", type: "checkbox" })
  const offHint = `No request gets an answer, as with a server that is down, on every page of
    the demo, until you clear this. A panel with automatic updates shows the state and stops its
    buttons. Another panel says that the request failed.`
  // Save is the only button that sends the form, so the Enter key saves too.
  const cancel = el("button", { type: "button" }, "Cancel")
  const form = el(
    "form",
    // The arrows of the input go by 100, and the user can type any number.
    { method: "dialog", noValidate: true },
    el("h2", { id: "demo-advanced-title" }, "Advanced"),
    el("label", { htmlFor: "demo-lag" }, "Lag of the API, in milliseconds"),
    input,
    el("p", { className: "demo-hint" }, hint.replace(/\s+/g, " ")),
    el("label", { className: "demo-check", htmlFor: "demo-cut" }, off, "Cut the connection"),
    el("p", { className: "demo-hint" }, offHint.replace(/\s+/g, " ")),
    el(
      "div",
      { className: "demo-dialog-actions" },
      cancel,
      el("button", { className: "demo-primary" }, "Save"),
    ),
  )
  const dialog = el("dialog", { className: "demo-dialog" }, form)
  dialog.setAttribute("aria-labelledby", "demo-advanced-title")
  cancel.addEventListener("click", () => dialog.close())
  form.addEventListener("submit", () => {
    if (input.value.trim() === "") {
      localStorage.removeItem("lag")
    } else {
      localStorage.setItem("lag", String(Math.max(0, Number(input.value) || 0)))
    }
    if (off.checked) {
      localStorage.setItem("cut", "1")
    } else {
      localStorage.removeItem("cut")
    }
    label()
    window.dispatchEvent(new Event("demo-cut"))
  })
  button.addEventListener("click", () => {
    input.value = localStorage.getItem("lag") ?? ""
    off.checked = cut()
    dialog.showModal()
  })
  label()
  document.body.append(dialog)

  return button
}

defaults.fetch = slow(server ? (url, init) => fetch(url, init) : mockApi())
cutStreams()
document
  .querySelector(".demo-bar")
  .append(
    el("a", { className: "demo-home", href: ROOT.href }, "data-panels"),
    menu(),
    el("span", { className: "demo-tools" }, advanced(), modes(), languages()),
  )
showCode()

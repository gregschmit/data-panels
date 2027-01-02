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

// With no server, the page runs the mock API in place of `fetch`.
function mockApi() {
  const api = createMockApi({ bulk: true })
  defaults.fetch = async (url, init) => {
    const target = new URL(url, location.href)
    const mine = target.origin === location.origin && target.pathname.startsWith("/api/")

    return (mine && (await api.handle(new Request(target, init)))) || fetch(url, init)
  }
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
}

if (!server) {
  mockApi()
}
document
  .querySelector(".demo-bar")
  .append(
    el("a", { className: "demo-home", href: ROOT.href }, "data-panels"),
    menu(),
    el("span", { className: "demo-tools" }, modes(), languages()),
  )
showCode()

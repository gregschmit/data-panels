// A page in TypeScript that uses the package. `npm run types` compiles this file against the
// declarations in `types/`, as the compiler of a user would. Nothing runs it.

import {
  DataPanel,
  cleanHtml,
  codemirror,
  defaults,
  editors,
  format,
  html,
  lexical,
  nothing,
  quill,
  tinymce,
  trix,
} from "data-panels"
import type {
  Action,
  Config,
  EditorContext,
  EditorHandle,
  EditorMount,
  FieldConfig,
  LiveConfig,
  ScopeGroupConfig,
  SummaryCellConfig,
  SummaryRowConfig,
  Words,
} from "data-panels"
import { describeOpenAPI, mergeConfig, phrase, phraseCount } from "data-panels/core"
import de from "data-panels/words/de"

// The tag gives the element.
const panel = document.createElement("data-panel")
const same: DataPanel = panel
const found: DataPanel | null = document.querySelector("data-panel")
void [same, found]

panel.src = "/api/users"
panel.singular = false

const login: FieldConfig = {
  label: "Login",
  type: "string",
  required: true,
  inputOptions: { maxlength: 20 },
  render: (record) => html`<b>${record.login}</b>`,
}
const archive: Action = { name: "archive", label: "Archive", confirm: "Archive it?", batch: true }
const live: LiveConfig = {
  url: "/cable",
  subscribe: (socket) => socket.send("hello"),
  // The panel is the element, with its records.
  changed: (data, panel) => (panel.records.length && data.id ? { id: data.id } : true),
}
const refresh: Action = { name: "again", run: ({ panel }) => panel.refresh() }
const state: ScopeGroupConfig = { name: "state", multiple: true, all: "Any", scopes: ["enabled", "recent"] }
const median: SummaryCellConfig = {
  calc: (values, { records }) => values.length / (records.length || 1),
  label: false,
  format: { maximumFractionDigits: 1 },
  render: (value, { field }) => `${field.label}: ${value}`,
}
const totals: SummaryRowConfig = {
  label: "All records",
  src: "/api/users/summary",
  fields: { balance: true, age: { key: "age.average" }, login: ({ data }) => data?.count },
}

const config: Config = {
  schema: false,
  mode: "panel",
  fields: ["id", "login", "team", "worth"],
  listFields: ["login", "team"],
  createFields: ["login", { Work: ["team"] }],
  fieldConfig: {
    login,
    team: { association: { kind: "belongsTo", src: "/api/teams", input: "search", create: true } },
    emails: { association: { input: "form", nested: { replace: true }, form: { recordTitle: "Email" } } },
    notes: { association: { src: "/api/notes", foreignKey: "user_id", limit: 2, panel: { canDelete: false } } },
    manager: { association: false },
    avatar: { type: "file", inputOptions: { accept: "image/*" } },
    scans: { type: "file", multiple: true, upload: "base64" },
    card: { type: "file", upload: async (file, { record }) => `${record?.id}/${file.name}` },
    worth: { type: "virtual", render: (record) => (record.balance > 1000 ? "High" : nothing) },
    // The answers of a field to the options of the edit in place.
    name: { inlinePencil: true, inlineModal: false },
    role: { inlineModal: { message: (record) => `The role of ${record.login}.`, alert: "warning" } },
    id: { inlineEdit: false },
  },
  inlineEdit: true,
  inlineModal: "Others see the change at once.",
  searchWidth: "24em",
  renderers: { boolean: (value) => (value ? "✓" : "") },
  memberActions: [archive, refresh, { name: "ping", run: ({ record }) => `Hello ${record?.login}` }],
  endpoints: { update: { method: "PUT" }, deleteMany: { method: "POST", body: (keys) => ({ keys }) } },
  pagination: { pageSize: [10, 25], params: { offset: "offset" }, keys: { next: (response) => response.next } },
  headers: ({ url, method }) => ({ "X-From": `${method} ${url}` }),
  sortParam: (sort) => ({ order: sort.map(({ field, desc }) => (desc ? `-${field}` : field)).join() }),
  confirm: async (message, { records, panel }) =>
    records.length < panel.records.length && window.confirm(message),
  filterPlace: "side",
  scopes: ["staff", { name: "adults", label: "Adults", filters: { age: [18, null] } }, state],
  scopeParam: "only",
  partNames: "brackets",
  scopeCounts: { src: "/api/users/scope_counts", key: "counts" },
  summary: [{ fields: { balance: "sum", age: median, is_admin: "count" } }, totals],
  compact: "auto",
  hideBelow: { created_at: 900 },
  urlState: "users",
  live,
  words: { ...de, "New": "Neu", "{count} selected": ({ count }) => `${count} gewählt` },
  locale: "de-DE",
  // The configuration of each resource, by its address.
  resources: { "/api/notes": { recordTitle: "Note", listFields: ["text"], inlineEdit: true } },
}
panel.config = config
panel.config = { ...panel.config, live: "/cable", pinnedFilters: true, frequentFilters: false }

// @ts-expect-error  An option that the panel does not have.
panel.config = { sortParams: "order" }
// @ts-expect-error  A value that the option does not take.
panel.config = { mode: "edit" }
// @ts-expect-error  A part that `pagination` does not have.
panel.config = { pagination: { size: 10 } }
// @ts-expect-error  A range has two ends.
panel.config = { fieldConfig: { age: { filter: "range", filterParam: ["age_min"] } } }
// @ts-expect-error  A form of a file that the panel does not know.
panel.config = { fieldConfig: { avatar: { type: "file", upload: "binary" } } }
panel.config = { fieldConfig: { avatar: { type: "file", preview: false } } }
// @ts-expect-error  A kind of alert that the panel does not have.
panel.config = { inlineModal: { message: "Take care.", alert: "loud" } }
// @ts-expect-error  A text that the panel does not have.
panel.config = { words: { Nwe: "Neu" } }
// @ts-expect-error  A scope has a name.
panel.config = { scopes: [{ label: "Staff" }] }
panel.config = { scopes: ["staff"], scopeCounts: true }
panel.config = { scopes: ["staff"], scopeCounts: "scope_counts" }
// @ts-expect-error  The counts of the scopes come from a key, from an endpoint, or from the list.
panel.config = { scopes: ["staff"], scopeCounts: 5 }
// @ts-expect-error  A calculation that the panel does not have.
panel.config = { summary: { fields: { age: "median" } } }
// @ts-expect-error  A summary row has cells.
panel.config = { summary: { label: "Totals" } }
// @ts-expect-error  An option that a registered resource does not have.
panel.config = { resources: { "/api/notes": { recordTitles: "Note" } } }

// One request for each record, even when the schema gives a request for many.
panel.config = { endpoints: { deleteMany: { method: false } } }
panel.config = { fieldConfig: { age: { filter: "range", filterParam: ["age_min", "age_max"] } } }

defaults.headers = { Authorization: "Bearer token" }
defaults.words = de
defaults.resources = { "/api/teams/{id}/users": { canCreate: false } }

// The members of the element.
const names: string[] = panel.records.map((record) => record.name)
const keys: unknown[] = panel.selected.map((record) => record.id)
const title: string | undefined = panel.resource?.title
const loaded: Promise<void> = panel.refresh()
void [names, keys, title, loaded]
// @ts-expect-error  A member of the element that is not for a page.
void panel._uid

// The events, at the panel and at the page.
panel.addEventListener("dp-load", (event) => {
  const count: number = event.detail.records.length
  const total: number | null | undefined = event.detail.page?.count
  void [count, total]
})
document.addEventListener("dp-change", (event) => {
  const action: string = event.detail.action
  const done: number = event.detail.records?.length ?? 1
  void [action, done, event.detail.record?.id]
})
panel.addEventListener("dp-error", (event) => console.error(event.detail.error))
panel.addEventListener("dp-live", (event) => {
  const lost: boolean = event.detail.state === "lost"
  void lost
})

// The other exports.
const words: Words = { ...de, Records: "Einträge" }
const text: string = phrase(words, "{shown} of {count} total", { shown: 2, count: 9 })
const gone: string = phraseCount(words, "Deleted 1 record.", "Deleted {count} records.", { count: 2 })
// @ts-expect-error  A text that the panel does not have.
phrase(words, "No recods.")
const label: string = format.humanize("user_id")
const merged = mergeConfig(defaults, config)
const sizes: number[] = merged.pagination.pageSize
const described = describeOpenAPI({ openapi: "3.1.0", paths: {} }, "/api/users")
const kinds: string[] = Object.values(described?.fields ?? {}).map((field) => field.type)
// The parts of the resource of a panel fit the functions that take them.
const resource = panel.resource
const shown: string = resource ? format.formatValue(resource.fields.name, "Hi", resource) : ""
const many: string | undefined = resource?.endpoints.deleteMany?.method
void [text, gone, label, sizes, kinds, shown, many]

// Rich text: the editors of the page, and the functions that make the content.
const box: EditorMount = ({ host, value, change, format, id, label, record }: EditorContext) => {
  const input = document.createElement("textarea")
  input.id = id
  input.value = value
  input.placeholder = `${label} (${format}) ${record?.id ?? "new"}`
  input.addEventListener("input", () => change(input.value))
  host.append(input)
  const handle: EditorHandle = { focus: () => input.focus(), destroy: () => input.remove() }

  return handle
}
// A function can give nothing back.
const bare: EditorMount = ({ host }) => host.append("text")
editors.box = box
const rich: Config = {
  src: "/api/articles",
  editors: { html: "trix", markdown: box, text: trix({ class: "wide" }) },
  fieldConfig: {
    body: { type: "markdown", editor: codemirror() },
    notes: { type: "html", editor: tinymce({ menubar: false }) },
    summary: { type: "html", editor: false },
    other: { editor: quill({ theme: "bubble" }) },
    last: { editor: bare },
  },
}
// @ts-expect-error  An editor takes a context, not a text.
const wrong: EditorMount = (value: string) => value
// @ts-expect-error  The parts of Lexical are not optional.
lexical()
// @ts-expect-error  A field has one editor.
const two: FieldConfig = { editor: ["trix"] }
// The parser of Markdown: a function, a parser of markdown-it, or none.
const parsers: Config[] = [
  { markdown: (text) => `<p>${text}</p>` },
  { markdown: { render: (text: string) => text } },
  { markdown: false },
]
// @ts-expect-error  A parser gives HTML as text.
const noParser: Config = { markdown: (text: string) => text.length }
const content: DocumentFragment = cleanHtml("<h1>Title</h1>")
void [rich, wrong, two, parsers, noParser, content]

// The detail view of a record: its sections, its side panel, its tabs and its dialog.
const views: Config[] = [
  { showFields: ["login", { Account: ["age", "balance"] }], showSide: ["created_at"] },
  { showSide: [{ Dates: ["created_at"] }], showTabs: ["emails"] },
  { showModal: true, showTitle: "name" },
  { showModal: { width: "60em" }, showTitle: (record) => String(record.name) },
]
// @ts-expect-error  The width of the dialog is a length of CSS.
const wide: Config = { showModal: { width: 600 } }
// @ts-expect-error  A tab is the name of a field.
const tabbed: Config = { showTabs: [{ Mail: ["emails"] }] }
// @ts-expect-error  The title of a record is a text.
const titled: Config = { showTitle: (record) => record.id > 0 }
void [views, wide, tabbed, titled]

// The refresh of the records, and the state of the server.
const refreshes: Config[] = [
  { autoRefreshSeconds: 30 },
  { autoRefreshSeconds: 30, canRefresh: true },
  { canRefresh: false },
]
panel.addEventListener("dp-connection", (event) => {
  const up: boolean = event.detail.up
  void up
})
// @ts-expect-error  The Refresh button is there, or it is not.
const often: Config = { canRefresh: "always" }
void [refreshes, often]

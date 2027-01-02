// Load this module to define the `<data-panel>` element.

export { DataPanel } from "./elements/data-panel.js"
export { DEFAULTS, defaults } from "./core/resource.js"
export { WORDS } from "./core/words.js"
export * as format from "./core/format.js"

// For custom renderers: `render: (record) => html\`<b>${record.name}</b>\``.
export { html, nothing } from "./vendor/lit-all.min.js"

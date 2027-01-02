// Load this module to define the `<data-panel>` element.

// The types of the options, for a page in TypeScript: `import type { Config } from "data-panels"`.
/** @typedef {import("./core/resource.js").Config} Config */
/** @typedef {import("./core/resource.js").FieldConfig} FieldConfig */
/** @typedef {import("./core/resource.js").AssociationConfig} AssociationConfig */
/** @typedef {import("./core/resource.js").Action} Action */
/** @typedef {import("./core/resource.js").ScopeConfig} ScopeConfig */
/** @typedef {import("./core/resource.js").ScopeGroupConfig} ScopeGroupConfig */
/** @typedef {import("./core/summary.js").SummaryRowConfig} SummaryRowConfig */
/** @typedef {import("./core/summary.js").SummaryCellConfig} SummaryCellConfig */
/** @typedef {import("./core/summary.js").SummaryContext} SummaryContext */
/** @typedef {import("./core/resource.js").Resource} Resource */
/** @typedef {import("./core/live.js").LiveConfig} LiveConfig */
/** @typedef {import("./core/words.js").Words} Words */

export { DataPanel } from "./elements/data-panel.js"
export { DEFAULTS, defaults } from "./core/resource.js"
export * as format from "./core/format.js"

// For custom renderers: `render: (record) => html\`<b>${record.name}</b>\``.
export { html, nothing } from "./lit.js"

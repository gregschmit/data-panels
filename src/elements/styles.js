// The panel renders into the page (not into a shadow root), so that the page's own styles and
// classes work inside it. The rules below are in a cascade layer: any rule of the page wins.
//
// To change the theme, set the `--dp-*` properties on `data-panel`. The first group is enough for
// most themes, because the second group is made from it.

const CSS = `
@layer data-panels {
  data-panel {
    --dp-accent: light-dark(#1d4ed8, #8ab4ff);
    --dp-accent-fg: light-dark(#ffffff, #0b1324);
    --dp-bg: light-dark(#ffffff, #15181d);
    --dp-fg: light-dark(#1c2128, #e6e8eb);
    --dp-danger: light-dark(#b42318, #ff8a80);
    --dp-radius: 0.35em;
    --dp-font-family: system-ui, sans-serif;
    --dp-font-size: 0.875em;

    --dp-border: color-mix(in srgb, var(--dp-fg) 22%, var(--dp-bg));
    --dp-muted: color-mix(in srgb, var(--dp-fg) 72%, var(--dp-bg));
    --dp-surface: color-mix(in srgb, var(--dp-accent) 8%, var(--dp-bg));
    --dp-stripe: color-mix(in srgb, var(--dp-fg) 4%, var(--dp-bg));
    --dp-hover: color-mix(in srgb, var(--dp-accent) 15%, var(--dp-bg));

    --dp-info-bg: light-dark(#cff4fc, #032830);
    --dp-info-fg: light-dark(#055160, #6edff6);
    --dp-success-bg: light-dark(#d1e7dd, #0b2e13);
    --dp-success-fg: light-dark(#0a3622, #5dd879);
    --dp-warning-bg: light-dark(#fff3cd, #332701);
    --dp-warning-fg: light-dark(#664d03, #ffda6a);
    --dp-error-bg: light-dark(#f8d7da, #2c0b0e);
    --dp-error-fg: light-dark(#58151c, #ea868f);

    display: block;
    box-sizing: border-box;
    width: 100%;
    margin: 0;
    border: 1px solid var(--dp-border);
    border-radius: var(--dp-radius);

    background-color: var(--dp-bg);
    color: var(--dp-fg);
    font-family: var(--dp-font-family);
    font-size: var(--dp-font-size);
    line-height: 1.4;
  }

  /* A panel in a panel keeps the size of the text. */
  data-panel data-panel {
    font-size: 1em;
  }

  data-panel a {
    color: var(--dp-accent);
  }
  data-panel :focus-visible {
    outline: 2px solid var(--dp-accent);
    outline-offset: 1px;
  }
  data-panel .dp-muted {
    color: var(--dp-muted);
  }

  /* A button that looks like a link. It can show a word, an icon, or both. */
  data-panel .dp-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    margin: 0;
    padding: 0.25em 0.45em;
    background: none;
    border: none;
    border-radius: var(--dp-radius);
    color: var(--dp-accent);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    -webkit-touch-callout: none;
    user-select: none;
  }
  data-panel .dp-btn:hover {
    background-color: var(--dp-hover);
  }
  data-panel .dp-btn.dp-danger {
    color: var(--dp-danger);
  }
  data-panel .dp-btn:disabled {
    cursor: default;
    opacity: 0.5;
  }
  data-panel .dp-icon {
    display: none;
    flex: none;
    width: 1.2em;
    height: 1.2em;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  data-panel .dp-btn.dp-icon-only .dp-icon,
  data-panel .dp-menu .dp-icon,
  data-panel .dp-icon.dp-always {
    display: inline-block;
  }
  /* The arrow of a button that opens a menu. A compact panel shows three dots in its place. */
  data-panel .dp-icon.dp-chevron {
    display: inline-block;
    width: 0.85em;
    height: 0.85em;
  }
  data-panel.dp-compact .dp-btn.dp-iconic .dp-icon.dp-chevron {
    display: none;
  }
  /* Out of sight, but still read by a screen reader. */
  data-panel .dp-btn.dp-icon-only .dp-label,
  data-panel .dp-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  data-panel .dp-badge {
    font-size: 0.85em;
    font-weight: 600;
    padding: 0.15em 0.5em;
    border-radius: 1em;
    border: 1px solid;
    white-space: nowrap;
  }
  data-panel .dp-badge-info,
  data-panel .dp-alert-info {
    background-color: var(--dp-info-bg);
    color: var(--dp-info-fg);
    border-color: var(--dp-info-fg);
  }
  data-panel .dp-badge-success,
  data-panel .dp-alert-success {
    background-color: var(--dp-success-bg);
    color: var(--dp-success-fg);
    border-color: var(--dp-success-fg);
  }
  data-panel .dp-badge-warning,
  data-panel .dp-alert-warning {
    background-color: var(--dp-warning-bg);
    color: var(--dp-warning-fg);
    border-color: var(--dp-warning-fg);
  }
  data-panel .dp-badge-error,
  data-panel .dp-alert-error {
    background-color: var(--dp-error-bg);
    color: var(--dp-error-fg);
    border-color: var(--dp-error-fg);
  }

  data-panel .dp-alert {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5em;
    padding: 0.4em 0.7em;
    box-sizing: border-box;
    border: 0 solid;
    border-left-width: 0.4em;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  data-panel .dp-alert .dp-btn {
    color: inherit;
  }
  data-panel form > .dp-alert {
    margin-bottom: 0.6em;
  }

  data-panel .dp-button {
    padding: 0.45em 0.9em;
    margin: 0.5em 0.5em 0 0;
    background-color: var(--dp-bg);
    border: 1px solid var(--dp-border);
    border-radius: var(--dp-radius);
    color: var(--dp-fg);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
  }
  data-panel .dp-button:hover {
    background-color: var(--dp-hover);
  }
  data-panel .dp-button:disabled {
    cursor: default;
    opacity: 0.6;
  }
  data-panel .dp-button-primary {
    background-color: var(--dp-accent);
    border-color: var(--dp-accent);
    color: var(--dp-accent-fg);
  }
  data-panel .dp-button-primary:hover {
    background-color: color-mix(in srgb, var(--dp-accent) 85%, var(--dp-fg));
  }

  data-panel .dp-header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.3em 0.8em;
    padding: 0.45em 0.7em;
    border-radius: calc(var(--dp-radius) - 1px) calc(var(--dp-radius) - 1px) 0 0;
    background-color: var(--dp-accent);
    color: var(--dp-accent-fg);
  }
  data-panel .dp-title {
    font-size: 1.2em;
    font-weight: 600;
  }
  data-panel .dp-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.1em;
    margin-left: auto;
  }
  data-panel .dp-header .dp-btn {
    color: inherit;
  }
  data-panel .dp-header .dp-btn:hover {
    background-color: color-mix(in srgb, var(--dp-accent-fg) 14%, transparent);
  }
  data-panel .dp-header .dp-btn[aria-pressed="true"] {
    background-color: var(--dp-accent-fg);
    color: var(--dp-accent);
  }
  data-panel .dp-header :focus-visible {
    outline-color: var(--dp-accent-fg);
  }
  data-panel .dp-search,
  data-panel .dp-sort-select {
    box-sizing: border-box;
    max-width: 100%;
    margin-right: 0.3em;
    padding: 0.25em 0.5em;
    background-color: var(--dp-bg);
    border: 1px solid transparent;
    border-radius: var(--dp-radius);
    color: var(--dp-fg);
    font: inherit;
  }
  data-panel .dp-search {
    width: 11em;
  }
  /* The column headers sort a table. Cards have none, so they get this control. */
  data-panel .dp-sort-select {
    display: none;
  }

  /* A view is a block for help, for filters, for one record, or for a form. */
  data-panel .dp-view {
    padding: 0.7em;
    background-color: var(--dp-surface);
    border-bottom: 1px solid var(--dp-border);
  }
  data-panel .dp-view-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5em;
    margin-bottom: 0.5em;
  }
  data-panel .dp-view-title {
    font-size: 1.1em;
    font-weight: 600;
  }
  data-panel .dp-view dl {
    display: grid;
    grid-template-columns: minmax(7em, max-content) 1fr;
    gap: 0.35em 1em;
    margin: 0;
  }
  data-panel .dp-view dt {
    color: var(--dp-muted);
    font-weight: 600;
  }
  data-panel .dp-view dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  /* The pencil of a value must not make its line taller. */
  data-panel .dp-view dd > .dp-btn.dp-icon-only {
    padding: 0 0.3em;
  }
  data-panel .dp-view pre {
    margin: 0;
    max-width: 100%;
    overflow-x: auto;
  }
  data-panel .dp-nested {
    margin-top: 0.9em;
  }
  data-panel .dp-inline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3em;
  }
  data-panel .dp-inline > .dp-control {
    flex: 1 1 12em;
  }
  data-panel .dp-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.6em 1em;
  }
  data-panel .dp-filters label {
    display: block;
    font-size: 0.9em;
    font-weight: 600;
  }
  data-panel .dp-batch {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3em 0.8em;
    padding: 0.3em 0.7em;
    background-color: var(--dp-hover);
    border-bottom: 1px solid var(--dp-border);
    font-weight: 600;
  }

  /* The wrapper is a size container: a view inside the table takes the wrapper's width, and */
  /* stays in sight when a wide table scrolls. */
  data-panel .dp-table-wrapper {
    width: 100%;
    overflow-x: auto;
    container-type: inline-size;
  }
  data-panel table {
    min-width: 100%;
    border: 0;
    border-collapse: collapse;
    box-sizing: border-box;
  }
  data-panel th {
    padding: 0.5em 0.6em;
    background-color: var(--dp-surface);
    border-bottom: 1px solid var(--dp-border);
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
  }
  data-panel td {
    padding: 0.4em 0.6em;
    text-align: left;
  }
  data-panel tbody tr + tr.dp-record {
    border-top: 1px solid var(--dp-border);
  }
  data-panel tr.dp-record {
    background-color: var(--dp-bg);
  }
  data-panel tr.dp-even {
    background-color: var(--dp-stripe);
  }
  /* The actions stay in sight when a wide table scrolls. */
  data-panel td.dp-row-actions,
  data-panel thead th:last-child {
    position: sticky;
    right: 0;
  }
  data-panel td.dp-row-actions {
    background-color: inherit;
    text-align: right;
    white-space: nowrap;
  }
  data-panel .dp-select {
    width: 1%;
  }
  data-panel tr.dp-view-row > td {
    padding: 0;
  }
  data-panel tr.dp-view-row .dp-view {
    position: sticky;
    left: 0;
    box-sizing: border-box;
    width: 100cqw;
    border-top: 1px solid var(--dp-border);
  }
  data-panel .dp-empty {
    padding: 1.2em;
    color: var(--dp-muted);
    text-align: center;
  }

  data-panel .dp-sort {
    display: inline-flex;
    align-items: center;
    padding: 0;
    background: none;
    border: none;
    color: inherit;
    cursor: pointer;
    font: inherit;
  }
  /* Two arrows, one above the other. The active one is opaque. */
  data-panel .dp-sort-arrows {
    position: relative;
    display: inline-block;
    width: 0.7em;
    height: 1em;
    margin-left: 0.35em;
    font-size: 0.7em;
  }
  data-panel .dp-sort-arrows::before,
  data-panel .dp-sort-arrows::after {
    position: absolute;
    left: 0;
    line-height: 1em;
    opacity: 0.25;
  }
  data-panel .dp-sort-arrows::before {
    content: "▲";
    bottom: 50%;
  }
  data-panel .dp-sort-arrows::after {
    content: "▼";
    top: 50%;
  }
  data-panel [aria-sort="ascending"] .dp-sort-arrows::before,
  data-panel [aria-sort="descending"] .dp-sort-arrows::after {
    opacity: 1;
  }

  data-panel .dp-footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.3em 1em;
    padding: 0.35em 0.7em;
    border-top: 1px solid var(--dp-border);
    color: var(--dp-muted);
  }
  data-panel .dp-pages {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.1em 0.3em;
  }
  data-panel .dp-pages [aria-current="page"] {
    padding: 0.25em 0.55em;
    background-color: var(--dp-hover);
    border-radius: var(--dp-radius);
    color: var(--dp-fg);
    font-weight: 700;
  }
  data-panel .dp-footer select,
  data-panel .dp-footer input {
    padding: 0.15em 0.3em;
    background-color: var(--dp-bg);
    border: 1px solid var(--dp-border);
    border-radius: var(--dp-radius);
    color: var(--dp-fg);
    font: inherit;
  }
  data-panel .dp-jump {
    width: 4.5em;
  }

  data-panel .dp-field {
    margin-bottom: 0.6em;
  }
  data-panel .dp-field > label,
  data-panel .dp-field > .dp-field-label {
    display: block;
    margin-bottom: 0.15em;
    font-weight: 600;
  }
  data-panel .dp-required::after {
    content: " *";
    color: var(--dp-danger);
  }
  data-panel .dp-field-boolean > label {
    display: inline-flex;
    align-items: center;
    gap: 0.4em;
    font-weight: normal;
  }
  data-panel .dp-control {
    box-sizing: border-box;
    width: 100%;
    max-width: 100%;
    padding: 0.45em 0.55em;
    background-color: var(--dp-bg);
    border: 1px solid var(--dp-border);
    border-radius: var(--dp-radius);
    color: var(--dp-fg);
    font: inherit;
  }
  data-panel select.dp-control {
    width: auto;
    min-width: 10em;
  }
  data-panel .dp-invalid .dp-control,
  data-panel .dp-invalid .dp-checklist {
    border-color: var(--dp-danger);
  }
  data-panel .dp-invalid-text {
    margin-top: 0.2em;
    color: var(--dp-danger);
    font-size: 0.92em;
  }
  data-panel .dp-group {
    margin: 0.8em 0 0.2em;
    padding: 0 0 0 0.8em;
    border-left: 0.2em solid var(--dp-border);
  }
  data-panel .dp-group-name {
    display: block;
    margin-bottom: 0.4em;
    font-weight: 700;
  }

  /* The input of an association: a search box, the choices, and a button for a new record. */
  data-panel .dp-picker {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4em;
  }
  data-panel .dp-picker-search {
    flex: 0 1 10em;
    width: auto;
  }
  data-panel .dp-checklist {
    box-sizing: border-box;
    flex: 1 1 100%;
    max-height: 11em;
    overflow-y: auto;
    padding: 0.3em 0.55em;
    background-color: var(--dp-bg);
    border: 1px solid var(--dp-border);
    border-radius: var(--dp-radius);
  }
  data-panel .dp-checklist label {
    display: flex;
    align-items: center;
    gap: 0.4em;
    padding: 0.12em 0;
    font-weight: normal;
  }

  /* A menu and a tooltip are popovers: the browser draws them above the page, so that nothing */
  /* clips them. */
  data-panel .dp-menu-wrap {
    display: inline-block;
  }
  data-panel .dp-menu {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0.25em;
    min-width: 9em;
    background-color: var(--dp-bg);
    border: 1px solid var(--dp-border);
    border-radius: var(--dp-radius);
    box-shadow: 0 0.3em 1.2em rgb(0 0 0 / 0.2);
    color: var(--dp-fg);
    font-family: var(--dp-font-family);
    font-size: 1em;
  }
  data-panel .dp-menu-item {
    display: flex;
    align-items: center;
    gap: 0.5em;
    box-sizing: border-box;
    width: 100%;
    padding: 0.5em 0.7em;
    background: none;
    border: none;
    border-radius: var(--dp-radius);
    color: var(--dp-accent);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
  }
  data-panel .dp-menu-item.dp-danger {
    color: var(--dp-danger);
  }
  data-panel .dp-menu-item:hover,
  data-panel .dp-menu-item:focus-visible {
    background-color: var(--dp-hover);
  }
  data-panel .dp-tip {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0.35em 0.7em;
    background-color: var(--dp-fg);
    border: none;
    border-radius: var(--dp-radius);
    color: var(--dp-bg);
    font-family: var(--dp-font-family);
    font-size: 0.9em;
    font-weight: 600;
    pointer-events: none;
    white-space: nowrap;
  }
  data-panel .dp-dialog {
    box-sizing: border-box;
    width: min(42em, 94vw);
    max-height: 90vh;
    padding: 0;
    background-color: var(--dp-bg);
    border: none;
    border-radius: var(--dp-radius);
    color: var(--dp-fg);
  }
  data-panel .dp-dialog::backdrop {
    background-color: rgb(0 0 0 / 0.45);
  }

  data-panel .dp-spinner {
    display: inline-block;
    width: 0.8em;
    height: 0.8em;
    animation: dp-rotate 2s linear infinite;
  }
  data-panel .dp-spinner circle {
    stroke: currentColor;
    stroke-linecap: round;
    stroke-width: 5;
    animation: dp-dash 1.5s ease-in-out infinite;
  }
  data-panel .dp-loading {
    padding: 0.5em;
    color: var(--dp-accent);
    font-size: 2.5em;
    text-align: center;
  }

  /* Compact: icons in place of words, and a card for each record in place of a table row. */
  data-panel.dp-compact .dp-btn.dp-iconic {
    justify-content: center;
    min-width: 2.5em;
    min-height: 2.5em;
    padding: 0.4em;
  }
  data-panel.dp-compact .dp-btn.dp-iconic .dp-icon {
    display: inline-block;
    width: 1.35em;
    height: 1.35em;
  }
  data-panel.dp-compact .dp-btn.dp-iconic .dp-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  data-panel.dp-compact .dp-search {
    flex: 1 1 100%;
    order: 1;
    width: 100%;
    margin: 0.2em 0 0;
  }
  data-panel.dp-compact .dp-sort-select {
    display: inline-block;
  }
  data-panel.dp-compact thead {
    display: none;
  }
  data-panel.dp-compact table,
  data-panel.dp-compact tbody,
  data-panel.dp-compact tr,
  data-panel.dp-compact td {
    display: block;
  }
  data-panel.dp-compact tr.dp-record {
    padding: 0.4em 0.7em;
  }
  data-panel.dp-compact tr.dp-record > td {
    display: flex;
    gap: 0.7em;
    padding: 0.15em 0;
    overflow-wrap: anywhere;
  }
  data-panel.dp-compact tr.dp-record > td[data-label]::before {
    content: attr(data-label);
    flex: 0 0 36%;
    color: var(--dp-muted);
    font-weight: 600;
  }
  data-panel.dp-compact td.dp-row-actions {
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 0.2em;
    white-space: normal;
  }
  data-panel.dp-compact .dp-select {
    width: auto;
  }
  data-panel.dp-compact tr.dp-view-row .dp-view {
    width: auto;
  }
  data-panel.dp-compact .dp-view dl {
    grid-template-columns: 1fr;
    gap: 0.1em;
  }
  data-panel.dp-compact .dp-view dd {
    margin-bottom: 0.5em;
  }
  data-panel.dp-compact .dp-footer {
    justify-content: center;
  }

  @keyframes dp-rotate {
    100% {
      transform: rotate(360deg);
    }
  }
  @keyframes dp-dash {
    0% {
      stroke-dasharray: 1, 200;
      stroke-dashoffset: 0;
    }
    50% {
      stroke-dasharray: 140, 200;
      stroke-dashoffset: -35px;
    }
    100% {
      stroke-dasharray: 140, 200;
      stroke-dashoffset: -124px;
    }
  }
}
`

let sheet = null

/**
 * Add the styles to the document, or to the shadow root, that holds the panel.
 *
 * @param {Document|ShadowRoot} root
 */
export function adoptStyles(root) {
  if (!sheet) {
    sheet = new CSSStyleSheet()
    sheet.replaceSync(CSS)
  }

  if (!root.adoptedStyleSheets.includes(sheet)) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
  }
}

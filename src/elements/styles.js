// The panel renders into the page (not into a shadow root), so that the page's own styles and
// classes work inside it. The rules below are in a cascade layer: any rule of the page wins.
//
// To change the theme, set the `--dp-*` properties on `data-panel`.

const CSS = `
@layer data-panels {
  data-panel {
    --dp-font-size: 0.8em;
    --dp-bg: light-dark(white, #181818);
    --dp-fg: light-dark(black, #f7f7f7);
    --dp-view-bg: light-dark(#d9d9d9, #333);

    --dp-table-header-bg: light-dark(#eee, #333);
    --dp-table-border-h: light-dark(#aeaeae, #666);
    --dp-table-border-v: light-dark(#d9d9d9, #333);
    --dp-table-striped-bg: light-dark(#f7f7f7, #222);

    --dp-primary: light-dark(#0d6efd, #6ea8fe);
    --dp-primary-hover: light-dark(#0a58ca, #8bb9fe);
    --dp-danger: light-dark(#dc3545, #ff5b6b);
    --dp-danger-hover: light-dark(#b02a37, #ff7b89);

    --dp-info-bg: light-dark(#cff4fc, #032830);
    --dp-info-fg: light-dark(#055160, #6edff6);
    --dp-success-bg: light-dark(#a6e0c6, #0b2e13);
    --dp-success-fg: light-dark(#024012, #23d950);
    --dp-warning-bg: light-dark(#fff3cd, #332701);
    --dp-warning-fg: light-dark(#664d03, #ffda6a);
    --dp-error-bg: light-dark(#f8d7da, #2c0b0e);
    --dp-error-fg: light-dark(#58151c, #ea868f);

    display: block;
    margin: 0;
    padding: 0.5em 0.3em;
    width: 100%;
    box-sizing: border-box;

    background-color: var(--dp-bg);
    color: var(--dp-fg);
    font-family: sans-serif;
    font-size: var(--dp-font-size);
  }

  /* Links, and buttons that look like links. */
  data-panel a {
    color: var(--dp-primary);
    text-decoration: none;
  }
  data-panel a:hover {
    color: var(--dp-primary-hover);
    text-decoration: underline;
  }
  data-panel .dp-link {
    color: var(--dp-primary);
    cursor: pointer;
    background: none;
    border: none;
    font-family: inherit;
    font-size: inherit;
    font-weight: bold;
    padding: 0 0.25em;
  }
  data-panel .dp-link:hover {
    color: var(--dp-primary-hover);
  }
  data-panel .dp-link.dp-danger {
    color: var(--dp-danger);
  }
  data-panel .dp-link.dp-danger:hover {
    color: var(--dp-danger-hover);
  }
  data-panel .dp-link:disabled {
    cursor: default;
    opacity: 0.5;
  }

  data-panel .dp-badge {
    font-size: 0.8em;
    font-weight: bold;
    padding: 0.2em 0.4em 0.15em 0.4em;
    border-radius: 0.8em;
    border: 0.1em solid;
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
    margin: 0 0 0.3em 0;
    padding: 0.2em 0.4em;
    box-sizing: border-box;
    border: 0.1em solid;
    border-left: 0.5em solid;
    font-weight: bold;
  }

  data-panel .dp-button {
    padding: 0.2em 0.5em;
    margin-right: 0.5em;
    border: 0.05em solid light-dark(black, white);
    border-radius: 0.2em;
    cursor: pointer;
    font-family: inherit;
    font-size: inherit;
  }
  data-panel .dp-button:hover {
    filter: brightness(0.95);
  }
  data-panel .dp-button:active {
    filter: brightness(0.9);
  }
  data-panel .dp-button-large {
    font-weight: bold;
    padding: 0.5em 1em;
    margin: 0.7em 0.5em 0.5em 0;
  }
  data-panel .dp-button-primary {
    background-color: var(--dp-primary);
    color: light-dark(white, black);
  }

  data-panel .dp-header,
  data-panel .dp-footer {
    display: flex;
    justify-content: space-between;
    margin: 0;
    padding: 0.2em;
    box-sizing: border-box;
    font-weight: bold;
  }
  data-panel .dp-title {
    padding-right: 0.5em;
    font-size: 1.5em;
  }
  data-panel .dp-page-size {
    font-weight: normal;
  }
  data-panel .dp-page-size select {
    font-size: inherit;
  }

  /* A view is a block for help, for one record, or for a form. */
  data-panel .dp-view {
    background-color: var(--dp-view-bg);
    padding: 0.5em;
  }
  data-panel tr.dp-view > td {
    padding: 0.5em;
  }
  data-panel .dp-view-title {
    display: block;
    font-size: 1.2em;
    font-weight: bold;
    margin: 0.2em 0 0.8em 0;
  }
  data-panel .dp-close {
    float: right;
  }
  data-panel .dp-view dl {
    margin: 0;
  }
  data-panel .dp-view dt {
    font-weight: bold;
  }
  data-panel .dp-view dd {
    margin: 0 0 0.5em 1em;
  }
  data-panel .dp-view pre {
    margin: 0;
  }

  data-panel .dp-table-wrapper {
    margin: 0;
    padding: 0;
    width: 100%;
    overflow-x: auto;
  }
  data-panel table {
    border: 0;
    border-collapse: collapse;
    box-sizing: border-box;
    min-width: 100%;
  }
  data-panel th {
    background-color: var(--dp-table-header-bg);
    padding: 0.4em;
    text-align: left;
    user-select: none;
    white-space: nowrap;
  }
  data-panel td {
    padding: 0.3em;
    text-align: left;
  }
  data-panel tbody tr + tr {
    border-top: 0.1em solid var(--dp-table-border-h);
  }
  data-panel tr.dp-view {
    border-top: none;
  }
  data-panel tr.dp-even {
    background-color: var(--dp-table-striped-bg);
  }
  data-panel tr.dp-record > td + td {
    border-left: 0.1em solid var(--dp-table-border-v);
  }
  data-panel tr.dp-record > td:first-child,
  data-panel tr.dp-record > td:last-child {
    white-space: nowrap;
  }
  data-panel tr.dp-record > td:last-child {
    text-align: right;
  }
  data-panel td.dp-empty {
    text-align: center;
    opacity: 0.7;
  }

  data-panel .dp-sort {
    background: none;
    border: none;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-weight: bold;
    padding: 0;
  }
  /* Two arrows, one above the other. The active one is opaque. */
  data-panel .dp-sort-arrows {
    display: inline-block;
    position: relative;
    width: 0.7em;
    height: 1em;
    margin-left: 0.3em;
    font-size: 0.7em;
    vertical-align: middle;
  }
  data-panel .dp-sort-arrows::before,
  data-panel .dp-sort-arrows::after {
    position: absolute;
    left: 0;
    line-height: 1em;
    opacity: 0.2;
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

  data-panel .dp-field > label {
    display: block;
    font-weight: bold;
    margin: 0.5em 0 0.1em 0;
  }
  data-panel .dp-field-boolean > label {
    display: inline-block;
    font-weight: normal;
    white-space: nowrap;
  }
  data-panel .dp-field-boolean input,
  data-panel .dp-field-boolean span {
    vertical-align: middle;
  }
  data-panel form input,
  data-panel form select,
  data-panel form textarea {
    padding: 0.5em;
    border: 0.08em solid var(--dp-fg);
    border-radius: 0.2em;
    font-family: inherit;
    font-size: inherit;
  }
  data-panel form input:not([type="checkbox"]),
  data-panel form textarea {
    width: 100%;
    box-sizing: border-box;
  }
  data-panel .dp-invalid input,
  data-panel .dp-invalid select,
  data-panel .dp-invalid textarea {
    border-color: var(--dp-danger);
  }
  data-panel .dp-invalid.dp-field-boolean label,
  data-panel .dp-invalid-text {
    color: var(--dp-danger);
  }
  data-panel .dp-invalid-text {
    font-size: 0.9em;
    margin: 0.2em 0 0 0.4em;
  }
  data-panel .dp-group {
    margin: 0 1em;
  }
  data-panel .dp-group-name {
    display: block;
    font-weight: bold;
    margin: 0.5em 0 0.3em 0;
  }

  data-panel .dp-spinner {
    display: inline-block;
    width: 0.8em;
    height: 0.8em;
    animation: dp-rotate 2s linear infinite;
  }
  data-panel .dp-spinner circle {
    stroke: var(--dp-primary);
    stroke-linecap: round;
    stroke-width: 4;
    animation: dp-dash 1.5s ease-in-out infinite;
  }
  data-panel .dp-loading {
    text-align: center;
    font-size: 3em;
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

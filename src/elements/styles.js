// The panel renders into the page (not into a shadow root), so that the page's own styles and
// classes work inside it. The rules below are in a cascade layer: any rule of the page wins.
//
// To change the theme, set the `--dp-*` properties on `data-panel`, or on an element that holds it.
// The first group is enough for most themes, because the second group is made from it. The rules
// read the `--_dp-*` copies, which fall back to the defaults.

const CSS = `
@layer data-panels {
  data-panel {
    --_dp-accent: var(--dp-accent, light-dark(#1d4ed8, #8ab4ff));
    --_dp-accent-fg: var(--dp-accent-fg, light-dark(#ffffff, #0b1324));
    --_dp-bg: var(--dp-bg, light-dark(#ffffff, #15181d));
    --_dp-fg: var(--dp-fg, light-dark(#1c2128, #e6e8eb));
    --_dp-danger: var(--dp-danger, light-dark(#b42318, #ff8a80));
    --_dp-radius: var(--dp-radius, 0.35em);
    --_dp-font-family: var(--dp-font-family, system-ui, sans-serif);
    --_dp-font-size: var(--dp-font-size, 0.875em);

    --_dp-border: var(--dp-border, color-mix(in srgb, var(--_dp-fg) 22%, var(--_dp-bg)));
    /* The edge of an input must be easy to see. */
    --_dp-control-border: var(
      --dp-control-border,
      color-mix(in srgb, var(--_dp-fg) 55%, var(--_dp-bg))
    );
    --_dp-muted: var(--dp-muted, color-mix(in srgb, var(--_dp-fg) 72%, var(--_dp-bg)));
    --_dp-surface: var(--dp-surface, color-mix(in srgb, var(--_dp-accent) 8%, var(--_dp-bg)));
    --_dp-stripe: var(--dp-stripe, color-mix(in srgb, var(--_dp-fg) 4%, var(--_dp-bg)));
    --_dp-hover: var(--dp-hover, color-mix(in srgb, var(--_dp-accent) 15%, var(--_dp-bg)));

    --_dp-info-bg: var(--dp-info-bg, light-dark(#cff4fc, #032830));
    --_dp-info-fg: var(--dp-info-fg, light-dark(#055160, #6edff6));
    --_dp-success-bg: var(--dp-success-bg, light-dark(#d1e7dd, #0b2e13));
    --_dp-success-fg: var(--dp-success-fg, light-dark(#0a3622, #5dd879));
    --_dp-warning-bg: var(--dp-warning-bg, light-dark(#fff3cd, #332701));
    --_dp-warning-fg: var(--dp-warning-fg, light-dark(#664d03, #ffda6a));
    --_dp-error-bg: var(--dp-error-bg, light-dark(#f8d7da, #2c0b0e));
    --_dp-error-fg: var(--dp-error-fg, light-dark(#58151c, #ea868f));
    /* The colors of a message are for words on its background. An icon with thin lines needs
       a color that is easy to tell from black. */
    --_dp-status-up: var(--dp-status-up, light-dark(#157347, #5dd879));
    --_dp-status-lost: var(--dp-status-lost, light-dark(#8a6500, #ffda6a));

    display: block;
    box-sizing: border-box;
    width: 100%;
    margin: 0;
    font-family: var(--_dp-font-family);
    font-size: var(--_dp-font-size);
    line-height: 1.4;
    /* Checkboxes and radio buttons take the colour of the theme, not that of the system. */
    accent-color: var(--_dp-accent);
  }

  /* The title and the buttons of the panel are above this box, on the background of the page. */
  data-panel .dp-body {
    background-color: var(--_dp-bg);
    border: 1px solid var(--_dp-border);
    border-radius: var(--_dp-radius);
    color: var(--_dp-fg);
    overflow: clip;
  }

  /* A panel in a panel keeps the size of the text. */
  data-panel data-panel {
    font-size: 1em;
  }

  data-panel a {
    color: var(--_dp-accent);
  }
  data-panel :focus-visible {
    outline: 2px solid var(--_dp-accent);
    outline-offset: 1px;
  }
  data-panel .dp-muted {
    color: var(--_dp-muted);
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
    border-radius: var(--_dp-radius);
    color: var(--_dp-accent);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
    line-height: 1.2;
    vertical-align: middle;
    -webkit-touch-callout: none;
    user-select: none;
  }
  /* A button with no word is still a target of a fair size, with any size of the text. */
  data-panel .dp-btn.dp-icon-only {
    box-sizing: border-box;
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
  }
  data-panel .dp-btn:hover,
  data-panel .dp-btn[aria-pressed="true"] {
    background-color: var(--_dp-hover);
  }
  data-panel .dp-btn.dp-danger {
    color: var(--_dp-danger);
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
    background-color: var(--_dp-info-bg);
    color: var(--_dp-info-fg);
    border-color: var(--_dp-info-fg);
  }
  data-panel .dp-badge-success,
  data-panel .dp-alert-success {
    background-color: var(--_dp-success-bg);
    color: var(--_dp-success-fg);
    border-color: var(--_dp-success-fg);
  }
  data-panel .dp-badge-warning,
  data-panel .dp-alert-warning {
    background-color: var(--_dp-warning-bg);
    color: var(--_dp-warning-fg);
    border-color: var(--_dp-warning-fg);
  }
  data-panel .dp-badge-error,
  data-panel .dp-alert-error {
    background-color: var(--_dp-error-bg);
    color: var(--_dp-error-fg);
    border-color: var(--_dp-error-fg);
  }

  data-panel .dp-alert {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5em;
    padding: 0.4em 0.7em;
    box-sizing: border-box;
    border: 0 solid;
    border-inline-start-width: 0.4em;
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
    background-color: var(--_dp-bg);
    border: 1px solid var(--_dp-control-border);
    border-radius: var(--_dp-radius);
    color: var(--_dp-fg);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
  }
  data-panel .dp-button:hover {
    background-color: var(--_dp-hover);
  }
  data-panel .dp-button:disabled {
    cursor: default;
    opacity: 0.6;
  }
  data-panel .dp-button-primary {
    background-color: var(--_dp-accent);
    border-color: var(--_dp-accent);
    color: var(--_dp-accent-fg);
  }
  data-panel .dp-button-primary:hover {
    background-color: color-mix(in srgb, var(--_dp-accent) 85%, var(--_dp-fg));
  }
  data-panel .dp-button-danger {
    background-color: var(--_dp-danger);
    border-color: var(--_dp-danger);
    color: var(--_dp-bg);
  }
  data-panel .dp-button-danger:hover {
    background-color: color-mix(in srgb, var(--_dp-danger) 85%, var(--_dp-fg));
  }

  /* The toolbar is at the bottom of the header, so that it stays at the table when the
     heading has a description and is tall. */
  data-panel .dp-header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-end;
    gap: 0.3em 0.8em;
    padding: 0 0 0.35em;
  }
  data-panel .dp-heading {
    display: grid;
    gap: 0.15em;
    min-width: 0;
  }
  data-panel .dp-title {
    font-size: 1.25em;
    font-weight: 600;
  }
  data-panel .dp-description {
    display: grid;
    gap: 0.4em;
    max-width: 50em;
    color: var(--_dp-muted);
    overflow-wrap: anywhere;
  }
  data-panel .dp-toolbar {
    display: flex;
    flex: 1 1 auto;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.1em;
  }
  /* With no title and no description, the search box is at the start of the header, and the
     buttons stay at its end. The sign of a load in progress is beside the box. */
  data-panel .dp-untitled .dp-busy {
    margin-inline-end: auto;
  }
  /* What the panel says of its server has the room that is free before the controls, and no
     more: the words come and go, and no control must move with them. So the words give the
     element no width, which a size container does. */
  data-panel .dp-status-text {
    container: dp-status / inline-size;
    flex: 1 1 0;
    order: -1;
    min-width: 0;
    overflow: hidden;
    text-align: end;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  data-panel .dp-status-words:not(:empty)::after {
    content: "";
    display: inline-block;
    width: 0.6em;
  }
  /* A few letters of the words tell nothing. With so little room, only a screen reader has
     the words, and the status button shows the state. */
  @container dp-status (max-width: 9em) {
    data-panel .dp-status-words {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }
  data-panel .dp-untitled .dp-status-text {
    order: 0;
  }
  /* The buttons are a group of their own only in a narrow panel (see below). */
  data-panel .dp-buttons {
    display: contents;
  }
  data-panel .dp-search {
    box-sizing: border-box;
    max-width: 100%;
    margin-inline-end: 0.3em;
    padding: 0.25em 0.5em;
    background-color: var(--_dp-bg);
    border: 1px solid var(--_dp-control-border);
    border-radius: var(--_dp-radius);
    color: var(--_dp-fg);
    font: inherit;
  }
  data-panel .dp-search {
    width: var(--dp-search-width, 11em);
  }

  /* A view is a block for help, for filters, for one record, or for a form. */
  data-panel .dp-view {
    padding: 0.7em;
    background-color: var(--_dp-surface);
    border-bottom: 1px solid var(--_dp-border);
  }
  data-panel .dp-body > .dp-view:last-child {
    border-bottom: 0;
  }
  data-panel .dp-view-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5em;
    margin-bottom: 0.5em;
  }
  data-panel .dp-view-title {
    /* In line with the button, which is the taller of the two when the title has one line. */
    align-self: center;
    /* A title can be one long word, such as an address. */
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 1.1em;
    font-weight: 600;
  }

  /* The detail view of a record: boxes of values, a side panel beside them, and tabs. Its
     width, not the width of the page, says where the side panel goes. */
  data-panel .dp-detail {
    container: dp-detail / inline-size;
  }
  data-panel .dp-detail-body,
  data-panel .dp-detail-main,
  data-panel .dp-detail-side {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: 0.9em;
  }
  @container dp-detail (min-width: 56em) {
    data-panel .dp-detail-sided {
      grid-template-columns: minmax(0, 1fr) clamp(17em, 28%, 26em);
    }
  }
  data-panel .dp-section {
    min-width: 0;
    background-color: var(--_dp-bg);
    border: 1px solid var(--_dp-border);
    border-radius: var(--_dp-radius);
  }
  data-panel .dp-section-title {
    padding: 0.55em 1em;
    background-color: var(--_dp-stripe);
    border-bottom: 1px solid var(--_dp-border);
    border-radius: var(--_dp-radius) var(--_dp-radius) 0 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  data-panel .dp-section > .dp-nested {
    margin: 0;
    padding: 0.8em 1em;
  }
  /* Each value has a row, with a line between two rows. */
  data-panel .dp-detail dl {
    display: grid;
    grid-template-columns: minmax(8em, 15em) minmax(0, 1fr);
    margin: 0;
    padding: 0.15em 1em;
  }
  /* The side panel is narrow beside the values. Below them, its labels are in line with
     theirs. */
  @container dp-detail (min-width: 56em) {
    data-panel .dp-detail-side dl {
      grid-template-columns: minmax(6em, 42%) minmax(0, 1fr);
    }
  }
  data-panel .dp-detail dt,
  data-panel .dp-detail dd {
    margin: 0;
    min-width: 0;
    padding-block: 0.65em;
    border-bottom: 1px solid color-mix(in srgb, var(--_dp-border) 55%, var(--_dp-bg));
    overflow-wrap: anywhere;
  }
  data-panel .dp-detail dt:last-of-type,
  data-panel .dp-detail dd:last-of-type {
    border-bottom: 0;
  }
  /* Each value has the room at its sides that a value that a click edits needs, so that the
     lines are of one length. */
  data-panel .dp-detail dd {
    margin-inline: -0.3em;
    padding-inline: 0.3em;
  }
  data-panel .dp-detail dd.dp-editable {
    border-radius: 0;
  }
  data-panel .dp-detail dt {
    padding-inline-end: 1em;
    color: var(--_dp-muted);
    font-size: 0.85em;
    font-weight: 700;
    letter-spacing: 0.03em;
    /* In line with the first line of the value, which has larger letters. */
    line-height: 1.65;
    text-transform: uppercase;
  }
  /* The word in the place of a value that is not there. */
  data-panel .dp-blank {
    color: var(--_dp-muted);
    font-size: 0.8em;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  /* In a narrow view, a label is above its value. */
  @container dp-detail (max-width: 30em) {
    data-panel .dp-detail dl {
      grid-template-columns: minmax(0, 1fr);
    }
    data-panel .dp-detail dt {
      padding-bottom: 0;
      border-bottom: 0;
    }
    data-panel .dp-detail dd {
      padding-top: 0.1em;
    }
  }

  /* The tabs of a detail view. A narrow view has a list in their place. */
  data-panel .dp-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25em;
    margin-bottom: 0.9em;
    border-bottom: 1px solid var(--_dp-border);
  }
  data-panel .dp-tab {
    margin: 0 0 -1px;
    padding: 0.5em 0.9em;
    background: none;
    border: 1px solid transparent;
    border-radius: var(--_dp-radius) var(--_dp-radius) 0 0;
    color: var(--_dp-muted);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
  }
  data-panel .dp-tab:hover {
    color: var(--_dp-accent);
  }
  data-panel .dp-tab[aria-selected="true"] {
    background-color: var(--_dp-bg);
    border-color: var(--_dp-border);
    border-bottom-color: var(--_dp-bg);
    color: var(--_dp-fg);
  }
  data-panel .dp-tab:focus-visible {
    outline-offset: -2px;
  }
  data-panel .dp-tabs-select {
    display: none;
    margin-bottom: 0.9em;
  }
  @container dp-detail (max-width: 34em) {
    data-panel .dp-tabs {
      display: none;
    }
    data-panel .dp-tabs-select {
      display: block;
    }
  }
  data-panel .dp-tabpanel > .dp-nested {
    margin-top: 0;
  }
  /* The pencil of a value is large enough to press, but must not make its line taller. */
  data-panel .dp-view dd > .dp-btn.dp-icon-only,
  data-panel td > .dp-pencil {
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
    margin-block: -4px;
    padding: 0 0.3em;
  }
  /* The pencil is a hint beside the value, until the pointer or the focus is on it. */
  data-panel .dp-pencil {
    color: var(--_dp-muted);
    opacity: 0.4;
  }
  data-panel .dp-pencil:hover,
  data-panel .dp-pencil:focus-visible {
    color: var(--_dp-accent);
    opacity: 1;
  }
  /* With no pencil, a click on the value edits it. The pencil is there for the keyboard. */
  data-panel .dp-pencil.dp-pencil-quiet:not(:focus-visible) {
    opacity: 0;
  }
  /* A value that a click edits. The text can still be selected: a drag is no click. */
  data-panel .dp-editable {
    cursor: pointer;
  }
  data-panel dd.dp-editable {
    /* An empty value has a place to click too. */
    min-height: 1.4em;
    margin-inline: -0.3em;
    padding-inline: 0.3em;
    border-radius: var(--_dp-radius);
  }
  data-panel .dp-editable:focus-visible {
    outline-offset: -2px;
  }
  /* A checkbox that shows a value takes no click, so the click goes to the value. */
  data-panel .dp-editable input:disabled {
    pointer-events: none;
  }
  @media (hover: hover) {
    data-panel .dp-editable:hover {
      background-color: var(--_dp-hover);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--_dp-accent) 45%, transparent);
    }
  }
  /* A cell gets room for its input while the input is open. */
  data-panel td.dp-editing {
    min-width: 14em;
  }
  data-panel td .dp-inline-row > .dp-control {
    flex-basis: 8em;
  }
  data-panel .dp-inline > .dp-invalid-text {
    margin-top: 0;
  }
  data-panel .dp-view pre {
    margin: 0;
    max-width: 100%;
    overflow-x: auto;
  }
  data-panel .dp-nested {
    margin-top: 0.9em;
  }
  /* Below a row, the view of a nested panel has the same class, and the heading of the view
     is above the panel. */
  data-panel .dp-view.dp-nested,
  data-panel .dp-view.dp-nested > .dp-nested {
    margin-top: 0;
  }
  /* The value of a cell that opens a nested panel: it looks like a link. */
  data-panel .dp-link {
    padding: 0;
    background: none;
    border: none;
    border-radius: var(--_dp-radius);
    color: var(--_dp-accent);
    cursor: pointer;
    font: inherit;
    text-align: start;
  }
  data-panel .dp-link:hover,
  data-panel .dp-link[aria-expanded="true"] {
    text-decoration: underline;
  }
  /* The input of one value. Its two buttons stay beside it, on one line: the input gets
     narrower, and the buttons do not go to a line of their own. */
  data-panel .dp-inline {
    display: grid;
    gap: 0.2em;
  }
  data-panel .dp-inline-row {
    display: flex;
    align-items: center;
    gap: 0.3em;
    min-width: 0;
  }
  data-panel .dp-inline-row > * {
    flex: 0 1 auto;
    min-width: 0;
  }
  data-panel .dp-inline-row > .dp-control,
  data-panel .dp-inline-row > .dp-editor {
    flex: 1 1 12em;
    min-width: 5em;
  }
  data-panel .dp-inline-row > .dp-btn {
    flex: none;
  }
  data-panel .dp-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 0.6em 1em;
  }
  data-panel .dp-filter {
    min-width: 0;
    max-width: 100%;
  }
  data-panel .dp-filters label,
  data-panel .dp-filter-gap {
    display: block;
    font-size: 0.9em;
    font-weight: 600;
  }
  data-panel .dp-filter-control,
  data-panel .dp-range {
    display: flex;
    /* Two dates do not fit side by side in a narrow place: the second goes below. */
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3em;
    min-width: 0;
  }
  data-panel .dp-range > input[type="date"] {
    /* Safari on a phone takes the whole row for a date input that has its own width. */
    flex-basis: 9.5em;
    min-width: 9.5em;
  }
  data-panel .dp-filter-control > .dp-control,
  data-panel .dp-range > .dp-control {
    flex: 1 1 auto;
    min-width: 0;
  }
  data-panel .dp-range > input[type="number"] {
    width: 6.5em;
  }
  /* A box that searches has its choice above it and its results below it: the button that
     removes the filter stays at the top. */
  data-panel .dp-filter-control > .dp-picker {
    flex: 1 1 auto;
    min-width: 0;
  }
  data-panel .dp-filter-control:has(> .dp-picker) {
    align-items: flex-start;
  }
  data-panel .dp-filter-control > .dp-btn {
    flex: none;
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
    padding: 0.15em;
    border-radius: 50%;
  }
  /* The box that adds a filter. Its list is in the flow, so that the box of the panel cannot
     cut it off. */
  data-panel .dp-filter-add {
    flex: 0 1 13em;
  }
  data-panel .dp-filter-add > .dp-control {
    box-sizing: border-box;
    width: 100%;
  }
  data-panel .dp-filter-add > .dp-options {
    margin-top: 0.3em;
  }
  data-panel .dp-filters-title {
    display: none;
  }

  /* With filterPlace "side", a wide panel shows the filters beside the records. */
  data-panel.dp-wide > .dp-body.dp-has-side {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 17em;
    /* The last row takes the height that the filters have more than the records. */
    grid-template-rows: repeat(7, auto) 1fr;
  }
  data-panel.dp-wide > .dp-body.dp-has-side > * {
    grid-column: 1;
  }
  data-panel.dp-wide > .dp-body > .dp-filters-side {
    grid-column: 2;
    grid-row: 1 / -1;
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: stretch;
    border-bottom: 0;
    border-inline-start: 1px solid var(--_dp-border);
  }
  data-panel.dp-wide > .dp-body > .dp-filters-side > .dp-filters-title {
    display: block;
  }
  data-panel.dp-wide > .dp-body > .dp-filters-side > .dp-filter-add {
    flex: none;
  }
  data-panel.dp-wide > .dp-body > .dp-filters-side .dp-filter-gap {
    display: none;
  }
  @media (prefers-reduced-motion: no-preference) {
    data-panel.dp-wide > .dp-body > .dp-filters-side {
      transition:
        translate 0.2s ease-out,
        opacity 0.2s ease-out;
    }
    @starting-style {
      data-panel.dp-wide > .dp-body > .dp-filters-side {
        translate: 2em 0;
        opacity: 0;
      }
      /* The filters come in from the outer edge of the panel. */
      data-panel.dp-wide:dir(rtl) > .dp-body > .dp-filters-side {
        translate: -2em 0;
      }
    }
  }
  /* The scopes. A group is one bar of buttons, with round ends. On a narrow panel the buttons
     of a bar go on more than one line. */
  data-panel .dp-scopes {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5em 1.2em;
    padding: 0.5em 0.7em;
    border-bottom: 1px solid var(--_dp-border);
  }
  data-panel .dp-scope-group {
    display: flex;
    /* In a narrow panel, the bar goes below the name of the group. */
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3em 0.5em;
    min-width: 0;
  }
  data-panel .dp-scope-label {
    color: var(--_dp-muted);
    font-size: 0.9em;
    font-weight: 600;
  }
  data-panel .dp-scope-bar {
    display: flex;
    flex-wrap: wrap;
    min-width: 0;
    border: 1px solid var(--_dp-control-border);
    border-radius: 1.2em;
    overflow: clip;
  }
  data-panel .dp-scope {
    /* A name that is longer than the bar goes on more than one line. */
    flex: 1 1 auto;
    box-sizing: border-box;
    min-width: 0;
    min-height: 24px;
    overflow-wrap: anywhere;
    /* A line before each button, and above it. The bar cuts off those at its edge. */
    margin: -1px 0 0;
    margin-inline-start: -1px;
    padding: 0.25em 0.9em;
    background-color: var(--_dp-bg);
    border: 0 solid var(--_dp-control-border);
    border-block-start-width: 1px;
    border-inline-start-width: 1px;
    color: var(--_dp-fg);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
    line-height: 1.2;
    -webkit-touch-callout: none;
    user-select: none;
  }
  /* The count of the records of a scope, after its label. */
  data-panel .dp-scope-count {
    font-size: 0.9em;
    font-variant-numeric: tabular-nums;
    font-weight: 400;
  }
  data-panel .dp-scope:hover {
    background-color: var(--_dp-hover);
  }
  data-panel .dp-scope[aria-pressed="true"] {
    background-color: var(--_dp-accent);
    color: var(--_dp-accent-fg);
  }
  /* The bar cuts off what is outside it, so the ring is inside the button, and round as the
     ends of the bar are. */
  data-panel .dp-scope:focus-visible {
    outline-offset: -3px;
    border-radius: 1.2em;
  }
  data-panel .dp-scope[aria-pressed="true"]:focus-visible {
    outline-color: currentColor;
  }
  data-panel .dp-batch {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3em 0.8em;
    padding: 0.3em 0.7em;
    background-color: var(--_dp-hover);
    border-bottom: 1px solid var(--_dp-border);
    font-weight: 600;
  }

  /* The list where the user hides, shows and moves the columns. */
  data-panel .dp-column-list {
    max-width: 24em;
    margin: 0 0 0.5em;
    padding: 0;
    list-style: none;
  }
  /* Each box and each button has room of its own, large enough for a pointer. */
  data-panel .dp-column-list li {
    display: flex;
    align-items: center;
    gap: 0.3em;
    min-height: max(2em, 28px);
  }
  data-panel .dp-column-list .dp-btn {
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
  }
  /* The handle of a row: a drag of it moves the column. The buttons do the same for the
     keyboard, so they show when the pointer, or the focus, is at the row. */
  data-panel .dp-grip {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
    color: var(--_dp-muted);
    cursor: grab;
    touch-action: none;
  }
  data-panel .dp-grip .dp-icon {
    display: block;
  }
  data-panel .dp-column-list li.dp-dragging {
    background-color: var(--_dp-hover);
    border-radius: var(--_dp-radius);
  }
  data-panel .dp-column-list li.dp-dragging .dp-grip {
    color: var(--_dp-accent);
    cursor: grabbing;
  }
  @media (hover: hover) {
    data-panel .dp-column-list li:not(:hover, :focus-within, .dp-dragging) .dp-btn {
      opacity: 0;
    }
  }
  data-panel .dp-column-list label {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    gap: 0.5em;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  /* The wrapper is a size container: a view inside the table takes the wrapper's width, and */
  /* stays in sight when a wide table scrolls. */
  data-panel .dp-table-wrapper {
    /* A part of the table that is out of the flow, such as the hidden name of a button, stays */
    /* inside the wrapper: it must not make the page wider. */
    position: relative;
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
    background-color: var(--_dp-surface);
    border-bottom: 1px solid var(--_dp-border);
    font-weight: 600;
    text-align: start;
    white-space: nowrap;
  }
  data-panel td {
    padding: 0.4em 0.6em;
    text-align: start;
  }
  data-panel tbody tr + tr.dp-record {
    border-top: 1px solid var(--_dp-border);
  }
  data-panel tr.dp-record {
    background-color: var(--_dp-bg);
  }
  data-panel tr.dp-even {
    background-color: var(--_dp-stripe);
  }
  /* The actions stay in sight when a wide table scrolls. */
  data-panel td.dp-row-actions,
  data-panel thead th:last-child {
    position: sticky;
    inset-inline-end: 0;
  }
  /* A table wider than its values gives the room to the values, not to the buttons. */
  data-panel td.dp-row-actions {
    width: 1%;
    background-color: inherit;
    text-align: end;
    white-space: nowrap;
  }
  /* The heading of that column has the Columns button, and the buttons for the refresh. */
  data-panel th.dp-actions-head {
    width: 1%;
    padding-block: 0;
    text-align: end;
    white-space: nowrap;
  }
  data-panel .dp-head-buttons {
    display: inline-flex;
    vertical-align: middle;
  }
  data-panel .dp-select {
    width: 1%;
  }
  data-panel tr.dp-view-row > td {
    padding: 0;
  }
  data-panel tr.dp-view-row > td > .dp-view {
    position: sticky;
    inset-inline-start: 0;
    box-sizing: border-box;
    width: 100cqw;
    border-top: 1px solid var(--_dp-border);
  }
  data-panel .dp-empty {
    padding: 1.2em;
    color: var(--_dp-muted);
    text-align: center;
  }

  /* The summary: rows at the foot of the table. The digits of a column stand in line. */
  data-panel tr.dp-summary {
    background-color: var(--_dp-surface);
    font-variant-numeric: tabular-nums;
  }
  data-panel tr.dp-summary > * {
    border-block-start: 1px solid var(--_dp-border);
    border-block-end: 0;
    font-weight: 600;
    white-space: nowrap;
  }
  data-panel tr.dp-summary:first-child > * {
    border-block-start-width: 2px;
  }
  /* The label stays in sight while its cell does, when a wide table scrolls. */
  data-panel th > .dp-summary-label {
    display: inline-block;
    position: sticky;
    inset-inline-start: 0.6em;
  }
  data-panel td > .dp-summary-label {
    display: block;
  }
  data-panel .dp-summary-caption {
    color: var(--_dp-muted);
    font-size: 0.85em;
    font-weight: 400;
  }
  data-panel td.dp-summary-error {
    color: var(--_dp-danger);
    font-weight: 400;
    white-space: normal;
  }
  data-panel td.dp-summary-error > .dp-summary-label {
    color: var(--_dp-fg);
    font-weight: 600;
  }

  /* The button is as wide as the column: the name at its start, and the arrows at its end,
     with some room before the next column. */
  data-panel .dp-sort {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6em;
    box-sizing: border-box;
    width: 100%;
    padding: 0;
    padding-inline-end: 0.25em;
    background: none;
    border: none;
    color: inherit;
    cursor: pointer;
    font: inherit;
    text-align: start;
  }
  /* Two arrows, one above the other. The active one is opaque. */
  data-panel .dp-sort-arrows {
    display: grid;
    flex: none;
    gap: 0.16em;
  }
  data-panel .dp-sort-arrows::before,
  data-panel .dp-sort-arrows::after {
    content: "";
    width: 0.62em;
    height: 0.36em;
    background-color: currentColor;
    opacity: 0.25;
  }
  data-panel .dp-sort-arrows::before {
    clip-path: polygon(50% 0, 100% 100%, 0 100%);
  }
  data-panel .dp-sort-arrows::after {
    clip-path: polygon(0 0, 100% 0, 50% 100%);
  }
  data-panel [data-sort="ascending"] .dp-sort-arrows::before,
  data-panel [data-sort="descending"] .dp-sort-arrows::after {
    opacity: 1;
  }
  /* The first key of the sort stands out from the keys after it. */
  data-panel [data-sort-later][data-sort="ascending"] .dp-sort-arrows::before,
  data-panel [data-sort-later][data-sort="descending"] .dp-sort-arrows::after {
    opacity: 0.55;
  }

  data-panel .dp-footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.3em 1em;
    padding: 0.35em 0.7em;
    border-top: 1px solid var(--_dp-border);
    color: var(--_dp-muted);
  }
  data-panel .dp-pages {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.1em 0.3em;
  }
  /* Large enough to press. */
  data-panel .dp-pages .dp-btn,
  data-panel .dp-pages [aria-current="page"] {
    box-sizing: border-box;
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
  }
  data-panel .dp-pages [aria-current="page"] {
    display: inline-flex;
    align-items: center;
    padding: 0.25em 0.55em;
    background-color: var(--_dp-hover);
    border-radius: var(--_dp-radius);
    color: var(--_dp-fg);
    font-weight: 700;
  }
  data-panel .dp-footer select,
  data-panel .dp-footer input {
    box-sizing: border-box;
    padding: 0.15em 0.3em;
    background-color: var(--_dp-bg);
    border: 1px solid var(--_dp-control-border);
    border-radius: var(--_dp-radius);
    color: var(--_dp-fg);
    font: inherit;
  }
  data-panel .dp-jump {
    width: 5.2em;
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
    color: var(--_dp-danger);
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
    background-color: var(--_dp-bg);
    border: 1px solid var(--_dp-control-border);
    border-radius: var(--_dp-radius);
    color: var(--_dp-fg);
    font: inherit;
  }
  /* Safari gives a select no padding above and below, and takes only a height for it: this is
     the height of an input. */
  data-panel select.dp-control {
    width: auto;
    min-width: 10em;
    height: calc(1lh + 0.9em + 2px);
  }
  /* A finger needs more room than a mouse. Safari on a phone also zooms the page in when an
     input has text smaller than 16 pixels. */
  @media (pointer: coarse) {
    data-panel :is(input, select, textarea):not([type="checkbox"], [type="radio"]) {
      min-height: 36px;
      font-size: max(1em, 16px);
    }
    data-panel .dp-footer select {
      height: 36px;
    }
    data-panel .dp-menu-item {
      min-height: 44px;
    }
    data-panel input:is([type="checkbox"], [type="radio"]) {
      width: 20px;
      height: 20px;
    }
    data-panel .dp-pages .dp-btn,
    data-panel .dp-pages [aria-current="page"] {
      min-width: 36px;
      min-height: 36px;
    }
  }
  data-panel .dp-invalid .dp-control,
  data-panel .dp-invalid .dp-checklist {
    border-color: var(--_dp-danger);
  }
  data-panel .dp-invalid-text {
    margin-top: 0.2em;
    color: var(--_dp-danger);
    font-size: 0.92em;
  }
  data-panel .dp-group {
    margin: 0.8em 0 0.2em;
    padding: 0;
    padding-inline-start: 0.8em;
    border-inline-start: 0.2em solid var(--_dp-border);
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
    background-color: var(--_dp-bg);
    border: 1px solid var(--_dp-control-border);
    border-radius: var(--_dp-radius);
  }
  data-panel .dp-checklist label {
    display: flex;
    align-items: center;
    gap: 0.4em;
    padding: 0.12em 0;
    font-weight: normal;
  }

  /* The input of a file: the files that the record has, then the input of the browser. */
  data-panel .dp-files-old {
    margin: 0 0 0.3em;
    padding: 0;
    list-style: none;
  }
  data-panel .dp-files-old > li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2em 0.8em;
    padding: 0.12em 0;
  }
  data-panel .dp-files-old label {
    display: inline-flex;
    align-items: center;
    gap: 0.4em;
    font-weight: normal;
  }
  data-panel .dp-file {
    overflow-wrap: anywhere;
  }
  /* A file that is an image: the image, then the name of the file. */
  data-panel .dp-file:has(> .dp-file-image) {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.25em;
    max-width: 100%;
  }
  /* No part of the width of the link: the link is as wide as the image and the name are. */
  data-panel .dp-file-image {
    display: block;
    max-width: 12em;
    max-height: 8em;
    border: 1px solid var(--_dp-border);
    border-radius: var(--_dp-radius);
    object-fit: contain;
  }
  data-panel .dp-file-image[hidden] {
    display: none;
  }
  data-panel :is(.dp-files-shown, .dp-files-new) {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.5em 1em;
  }
  data-panel .dp-files-new:not(:empty) {
    margin-top: 0.4em;
  }

  /* An input that searches: a tag for each chosen record, and the results below the search box. */
  data-panel .dp-tag {
    display: inline-flex;
    align-items: center;
    gap: 0.15em;
    box-sizing: border-box;
    max-width: 100%;
    padding-inline-start: 0.7em;
    background-color: var(--_dp-hover);
    border-radius: 1em;
  }
  data-panel .dp-tag > span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  data-panel .dp-tag .dp-btn {
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
    padding: 0.15em;
    border-radius: 50%;
  }
  data-panel .dp-options {
    box-sizing: border-box;
    flex: 1 1 100%;
    max-height: 14em;
    overflow-y: auto;
    padding: 0.25em;
    background-color: var(--_dp-bg);
    border: 1px solid var(--_dp-control-border);
    border-radius: var(--_dp-radius);
  }
  data-panel .dp-options .dp-menu-item {
    padding: 0.35em 0.6em;
    color: var(--_dp-fg);
    font-weight: normal;
    white-space: normal;
  }
  data-panel .dp-options [aria-selected="true"] {
    font-weight: 600;
  }
  /* The room of the mark of a chosen record, so that the names line up. */
  data-panel .dp-options [aria-selected="false"] {
    padding-inline-start: 2.3em;
  }
  data-panel .dp-options .dp-muted {
    display: block;
    padding: 0.35em 0.6em;
  }

  /* A form for each record of an association, in the form of the record that holds them. */
  data-panel .dp-subform {
    display: grid;
    gap: 0.6em;
  }
  data-panel .dp-subform-item {
    box-sizing: border-box;
    min-width: 0;
    margin: 0;
    padding: 0.5em 0.7em;
    border: 1px solid var(--_dp-border);
    border-radius: var(--_dp-radius);
  }
  data-panel .dp-subform-item legend {
    padding: 0 0.3em;
    font-weight: 600;
  }
  data-panel .dp-subform-item.dp-removed {
    border-style: dashed;
  }
  data-panel .dp-subform-note {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5em;
  }
  data-panel .dp-subform-fields {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  data-panel .dp-subform-fields[hidden] {
    display: none;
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
    background-color: var(--_dp-bg);
    border: 1px solid var(--_dp-border);
    border-radius: var(--_dp-radius);
    box-shadow: 0 0.3em 1.2em rgb(0 0 0 / 0.2);
    color: var(--_dp-fg);
    font-family: var(--_dp-font-family);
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
    border-radius: var(--_dp-radius);
    color: var(--_dp-accent);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
    text-align: start;
    white-space: nowrap;
  }
  data-panel .dp-menu-item.dp-danger {
    color: var(--_dp-danger);
  }
  data-panel .dp-menu-item:hover,
  data-panel .dp-menu-item:focus-visible {
    background-color: var(--_dp-hover);
  }
  data-panel .dp-tip {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0.35em 0.7em;
    background-color: var(--_dp-fg);
    border: none;
    border-radius: var(--_dp-radius);
    color: var(--_dp-bg);
    font-family: var(--_dp-font-family);
    font-size: 0.9em;
    font-weight: 600;
    pointer-events: none;
    /* The width does not depend on the last place of the tip. A long text wraps in a narrow
       window. */
    width: max-content;
    max-width: calc(100vw - 24px);
  }
  data-panel .dp-dialog {
    box-sizing: border-box;
    width: min(42em, 94vw);
    max-height: 90vh;
    padding: 0.9em;
    background-color: var(--_dp-bg);
    /* In a dark page, the backdrop has almost the color of the dialog. */
    border: 1px solid var(--_dp-border);
    border-radius: var(--_dp-radius);
    color: var(--_dp-fg);
  }
  data-panel .dp-confirm,
  data-panel .dp-inline-dialog {
    width: min(26em, 94vw);
  }
  /* The dialog of one record (see the \`showModal\` option). */
  data-panel .dp-show-dialog {
    width: min(var(--dp-show-width, 76em), 96vw);
    max-width: none;
    max-height: 92vh;
    padding: 0;
  }
  data-panel .dp-show-dialog > .dp-view {
    box-sizing: border-box;
    min-height: 100%;
    padding: 0 1.1em 1.1em;
    border: 0;
  }
  /* The title and the buttons stay in sight when the record scrolls. */
  data-panel .dp-show-dialog > .dp-view > .dp-view-head {
    position: sticky;
    top: 0;
    z-index: 2;
    /* A long title has a line of its own, above the buttons. */
    flex-wrap: wrap;
    align-items: center;
    margin: 0 -1.1em 1em;
    padding: 0.7em 1.1em;
    background-color: var(--_dp-surface);
    border-bottom: 1px solid var(--_dp-border);
  }
  data-panel .dp-show-dialog .dp-view-head > .dp-view-title {
    font-size: 1.3em;
  }
  data-panel .dp-show-dialog > .dp-view > .dp-alert {
    margin-bottom: 0.9em;
  }
  data-panel .dp-show-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 0.3em 0.6em;
    margin-inline-start: auto;
  }
  /* An editor of rich text needs the room of a page of text. */
  data-panel .dp-inline-dialog:has(.dp-editor) {
    width: min(46em, 94vw);
  }

  /* Rich text: the Markdown or the HTML of a field, as the page shows it. */
  data-panel .dp-rich {
    overflow-wrap: anywhere;
  }
  data-panel .dp-rich > :first-child {
    margin-block-start: 0;
  }
  data-panel .dp-rich > :last-child {
    margin-block-end: 0;
  }
  data-panel .dp-rich :is(p, ul, ol, dl, blockquote, pre, table, figure, hr) {
    margin-block: 0 0.7em;
  }
  data-panel .dp-rich :is(h1, h2, h3, h4, h5, h6) {
    margin-block: 0.9em 0.4em;
    font-weight: 600;
    line-height: 1.25;
  }
  data-panel .dp-rich h1 {
    font-size: 1.4em;
  }
  data-panel .dp-rich h2 {
    font-size: 1.25em;
  }
  data-panel .dp-rich h3 {
    font-size: 1.1em;
  }
  data-panel .dp-rich :is(h4, h5, h6) {
    font-size: 1em;
  }
  data-panel .dp-rich :is(ul, ol) {
    padding-inline-start: 1.6em;
  }
  data-panel .dp-rich li > :is(ul, ol) {
    margin-block-end: 0;
  }
  /* The box of a task is in the place of the mark of its item. In a list with blank lines
     between its items, the box is in a paragraph. */
  data-panel .dp-rich li:has(> input[type="checkbox"], > p:first-child > input[type="checkbox"]) {
    list-style: none;
    margin-inline-start: -1.4em;
  }
  data-panel .dp-rich blockquote {
    margin-inline: 0;
    padding-inline-start: 0.9em;
    border-inline-start: 3px solid var(--_dp-border);
    color: var(--_dp-muted);
  }
  data-panel .dp-rich :is(code, kbd, samp) {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.9em;
  }
  data-panel .dp-rich :not(pre) > code {
    padding: 0.1em 0.3em;
    background-color: var(--_dp-surface);
    border-radius: 3px;
  }
  data-panel .dp-rich pre {
    padding: 0.6em 0.8em;
    overflow-x: auto;
    background-color: var(--_dp-surface);
    border-radius: var(--_dp-radius);
    /* A line of code does not break: the block scrolls. */
    overflow-wrap: normal;
  }
  data-panel .dp-rich a {
    color: var(--_dp-accent);
  }
  data-panel .dp-rich img {
    max-width: 100%;
    height: auto;
  }
  data-panel .dp-rich hr {
    border: 0;
    border-block-start: 1px solid var(--_dp-border);
  }
  data-panel .dp-rich table {
    display: block;
    min-width: 0;
    max-width: 100%;
    overflow-x: auto;
    border-collapse: collapse;
  }
  /* A table of the text is no table of records: its headings wrap, and none of them stays in
     sight when the table scrolls. */
  data-panel .dp-rich table :is(th, td) {
    position: static;
    padding: 0.25em 0.6em;
    border: 1px solid var(--_dp-border);
    white-space: normal;
    /* A column is as wide as its longest word, and the table scrolls: a word does not break
       into letters to make the table fit. */
    overflow-wrap: break-word;
  }
  data-panel .dp-rich table th {
    background-color: var(--_dp-surface);
    font-weight: 600;
  }
  /* The side that the text gave to a column. */
  data-panel .dp-rich table :is(th, td)[align="left" i] {
    text-align: left;
  }
  data-panel .dp-rich table :is(th, td)[align="center" i] {
    text-align: center;
  }
  data-panel .dp-rich table :is(th, td)[align="right" i] {
    text-align: right;
  }

  /* Text with its lines, as the API has it. */
  data-panel .dp-text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  /* The editor of rich text: the button of the preview, then the text, or its preview. */
  data-panel .dp-editor {
    border: 1px solid var(--_dp-control-border);
    border-radius: var(--_dp-radius);
    background-color: var(--_dp-bg);
  }
  /* An editor of another project has its own frame. So has the text box of Markdown that the
     page has no parser for. */
  data-panel .dp-editor-mounted,
  data-panel .dp-editor-plain {
    border: 0;
  }
  data-panel .dp-editor-bar {
    display: flex;
    justify-content: flex-end;
    padding: 0.2em 0.3em;
    border-block-end: 1px solid var(--_dp-border);
    background-color: var(--_dp-surface);
    border-start-start-radius: var(--_dp-radius);
    border-start-end-radius: var(--_dp-radius);
  }
  data-panel .dp-editor-toggle {
    min-height: 2em;
    padding-inline: 0.6em;
    color: var(--_dp-fg);
  }
  data-panel .dp-editor > .dp-editor-input {
    display: block;
    min-height: 8em;
    resize: vertical;
  }
  data-panel .dp-editor:not(.dp-editor-plain) > .dp-editor-input {
    border: 0;
    border-start-start-radius: 0;
    border-start-end-radius: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.92em;
  }
  /* The attribute decides: the rule above gives the text box a display of its own. */
  data-panel .dp-editor > [hidden] {
    display: none;
  }
  data-panel .dp-editor-preview {
    /* The view is as high as the text box that it takes the place of. */
    box-sizing: border-box;
    min-height: 8em;
    padding: 0.55em 0.7em;
  }
  data-panel .dp-invalid .dp-editor:not(.dp-editor-mounted, .dp-editor-plain),
  data-panel .dp-invalid .dp-editor-host {
    outline: 1px solid var(--_dp-danger);
  }
  /* Editors of other projects that come with no frame of their own: CodeMirror, and the box
     that Lexical writes in. */
  data-panel .dp-editor-host > .cm-editor {
    background-color: var(--_dp-bg);
    border: 1px solid var(--_dp-control-border);
    border-radius: var(--_dp-radius);
  }
  data-panel .dp-editor-host > .cm-editor .cm-scroller {
    min-height: 8em;
    max-height: 32em;
  }
  data-panel .dp-editor-host > [contenteditable].dp-control {
    min-height: 8em;
  }
  /* Safari on a phone zooms the page in when an input has text smaller than 16 pixels. */
  @media (pointer: coarse) {
    data-panel .dp-editor:not(.dp-editor-plain) > .dp-editor-input,
    data-panel .dp-editor-host > [contenteditable].dp-control {
      font-size: max(1em, 16px);
    }
  }
  /* The input of one field, with its message above it. */
  data-panel .dp-inline-modal {
    display: grid;
    /* The column is as wide as the dialog, not as wide as a long line of a preview. */
    grid-template-columns: minmax(0, 1fr);
    gap: 0.7em;
  }
  data-panel .dp-inline-modal > .dp-field {
    min-width: 0;
    margin: 0;
  }
  data-panel .dp-inline-modal > .dp-alert {
    margin: 0;
  }
  data-panel .dp-inline-message {
    margin: 0;
    overflow-wrap: anywhere;
  }
  data-panel .dp-confirm p {
    margin: 0 0 0.4em;
    overflow-wrap: anywhere;
  }
  data-panel .dp-confirm-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5em;
  }
  data-panel .dp-confirm-actions .dp-button {
    margin-inline: 0;
  }
  data-panel .dp-status-text[data-state="down"] {
    color: var(--_dp-danger);
  }
  /* The status button: its icon and its color tell the state of the server. */
  data-panel .dp-btn.dp-status-up {
    color: var(--_dp-status-up);
  }
  data-panel .dp-btn.dp-status-lost {
    color: var(--_dp-status-lost);
  }
  data-panel .dp-btn.dp-status-down {
    color: var(--_dp-danger);
  }
  data-panel .dp-btn.dp-status-paused {
    color: var(--_dp-muted);
  }
  /* The other controls that need the server stop with it. */
  data-panel .dp-sort:disabled,
  data-panel .dp-scope:disabled,
  data-panel .dp-link:disabled {
    cursor: default;
    opacity: 0.5;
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
    color: var(--_dp-accent);
    font-size: 2.5em;
    text-align: center;
  }

  /* Compact: icons in place of words. The table stays a table, and scrolls sideways. */
  /* The rules stop at a nested panel, which has a width (and a layout) of its own. */
  @scope (data-panel.dp-compact) to (:scope data-panel) {
    /* Large enough for a finger. */
    :scope .dp-btn.dp-iconic {
      justify-content: center;
      min-width: max(2.5em, 44px);
      min-height: max(2.5em, 44px);
      padding: 0.4em;
    }
    :scope .dp-btn.dp-iconic .dp-icon {
      display: inline-block;
      width: 1.35em;
      height: 1.35em;
    }
    :scope .dp-btn.dp-iconic .dp-icon.dp-chevron {
      display: none;
    }
    :scope .dp-scope,
    :scope .dp-menu-item {
      min-height: 44px;
    }
    :scope .dp-scope-bar,
    :scope .dp-scope:focus-visible {
      border-radius: 22px;
    }
    :scope .dp-btn.dp-iconic .dp-label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    /* The search box has a row as wide as the panel, below the title. The buttons are below
       it, just above the records. With no search box, they stay beside the title when they
       have room there. */
    :scope .dp-toolbar {
      display: contents;
    }
    :scope .dp-buttons {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 0.1em;
      margin-inline-start: auto;
    }
    /* The heading, the search box and the buttons are in one list here. */
    :scope .dp-status-text {
      align-self: center;
      order: 0;
    }
    :scope .dp-search {
      flex: 1 1 100%;
      width: 100%;
      margin: 0;
    }
    /* The table scrolls sideways: each column keeps the width of its values, up to a limit.
       An open input has no limit: it would cut the list of a search, or the buttons. */
    :scope td[data-label]:not(.dp-editing) {
      max-width: 16em;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    /* The two buttons are as large as a finger here, so the input needs more room beside them. */
    :scope td.dp-editing {
      min-width: 18em;
    }
    /* The last column stays in sight. It is two buttons wide: Columns and the state of the
       server in its heading, and Show and the menu of the other actions in a row. A line shows
       where the other columns go under it. */
    :scope td.dp-row-actions,
    :scope th.dp-actions-head {
      padding-inline: 0.15em;
      box-shadow: inset 1px 0 var(--_dp-border);
    }
    :scope:dir(rtl) td.dp-row-actions,
    :scope:dir(rtl) th.dp-actions-head {
      box-shadow: inset -1px 0 var(--_dp-border);
    }
    :scope .dp-footer {
      justify-content: center;
    }
  }

  /* A browser with no popovers would show every menu in the page. */
  @supports not selector(:popover-open) {
    data-panel [popover] {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    data-panel .dp-spinner,
    data-panel .dp-spinner circle {
      animation: none;
    }
    data-panel .dp-spinner circle {
      stroke-dasharray: 90, 200;
    }
  }

  /* With forced colors there are no background colors, so an edge shows each state. */
  @media (forced-colors: active) {
    data-panel .dp-btn[aria-pressed="true"],
    data-panel .dp-pages [aria-current="page"] {
      outline: 1px solid;
    }
    data-panel .dp-menu,
    data-panel .dp-tip,
    data-panel .dp-dialog,
    data-panel .dp-tag {
      border: 1px solid;
    }
    data-panel .dp-scope[aria-pressed="true"] {
      background-color: Highlight;
      color: HighlightText;
      forced-color-adjust: none;
    }
    /* The arrows of the sort are drawn with a background color. */
    data-panel .dp-sort-arrows::before,
    data-panel .dp-sort-arrows::after {
      background-color: ButtonText;
      forced-color-adjust: none;
    }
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

/** @type {CSSStyleSheet|null} */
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

  const styles = sheet
  if (!root.adoptedStyleSheets.includes(styles)) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, styles]
  }
}

// The icons of the panel. Each one is a path on a 24 by 24 grid, drawn as a line. They are part
// of the library, so that a panel needs no icon font or image from elsewhere.

import { html } from "../lit.js"

const PATHS = {
  plus: "M12 5v14M5 12h14",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  pencil: "M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  refresh:
    "M20 4v6h-6M4 20v-6h6M5.5 9a7.5 7.5 0 0 1 13-2.5L20 10M18.5 15a7.5 7.5 0 0 1-13 2.5L4 14",
  pause: "M9 5v14M15 5v14",
  play: "M7 5l12 7-12 7z",
  help: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8M12 17h.01",
  filter: "M4 5h16l-6 8v6l-4-2v-4z",
  download: "M12 4v11M7 11l5 5 5-5M5 20h14",
  search: "M5 11a6 6 0 1 0 12 0a6 6 0 1 0-12 0M20 20l-4.7-4.7",
  more: "M4 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M18 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0",
  down: "M6 9l6 6 6-6",
  up: "M6 15l6-6 6 6",
  columns: "M4 5h16v14H4zM9.5 5v14M14.5 5v14",
  grip: "M5 7h14M5 12h14M5 17h14",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  close: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  bolt: "M13 3L5 14h6l-1 7 8-11h-6z",
  bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z",
  italic: "M10 5h8M6 19h8M14 5l-4 14",
  heading: "M6 5v14M18 5v14M6 12h12",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  bullets: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  numbers: "M10 6h10M10 12h10M10 18h10M4 5.5L5.5 4.5v4M4 15.5a1.4 1.4 0 1 1 2.4 1L4 19.5h3",
  quote: "M5 5v14M10 8h9M10 12h9M10 16h6",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14",
}

/** The names of the bundled icons. An action can use one: `{ name: "ban", icon: "bolt" }`. */
export const ICONS = Object.keys(PATHS)

/**
 * @param {string} name  One of `ICONS`. An unknown name gives the icon of a generic action.
 * @param {string} [className]  More classes for the `svg` element.
 */
export function icon(name, className = "") {
  return html`<svg class="dp-icon ${className}" viewBox="0 0 24 24" aria-hidden="true">
    <path d=${PATHS[name] || PATHS.bolt} />
  </svg>`
}

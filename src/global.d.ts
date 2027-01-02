// What a page in TypeScript knows of the element: its tag and its events. This file is written
// by hand, because a JavaScript file cannot add to the types of the browser.

import type { PageInfo } from "./core/list.js"
import type { DataPanel } from "./elements/data-panel.js"

type DataRecord = Record<string, any>

declare global {
  interface HTMLElementTagNameMap {
    "data-panel": DataPanel
  }

  // The events of a panel bubble, so a listener on the page hears them too.
  interface GlobalEventHandlersEventMap {
    /** After each good load, also of one record. */
    "dp-load": CustomEvent<{ records: DataRecord[]; page: PageInfo | null }>
    /** After a write. An action of yours gives `records` too, and no `record` with several. */
    "dp-change": CustomEvent<{
      action: string
      record: DataRecord | null
      records?: DataRecord[]
    }>
    /** After a failed load. */
    "dp-error": CustomEvent<{ error: string }>
    /** After the panel gave the list as a CSV file. */
    "dp-export": CustomEvent<{ records: DataRecord[] }>
    /** With `mode: "create"`: the user pressed Cancel. */
    "dp-cancel": CustomEvent<{}>
    /** With `live`: the connection is open, or lost. */
    "dp-live": CustomEvent<{ state: "open" | "lost" }>
    /** With automatic updates: the server gives no answer, or it answers again. */
    "dp-connection": CustomEvent<{ up: boolean }>
  }
}

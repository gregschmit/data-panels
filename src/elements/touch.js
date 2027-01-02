// On a touch screen a button can show only an icon. A long press shows what the button does, and
// does not do it.

export const HOLD_MS = 500
const LINGER_MS = 1500
// A finger that moves this far scrolls the page: it does not press.
const MOVE_PX = 10
// How long after a long press the click that ends it can come.
const CLICK_MS = 400

/**
 * @param {HTMLElement} tip
 * @param {HTMLElement} button
 */
function place(tip, button) {
  const rect = button.getBoundingClientRect()
  const left = rect.left + rect.width / 2 - tip.offsetWidth / 2
  const top = rect.top - tip.offsetHeight - 6

  // Not the width of the window: a scroll bar has a part of that.
  const width = document.documentElement.clientWidth
  tip.style.left = `${Math.max(4, Math.min(left, width - tip.offsetWidth - 4))}px`
  // Under the button when there is no room above it.
  tip.style.top = `${top < 4 ? rect.bottom + 6 : top}px`
}

// The tooltip that shows in each panel, with the timer that closes it. One tooltip serves the
// long presses and the flashes of a panel, so they share this.
/** @type {WeakMap<HTMLElement, {tip: HTMLElement, timer?: ReturnType<typeof setTimeout>}>} */
const open = new WeakMap()

/** @param {HTMLElement} host */
function hideTip(host) {
  const shown = open.get(host)
  if (!shown) {
    return
  }

  clearTimeout(shown.timer)
  open.delete(host)
  try {
    shown.tip.hidePopover?.()
  } catch {
    // The tooltip left the page, so it is closed.
  }
}

/**
 * Close the tooltip that shows after a time. A newer tooltip has its own time.
 *
 * @param {HTMLElement} host
 * @param {number} ms
 */
function hideTipAfter(host, ms) {
  const shown = open.get(host)
  if (shown) {
    clearTimeout(shown.timer)
    shown.timer = setTimeout(() => hideTip(host), ms)
  }
}

/**
 * @param {HTMLElement} host  The panel. It holds an element with the class `dp-tip`.
 * @param {HTMLElement} button
 * @param {string} text
 * @param {number} [ms]  Close after this time. With none, the tooltip stays.
 * @returns {boolean}  The tooltip shows.
 */
function showTip(host, button, text, ms) {
  hideTip(host)
  /** @type {HTMLElement|null} */
  const tip = host.querySelector(":scope > .dp-tip")
  if (!tip?.showPopover) {
    return false
  }

  tip.textContent = text
  tip.showPopover()
  place(tip, button)
  open.set(host, { tip })
  if (ms) {
    hideTipAfter(host, ms)
  }
  return true
}

/**
 * Watch a panel for long presses on its buttons that have a `data-tip` attribute. The panel must
 * hold an element with the class `dp-tip`, as its own child.
 *
 * @param {HTMLElement} host
 * @returns {() => void}  Call this to stop.
 */
export function watchLongPress(host) {
  const controller = new AbortController()
  const options = { signal: controller.signal }

  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let timer
  let shown = false
  let swallow = false
  /** @type {{x: number, y: number}|null} */
  let start = null

  // Also a flash: its button moves away too, and a new press starts with no tooltip.
  const hide = () => {
    clearTimeout(timer)
    timer = undefined
    shown = false
    hideTip(host)
  }

  host.addEventListener(
    "pointerdown",
    (event) => {
      swallow = false
      hide()
      if (event.pointerType === "mouse") {
        return
      }

      /** @type {HTMLElement|null|undefined} */
      const button = /** @type {Element} */ (event.target).closest?.("[data-tip]")
      // A nested panel watches its own buttons.
      if (!button || button.closest("data-panel") !== host) {
        return
      }

      start = { x: event.clientX, y: event.clientY }
      timer = setTimeout(() => {
        timer = undefined
        if (showTip(host, button, button.dataset.tip ?? "")) {
          swallow = true
          shown = true
        }
      }, HOLD_MS)
    },
    options,
  )

  const release = () => {
    clearTimeout(timer)
    timer = undefined
    if (shown) {
      hideTipAfter(host, LINGER_MS)
    }
    // When no click comes (the finger left the button), the next click is a new one.
    if (swallow) {
      setTimeout(() => (swallow = false), CLICK_MS)
    }
  }
  host.addEventListener("pointerup", release, options)
  host.addEventListener("pointercancel", release, options)

  host.addEventListener(
    "pointermove",
    (event) => {
      if (timer === undefined || shown || !start) {
        return
      }
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_PX) {
        clearTimeout(timer)
        timer = undefined
      }
    },
    options,
  )
  // The button moves away from the finger, and from its tooltip.
  window.addEventListener("scroll", hide, { ...options, capture: true })

  // The click that ends a long press must not do the action.
  host.addEventListener(
    "click",
    (event) => {
      if (swallow) {
        swallow = false
        event.preventDefault()
        event.stopPropagation()
      }
    },
    { ...options, capture: true },
  )

  // A long press also asks the browser for its context menu.
  host.addEventListener(
    "contextmenu",
    (event) => {
      if (timer !== undefined || shown) {
        event.preventDefault()
      }
    },
    options,
  )

  return () => {
    controller.abort()
    hide()
  }
}

/**
 * Show a text at a button for a moment, in the tooltip of the panel.
 *
 * @param {HTMLElement} host  The panel. It holds an element with the class `dp-tip`.
 * @param {HTMLElement} button
 * @param {string} text
 * @param {number} ms  How long the text shows.
 */
export function flashTip(host, button, text, ms) {
  showTip(host, button, text, ms)
}

/**
 * Put an open menu below its button, or above it when there is no room below.
 *
 * @param {HTMLElement} menu  A popover.
 * @param {HTMLElement} button
 */
export function placeMenu(menu, button) {
  const rect = button.getBoundingClientRect()
  const width = menu.offsetWidth
  const height = menu.offsetHeight
  // The menu starts where the button starts: at its right side in a right-to-left page.
  const start = getComputedStyle(button).direction === "rtl" ? rect.right - width : rect.left
  const left = Math.min(start, document.documentElement.clientWidth - width - 4)
  const below = rect.bottom + 2

  menu.style.left = `${Math.max(4, left)}px`
  menu.style.top = `${
    below + height > window.innerHeight - 4 ? Math.max(4, rect.top - height - 2) : below
  }px`
}

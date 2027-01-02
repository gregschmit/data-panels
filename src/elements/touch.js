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

  tip.style.left = `${Math.max(4, Math.min(left, window.innerWidth - tip.offsetWidth - 4))}px`
  // Under the button when there is no room above it.
  tip.style.top = `${top < 4 ? rect.bottom + 6 : top}px`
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
  /** @returns {HTMLElement|null} */
  const tip = () => host.querySelector(":scope > .dp-tip")

  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let timer
  let shown = false
  let swallow = false
  /** @type {{x: number, y: number}|null} */
  let start = null

  const hide = () => {
    clearTimeout(timer)
    timer = undefined
    if (shown) {
      shown = false
      tip()?.hidePopover?.()
    }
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
        const element = tip()
        if (!element?.showPopover) {
          return
        }

        swallow = true
        shown = true
        element.textContent = button.dataset.tip ?? ""
        element.showPopover()
        place(element, button)
      }, HOLD_MS)
    },
    options,
  )

  const release = () => {
    clearTimeout(timer)
    timer = undefined
    if (shown) {
      timer = setTimeout(hide, LINGER_MS)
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

/** @type {WeakMap<HTMLElement, ReturnType<typeof setTimeout>>} */
const flashes = new WeakMap()

/**
 * Show a text at a button for a moment, in the tooltip of the panel.
 *
 * @param {HTMLElement} host  The panel. It holds an element with the class `dp-tip`.
 * @param {HTMLElement} button
 * @param {string} text
 * @param {number} ms  How long the text shows.
 */
export function flashTip(host, button, text, ms) {
  /** @type {HTMLElement|null} */
  const tip = host.querySelector(":scope > .dp-tip")
  if (!tip?.showPopover) {
    return
  }

  tip.textContent = text
  // The tooltip can be open for a press, or for the click before this one. Some browsers
  // refuse to close what is not open.
  try {
    tip.hidePopover()
  } catch {
    // It was not open.
  }
  tip.showPopover()
  place(tip, button)
  clearTimeout(flashes.get(tip))
  flashes.set(
    tip,
    setTimeout(() => tip.hidePopover(), ms),
  )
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
  const left = Math.min(start, window.innerWidth - width - 4)
  const below = rect.bottom + 2

  menu.style.left = `${Math.max(4, left)}px`
  menu.style.top = `${
    below + height > window.innerHeight - 4 ? Math.max(4, rect.top - height - 2) : below
  }px`
}

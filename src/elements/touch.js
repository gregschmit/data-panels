// On a touch screen a button can show only an icon. A long press shows what the button does, and
// does not do it.

const HOLD_MS = 500
const LINGER_MS = 1500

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
  const tip = () => host.querySelector(":scope > .dp-tip")

  let timer = null
  let shown = false
  let swallow = false

  const hide = () => {
    clearTimeout(timer)
    timer = null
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

      const button = event.target.closest?.("[data-tip]")
      // A nested panel watches its own buttons.
      if (!button || button.closest("data-panel") !== host) {
        return
      }

      timer = setTimeout(() => {
        timer = null
        const element = tip()
        if (!element?.showPopover) {
          return
        }

        swallow = true
        shown = true
        element.textContent = button.dataset.tip
        element.showPopover()
        place(element, button)
      }, HOLD_MS)
    },
    options,
  )

  const release = () => {
    clearTimeout(timer)
    timer = null
    if (shown) {
      timer = setTimeout(hide, LINGER_MS)
    }
  }
  host.addEventListener("pointerup", release, options)
  host.addEventListener("pointercancel", release, options)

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
      if (timer !== null || shown) {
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
 * Put an open menu below its button, or above it when there is no room below.
 *
 * @param {HTMLElement} menu  A popover.
 * @param {HTMLElement} button
 */
export function placeMenu(menu, button) {
  const rect = button.getBoundingClientRect()
  const width = menu.offsetWidth
  const height = menu.offsetHeight
  const left = Math.min(rect.left, window.innerWidth - width - 4)
  const below = rect.bottom + 2

  menu.style.left = `${Math.max(4, left)}px`
  menu.style.top = `${
    below + height > window.innerHeight - 4 ? Math.max(4, rect.top - height - 2) : below
  }px`
}

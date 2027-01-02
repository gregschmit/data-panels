// Runs before the bundle of Lit (see `lit.js`). Lit reads this flag of the page when it loads,
// and does not warn that it is a bundle.

const FLAG = "litDisableBundleWarning"
// TypeScript does not know the flag as a part of the page.
const page = /** @type {Record<string, *>} */ (globalThis)
const had = Object.hasOwn(page, FLAG)
const before = page[FLAG]
page[FLAG] = true

/** Leave the flag as the page had it: a page can load a Lit of its own. */
export function restore() {
  if (had) {
    page[FLAG] = before
  } else {
    delete page[FLAG]
  }
}

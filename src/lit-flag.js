// Runs before the bundle of Lit (see `lit.js`). Lit reads this flag of the page when it loads,
// and does not warn that it is a bundle.

const FLAG = "litDisableBundleWarning"
const had = Object.hasOwn(globalThis, FLAG)
const before = globalThis[FLAG]
globalThis[FLAG] = true

/** Leave the flag as the page had it: a page can load a Lit of its own. */
export function restore() {
  if (had) {
    globalThis[FLAG] = before
  } else {
    delete globalThis[FLAG]
  }
}

// Lit, for the modules of the package. The bundle of Lit warns in the console that it is a
// bundle. The package has the bundle on purpose, so that it needs no build step, and the
// warning would be in the console of each page. Modules run in the order of their imports: the
// flag is there when Lit loads, and only then.

import { restore } from "./lit-flag.js"

export * from "./vendor/lit-all.min.js"

restore()

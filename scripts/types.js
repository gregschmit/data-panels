// Write the declaration files of the package to `types/`, for a page in TypeScript. They come
// from the JSDoc types of the source.

import { execSync } from "node:child_process"
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs"

rmSync("types", { recursive: true, force: true })
execSync("tsc -p tsconfig.types.json", { stdio: "inherit" })

// TypeScript does not copy the declarations that were written by hand.
for (const file of ["global.d.ts", "vendor/lit-all.min.d.ts"]) {
  cpSync(`src/${file}`, `types/${file}`)
}

// The members of the element with `_` at the start of their name are its own, and so are the
// properties that it declares to Lit. A page does not use them, so its editor does not offer
// them. A member starts at a line with four spaces, and the comment above a member goes with it.
const element = "types/elements/data-panel.d.ts"
const [before, rest] = readFileSync(element, "utf8").split(/^(?=export declare class DataPanel )/m)
const end = rest.indexOf("\n}\n")
const [head, ...members] = rest.slice(0, end).split(/\n(?=    [\w/])/)
const own = /^    (?:static properties\b|(?:static |readonly |get |set )*_)/
const kept = members.filter((member, i) => {
  const comment = member.startsWith("    /**")
  return !own.test(comment ? (members[i + 1] ?? "") : member)
})
if (kept.length === members.length || !kept.some((member) => member.startsWith("    refresh("))) {
  throw new Error(`The form of ${element} changed: look at scripts/types.js.`)
}
writeFileSync(element, [before + head, ...kept].join("\n") + rest.slice(end))

// The module that defines the element also tells of its tag and of its events.
const index = "types/index.d.ts"
writeFileSync(index, `/// <reference path="./global.d.ts" />\n${readFileSync(index, "utf8")}`)

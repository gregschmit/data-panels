// Download the prebuilt Lit bundle into `src/vendor`, so that the source runs with no build step.
//
// Usage: node scripts/vendor-lit.js [version]

import { createHash } from "node:crypto"
import { writeFile } from "node:fs/promises"

const version = process.argv[2] || "3.3.3"
const url = `https://cdn.jsdelivr.net/gh/lit/dist@${version}/all/lit-all.min.js`
const target = new URL("../src/vendor/lit-all.min.js", import.meta.url)

const response = await fetch(url)
if (!response.ok) {
  throw new Error(`Cannot download ${url}: ${response.status}`)
}

// The bundle ends with a source map comment that points to a file we do not ship.
const source = (await response.text()).replace(/\n\/\/# sourceMappingURL=.*\s*$/, "\n")
const banner = `// Lit ${version} (BSD-3-Clause, https://lit.dev). Vendored from ${url}\n`

await writeFile(target, banner + source)

const sha256 = createHash("sha256").update(source).digest("hex")
console.log(`Wrote src/vendor/lit-all.min.js (Lit ${version}, ${source.length} bytes, ${sha256})`)

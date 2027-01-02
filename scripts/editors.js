// Collect the editors of other projects for the page of the demo that shows them
// (`dev/examples/editors.html`), in `dev/vendor/editors`, and the parser of Markdown for the
// page of rich text. The package does not have them: the page of an application loads what
// it wants, in the way of that project.
//
// An editor with a script for a page is copied as it is. An editor that comes only as modules
// for a bundler is made into one file. Each folder gets a LICENSES.txt with the licenses of
// the packages that its files come from.
//
// Usage: node scripts/editors.js [directory]

import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = fileURLToPath(new URL("..", import.meta.url))
const MODULES = join(ROOT, "node_modules")
// The directory of the demo. It is not in git, and only this script writes it.
const OWN = join(ROOT, "dev", "vendor", "editors")

// Files and folders to copy, from `node_modules` to the directory of the editors.
export const COPIES = [
  ["trix/dist/trix.umd.min.js", "trix/trix.js"],
  ["trix/dist/trix.css", "trix/trix.css"],
  ["quill/dist/quill.js", "quill/quill.js"],
  // The script names this file for its licenses.
  ["quill/dist/quill.js.LICENSE.txt", "quill/quill.js.LICENSE.txt"],
  ["quill/dist/quill.snow.css", "quill/quill.snow.css"],
  ["tinymce/tinymce.min.js", "tinymce/tinymce.min.js"],
  ["tinymce/license.md", "tinymce/license.md"],
  ["tinymce/notices.txt", "tinymce/notices.txt"],
  ["tinymce/themes", "tinymce/themes"],
  ["tinymce/models", "tinymce/models"],
  ["tinymce/icons", "tinymce/icons"],
  ["tinymce/skins/ui/oxide", "tinymce/skins/ui/oxide"],
  ["tinymce/skins/ui/oxide-dark", "tinymce/skins/ui/oxide-dark"],
  ["tinymce/skins/content/default", "tinymce/skins/content/default"],
  ["tinymce/skins/content/dark", "tinymce/skins/content/dark"],
  ["tinymce/plugins/link", "tinymce/plugins/link"],
  ["tinymce/plugins/lists", "tinymce/plugins/lists"],
  ["@37signals/lexxy/dist/stylesheets", "lexxy"],
  ["markdown-it/dist/browser/markdown-it.umd.min.js", "markdown-it/markdown-it.js"],
]

// Modules to make into one file each: the name of the file, and what it exports.
export const BUNDLES = {
  "lexxy/lexxy.js": 'import "@37signals/lexxy"',
  "codemirror/codemirror.js": [
    'export { EditorView, basicSetup } from "codemirror"',
    'export { markdown } from "@codemirror/lang-markdown"',
  ].join("\n"),
  "lexical/lexical.js": [
    'export * as core from "lexical"',
    'export * as richText from "@lexical/rich-text"',
    'export * as html from "@lexical/html"',
    'export * as history from "@lexical/history"',
  ].join("\n"),
}

// The packages of the files that are copied, by the folder of the editor. The file of
// markdown-it has the packages that it needs.
const COPIED = {
  trix: ["trix"],
  quill: ["quill"],
  tinymce: ["tinymce"],
  "markdown-it": ["markdown-it", "entities", "linkify-it", "mdurl", "punycode.js", "uc.micro"],
}

// The license of a package: what its package.json says, and the text of its license files.
function licenseOf(directory) {
  const { name, version, license } = JSON.parse(
    readFileSync(join(directory, "package.json"), "utf8"),
  )
  const texts = readdirSync(directory)
    .filter((file) => /^(?:licen[cs]e|copying|notice)/i.test(file))
    .map((file) => readFileSync(join(directory, file), "utf8").trim())

  return [`${name} ${version}: ${license || "no license in its package.json"}`, ...texts].join(
    "\n\n",
  )
}

// The directories of the packages that a bundle has files of.
function packagesOf(metafile) {
  const found = new Set()
  for (const path of Object.keys(metafile.inputs)) {
    const at = path.lastIndexOf("node_modules/")
    if (at < 0) {
      continue
    }
    const start = at + "node_modules/".length
    const parts = path.slice(start).split("/")
    const name = parts[0].startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]
    found.add(path.slice(0, start) + name)
  }

  return [...found].sort()
}

function writeLicenses(folder, directories) {
  const rule = `\n\n${"-".repeat(72)}\n\n`
  writeFileSync(join(folder, "LICENSES.txt"), directories.map(licenseOf).join(rule) + "\n")
}

// What `ready.json` says of a directory that this script wrote.
const MARK = "data-panels/scripts/editors.js"
// The number of what this script collects. A new number makes the development server collect
// again.
const VERSION = 2

// True when the directory has the mark of this script. A file with that name can be of
// another tool.
function isOwn(directory) {
  try {
    return JSON.parse(readFileSync(join(directory, "ready.json"), "utf8")).by === MARK
  } catch {
    return false
  }
}

/** True when the directory has all that this script collects now. */
export function isReady(directory = OWN) {
  try {
    const mark = JSON.parse(readFileSync(join(directory, "ready.json"), "utf8"))

    return mark.by === MARK && mark.version === VERSION
  } catch {
    return false
  }
}

/**
 * @param {string} [to]  The directory to write. It is made empty first.
 */
export async function collectEditors(to = OWN) {
  // Only the collection needs the bundler: a page can ask if the directory is ready with no
  // development dependency.
  const { build } = await import("esbuild")

  // Only a directory that this script wrote is made empty.
  const written = to === OWN || isOwn(to)
  if (!written && existsSync(to) && readdirSync(to).length) {
    throw new Error(`${to} has files that this script did not write. Give an empty directory.`)
  }
  rmSync(to, { recursive: true, force: true })
  mkdirSync(to, { recursive: true })

  // Not the source maps, not the TypeScript, and not the long form of a file of TinyMCE that
  // also has a short form: they are large, and the demo does not use them.
  const long = /[\\/]tinymce[\\/].*(?<!\.min)\.(?:js|css)$/
  for (const [from, place] of COPIES) {
    cpSync(join(MODULES, from), join(to, place), {
      recursive: true,
      filter: (source) => !/\.(?:map|ts)$/.test(source) && !long.test(source),
    })
  }

  for (const [folder, names] of Object.entries(COPIED)) {
    writeLicenses(
      join(to, folder),
      names.map((name) => join(MODULES, name)),
    )
  }

  for (const [place, contents] of Object.entries(BUNDLES)) {
    const result = await build({
      absWorkingDir: ROOT,
      stdin: { contents, resolveDir: ROOT, loader: "js" },
      outfile: join(to, place),
      bundle: true,
      format: "esm",
      minify: true,
      // The notices of the authors stay, at the end of the file.
      legalComments: "eof",
      metafile: true,
      logLevel: "warning",
      // Lexxy loads this only to send a file to Active Storage, which the demo does not have.
      external: ["@rails/activestorage"],
    })
    writeLicenses(
      dirname(join(to, place)),
      packagesOf(result.metafile).map((directory) => join(ROOT, directory)),
    )
  }

  // The mark of a complete directory: the development server looks for it.
  const mark = { by: MARK, version: VERSION, at: new Date().toISOString() }
  writeFileSync(join(to, "ready.json"), JSON.stringify(mark) + "\n")
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await collectEditors(process.argv[2])
}

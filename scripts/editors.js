// Collect the editors of other projects for the page of the demo that shows them
// (`dev/examples/editors.html`), in `dev/vendor/editors`. The package does not have them: the
// page of an application loads the editor that it wants, in the way of that editor.
//
// An editor with a script for a page is copied as it is. An editor that comes only as modules
// for a bundler is made into one file.
//
// Usage: node scripts/editors.js [directory]

import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { build } from "esbuild"

const ROOT = fileURLToPath(new URL("..", import.meta.url))
const MODULES = join(ROOT, "node_modules")

// Files and folders to copy, from `node_modules` to the directory of the editors.
export const COPIES = [
  ["trix/dist/trix.umd.min.js", "trix/trix.js"],
  ["trix/dist/trix.css", "trix/trix.css"],
  ["quill/dist/quill.js", "quill/quill.js"],
  ["quill/dist/quill.snow.css", "quill/quill.snow.css"],
  ["tinymce/tinymce.min.js", "tinymce/tinymce.min.js"],
  ["tinymce/license.md", "tinymce/license.md"],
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

/**
 * @param {string} [to]  The directory to write. It is made empty first.
 */
export async function collectEditors(to = join(ROOT, "dev", "vendor", "editors")) {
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

  for (const [place, contents] of Object.entries(BUNDLES)) {
    await build({
      stdin: { contents, resolveDir: ROOT, loader: "js" },
      outfile: join(to, place),
      bundle: true,
      format: "esm",
      minify: true,
      legalComments: "none",
      logLevel: "warning",
      // Lexxy loads this only to send a file to Active Storage, which the demo does not have.
      external: ["@rails/activestorage"],
    })
  }

  // The mark of a complete directory: the development server looks for it.
  writeFileSync(join(to, "ready.json"), JSON.stringify({ at: new Date().toISOString() }) + "\n")
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await collectEditors(process.argv[2])
}

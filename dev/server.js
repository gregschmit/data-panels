// The development server: the demo page, the source files, and a mock API. It has no build step
// and no dependencies, so a reload of the page shows the latest source.
//
// Usage: npm run dev   (PORT=8080 by default)

import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { createServer } from "node:http"
import { extname, join, normalize, sep } from "node:path"
import { fileURLToPath } from "node:url"

import { createMockApi } from "./mock-api.js"

const ROOT = fileURLToPath(new URL("..", import.meta.url))
const PORT = Number(process.env.PORT) || 8080
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".md": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
}

const api = createMockApi({ bulk: true, images: true })

// One page of the demo shows editors of other projects. They are development dependencies, and
// the first start of the server collects their files.
if (!existsSync(join(ROOT, "dev", "vendor", "editors", "ready.json"))) {
  try {
    const { collectEditors } = await import("../scripts/editors.js")
    await collectEditors()
  } catch (error) {
    console.warn(`The page of the editors has no editors: ${error.message}`)
  }
}

// The open streams of `/api/events`. Each write to the mock API sends them a message, for the
// `live` option.
const streams = new Set()

function serveEvents(req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
  })
  res.write(": connected\n\n")
  streams.add(res)
  req.on("close", () => streams.delete(res))
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) {
    chunks.push(chunk)
  }

  return Buffer.concat(chunks)
}

// The file of a path of the site. The first page of the demo and its pages of examples are in
// `dev`, and the site has them at its root, as GitHub Pages does.
function fileOf(pathname) {
  if (pathname === "/") {
    return join("dev", "index.html")
  }

  const relative = normalize(pathname).replace(/^[/\\]+/, "")

  return relative.split(sep)[0] === "examples" ? join("dev", relative) : relative
}

async function serveFile(pathname, res) {
  const relative = fileOf(pathname)
  // Only the demo and the source are public.
  if (!["dev", "src"].includes(relative.split(sep)[0])) {
    res.writeHead(404).end("Not found")
    return
  }

  try {
    let content = await readFile(join(ROOT, relative))
    // A page of the demo uses the API of this server. With no such mark, it runs the API
    // itself.
    if (extname(relative) === ".html") {
      content = content.toString().replace("<html ", '<html data-api="server" ')
    }
    res.writeHead(200, {
      "Content-Type": TYPES[extname(relative)] || "application/octet-stream",
      "Cache-Control": "no-store",
    })
    res.end(content)
  } catch {
    res.writeHead(404).end("Not found")
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  const hasBody = !["GET", "HEAD"].includes(req.method)
  if (url.pathname === "/api/events") {
    serveEvents(req, res)
    return
  }

  let response
  try {
    response = await api.handle(
      new Request(url, {
        method: req.method,
        headers: req.headers,
        body: hasBody ? await readBody(req) : undefined,
      }),
    )
  } catch (error) {
    // A request that the demo API cannot read must not stop the server.
    console.error(error)
    res.writeHead(500, { "Content-Type": "application/json" })
    res.end(JSON.stringify({ message: "The demo API failed." }))
    return
  }

  if (!response) {
    await serveFile(url.pathname, res)
    return
  }

  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && response.status < 400) {
    const message = JSON.stringify({ type: "changed", method: req.method, path: url.pathname })
    streams.forEach((stream) => stream.write(`data: ${message}\n\n`))
  }
  console.log(`${req.method} ${url.pathname}${url.search} -> ${response.status}`)
})

server.listen(PORT, "127.0.0.1", () => {
  console.log(`data-panels demo: http://localhost:${PORT}`)
})

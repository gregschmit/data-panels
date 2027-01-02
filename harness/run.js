// Start one of the harness applications, run the live tests against it, and stop it.
//
//   node harness/run.js rrf          Rails REST Framework
//   node harness/run.js drf          Django REST Framework
//   node harness/run.js rrf --serve  Start the application only, and leave it running.
//
// The applications start from the same records each time. See `harness/README.md`.

import { spawn, spawnSync } from "node:child_process"
import { createServer } from "node:net"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const HERE = dirname(fileURLToPath(import.meta.url))

// Ruby comes from mise when the machine has it, so that `.ruby-version` applies.
const hasMise = spawnSync("mise", ["--version"]).status === 0
const ruby = (...command) => (hasMise ? ["mise", "exec", "--", ...command] : command)

const APPS = {
  rrf: {
    name: "Rails REST Framework",
    cwd: join(HERE, "rrf"),
    port: 8101,
    env: { BUNDLE_PATH: "vendor/bundle" },
    // Install the gems on the first run.
    setup: ["sh", "-c", [...ruby("bundle", "check"), "||", ...ruby("bundle", "install")].join(" ")],
    command: (port) =>
      ruby(
        "bundle",
        "exec",
        "puma",
        "-b",
        `tcp://127.0.0.1:${port}`,
        "-e",
        "production",
        "config.ru",
      ),
    ready: "/api/users",
  },
  drf: {
    name: "Django REST Framework",
    cwd: join(HERE, "drf"),
    port: 8102,
    env: {},
    setup: null,
    // `uv` makes the environment and installs the packages on the first run.
    command: (port) => ["uv", "run", "python", "serve.py", String(port)],
    ready: "/api/users/",
  },
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function untilReady(url, child) {
  for (let i = 0; i < 600; i++) {
    if (child.exitCode !== null) {
      throw new Error("The application stopped before it was ready.")
    }
    try {
      if ((await fetch(url)).ok) {
        return
      }
    } catch {
      // Not there yet.
    }
    await wait(200)
  }

  throw new Error(`No answer from ${url}.`)
}

const [name, ...flags] = process.argv.slice(2)
const app = APPS[name]
if (!app) {
  console.error("Usage: node harness/run.js rrf|drf [--serve]")
  process.exit(2)
}

const port = Number(process.env.PORT) || app.port
const origin = `http://127.0.0.1:${port}`
const env = { ...process.env, ...app.env }

// The tests change records, so they must not run against some other application that has the
// port already.
const free = await new Promise((resolve) => {
  const probe = createServer()
  probe.once("error", () => resolve(false))
  probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)))
})
if (!free) {
  console.error(`Port ${port} is in use. Stop what uses it, or set PORT.`)
  process.exit(1)
}

if (app.setup) {
  const [command, ...args] = app.setup
  const done = spawnSync(command, args, { cwd: app.cwd, env, stdio: "inherit" })
  if (done.status !== 0) {
    process.exit(done.status ?? 1)
  }
}

const [command, ...args] = app.command(port)
// In a group of its own, so that one signal stops the server and the tools that started it.
const server = spawn(command, args, { cwd: app.cwd, env, stdio: "inherit", detached: true })
const stop = () => {
  try {
    process.kill(-server.pid, "SIGTERM")
  } catch {
    // Gone already.
  }
}
process.on("SIGINT", () => {
  stop()
  process.exit(130)
})

let status = 1
try {
  await untilReady(origin + app.ready, server)

  if (flags.includes("--serve")) {
    console.log(`${app.name} at ${origin}. Press Ctrl-C to stop.`)
    await new Promise((resolve) => server.on("exit", resolve))
  } else {
    const tests = spawn(process.execPath, ["--test", join(HERE, "tests", `${name}.test.js`)], {
      // The tests expect the dates and numbers of this locale.
      env: { ...process.env, HARNESS_URL: origin, LC_ALL: "en_US.UTF-8" },
      stdio: "inherit",
    })
    status = await new Promise((resolve) => tests.on("exit", resolve))
  }
} catch (error) {
  console.error(error.message)
} finally {
  stop()
}

process.exit(status ?? 1)

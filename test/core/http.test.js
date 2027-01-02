import assert from "node:assert/strict"
import { test } from "node:test"

import { buildUrl, request } from "../../src/core/http.js"

const respond = (body, init) => async () => new Response(body, init)

test("builds a URL without the blank parameters", () => {
  assert.equal(
    buildUrl("/api/users", { page: 2, ordering: "", search: null, q: "a b" }),
    "/api/users?page=2&q=a+b",
  )
  assert.equal(buildUrl("/api/users?x=1", { page: 2 }), "/api/users?x=1&page=2")
  assert.equal(buildUrl("/api/users", {}), "/api/users")
})

test("sends JSON and reads JSON", async () => {
  let seen
  const fetch = async (url, init) => {
    seen = { url, init }
    return new Response('{"id": 1}', { status: 201 })
  }

  const result = await request("/api/users", {
    method: "POST",
    body: { login: "a" },
    headers: { "X-Token": "t" },
    fetch,
  })

  assert.deepEqual(result, { ok: true, status: 201, data: { id: 1 }, error: null })
  assert.equal(seen.init.body, '{"login":"a"}')
  assert.equal(seen.init.headers["Content-Type"], "application/json")
  assert.equal(seen.init.headers["X-Token"], "t")
})

test("accepts a blank success body", async () => {
  const result = await request("/api/users/1", {
    method: "DELETE",
    fetch: respond(null, { status: 204 }),
  })

  assert.deepEqual(result, { ok: true, status: 204, data: null, error: null })
})

test("reports the message of an error response", async () => {
  const rrf = await request("/x", {
    fetch: respond('{"message": "Login is taken", "errors": {"login": ["taken"]}}', {
      status: 400,
      statusText: "Bad Request",
    }),
  })
  assert.equal(rrf.ok, false)
  assert.equal(rrf.error, "[400 Bad Request] Login is taken")
  assert.deepEqual(rrf.data.errors, { login: ["taken"] })

  const drf = await request("/x", { fetch: respond('{"detail": "Not found."}', { status: 404 }) })
  assert.equal(drf.error, "[404] Not found.")

  // A short name of the error, with the reason beside it.
  const loco = '{"error": "Bad Request", "description": "the URL is not that of an issue"}'
  const named = await request("/x", { fetch: respond(loco, { status: 400 }) })
  assert.equal(named.error, "[400] the URL is not that of an issue")

  const page = await request("/x", { fetch: respond("<html>Server Error</html>", { status: 500 }) })
  assert.equal(page.error, "[500]")
})

test("reports a failed request and a bad body", async () => {
  const down = await request("/x", {
    fetch: async () => {
      throw new TypeError("fetch failed")
    },
  })
  assert.deepEqual(down, {
    ok: false,
    status: 0,
    data: null,
    error: "Request failed (fetch failed)",
    lost: true,
  })

  const html = await request("/x", { fetch: respond("<html>Hello</html>", { status: 200 }) })
  assert.equal(html.ok, false)
  assert.equal(html.error, "Bad response (invalid JSON)")
})

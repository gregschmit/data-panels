import { phrase } from "./words.js"

/**
 * The outcome of one HTTP request. A request never throws: look at `ok`.
 *
 * @typedef {object} Result
 * @property {boolean} ok
 * @property {number} status  HTTP status, or 0 when the request did not complete.
 * @property {*} data  The parsed JSON body, or null.
 * @property {string|null} error  A message fit to show to the user.
 * @property {boolean} [lost]  No answer came: the server, or the network, is not there.
 */

/**
 * @typedef {object} RequestOptions
 * @property {string} [method]
 * @property {Record<string, *>|Array<[string, *]>} [query]  Blank values are left out.
 * @property {*} [body]  Sent as JSON. A `FormData` goes as it is, for a write with a file.
 * @property {Record<string, string>} [headers]
 * @property {typeof fetch} [fetch]
 * @property {AbortSignal} [signal]
 * @property {import("./words.js").Words} [words]  The `words` of the panel, for the messages of
 *   this module.
 */

/**
 * Append query parameters to a URL. Null, undefined and empty-string values are left out. A list
 * of values repeats the parameter.
 *
 * @param {string} url
 * @param {Record<string, *>|Array<[string, *]>} [query]
 */
export function buildUrl(url, query = {}) {
  const params = new URLSearchParams()
  for (const [key, value] of Array.isArray(query) ? query : Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== null && item !== undefined && item !== "") {
        params.append(key, String(item))
      }
    }
  }

  const string = params.toString()
  if (!string) {
    return url
  }

  return url + (url.includes("?") ? "&" : "?") + string
}

/**
 * APIs disagree on where the message is: Rails REST Framework uses `message`, Django REST
 * Framework uses `detail`. Others give a short `error` or `title` and say more in `description`.
 *
 * @param {*} data  The body of the response.
 */
function messageFrom(data) {
  for (const key of ["message", "detail", "description", "error", "title"]) {
    if (data && typeof data[key] === "string" && data[key]) {
      return data[key]
    }
  }

  return null
}

/**
 * What went wrong, in words. A function can throw a value that is not an error.
 *
 * @param {unknown} error
 * @returns {string}
 */
export const reasonOf = (error) =>
  /** @type {{message?: string}|null|undefined} */ (error)?.message || String(error)

// What a proxy answers when the server behind it gives no answer.
const GATEWAY = [502, 503, 504]

/**
 * @param {Result} result
 * @returns {boolean}  True when the server gave no answer to the request.
 */
export const noAnswer = (result) => Boolean(result.lost) || GATEWAY.includes(result.status)

/**
 * Do an HTTP request with a JSON body and a JSON response.
 *
 * @param {string} url
 * @param {RequestOptions} [options]
 * @returns {Promise<Result>}
 */
export async function request(url, options = {}) {
  const { method = "GET", query, body, headers, signal } = options
  const doFetch = options.fetch || globalThis.fetch
  const hasBody = body !== undefined && body !== null
  // The browser writes the type of a form itself, with the mark between its parts.
  const form = typeof FormData !== "undefined" && body instanceof FormData

  let response
  let text
  try {
    response = await doFetch(buildUrl(url, query), {
      method,
      headers: {
        Accept: "application/json",
        ...(hasBody && !form ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: hasBody && !form ? JSON.stringify(body) : (body ?? undefined),
      signal,
    })
    text = await response.text()
  } catch (error) {
    const message = phrase(options.words, "Request failed ({error})", { error: reasonOf(error) })
    // A request that the page stopped tells nothing of the server.
    return { ok: false, status: 0, data: null, error: message, lost: !signal?.aborted }
  }

  let data = null
  let isJSON = false
  if (text.trim()) {
    try {
      data = JSON.parse(text)
      isJSON = true
    } catch {
      // Handled below.
    }
  }

  if (response.ok) {
    // A blank body is fine (e.g., `204 No Content`), but other text is not.
    if (!isJSON && text.trim()) {
      return {
        ok: false,
        status: response.status,
        data: null,
        error: phrase(options.words, "Bad response (invalid JSON)"),
      }
    }

    return { ok: true, status: response.status, data, error: null }
  }

  let error = `[${[response.status, response.statusText].filter(Boolean).join(" ")}]`
  const detail = isJSON ? messageFrom(data) : text.trim().slice(0, 256)
  // An HTML error page is noise to the user.
  if (detail && !detail.startsWith("<")) {
    error += ` ${detail}`
  }

  return { ok: false, status: response.status, data, error }
}

import assert from "node:assert/strict"
import { test } from "node:test"

// A zone behind UTC shows the bugs that a date with no time invites.
process.env.TZ = "America/Chicago"

const {
  formatDate,
  formatDateTime,
  formatNumber,
  formatTime,
  formatValue,
  humanize,
  optionIndex,
  summarize,
} = await import("../../src/core/format.js")

test("shows a date on its own day in every time zone", () => {
  assert.equal(
    formatDate("2026-08-12", { dateStyle: "long" }),
    new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeZone: "UTC" }).format(
      Date.UTC(2026, 7, 12),
    ),
  )
  assert.match(formatDate("2026-08-12"), /12/)
  assert.equal(formatDate(null), "")
  assert.equal(formatDate("not a date"), "not a date")
})

test("shows a time of day as the clock value", () => {
  assert.match(formatTime("2000-01-01T08:05:00.000Z"), /8:05/)
  assert.match(formatTime("08:05:00"), /8:05/)
  assert.equal(formatTime(""), "")
})

test("shows a timestamp in local time, or in UTC on request", () => {
  // Half past three in the afternoon, on a clock of 12 or of 24 hours.
  assert.match(formatDateTime("2026-11-12T21:30:20.716Z"), /\b(3|15)[:.]30/)
  assert.match(formatDateTime("2026-11-12T21:30:20.716Z", "utc"), /21:30:20 GMT/)
})

test("shows numbers, with a decimal given as a string", () => {
  assert.equal(
    formatNumber("1002.32", { style: "currency", currency: "USD" }),
    (1002.32).toLocaleString(undefined, { style: "currency", currency: "USD" }),
  )
  assert.equal(formatNumber(null), "")
  assert.equal(formatNumber("n/a"), "n/a")
})

test("finds an option by value, then by label", () => {
  const field = {
    options: [
      { value: 0, label: "default" },
      { value: 3, label: "archived" },
    ],
  }

  assert.equal(optionIndex(field, 3), 1)
  assert.equal(optionIndex(field, "archived"), 1)
  assert.equal(optionIndex(field, "missing"), -1)
  assert.equal(optionIndex(field, null), -1)
})

test("summarizes an associated record", () => {
  assert.equal(
    summarize({ displayFields: ["id", "login"] }, { id: 3007, login: "example" }),
    "example",
  )
  assert.equal(
    summarize({ displayFields: ["name", "price"] }, { name: "Up", price: "9.99" }),
    "Up 9.99",
  )
  assert.equal(summarize({ displayFields: ["id"] }, { id: 4 }), "#4")
  assert.equal(summarize({ displayFields: null }, null), "")

  // Without a list of fields: the name of the record, else its first values.
  const user = { id: 1, age: 30, login: "alice", name: "Alice Kim", teams: [1] }
  assert.equal(summarize({ displayFields: null }, user), "Alice Kim")
  assert.equal(
    summarize({ displayFields: null }, { id: 2, sku: "A-1", price: 5, tags: [] }),
    "A-1 5",
  )
  assert.equal(summarize({ displayFields: null }, { id: 2 }), "#2")
})

test("formats a value by the type of its field", () => {
  const options = [
    { value: "", label: "Unknown" },
    { value: "busy", label: "Busy" },
  ]

  assert.equal(formatValue({ type: "string", options }, "busy"), "Busy")
  assert.equal(formatValue({ type: "string", options }, ""), "Unknown")
  assert.equal(formatValue({ type: "boolean", format: { true: "Yes" } }, true), "Yes")
  assert.equal(formatValue({ type: "boolean" }, null), "Null")
  assert.equal(formatValue({ type: "json" }, { a: 1 }), '{"a":1}')
  assert.equal(
    formatValue({ type: "array", displayFields: ["name"] }, [{ name: "a" }, { name: "b" }]),
    "a, b",
  )
  assert.equal(formatValue({ type: "string" }, null), "")
})

test("shows an object even when the field's type is unknown", () => {
  assert.equal(formatValue({ type: "string" }, { id: 1, login: "alice1" }), "alice1")
  assert.equal(formatValue({ type: "string" }, [{ name: "a" }, { name: "b" }]), "a, b")
})

test("makes words from the name of a field", () => {
  assert.equal(humanize("last_reviewed_on"), "Last Reviewed On")
  assert.equal(humanize("lastReviewedOn"), "Last Reviewed On")
  assert.equal(humanize("id"), "ID")
  assert.equal(humanize("user_id"), "User ID")
  assert.equal(humanize("teams.count"), "Teams Count")
  assert.equal(humanize("_"), "_")
})

test("writes the words that it knows in their own form", () => {
  assert.equal(humanize("external_guid"), "External GUID")
  assert.equal(humanize("apiUrl"), "API URL")
  assert.equal(humanize("userIDs"), "User IDs")
  assert.equal(humanize("ipv4_address"), "IPv4 Address")
  assert.equal(humanize("oauth_token"), "OAuth Token")
  assert.equal(humanize("OAuthToken"), "OAuth Token")
  assert.equal(humanize("IPv4Address"), "IPv4 Address")
  assert.equal(humanize("2FA_enabled"), "2FA Enabled")
  assert.equal(humanize("apiURLValue"), "API URL Value")
  assert.equal(humanize("XMLHttpRequest"), "XML HTTP Request")
  assert.equal(humanize("userIDsList"), "User IDs List")
  assert.equal(humanize("APIKey"), "API Key")
  // A name with capitals of its own stays as it is.
  assert.equal(humanize("OAuth2Token"), "OAuth2 Token")
  assert.equal(humanize("oauth2_client_id"), "OAuth2 Client ID")
  assert.equal(humanize("IPsec"), "IPsec")
  assert.equal(humanize("sha256_sum"), "SHA256 Sum")
  assert.equal(humanize("github_url"), "GitHub URL")
  assert.equal(humanize("line_2"), "Line 2")
  // A name that every object has is a word like any other.
  assert.equal(humanize("constructor"), "Constructor")
  assert.equal(humanize("to_string"), "To String")
})

test("takes another table of words", () => {
  assert.equal(humanize("sku_id", { sku: "SKU" }), "SKU Id")
  assert.equal(humanize("sku_id", { sku: 5 }), "Sku Id", "only text is a form")
})

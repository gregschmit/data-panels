// Turn field values into text for display. The functions use the browser's locale unless they
// get another, and return an empty string for a missing value.

import { phrase } from "./words.js"

/** @typedef {import("./resource.js").Field} Field */

/** @param {*} value */
export function isBlank(value) {
  return value === null || value === undefined || value === ""
}

/** @param {Date} date */
function isValidDate(date) {
  return !Number.isNaN(date.getTime())
}

/**
 * @param {string|number|Date} value  A date such as `2026-08-12`, or a full timestamp.
 * @param {Intl.DateTimeFormatOptions} [options]
 * @param {string} [locale]
 */
export function formatDate(value, options, locale) {
  if (isBlank(value)) {
    return ""
  }

  const date = new Date(value)
  if (!isValidDate(date)) {
    return String(value)
  }

  // A date with no time is parsed as midnight UTC. Show that day, not the local day before it.
  const dateOnly = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)

  return date.toLocaleDateString(locale, {
    ...(dateOnly ? { timeZone: "UTC" } : {}),
    ...options,
  })
}

/**
 * @param {string} value  A time of day such as `08:30:00`. Rails sends `2000-01-01T08:30:00.000Z`.
 * @param {Intl.DateTimeFormatOptions} [options]
 * @param {string} [locale]
 */
export function formatTime(value, options, locale) {
  if (isBlank(value)) {
    return ""
  }

  const date = new Date(/^\d{2}:\d{2}/.test(value) ? `2000-01-01T${value}Z` : value)
  if (!isValidDate(date)) {
    return String(value)
  }

  // A time of day has no zone, so show the clock value as it is.
  return date.toLocaleTimeString(locale, { timeZone: "UTC", ...options })
}

/**
 * @param {string|number|Date} value
 * @param {Intl.DateTimeFormatOptions|"utc"} [options]
 * @param {string} [locale]
 */
export function formatDateTime(value, options, locale) {
  if (isBlank(value)) {
    return ""
  }

  const date = new Date(value)
  if (!isValidDate(date)) {
    return String(value)
  }

  if (options === "utc") {
    return date.toUTCString()
  }

  return date.toLocaleString(locale, options || undefined)
}

/**
 * @param {number|string} value
 * @param {Intl.NumberFormatOptions} [options]
 * @param {string} [locale]
 */
export function formatNumber(value, options, locale) {
  if (isBlank(value)) {
    return ""
  }

  const number = Number(value)
  if (Number.isNaN(number)) {
    return String(value)
  }

  return number.toLocaleString(locale, options || undefined)
}

/**
 * The option that a value selects. A server can send the option's value or its label (Rails
 * sends the name of an enum, but lists the numbers as the values).
 *
 * @param {Field} field
 * @param {*} value
 * @returns {number}  The index in `field.options`, or -1.
 */
export function optionIndex(field, value) {
  const options = field.options || []
  const byValue = options.findIndex((option) => option.value === value)
  if (byValue !== -1 || isBlank(value)) {
    return byValue
  }

  return options.findIndex((option) => option.label === value)
}

/**
 * @param {Field} field
 * @param {*} value
 * @param {import("./words.js").Words} [words]  The `words` of the panel.
 */
export function booleanText(field, value, words) {
  const format = field.format || {}
  if (value === null || value === undefined) {
    return format.null || phrase(words, "Null")
  }

  return value ? format.true || phrase(words, "True") : format.false || phrase(words, "False")
}

/**
 * The words of a name that `humanize` does not only start with a capital, by the word in lower
 * case. The `inflections` option adds to them. A word that also has a common sense, such as
 * "rest" or "pin", is not here.
 */
export const INFLECTIONS = {
  id: "ID",
  ids: "IDs",
  uuid: "UUID",
  uuids: "UUIDs",
  guid: "GUID",
  guids: "GUIDs",
  url: "URL",
  urls: "URLs",
  uri: "URI",
  uris: "URIs",
  api: "API",
  apis: "APIs",
  ip: "IP",
  ips: "IPs",
  ipv4: "IPv4",
  ipv6: "IPv6",
  ipsec: "IPsec",
  mac: "MAC",
  dns: "DNS",
  dhcp: "DHCP",
  cidr: "CIDR",
  fqdn: "FQDN",
  vlan: "VLAN",
  vpn: "VPN",
  ssid: "SSID",
  wifi: "Wi-Fi",
  tcp: "TCP",
  udp: "UDP",
  http: "HTTP",
  https: "HTTPS",
  ftp: "FTP",
  ssh: "SSH",
  ssl: "SSL",
  tls: "TLS",
  smtp: "SMTP",
  imap: "IMAP",
  ldap: "LDAP",
  sso: "SSO",
  saml: "SAML",
  oauth: "OAuth",
  openapi: "OpenAPI",
  graphql: "GraphQL",
  github: "GitHub",
  gitlab: "GitLab",
  ios: "iOS",
  jwt: "JWT",
  totp: "TOTP",
  hmac: "HMAC",
  rsa: "RSA",
  aes: "AES",
  sha: "SHA",
  md5: "MD5",
  utf: "UTF",
  mfa: "MFA",
  otp: "OTP",
  "2fa": "2FA",
  html: "HTML",
  css: "CSS",
  json: "JSON",
  xml: "XML",
  yaml: "YAML",
  csv: "CSV",
  pdf: "PDF",
  sql: "SQL",
  cpu: "CPU",
  gpu: "GPU",
  ram: "RAM",
  os: "OS",
  ui: "UI",
  sdk: "SDK",
  cdn: "CDN",
  ttl: "TTL",
  utc: "UTC",
  gps: "GPS",
  sms: "SMS",
  qr: "QR",
  sku: "SKU",
  skus: "SKUs",
  isbn: "ISBN",
  iban: "IBAN",
  vat: "VAT",
  ssn: "SSN",
  vin: "VIN",
  imei: "IMEI",
  faq: "FAQ",
  kpi: "KPI",
  sla: "SLA",
  eta: "ETA",
}

/**
 * Words for a name from an API: `last_reviewed_on` and `lastReviewedOn` become
 * "Last Reviewed On", and `user_id` becomes "User ID".
 *
 * @param {string} name
 * @param {Record<string, string|null>} [inflections]  The words with a form of their own.
 */
export function humanize(name, inflections = INFLECTIONS) {
  // The form of a word that the table knows, also with a number after it: `oauth2`.
  /** @param {string} word */
  const formOf = (word) => {
    const lower = word.toLowerCase()
    // A loop, because a pattern would try each start again in a long row of digits.
    let end = lower.length
    while (end > 0 && lower[end - 1] >= "0" && lower[end - 1] <= "9") {
      end--
    }
    for (const [key, rest] of [
      [lower, ""],
      [lower.slice(0, end), lower.slice(end)],
    ]) {
      // A name such as `constructor` is also a part of every object.
      if (key && Object.hasOwn(inflections, key) && typeof inflections[key] === "string") {
        return inflections[key] + rest
      }
    }

    return null
  }
  // A capital starts a word: `lastReviewedOn`. A word that the table knows stays whole (`2FA`,
  // `OAuth`), and so does a row of capitals, up to the start of the next word: `apiURLValue`.
  /** @param {string} part */
  const split = (part) =>
    formOf(part)
      ? [part]
      : part
          .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
          .split(" ")
          .flatMap((word) =>
            formOf(word)
              ? [word]
              : word.replace(/([A-Z]{2})([A-Z](?:[a-z]{2}|[a-rt-z]))/g, "$1 $2").split(" "),
          )

  const words = String(name)
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .flatMap(split)
  if (!words.length) {
    return String(name)
  }

  return words.map((word) => formOf(word) ?? word[0].toUpperCase() + word.slice(1)).join(" ")
}

/**
 * Describe an associated record in a few words.
 *
 * @param {Field} field
 * @param {*} record  The associated record. A bare value is shown as it is.
 */
export function summarize(field, record) {
  if (isBlank(record)) {
    return ""
  }
  if (typeof record !== "object") {
    return String(record)
  }

  // The primary key says little, so show it only when there is nothing else.
  const words = summaryFields(field, record).filter(
    (name) => name !== "id" && !isBlank(record[name]),
  )
  if (words.length) {
    return words.map((name) => String(record[name])).join(" ")
  }

  return isBlank(record.id) ? "" : `#${record.id}`
}

// The usual names of the field that names a record.
const NAME_FIELDS = ["name", "title", "label", "display_name", "login", "username", "email"]

/**
 * @param {Field} field
 * @param {Record<string, *>} record
 */
function summaryFields(field, record) {
  if (field.displayFields) {
    return field.displayFields
  }

  // A whole record is too much to show. Its name is enough, else its first values.
  const names = Object.keys(record).filter((name) => !isBlank(record[name]))
  const known = NAME_FIELDS.find((name) => names.includes(name))

  return known
    ? [known]
    : names.filter((name) => name !== "id" && typeof record[name] !== "object").slice(0, 2)
}

/**
 * A file that a record holds.
 *
 * @typedef {object} FileRef
 * @property {string} name
 * @property {string|null} url
 * @property {string|number|null} id  What the API knows the file by. A write can name the file
 *   by it, to keep the file.
 * @property {string|null} type  The media type of the file, when the API tells it.
 */

/**
 * The last part of the path of a URL.
 *
 * @param {string} url
 */
function lastPart(url) {
  const path = url.replace(/[?#].*$/, "").replace(/\/+$/, "")
  const last = path.slice(path.lastIndexOf("/") + 1) || url
  try {
    return decodeURIComponent(last)
  } catch {
    return last
  }
}

/**
 * The URL for a link, or null when the text is no address of a page or of a file. The API is not
 * the page: a click on a link must never run a script (`javascript:`).
 *
 * @param {*} url
 * @returns {string|null}
 */
export function linkUrl(url) {
  if (typeof url !== "string" || !url) {
    return null
  }

  try {
    // The parser of the browser decides what the scheme is, as it does for the link.
    const { protocol } = new URL(url, "http://localhost/")

    return protocol === "http:" || protocol === "https:" ? url : null
  } catch {
    return null
  }
}

/**
 * The files of the value of a field. An API gives a file as its URL (Django REST Framework), or
 * as an object with a name and a URL (Rails REST Framework).
 *
 * @param {*} value  One file, or a list of them.
 * @returns {FileRef[]}
 */
export function fileRefs(value) {
  /** @type {any[]} */
  const items = [].concat(value ?? [])

  return items.flatMap(
    /** @returns {FileRef[]} */ (item) => {
      if (typeof item === "string" && item) {
        return [{ name: lastPart(item), url: item, id: null, type: null }]
      }
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return []
      }

      /**
       * A blank text says nothing, as a null does.
       *
       * @param {*} value
       */
      const said = (value) => (value === "" || value === undefined ? null : value)
      /** @param {*} value */
      const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : null)
      /** @param {*} value */
      const key = (value) => (typeof value === "number" ? value : text(value))
      const url = typeof item.url === "string" && item.url ? item.url : null
      const id = key(item.signed_id) ?? key(item.id)
      const name = said(item.filename) ?? said(item.name) ?? (url ? lastPart(url) : null)
      // An object with none of these is no file: an API can give `{}` for no file.
      if (name === null && url === null && id === null) {
        return []
      }

      // A file with only a key has the key for its name.
      const type = text(item.content_type) ?? text(item.contentType)

      return [{ name: String(name ?? id), url, id, type }]
    },
  )
}

// The ends of the names of the images that a browser shows.
const IMAGE = /\.(?:apng|avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i

/**
 * Whether a file is an image that a browser can show. The media type tells, when the API gives
 * it. Else the end of the name does, or the end of the address.
 *
 * @param {FileRef} file
 */
export function isImage(file) {
  if (file.type) {
    return /^image\//i.test(file.type)
  }

  return IMAGE.test(file.name) || (file.url !== null && IMAGE.test(lastPart(file.url)))
}

/**
 * The plain text of a field's value.
 *
 * @param {Field} field
 * @param {*} value
 * @param {{locale?: string, words?: import("./words.js").Words}} [resource]  The resource of the field, for its
 *   locale and its words.
 * @returns {string}
 */
export function formatValue(field, value, resource) {
  const locale = resource?.locale
  if (field.options && Array.isArray(value)) {
    return value.map((item) => formatValue(field, item, resource)).join(", ")
  }
  if (field.options) {
    const index = optionIndex(field, value)
    if (index !== -1) {
      return field.options[index].label
    }
  }

  switch (field.type) {
    case "boolean":
      return booleanText(field, value, resource?.words)
    case "date":
      return formatDate(value, field.format, locale)
    case "time":
      return formatTime(value, field.format, locale)
    case "datetime":
      return formatDateTime(value, field.format, locale)
    case "integer":
    case "number":
    case "decimal":
      return formatNumber(value, field.format, locale)
    case "object":
      return summarize(field, value)
    case "array":
      return Array.isArray(value) ? value.map((item) => summarize(field, item)).join(", ") : ""
    case "json":
      return isBlank(value) ? "" : JSON.stringify(value)
    case "file":
      return fileRefs(value)
        .map((file) => file.name)
        .join(", ")
    default:
      if (Array.isArray(value)) {
        return value.map((item) => summarize(field, item)).join(", ")
      }
      if (typeof value === "object" && value !== null) {
        return summarize(field, value)
      }
      return isBlank(value) ? "" : String(value)
  }
}

// The words of a panel. The source has each text in English, and a panel with no table says it
// as it is. A table gives the text in another language, or in another style, by the English
// text: `{ "No records.": "Keine Datensätze." }`. `{name}` marks a value. An entry can also be
// a function from the values to the text, for a language that needs more than one form.

/**
 * An English text of the panel. The German table has an entry for each text (a test compares
 * the tables with the source), so its keys are the texts.
 *
 * @typedef {keyof typeof import("../words/de.js").default} Text
 */

/**
 * A table of words, by the English text. An entry is a text, or a function from the values to
 * the text.
 *
 * @typedef {Partial<Record<Text, string|((values: *) => string)>>} Words
 */

/**
 * Put the values in the place of their marks.
 *
 * @param {string} text
 * @param {Record<string, *>} values
 */
function fill(text, values) {
  return text.replace(/\{(\w+)\}/g, (mark, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : mark,
  )
}

/**
 * An entry that is no text and no function is a mistake: the English text is better. Only an
 * entry of the table itself counts, not a name that every object has.
 *
 * @param {Words|null|undefined} words
 * @param {Text} text
 */
function entryOf(words, text) {
  const entry = words && Object.hasOwn(words, text) ? words[text] : null

  return ["string", "function"].includes(typeof entry) ? entry : null
}

/**
 * A text in the words of the table, with its values in place.
 *
 * @param {Words|null|undefined} words  The table of a panel.
 * @param {Text} text  The English text.
 * @param {Record<string, *>} [values]
 * @returns {string}
 */
export function phrase(words, text, values = {}) {
  const entry = entryOf(words, text) ?? text

  return typeof entry === "function" ? String(entry(values)) : fill(entry, values)
}

/**
 * A text with a count. English has a form for one and a form for many. A table has one entry,
 * by the text for many: its function gives as many forms as the language has.
 *
 * @param {Words|null|undefined} words  The table of a panel.
 * @param {string} one  The English text for a count of one.
 * @param {Text} many  The English text for another count.
 * @param {Record<string, *> & {count: number}} values
 * @returns {string}
 */
export function phraseCount(words, one, many, values) {
  return values.count === 1 && !entryOf(words, many)
    ? fill(one, values)
    : phrase(words, many, values)
}

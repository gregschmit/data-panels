// The classes of Node for a form and for a file. Load this file before the DOM emulator, which
// puts classes of its own in their place: the network of Node does not know those.

const { FormData: NativeFormData, File: NativeFile } = globalThis

/**
 * The parts of a form that a panel sends, for the network of Node.
 *
 * @param {FormData} form  A form of the page.
 * @returns {Promise<{data: FormData, parts: Array<[string, string|{name: string, type: string,
 *   text: string}]>}>}  The form for Node, and its parts in a form that a test can read.
 */
export async function nativeForm(form) {
  const data = new NativeFormData()
  const parts = []
  for (const [key, value] of form) {
    if (typeof value === "string") {
      data.append(key, value)
      parts.push([key, value])
      continue
    }

    const bytes = await value.arrayBuffer()
    data.append(key, new NativeFile([bytes], value.name, { type: value.type }))
    parts.push([key, { name: value.name, type: value.type, text: new TextDecoder().decode(bytes) }])
  }

  return { data, parts }
}

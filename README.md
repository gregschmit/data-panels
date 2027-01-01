# Data Panels

Data Panels gives you a working user interface for a REST API with one HTML element:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/data-panels/src/index.js"></script>

<data-panel src="/api/policies"></data-panel>
```

A panel lists the records of a resource, and lets the user show, create, update and delete them. It
sorts and pages on the server. When the API can describe itself with an OpenAPI document, the panel
needs no other configuration: the fields, labels, types and available actions come from the API.

It is inspired by [ActiveScaffold](https://github.com/activescaffold/active_scaffold) and
[DataTables](https://datatables.net).

> This is an early release. Options can change before version 1.0.

With a bundler or an import map, install the package and import it once:

```sh
npm install data-panels
```

```js
import "data-panels"
```

## How it works

- **No build step.** The source is plain JavaScript modules. What you read is what the browser
  runs. The only dependency is [Lit](https://lit.dev), which is included.
- **A web component.** `<data-panel>` works in a Rails or Django template, and in a React, Vue or
  Svelte application. The browser starts it when it enters the page and stops it when it leaves.
- **Your page's styles apply.** The panel renders into the page, not into a shadow root, and its
  own styles are in a cascade layer, so any rule of yours wins.

## APIs

A panel expects these endpoints under `src`:

| Request               | Action                           |
| --------------------- | -------------------------------- |
| `GET /things`         | List the records.                |
| `POST /things`        | Create a record.                 |
| `PATCH /things/{id}`  | Update a record.                 |
| `DELETE /things/{id}` | Delete a record.                 |
| `OPTIONS /things`     | Optional: an OpenAPI 3 document. |

A **singular resource**, such as `/api/account`, has one record and no list. The panel detects it
from the response (an object, not a list), or you can set the `singular` attribute.

The panel reads these formats:

- [Rails REST Framework](https://github.com/gregschmit/rails-rest-framework): the OpenAPI document
  from `OPTIONS`, with its `x-rrf-*` extensions, pages, and validation errors.
- [Django REST Framework](https://www.django-rest-framework.org): pages (`count`, `next`,
  `previous`, `results`) and validation errors. Its `OPTIONS` response is not OpenAPI, so give the
  panel the fields, or an OpenAPI document (for example from drf-spectacular) in `schema`. Keep the
  trailing slash in `src`.
- Any API that returns an array of objects. With no schema, the panel takes the fields and their
  types from the first record.

## Configuration

Set `config` as a JSON attribute, or as a property when you need functions:

```html
<data-panel src="/api/users" config='{"sortable": true, "canDelete": false}'></data-panel>
```

```js
import { html } from "data-panels"

document.querySelector("data-panel").config = {
  sortable: true,
  pagination: { pageSize: [10, 25, 100] },
  listFields: ["id", "login", "balance", "worth"],
  fieldConfig: {
    balance: { format: { style: "currency", currency: "USD" } },
    // A column that the API does not have.
    worth: {
      label: "Worth",
      type: "virtual",
      render: (record) => html`<strong>${record.balance > 1000 ? "High" : "Low"}</strong>`,
    },
  },
}
```

To set options for every panel on a page, assign to `defaults` before the panels load:

```js
import { defaults } from "data-panels"

defaults.headers = () => ({ Authorization: `Bearer ${token}` })
```

### Options

| Option                                                         | Default          | Purpose                                                                                                                                                      |
| -------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src`                                                          |                  | URL of the resource. A query string becomes a fixed filter.                                                                                                  |
| `singular`                                                     | detect           | The resource is one record.                                                                                                                                  |
| `schema`                                                       | `OPTIONS`        | An OpenAPI document, the URL of one, or `false` to skip it.                                                                                                  |
| `title`, `recordTitle`                                         | from the API     | Headings.                                                                                                                                                    |
| `help`                                                         |                  | Text or a template for the Help action.                                                                                                                      |
| `pkField`                                                      | `"id"`           | The primary key.                                                                                                                                             |
| `fields`                                                       | from the API     | The names of the fields, in order.                                                                                                                           |
| `fieldConfig`                                                  |                  | Options by field name (see below).                                                                                                                           |
| `listFields`, `showFields`, `createFields`, `updateFields`     | `fields`         | The fields of each view. A form list can hold groups: `["login", { Contact: ["email"] }]`.                                                                   |
| `renderers`                                                    |                  | Renderers by field type: `{ boolean: (value, context) => … }`.                                                                                               |
| `canShow`, `canCreate`, `canUpdate`, `canDelete`, `canRefresh` | `true`           | Set to `false` to remove an action that the API has.                                                                                                         |
| `actionPermissionField`                                        | `"can_$action?"` | A record refuses an action with `false` in this field, e.g. `"can_update?": false`.                                                                          |
| `collectionActions`, `memberActions`                           |                  | Your own actions (see below).                                                                                                                                |
| `query`                                                        |                  | Extra query parameters for the list.                                                                                                                         |
| `headers`                                                      |                  | Extra request headers: an object, or a function that returns one.                                                                                            |
| `csrf`                                                         | `true`           | Send the page's Rails or Django CSRF token with same-origin writes.                                                                                          |
| `fetch`                                                        |                  | A replacement for `fetch`.                                                                                                                                   |
| `sortable`                                                     | `false`          | Let the user sort by column. `sortParam` (`"ordering"`) and `initialSort` (`"name,-id"`) go with it.                                                         |
| `pagination`                                                   |                  | `pageSize` (a number, or a list for the user to choose from), `window`, `initialPage`, and `params` for the names of the query parameters and response keys. |
| `autoRefreshSeconds`                                           |                  | Load the records again at this interval. The user can pause it.                                                                                              |

### Field options

| Option                            | Purpose                                                                                                                                            |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `label`                           | The column heading and input label.                                                                                                                |
| `type`                            | `string`, `text`, `integer`, `number`, `decimal`, `boolean`, `date`, `time`, `datetime`, `json`, `object`, `array`, or `virtual` (not in the API). |
| `options`                         | The permitted values: `[{ value, label }]`.                                                                                                        |
| `format`                          | `Intl` options for numbers, dates and times. For a boolean: `{ style: "badge" \| "text", true, false, null }`.                                     |
| `readonly`, `sortable`, `default` |                                                                                                                                                    |
| `inputOptions`                    | Extra attributes for the input, e.g. `{ step: 0.01 }`.                                                                                             |
| `render`, `renderShow`            | `(record, context) => content` for the table and detail view.                                                                                      |
| `renderInput`                     | `(context) => content` for the form. The content must hold a control named after the field.                                                        |

A renderer returns text, a template made with `html`, or a DOM node. Text is never read as HTML, so
data from the API cannot inject markup.

### Actions

```js
panel.config = {
  memberActions: [
    // POST /api/users/{id}/ban
    { name: "ban", label: "Ban", confirm: "Ban this user?", danger: true },
    // Or your own code. The returned text is shown to the user.
    { name: "copy", label: "Copy", run: async ({ record }) => copy(record) },
  ],
  collectionActions: [{ name: "export", method: "GET" }],
}
```

### Theme

Set the `--dp-*` custom properties on `data-panel`. The defaults use `light-dark()`, so they follow
the page's `color-scheme`.

```css
data-panel {
  --dp-primary: rebeccapurple;
  --dp-font-size: 1em;
}
```

### Element

| Member                | Purpose                                            |
| --------------------- | -------------------------------------------------- |
| `refresh()`           | Load the records again.                            |
| `records`, `resource` | The records on screen, and the normalized options. |
| `dp-load` event       | After each good load: `{ records, page }`.         |
| `dp-change` event     | After a write: `{ action, record }`.               |
| `dp-error` event      | After a failed load: `{ error }`.                  |

## Another user interface

The parts that do not touch the DOM are a separate entry point, for a different front end:

```js
import { describeOpenAPI, buildResource, parseList, request } from "data-panels/core"
```

## Not done yet

- A user interface for filters and search.
- Sorting and paging in the browser, for an API that does neither.
- Live updates over WebSocket.
- Inputs for associations.
- The metadata that Django REST Framework returns from `OPTIONS`.

## Development

```sh
npm install     # Only for the tests and the formatter.
npm run dev     # The demo page and a mock API, at http://localhost:8080.
npm test
npm run format
npm run vendor  # Download the pinned Lit bundle again.
```

`src/core` has no DOM access and its tests run in plain Node. The element's tests run in
[happy-dom](https://github.com/capricorn86/happy-dom) against the mock API in `dev/mock-api.js`.
The fixtures in `test/fixtures/rrf` are real responses of the Rails REST Framework demo app.

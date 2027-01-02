# Data Panels

Data Panels gives you a working user interface for a REST API with one HTML element:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/data-panels/src/index.js"></script>

<data-panel src="/api/policies"></data-panel>
```

A panel lists the records of a resource, and lets the user show, create, update and delete them.
It sorts, searches, filters and pages on the server. When the API can describe itself, the panel
needs no other configuration: the fields, labels, types and available actions come from the API.

It is inspired by [ActiveScaffold](https://github.com/activescaffold/active_scaffold) and
[DataTables](https://datatables.net).

Try it in the [demo](https://gregschmit.github.io/data-panels/). Its first page has every
example, and its Examples menu has a page for each subject, with the code of each panel. The API
of the demo runs in the page, so nothing that you change there goes to a server.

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
- **Small screens.** A narrow panel shows its buttons as icons, and its table scrolls sideways. A
  row has its actions in one menu, in a last column that stays in sight and is one button wide.
  A long press on an icon shows its name. The page can name the columns that a narrow panel
  leaves out. On a touch screen the text of an input is 16 pixels at least, so that Safari on a phone
  does not zoom in on it, and the inputs, the checkboxes and the page numbers are larger, for a
  finger.

## APIs

A panel expects these endpoints under `src`. Each one can change (see `endpoints`).

| Request               | Action                              |
| --------------------- | ----------------------------------- |
| `GET /things`         | List the records.                   |
| `POST /things`        | Create a record.                    |
| `PATCH /things/{id}`  | Update a record.                    |
| `DELETE /things/{id}` | Delete a record.                    |
| `OPTIONS /things`     | Optional: a description of the API. |

A **singular resource**, such as `/api/account`, has one record and no list. The panel detects it
from the response (an object, not a list), or you can set the `singular` attribute.

The description of the API is optional. The panel reads these:

- [Rails REST Framework](https://github.com/gregschmit/rails-rest-framework): the OpenAPI
  document from `OPTIONS`, with its `x-rrf-*` extensions (associations, nested attributes, extra
  actions), its pages, and its validation errors. The document does not list the filters of a
  controller, so the panel takes the ones that a controller has by default: sort, search and
  filter. Set `sortable: false` or `searchable: false` for a controller that has no such filter.
- [Django REST Framework](https://www.django-rest-framework.org): the metadata from `OPTIONS`
  (labels, types, choices), its pages and its validation errors. The metadata does not say how
  to sort, search or filter, so set `sortable`, `searchable` and `filterFields`. It also does not
  say which fields are associations, or if a choice can be blank. Or give the panel the OpenAPI
  document of [drf-spectacular](https://drf-spectacular.readthedocs.io), which says more of
  that (see [Associations](#associations)): `schema: "/api/schema/?format=json"`. Keep the
  trailing slash in `src`.
- Any OpenAPI 3 document, as an object or a URL in `schema`.
- No description at all (`schema: false`, or an API that does not answer `OPTIONS`). The panel
  takes the fields and their types from the first record, and the rest from the configuration.

## Configuration

Set `config` as a JSON attribute, or as a property when you need functions:

```html
<data-panel src="/api/users" config='{"sortable": true, "canDelete": false}'></data-panel>
```

```js
import { html } from "data-panels"

document.querySelector("data-panel").config = {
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

The panel warns in the console about an option that it does not know.

### One configuration for each resource

A page with many panels can say once how each resource of the API looks. `resources` has a
configuration for each resource, by its address:

```js
import { defaults } from "data-panels"

defaults.resources = {
  "/api/users": {
    recordTitle: "User",
    listFields: ["login", "name", "emails"],
    fieldConfig: {
      emails: { association: { src: "/api/emails", foreignKey: "user_id" } },
    },
  },
  "/api/emails": { title: "Mail addresses", listFields: ["email", "is_primary"] },
  // `{id}` stands for one part of a path.
  "/api/users/{id}/teams": { canCreate: false },
}
```

Then `<data-panel src="/api/emails"></data-panel>` is a full panel. Each panel that a panel
makes for an association starts from the same configuration: a nested panel, the form of a new
associated record, and a subform. So a resource looks the same wherever it shows. An
application can keep the configuration of each resource in a file of its own, and put them
together in the module that sets `defaults.resources`.

The configurations go on each other in this order, and a later one wins:

1. `defaults`.
2. The entry of `resources` for the address of the panel.
3. The `config` of the panel.

A panel that an association makes starts from the options of its parent that say how the API
works (the headers, `fetch`, the registry). Then comes the entry of `resources`, and then what
the association says (`panel`, `create` or `form`).

A set of named parts, such as `fieldConfig`, `pagination` or `words`, goes on part by part: a
panel can give a field another label, and the field keeps its other options. The `association`
of a field goes on part by part too.

An address matches with no query, and with no slash at its end. An address of the origin of
the page is a path (`/api/users`). For another origin, give the full URL. An address with no
`{…}` mark goes before one with a mark. When two entries match one place, the later one wins,
so the `resources` of a panel go over those of `defaults`.

`resources` is an option of a panel too. There it adds to the registry of `defaults`, for that
panel and for the panels that it makes.

### Options

| Option                                                     | Default                         | Purpose                                                                                                                                                                                    |
| ---------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src`                                                      |                                 | URL of the resource. A query string becomes a fixed filter.                                                                                                                                |
| `singular`                                                 | detect                          | The resource is one record.                                                                                                                                                                |
| `schema`                                                   | `OPTIONS`                       | An OpenAPI document, the URL of one, or `false` to ask nothing.                                                                                                                            |
| `mode`                                                     | `"panel"`                       | `"create"` shows only the form of a new record.                                                                                                                                            |
| `title`, `recordTitle`                                     | from the API                    | The heading, and the name of one record ("New User"). `title: false` gives no heading: with no description either, the search box is at the start of the header.                           |
| `description`                                              | from the API                    | Text, or a template, below the title. Default: what the OpenAPI document, or the `OPTIONS` answer of Django REST Framework, says of the resource. `false` for nothing.                     |
| `help`                                                     |                                 | Text or a template for the Help action.                                                                                                                                                    |
| `canExport`, `exportFields`                                | `false`, the fields of the list | Show an Export button. It gives the list as a CSV file: every page, with the search, the filters and the order that the list has. A warning shows when the list changed during the export. |
| `pkField`                                                  | `"id"`                          | The primary key.                                                                                                                                                                           |
| `fields`                                                   | from the API                    | The names of the fields, in order.                                                                                                                                                         |
| `fieldConfig`                                              |                                 | Options by field name (see below).                                                                                                                                                         |
| `resources`                                                |                                 | The configuration of each resource of the API, by its address (see above).                                                                                                                 |
| `listFields`, `showFields`, `createFields`, `updateFields` | `fields`                        | The fields of each view. A form list, and `showFields`, can hold groups: `["login", { Contact: ["email"] }]`.                                                                              |
| `showSide`, `showTabs`, `showTitle`                        |                                 | The side panel, the tabs and the title of the detail view of a record (see The view of one record, below).                                                                                 |
| `showModal`                                                | `false`                         | Show a record in a large dialog, one record at a time: `true`, or `{ width: "60em" }`. With `urlState`, a link opens the record.                                                           |
| `renderers`                                                |                                 | Renderers by field type: `{ boolean: (value, context) => … }`.                                                                                                                             |
| `editors`                                                  |                                 | Editors of other projects by field type, in place of the input of the panel: `{ html: "trix" }` (see Rich text, below).                                                                    |
| `markdown`                                                 | markdown-it of the page         | The parser of Markdown: a parser of markdown-it, or a function that gives the HTML of a text. `false`: Markdown is text (see Rich text, below).                                            |
| `canShow`, `canCreate`, `canUpdate`, `canDelete`           | `true`                          | Set to `false` to remove an action that the API has.                                                                                                                                       |
| `canRefresh`                                               |                                 | Show the Refresh button. Default: only when the records do not load by themselves (see below).                                                                                             |
| `actionPermissionField`                                    | `"can_$action?"`                | A record refuses an action with `false` in this field, e.g. `"can_update?": false`.                                                                                                        |
| `collectionActions`, `memberActions`                       |                                 | Your own actions (see below).                                                                                                                                                              |
| `discoverActions`                                          | `true`                          | Show the extra actions that the API describes.                                                                                                                                             |
| `confirm`                                                  | a dialog                        | Ask the user before a delete, and before an action with `confirm`: `(message, { action, records, panel }) => boolean`, or a promise of one.                                                |
| `inlineEdit`                                               | `false`                         | The user changes one value at a time, in the table and in the detail view, with a click on the value (see Edit in place, below).                                                           |
| `inlinePencil`                                             | `false`                         | A pencil button beside the value opens its input, and a click on the value does not.                                                                                                       |
| `inlineModal`                                              | `false`                         | The input of the one value shows in a dialog over the page: `true`, the message of the dialog, or `{ message, alert }`.                                                                    |
| `selectable`                                               | `false`                         | A checkbox on each row, to delete (or act on) several records at once.                                                                                                                     |
| `fetchRecord`                                              | `false`                         | Ask the API for the record when the user opens Show or Edit. Use it when the list leaves fields out.                                                                                       |
| `endpoints`                                                |                                 | The method and path of each write: `{ update: { method: "PUT" }, delete: { path: "archive" } }`. See also `deleteMany`, below.                                                             |
| `createValues`                                             |                                 | Fixed values for each new record.                                                                                                                                                          |
| `query`                                                    |                                 | Extra query parameters for the list.                                                                                                                                                       |
| `headers`                                                  |                                 | Extra request headers: an object, or a function that returns one. Only the origin of `src` gets them.                                                                                      |
| `csrf`                                                     | `true`                          | Send the page's Rails or Django CSRF token with same-origin writes.                                                                                                                        |
| `fetch`                                                    |                                 | A replacement for `fetch`.                                                                                                                                                                 |
| `errorsKey`, `nonFieldErrorKeys`                           |                                 | Where an error response keeps its errors, when the panel does not find them.                                                                                                               |
| `partNames`                                                | `"plain"`                       | The names of the parts of a write that has a file: `"plain"`, or `"brackets"` as Rails and PHP read them (see Files, below).                                                               |
| `clientSide`                                               | `false`                         | Load every record once, then sort, search, filter and page in the browser.                                                                                                                 |
| `sortable`                                                 | from the API                    | Let the user sort by column. `sortParam` (`"ordering"`) and `initialSort` (`"name,-id"`) go with it.                                                                                       |
| `searchable`                                               | from the API                    | Show a search box. By default the box shows only when the API says that it can search. `searchParam` (`"search"`) goes with it.                                                            |
| `searchWidth`                                              | from the theme                  | The width of the search box: a CSS width (`"24em"`, `"40%"`) or a number of pixels. A narrow panel gives the box a line of its own.                                                        |
| `filterFields`                                             | from the API                    | The fields that the user can filter by.                                                                                                                                                    |
| `pinnedFilters`                                            | none                            | The filters that show from the start: a list of fields, or `true` for all of them.                                                                                                         |
| `filterPlace`                                              | `"top"`                         | Where the filters show: `"top"`, or `"side"` (beside the records, when the panel is wide).                                                                                                 |
| `frequentFilters`                                          | `3`                             | A filter that the user added this many times shows from the start, in this browser. `false` keeps no count.                                                                                |
| `scopes`                                                   | none                            | Parts of the records that the user chooses with one press each (see below). `scopeParam` (`"scope"`) goes with it.                                                                         |
| `scopeCounts`                                              | `false`                         | Show the count of the records of each scope: `true`, a key of the response of the list, or `{ src, key }` for an endpoint (see below).                                                     |
| `summary`                                                  | none                            | Rows at the foot of the table, with a value below a column, such as a sum: one row, or a list of rows (see below).                                                                         |
| `pagination`                                               |                                 | `pageSize` (a number, or a list for the user to choose from), `window`, `initialPage`, and `params` and `keys` for the names of the query parameters and of the parts of a page.           |
| `urlState`                                                 | `false`                         | Keep the page, the order, the search, the filters and the scopes in the address of the page: `true`, or a name (see below).                                                                |
| `autoRefreshSeconds`                                       |                                 | Load the records again at this interval. The user can pause it (see below).                                                                                                                |
| `live`                                                     |                                 | Load the records again when the server says that they changed (see below).                                                                                                                 |
| `compact`, `compactWidth`                                  | `"auto"`, `640`                 | Icons in place of words, and one menu for the actions of a row, for a narrow panel: by the width of the panel, or `true` or `false`.                                                       |
| `hideBelow`                                                |                                 | The columns that a narrow panel leaves out: `{ created_at: 900 }` takes the column away when the panel is narrower than 900 pixels. The user can show it again.                            |
| `chooseColumns`                                            | `true`                          | The user can hide, show and move the columns, with the Columns button. The browser keeps the choice.                                                                                       |
| `words`, `locale`                                          | English, the browser's          | Other words for the panel, and the locale of numbers and dates (see below).                                                                                                                |
| `inflections`, `defaultInflections`                        | `{}`, `true`                    | The words of a name that get a form of their own in a label: `{ sku: "SKU" }`. They add to the words that the panel knows. `defaultInflections: false` leaves those out (see below).       |

### Field options

| Option                                      | Purpose                                                                                                                                                                                                   |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `label`                                     | The column heading and input label. Default: from the API, else from the name (`last_seen_at` gives "Last Seen At").                                                                                      |
| `type`                                      | `string`, `text`, `integer`, `number`, `decimal`, `boolean`, `date`, `time`, `datetime`, `json`, `object`, `array`, `markdown`, `html`, `file`, or `virtual` (not in the API).                            |
| `upload`                                    | For a file: the form that the API takes it in (see Files, below).                                                                                                                                         |
| `preview`                                   | For a file: `false` shows an image as a link only, with no picture of it (see Files, below).                                                                                                              |
| `options`                                   | The permitted values: `[{ value, label }]`. With `multiple`, the value is a list of them. An option with a blank value is the way to clear the field.                                                     |
| `format`                                    | `Intl` options for numbers, dates and times. For a boolean: `{ style: "badge" \| "text", true, false, null }`.                                                                                            |
| `readonly`, `sortable`, `default`           |                                                                                                                                                                                                           |
| `filter`                                    | `"range"` for a filter with two ends (a number or a date), `"value"` for one value. See below for the default.                                                                                            |
| `filterParam`                               | The query parameter of this field's filter, such as `login_cont`. Default: the name of the field. For a range: the two parameters, `["age_min", "age_max"]`, or one name that `_gte` and `_lte` go after. |
| `inputOptions`                              | Extra attributes for the input, e.g. `{ step: 0.01 }`.                                                                                                                                                    |
| `displayFields`                             | For an associated record: the fields that name it, e.g. `["login"]`.                                                                                                                                      |
| `association`                               | How the field relates to other records (see below).                                                                                                                                                       |
| `render`, `renderShow`                      | `(record, context) => content` for the table and detail view. The context has `value`, `field`, `panel` and `html`.                                                                                       |
| `renderInput`                               | `(context) => content` for the form. The context also has `record`, `id`, `inputValue` and `errors`. The content must hold a control named after the field.                                               |
| `editor`                                    | An editor of another project for the text of this field: a name of `editors`, a function, or `false` for the input of the panel (see Rich text, below).                                                   |
| `inlineEdit`, `inlinePencil`, `inlineModal` | The answer of this field to the option of the panel with the same name: `false` keeps one field out, and a value turns one field on.                                                                      |

A renderer returns text, a template made with `html`, or a DOM node. Text is never read as HTML, so
data from the API cannot inject markup.

A text that the API describes as an email address or a URL gets the keyboard for it on a phone
(`inputmode`), and a password does not show. The input of an address keeps the type `text`, so only
the API decides if a value is valid. For an API with no description, say it with `inputOptions`:
`{ inputmode: "email" }`, or `{ type: "password", autocomplete: "new-password" }`.

### Search, filters and order

The panel asks the server by default: `?search=ali&status=online&ordering=-age&page=2`. Change the
names with `searchParam`, `sortParam`, `filterParam` and `pagination.params`. `sortParam` can be a
function from the sort keys (`[{ field, desc }]`) to parameters, for an API with another form.

A click on a heading sorts by that column, a second click turns the order, and a third takes the
column out of the order. The column of the last click is the first key: the columns of earlier
clicks, and those of `initialSort`, only put records with the same value in order. The arrow of
the first key is the strong one.

An API can take the place of the first record of a page in place of the number of the page
(`?offset=20&limit=10`). Name the two parameters, and the panel sends them:

```js
panel.config = { pagination: { params: { offset: "offset", pageSize: "limit" } } }
```

An API can also give a cursor for the next page, in the `next` of each page: a link with the
cursor in its query, or the cursor itself. Name the parameter, and the panel sends the cursor
back. The user then goes one page on or one page back, because such a list has no page numbers.

```js
panel.config = { pagination: { params: { cursor: "cursor" } } }
```

`pagination.keys.next` names another place for it, such as `meta.after`. It can also be a function
from the response to the cursor, for a cursor that looks like a link. A blank value, or `false`,
tells the panel that this page is the last.

The panel does both by itself when the OpenAPI document lists `offset` or `cursor` and no page
number, as the `LimitOffsetPagination` and the `CursorPagination` of Django REST Framework do.

The Filters button opens the filters. The user adds a filter from a box that lists the fields of
`filterFields`: a click shows them all, and the letters that the user types find one. Each filter
has a button that takes it away. A filter of `pinnedFilters` is there from the start and stays.
A filter that the user added three times (`frequentFilters`) is also there from the start. The
panel keeps this count in the `localStorage` of the browser, under the name of the panel (that of
`urlState`, else the `id` of the element, else the path of the resource). The count holds only
names of fields. The button that takes such a filter away starts its count again. Two users of
one browser share the count, so give the panel a name for each user, or set `frequentFilters:
false`, where that matters.
With `filterPlace: "side"`, a panel of 900 pixels or more shows the filters beside the records, and
a narrower one shows them above the records.

A filter is a list of choices for a field with `options` or a boolean, a date input for a date, and
a text input for the rest. A number or a date can have a range, with two inputs. The panel sends
the two ends as `age_gte=30&age_lte=40` (Rails REST Framework), or under the two parameters that
the API lists for the field (`age__gte`, `age_min`, `created_after` and the like), or under those
of `filterParam`. For a field with a time, the user gives days, and the panel sends the moments at
which they start and end. A field gets a range by default when the API lists the two parameters,
for a date of Rails REST Framework, and for each number and date with `clientSide`. `filter` in
`fieldConfig` decides for one field.

The filter of an association is a list of its records when they fit on one page, and a box that
searches them when there are more. The panel sends the key of the record under the name of the
field (`manager=3`). For a list of associated records, Rails REST Framework gets `teams.id=3`. Give
another name with `filterParam`.

For an API that can do none of this, set `clientSide: true`. The panel then loads every record
once and does the work in the browser.

With `urlState`, the panel keeps its page, order, search, filters and scopes in the address of the
page: `?users.page=2&users.sort=-age&users.search=ali&users.filter.status=online`. A reload, or a
link, then shows the same records. `urlState: true` takes the name from the `id` of the element, and
`urlState: "users"` gives it. The name tells the panels of one page apart, so give each panel a
name of its own: two panels with one name (or with no name) write over each other. The panel
changes the address in place: it adds no entry to the history of the browser. A choice goes by
its value. A choice with a blank value goes by its label, and only a list that filters in the
browser (`clientSide`) reads it. With `showModal`, the address also names the record of the
dialog (see The view of one record, below). A list with cursors keeps no page there, because a cursor is no page that an address
can name.

### Scopes

A scope is a part of the records that the user chooses with one press, such as "Staff" or
"Enabled". The scopes show as a bar of buttons above the records, and the first button, "All",
takes the scope off.

```js
panel.config = {
  scopes: [
    // Sends `?scope=staff`: the API knows the scope by its name.
    "staff",
    { name: "rxg_admins", label: "rXg Admins" },
    // Sets filters, and sends no name: `?enabled=true&age_gte=18`.
    { name: "adults", filters: { enabled: true, age: [18, null] } },
  ],
}
```

A scope with no `filters` sends its name in the parameter of `scopeParam` (`scope`). A name has
no comma: the comma parts the names of a list. A scope with `filters` sets a filter for each
field that it names, with the value as the API takes it. A list of two values, `[from, to]`, is
always a range, and `null` leaves one end open. Only for a field with a fixed set of choices,
a list is a list of choices, and goes to the API as it is. The user gets no filter of these
fields, so that a filter cannot go against a scope: the Filters button does not offer them, and
the address of the page cannot set them. A name in `filters` that is no field is a query
parameter, which the panel sends as it is (a range as `name_gte` and `name_lte`). A blank value
sets nothing.

An entry with a list of `scopes` is a group. The user chooses one scope of a group, or with
`multiple` any number of them, and the scopes of all the groups go into one request. Scopes with
one parameter go together, as `?scope=staff,enabled`.

```js
panel.config = {
  scopes: [
    { name: "kind", label: "Kind", scopes: ["staff", "support"], default: "staff" },
    { name: "state", label: "Only", multiple: true, scopes: ["enabled", "recent"] },
  ],
}
```

| Option of a group | Default        | Meaning                                                                               |
| ----------------- | -------------- | ------------------------------------------------------------------------------------- |
| `scopes`          |                | The scopes: a name, or `{ name, label, filters }`.                                    |
| `name`            | its place      | The name of the group in the address of the page.                                     |
| `label`           | none           | Shows before the scopes.                                                              |
| `multiple`        | `false`        | The user can choose more than one scope.                                              |
| `all`             | not `multiple` | The button that takes every scope off: `true`, or its words. `false`: no such button. |
| `param`           | `scopeParam`   | The query parameter of the scopes of this group that have no filters.                 |
| `default`         | none           | The scope, or the list of scopes, that is on at the start.                            |

A group for one scope with `all: false` always has a scope on: the one of `default`, else the
first. A second press on a scope takes it off, where the group permits that.

With `scopeCounts`, each scope shows the count of its records after its label, as "Staff (12)":

```js
panel.config = { scopes: ["staff", "enabled"], scopeCounts: true }
```

| `scopeCounts`                        | Where the counts come from                                                                      |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `true`                               | The panel asks the API for the list of each scope, and reads the count of its page.             |
| `"scope_counts"`                     | A key of the response of the list: `{ "scope_counts": { "all": 57, "staff": 12 }, … }`.         |
| `{ src: "/api/users/scope_counts" }` | An endpoint that answers with the counts. `key` says where, when they are not at the top level. |

`true` needs no work in the API, and takes one small request for each scope that is off (a page
of one record), after each load of the list. The count is of the list that a press on the scope
shows, with the search, the filters and the scopes of the other groups as they are. An API that
does not count its records, such as one that pages by a cursor, gives no counts. With
`clientSide`, the panel counts in the browser: a scope that only the API knows has no count
until it is on.

A key, or an endpoint, gives the counts by the name of the scope, with `all` for the button
"All". The endpoint gets the search, the filters and the scopes of the list, as the endpoint of a
summary row does. A scope with no count in the answer shows none.

With `clientSide`, the filters of a scope work in the browser, as the filter of the field does
with that value (a text field finds the records that contain the text). A scope that only the
API knows, by its name or by a parameter that is no field, loads the list again.

With `urlState`, the address keeps the scopes that are not those of the start:
`?users.scope=staff`, and `?users.scope.state=enabled,recent` for a group with a name. The first
group with no name is `scope`, and another group with no name goes by its place in the list
(`scope.1`), so give a group a name when the address must stay good as the list changes.

### Summary rows

A summary row is at the foot of the table, and has a value below a column: a sum, an average, a
count. `summary` takes one row, or a list of rows. A panel with no `summary` has no such row.

```js
panel.config = {
  summary: { fields: { balance: "sum", age: "average", is_admin: "count" } },
}
```

The name of a calculation gives its value from the records of the page: `sum`, `average`, `min`,
`max` or `count`. A count is of the values that are not blank, not false and not an empty list,
so the count of a column of checkboxes is the count of the boxes that are on. The value shows as
the column shows its values: the sum of a column of dollars is in dollars, and the last day of a
column of dates is a date. The calculations are in the numbers of JavaScript, which are good for
about 15 digits.

A value of all the records comes from the API. An API can send it with each page, at the top
level of the response, and a cell with a `key` reads it there. A row with `src` asks an endpoint
of its own after each load of the list, and `key` then reads the answer of that endpoint. The
request has the search, the filters and the scopes of the list (not its order or its page), so
the values are of the same records. While the answer for another list is on its way, the row is
empty.

```js
panel.config = {
  summary: [
    // From the records of the page.
    { label: "This page", fields: { balance: "sum" } },
    // From the response of the list: { "count": 57, "totals": { "balance": 119146.76 }, … }
    { label: "All pages", fields: { balance: { key: "totals.balance" } } },
    // From an endpoint: GET /api/users/summary?search=…  →  { "balance": 119146.76, "admins": 12 }
    {
      label: "All records",
      src: "/api/users/summary",
      fields: { balance: true, is_admin: { key: "admins" } },
    },
  ],
}
```

| Option of a row | Meaning                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `fields`        | The cells, by the field of their column.                                                               |
| `label`         | Shows at the start of the row. A row with no label names the calculation in each cell: "sum 1,373.10". |
| `src`           | An endpoint that answers with values of all the records of the list. `key` reads its answer.           |
| `all`           | With `clientSide`: the calculations are of every record of the list, not only of those of the page.    |

A cell is the name of a calculation, `true` (the key that has the name of the field), a function,
or an object:

| Option of a cell | Meaning                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------ |
| `calc`           | The name of a calculation, or `(values, context) => value` with the values of the column in the records.           |
| `key`            | The value is in the response, at this key. The key can be a path, such as `totals.balance`. It goes before `calc`. |
| `label`          | Words before the value. `false`: none.                                                                             |
| `format`         | The format of the value, as `Intl` takes it. `false`: the value as it is. The default is the format of the field.  |
| `render`         | `(value, context) => content`: the content of the cell, from the value.                                            |

A cell that is a function gives all of its content: `(context) => content`. The context has
`records` (those of the page, or with `all` those of the list), `data` (what `key` reads: the
answer of `src`, or else the response of the list), `field`, `panel` and `html`.

```js
import { html } from "data-panels"

panel.config = {
  summary: {
    fields: {
      login: ({ records, data }) => `${records.length} of ${data.count} people`,
      age: { calc: (values) => median(values), label: "median" },
      balance: { calc: "sum", format: { notation: "compact" } },
      is_admin: { key: "totals.admins", render: (value) => html`<b>${value}</b> in all` },
    },
  },
}
```

The label of a row takes the columns before its first value. With no such column, it is above
the first value. A row shows when one of its cells has a column in the table, and the page has
records: a list with no records asks no endpoint. When the endpoint of a row fails, the row says
why, and the panel sends `dp-error`. The file of an export has no summary.

With `live`, a change of one record loads the whole list when a row reads the response of the
list, or has a function: the load of one record does not give those values again.

### Columns

The table has a column for each of the `listFields`, at every width: a narrow panel scrolls its
table sideways. To keep the first columns of a narrow panel the important ones, say which columns
can go, and below which width of the panel:

```js
// All columns on a laptop. Fewer on a tablet, and fewer still on a phone.
panel.config = { hideBelow: { created_at: 1000, balance: 800, age: 500 } }
```

The Columns button is in the heading of the last column of the table, above the actions of the
rows. It is an icon at every width, and it stays in sight when the table scrolls sideways. A
table whose rows have no action keeps that column for the button.

In a narrow panel, each row has all its actions in its More menu: Show, Edit, the extra
actions, and Delete last. So the last column, which stays in sight, is one button wide, and the
values have the rest of the width.

The button opens a list of the columns, where the user hides, shows and moves them. To move a
column, the user drags its row by the handle of three lines, with a mouse or a finger. Escape
puts the column back. The arrow buttons of a row move it from the keyboard. A column that the
width took away has an empty box there: the user checks it to see the column at every width.
The browser keeps the choice in `localStorage`, by the name of the panel (its `urlState` name or
its `id`) or by the path of the resource. Reset gives the columns of the page again. Set
`chooseColumns: false` for a panel with no such button.

### The view of one record

Show opens the detail view of a record below its row. Each value has a row, and a value that is
not there shows as a dim word. These options arrange the view:

```js
panel.config = {
  src: "/api/users",
  // An object makes a section with a title.
  showFields: ["login", "name", { Account: ["is_admin", "balance"] }],
  // The side panel.
  showSide: ["id", "created_at", "updated_at"],
  // A tab for a field that has a panel of records (see Associations, below).
  showTabs: ["emails"],
  // The title of the view, in place of "Show User": a field, or a function of the record.
  showTitle: "name",
}
```

- **Sections.** Each object of `showFields` is a section with a title. The fields before,
  between and after the objects are sections with no title.
- **Side panel.** The fields of `showSide` are beside the sections when the view is wide, and
  below them when it is narrow. The list takes objects too. A section with no title there has
  the title "Meta".
- **Panels of records.** A field with a nested panel has a section of its own below the
  values, with the title of the panel. A section that is one such field gives its title to the
  panel: `{ "Mail addresses": ["emails"] }`.
- **Tabs.** Each field of `showTabs` has a tab, after the tab of the values. The panel of a
  tab asks the API for its records when the user opens the tab. A narrow view has a list in
  the place of the tabs.

A field is in one part of the view: a tab, else the side panel, else a section. A singular
resource shows its record with the same parts.

#### A dialog for one record

```js
panel.config = { src: "/api/users", urlState: "users", showModal: true }
```

With `showModal`, Show opens the record in a large dialog over the page, one record at a time.
Edit in the dialog puts the form there, and a save shows the values again. Escape closes the
form, then the dialog. `showModal: { width: "60em" }` gives the greatest width of the dialog,
and so does the `--dp-show-width` property. The default is `76em`.

With `urlState`, the address of the page names the record of the dialog: `?users.show=7`. A
link with that address opens the record, also when the record is not on the page of the list
that shows: the panel then asks the API for the record. A record below its row is not in the
address. A link opens no record that refuses Show (see `actionPermissionField`).

The messages of the panel show in the dialog while it is open. When the list loads again with
no such record, the dialog keeps the record, and a form in it keeps what the user typed.

### Edit in place

With `inlineEdit`, the user changes one value at a time, with no form. A value that the update
form has shows that it can change when the pointer is over it. A click on it puts its input in its
place, with a button that saves and one that cancels. Enter in an input of one line saves, and
Escape cancels. The write has only that field (with `PUT`, the whole record). This works in the
table, in the detail view and in a singular resource.

```js
panel.config = {
  inlineEdit: true,
  fieldConfig: {
    // A pencil opens the input of this field.
    balance: { inlinePencil: true },
    // The input of this field shows in a dialog, below a warning.
    login: { inlineModal: { message: "The user signs in with this name.", alert: true } },
    // The form is the only way to change this field.
    notes: { inlineEdit: false },
  },
}
```

The three options are independent. Each is an option of the panel, and a field can have its own
answer in `fieldConfig`:

- `inlineEdit` says which values can change in place.
- `inlinePencil` says what opens the input. By default, a click on the value does. With
  `inlinePencil`, a pencil button beside the value does: it is dim until the pointer or the focus
  is on it, and a click on the value does nothing.
- `inlineModal` says where the input shows. By default, it takes the place of the value. With
  `inlineModal`, it shows in a dialog over the page. The option is `true`, or the message of the
  dialog, or `{ message, alert }`. The message is a text, a template of `html`, or a function
  `(record, context) => content`. With `alert`, the message shows as an alert: `true` is a
  warning, and `"info"`, `"success"`, `"warning"` and `"error"` name the kind.

The text of a value can still be selected. A drag of the mouse is no click, and neither is a long
press of a finger, so they open no input. A click on a link or a button inside the value does
the work of that link or button.

The panel has one such input at a time. A click on another value moves the input there, unless
the user changed something in the open input: then that input keeps the focus, until the user
saves or cancels. The row with its Edit form open has no values to click, because the form
changes the same values.

From the keyboard, the Edit button of a row is the way to change its values. A detail view also
has a pencil button for each value, which shows only when it has the focus. After a save or a
cancel, the focus is on the value: Enter or F2 opens its input again.

With `fetchRecord`, the list has only a part of each record. A `PUT` needs the whole record, so
the values of the table do not change in place then: those of the detail view do.

### Actions

The builtin actions are New, Show, Edit, Delete and Refresh. The panel also shows the extra actions
that the API describes. Extra actions go in a menu unless they are `inline`.

```js
panel.config = {
  memberActions: [
    // POST /api/users/{id}/ban
    { name: "ban", confirm: "Ban this user?", danger: true, inline: true },
    // With `selectable`: also a button for all the selected records.
    { name: "archive", batch: true },
    // Or your own code. The returned text is shown to the user.
    { name: "copy", icon: "bolt", run: async ({ record }) => copy(record) },
    // Remove an action that the API describes.
    { name: "promote", hidden: true },
  ],
  collectionActions: [{ name: "export", method: "GET" }],
}
```

An action takes `name`, `label`, `method` (default `POST`), `path` (default: the name), `confirm`,
`danger`, `icon`, `inline`, `hidden`, `batch`, `refresh` (load the records again afterward) and
`run`. The icons are bundled: `plus`, `eye`, `pencil`, `trash`, `refresh`, `pause`, `play`, `online`,
`offline`, `help`,
`filter`, `columns`, `download`, `search`, `more`, `check`, `close`, `up`, `down`, `left`, `right`
and `bolt`.

With `selectable`, the Delete button of the selected records sends one request for each record.
An API that deletes many records in one request gets one: say how in the `deleteMany` endpoint.
The panel sends the keys of the records, as a JSON list, to the URL of the list. Rails REST
Framework with `bulk` works like that, and the panel finds it in the description of the API.

```js
panel.config = {
  selectable: true,
  endpoints: {
    // DELETE /api/users, with the body [1, 2, 3].
    deleteMany: { method: "DELETE" },
    // Or: POST /api/users/remove, with the body { "ids": [1, 2, 3] }.
    deleteMany: { method: "POST", path: "remove", body: (keys) => ({ ids: keys }) },
  },
}
```

`body` gets the keys and the records. `method: false` keeps one request for each record. When the
answer has `records`, and some of them have `errors`, the panel says that those stay.

### Associations

A field can hold another record, or a list of them. Rails REST Framework describes its
associations, so the panel knows them.

An OpenAPI document of a whole API, such as that of drf-spectacular, says only that a key is a
number. There the name of the field tells the panel which resource of the document the key
belongs to: `user` or `user_id` is a record of `/users`, and `teams` or `team_ids` is a list of
records of `/teams`. The rule is careful, because a number such as `order` can be a place in
a list and not a key:

- The key is a whole number or a UUID, and the key of the other resource is of the same kind.
- A number with a limit (`minimum`, `maximum`) is not a key. drf-spectacular gives the limits
  of the column to each number that is no key.
- The API gives the list of the other resource (`GET`), because the panel reads the names of
  its records there.

Set `association: false` for a field that only looks like a key. A column of keys sorts by the
key, not by the name that shows.

A serializer can give a record and take only its key: a read-only `team` beside a write-only
`team_id`, or `teams` beside `team_ids`. In such a document the panel has one input for the
two, that of the record: it shows the record of now, and a write sends the key. For an API
with no such document, say which key the record has, and the field of the key gets no input of
its own:

```js
panel.config = {
  fieldConfig: {
    team: { readonly: false, association: { src: "/api/teams/", param: "team_id" } },
  },
}
```

For another API, or another name, describe the associations in `fieldConfig`:

```js
panel.config = {
  fieldConfig: {
    // Belongs to: the record holds the manager, or only the key of the manager.
    manager: { displayFields: ["login"], association: { src: "/api/users" } },
    // Many to many, with a button that makes a new team from the form.
    teams: { association: { src: "/api/teams", many: true, create: { recordTitle: "Team" } } },
    // Has many: a panel of the user's emails, below the row and in the detail view.
    emails: { association: { src: "/api/emails", foreignKey: "user_id", panel: {} } },
  },
}
```

When no schema gives the type of the field, the column of an association does not sort. Set
`sortable: true` for the field when the API sorts by it.

| Option       | Purpose                                                                                                                                               |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`       | `belongsTo`, `hasOne`, `hasMany` or `habtm`. It sets the defaults of the other options.                                                               |
| `many`       | The field holds a list of records.                                                                                                                    |
| `src`        | The URL of the associated resource.                                                                                                                   |
| `param`      | The key that takes the primary keys in a write, such as `manager_id`. Default: the name of the field. Null: the form does not change the association. |
| `pk`         | The primary key of the associated records. Default `id`.                                                                                              |
| `input`      | How the form edits the association (see below).                                                                                                       |
| `create`     | The configuration of a form for a new associated record. The form opens over the page, and the new record is chosen.                                  |
| `foreignKey` | The field of the associated records that points back to this record.                                                                                  |
| `nestedSrc`  | The URL of a nested resource, such as `/api/users/{id}/emails`.                                                                                       |
| `panel`      | The configuration of a nested panel, with the records of `src` filtered by `foreignKey`, or with the records of `nestedSrc` (see below).              |
| `limit`      | How many records the cell of the table names, before the count of the others. Default 3.                                                              |
| `nested`     | For a subform: `{ param, destroyKey, replace }`.                                                                                                      |
| `form`       | For a subform: the configuration of the associated resource.                                                                                          |

A **nested panel** is a panel of the associated records of one record. An association has one
when it has `nestedSrc`, or `src` and `foreignKey`. Set `panel: false` for none. It shows in
two places:

- In the table, the value of the field is a link: `bob@example.com, bob@work.example +2 more`.
  A click opens the panel below the row, and a second click closes it. With `limit: 0` the
  link is the count alone. When the API does not give the records, the link is the label of
  the field.
- The detail view of the record has the panel in a section below its values, or in a tab
  (see The view of one record, above).

A record that the user makes in a nested panel belongs to the record of the row. The nested
panel starts from what `resources` has for its address (see One configuration for each
resource, above), so it looks as that resource looks in a panel of its own. `panel` goes over
that: `panel: { listFields: ["email"] }`.

A field that the API does not have, and that only opens a panel, is in the table when
`listFields` names it.

An address can take values of the record: `/api/users/{id}/emails`. An address that is one name
(`{emails_url}`) is the URL that the record has. A record with a blank for such a value, or
with no key to filter by, has no nested panel. A panel for an API at another origin gets no
`headers` from its parent or from `defaults`, and sends no CSRF token: give `headers` or `csrf`
in `panel`, or in `resources`.

The form edits an association in one of three ways:

- `input: "list"` gives a dropdown for one record, and checkboxes for many. When the list has more
  than one page, a search box goes with it. This is the default for one record. The user also
  chooses records by default when the API takes the association by its keys and as nested
  records too.
- `input: "search"` gives a search box. The chosen records show as tags. This is the default for
  many records.
- `input: "form"` gives a **subform**: a form for each associated record, in the form of the
  record that holds them. The user can add, change and remove records there, and they go to the
  API in one write with that record. The defaults are those of Rails nested attributes:
  `emails_attributes: [{ id: 3, email: "…" }, { id: 4, _destroy: true }]`. The API must send the
  associated records in full, not only their keys. This is the default when the description of
  the API says that a write takes the association only as nested records and names the fields
  of those records, as Rails REST Framework does for a `has_one` with
  `accepts_nested_attributes_for`.

`nested` says how the records of a subform go in the write. `param` is the key that takes them
(`emails_attributes` for the field `emails`), and `destroyKey` is the key that removes a record
(`_destroy`). `replace: true` is for an API that puts the list of the write in the place of the
list that it has, as a nested serializer of Django REST Framework can: the write then has every
record in full, and a record that is not in it is removed. A write that replaces the record
(`PUT`) has such a list also when the user changed nothing in it.

An error of a record of a subform shows at that record, when the API names the record by its
place in the write: `emails[1].email`, or a list with the errors of each record, as Django REST
Framework gives. Rails names only the field (`emails.email`), unless the association has
`index_errors: :nested_attributes_order`. Without a place, the error is of the record that the
user made or changed, when that is one record. With more, it shows above the records.

A record of a subform can have a subform of its own: set `input: "form"` for a field in the
`form` of the association. The records go in the write inside their record
(`emails_attributes: [{ id: 3, labels_attributes: [{ name: "…" }] }]`), and a record goes only
when it, or a record inside it, changed. A record of a list with `replace` goes in full, with
the lists with `replace` that it has. A form has three levels of subforms at most.

```js
panel.config = {
  fieldConfig: {
    emails: {
      association: {
        input: "form",
        form: {
          fields: ["id", "address", "labels"],
          fieldConfig: {
            labels: {
              association: { kind: "hasMany", input: "form", form: { fields: ["id", "name"] } },
            },
          },
        },
      },
    },
  },
}
```

### Files

A field of the type `file` shows the file of a record as a link, and gets a file input in the
form. With `multiple`, the field holds a list of files. The panel knows such a field from the
attachments that Rails REST Framework describes, from a `binary` format in an OpenAPI document,
and from a file or image field in the metadata of Django REST Framework. For another API, set the
type:

```js
panel.config = {
  fieldConfig: {
    avatar: { type: "file", inputOptions: { accept: "image/*" } },
    scans: { type: "file", multiple: true, upload: "base64" },
  },
}
```

A record gives a file as its address (`"/media/a.png"`), or as an object with a name and an
address: `{ filename, url }` or `{ name, url }`. The object can also have the key that the API
knows the file by (`signed_id` or `id`). The link opens only an `http` or `https` address.

A file that is an image shows above its name in the detail view and in the form. The form also
shows the images that the user chose, below the input. The panel knows an image by its media
type when the object has one (`content_type` or `contentType`), else by the end of its name or
of its address (`.png`, `.jpg`, `.gif`, `.webp`, `.avif`, `.svg` and others). The browser loads
the image from its address as it loads any image of the page, with its cookies and without the
headers of the panel. An image that does not come shows nothing: the link stays. For a field
whose images must not load, set `preview: false`.

`upload` says how a write carries a file that the user chose:

| `upload`      | The write                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------- |
| `"multipart"` | The default. The write goes as the parts of a form (`multipart/form-data`), as Django REST Framework takes it. |
| `"base64"`    | JSON, with the file as a `data:` URL.                                                                          |
| `"rrf"`       | JSON, with the file as `{ io, content_type, filename }`: Rails REST Framework gives it to Active Storage.      |
| a function    | `(file, { field, record }) => value`, or a promise of the value. JSON, with that value for the file.           |

A function can send the file to a store first, and give the key that the store answered:

```js
panel.config = {
  fieldConfig: {
    avatar: { type: "file", upload: async (file) => (await sendToStore(file)).key },
  },
}
```

A write leaves a file alone when the user did not change it. The form has a Remove box beside a
file of the record, and the write then sends `null` for the field. In a list of files, the write
names the files that stay by their keys, then gives the new ones. So a list can lose one file
only when the API gives a key for each file. A write that replaces the record (`PUT`) also names
the files that stay by their keys.

A form of parts is a flat list of texts and files. A null and an empty list each go as one blank
part, so that the API sees the change. `partNames` says how the parts get their names:

| `partNames`  | A list             | The records of a subform                               |
| ------------ | ------------------ | ------------------------------------------------------ |
| `"plain"`    | `tags`, `tags`     | JSON in one part: `emails_attributes`                  |
| `"brackets"` | `tags[]`, `tags[]` | A part for each value: `emails_attributes[0][address]` |

`"plain"` is the default, and it is what Django REST Framework reads. It has no name for a
value of a record inside the write, and Rails and Django REST Framework do not read the part
of JSON: for a form that has a subform and a file, use another `upload`. `"brackets"` gives the
names that Rails, PHP and the parsers that follow them read. An object is then a part for each
of its values too (`address[city]`).

A subform has a file input when the write has a place for the file: as a value of JSON
(`upload: "base64"`, `"rrf"` or a function), or as a part of its own with
`partNames: "brackets"`. With `"multipart"` and plain names, the subform leaves the field out.

drf-spectacular describes a file as a URL, unless its
`COMPONENT_SPLIT_REQUEST` setting is on: set the type in `fieldConfig`, or let the panel read the
`OPTIONS` metadata.

### Rich text

A field of the type `markdown` or `html` holds text with marks. The table shows its first words,
with no marks. The detail view shows the text as the marks say: headings, lists, links, tables.
The form has a text box for the text as the API keeps it, with a **Preview** button.

The panel knows such a field from an OpenAPI document: a string with `format: "markdown"` or
`format: "html"`, a string with `contentMediaType: "text/markdown"` or `"text/html"`, and a text
of Action Text that Rails REST Framework describes (`x-rrf-rich_text`), which is HTML. For another
API, set the type:

```js
panel.config = {
  src: "/api/articles",
  fieldConfig: { body: { type: "markdown" }, notes: { type: "html" } },
}
```

#### The parser of Markdown

The package has no parser of Markdown, and does not depend on one. A page that has loaded
[markdown-it](https://github.com/markdown-it/markdown-it) with its script needs nothing more: the
panel finds `markdownit`, and makes a parser with the settings of markdown-it.

A page with a bundler, or with settings or a parser of its own, gives the parser with the
`markdown` option. It takes a parser of markdown-it (`markdownit()`, not `markdownit` itself),
another thing with a `render(text)` function, or a function that gives the HTML of a text:

```js
import markdownit from "markdown-it"
import { defaults } from "data-panels"

// For each panel of the page.
defaults.markdown = markdownit({ linkify: true })

// For one panel, with another library.
panel.config = { src: "/api/articles", markdown: (text) => marked.parse(text) }
```

With no parser, and with `markdown: false`, Markdown is text: the table and the detail view
show it as it is, and the form has a plain text box. HTML needs no parser.

#### What the page shows

The text of an API is never put in the page as it came, and neither is the HTML that a parser
makes. The panel keeps the elements and the attributes of rich text, and leaves out the others:
scripts, handlers, styles, frames, forms, and addresses that run a script. An element that it
does not know, such as the attachment of Action Text, gives its content.

An address with a scheme must be `http:`, `https:`, `mailto:` or `tel:` for a link, and `http:` or
`https:` for an image. A link does not give the page that it opens a way back to this one.

`cleanHtml(html)` does this work for your own renderers. It gives a `DocumentFragment` that is
safe to put in the page. The class `dp-rich` gives the content the look of rich text:

```js
import markdownit from "markdown-it"
import { cleanHtml, html } from "data-panels"

const parser = markdownit()

panel.config = {
  fieldConfig: {
    summary: {
      render: (record) =>
        html`<div class="dp-rich">${cleanHtml(parser.render(record.summary ?? ""))}</div>`,
    },
  },
}
```

#### The text box and its preview

The input of a rich text is a text box with letters of one width, which holds the Markdown or the
HTML as the API keeps it. **Preview** shows the text as the detail view will show it, and the
same button goes back to the text box. The panel changes nothing in the text.

The panel has no buttons that write the marks, and no editor that shows the text as the reader
sees it. For those, use an editor of another project (see below).

With `inlineEdit`, a rich text opens in a dialog, because a cell of the table has no room for it.
`inlineModal: false` on the field keeps it in the cell.

#### Editors of other projects

A page that has loaded another editor can use that one. The package brings none of them, and does
not depend on them. `editors` names an editor for each type of field, and `editor` names one for
one field:

```js
import { codemirror, tinymce } from "data-panels"
import { EditorView, basicSetup } from "codemirror"
import { markdown } from "@codemirror/lang-markdown"

panel.config = {
  src: "/api/articles",
  editors: {
    html: "trix",
    markdown: codemirror({ EditorView, extensions: [basicSetup, markdown()] }),
  },
  fieldConfig: {
    summary: { editor: tinymce({ plugins: "link lists" }) },
    // The text box of the panel, whatever `editors` says.
    notes: { editor: false },
  },
}
```

| Editor                                       | What the page has                                       | The function takes                                                     |
| -------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------- |
| `"trix"`, `trix(attributes)`                 | The script and the style sheet of Trix.                 | Attributes for the `trix-editor` element.                              |
| `"lexxy"`, `lexxy(attributes)`               | The script and the style sheet of Lexxy.                | Attributes for the `lexxy-editor` element, which are its options.      |
| `"tinymce"`, `tinymce(options)`              | The script of TinyMCE (`tinymce`).                      | The options of `tinymce.init`, such as `license_key`.                  |
| `"quill"`, `quill(options)`                  | The script of Quill 2 (`Quill`), and a style sheet.     | The options of the editor. The default theme is `snow`.                |
| `"codemirror"`, `codemirror(parts)`          | CodeMirror 6 as modules, or the script of CodeMirror 5. | Version 6: `{ EditorView, extensions }`. Version 5: its options.       |
| `lexical({ core, richText, html, history })` | Lexical as modules.                                     | The modules `lexical`, `@lexical/rich-text`, `@lexical/html`, history. |

A name is enough for an editor that makes itself global. CodeMirror 6 and Lexical come as modules
only, so the page gives their parts to the function. A key of `editors` is a type of field:
`markdown`, `html`, or another type of text (`string`, `text`, `json`, `object`, `array`), so
`editors: { json: codemirror(…) }` gives CodeMirror to each field of JSON.

Trix and Lexxy take a file only when the editor has a place to send it to. Give the attribute of
Action Text with `inputOptions`, which go to the element of the editor:

```js
fieldConfig: {
  content: { inputOptions: { "data-direct-upload-url": "/rails/active_storage/direct_uploads" } },
}
```

The upload is the work of the editor and of the scripts of Rails in the page (`@rails/actiontext`
for Trix, `@rails/activestorage` for Lexxy), not of the panel.

An editor of your own is a function. It gets an empty element of the form and the text of the
field, puts the editor there, and tells the panel each change:

```js
import { cleanHtml, editors } from "data-panels"

function box({ host, value, change, id, label }) {
  const element = document.createElement("div")
  element.id = id
  element.contentEditable = "true"
  element.setAttribute("role", "textbox")
  element.setAttribute("aria-label", label)
  element.append(cleanHtml(value))
  element.addEventListener("input", () => change(element.innerHTML))
  host.append(element)

  return { focus: () => element.focus(), destroy: () => element.remove() }
}

panel.config = { editors: { html: box } }
// Or give it a name, for every panel of the page.
editors.box = box
```

| Part of the context | Value                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------- |
| `host`              | An empty element of the form, for the editor.                                                         |
| `value`             | The text of the field when the editor starts.                                                         |
| `change(value)`     | Tells the panel the text of the editor. Call it at each change.                                       |
| `format`            | `"markdown"`, `"html"`, or `"text"` for a field that is no rich text.                                 |
| `id`                | An id for the element that takes the focus. The panel marks that element when the field has an error. |
| `label`             | The name of the field, as text, for `aria-label`.                                                     |
| `attributes`        | `inputOptions` of the field, and `aria-invalid` with `aria-describedby` when the field has an error.  |
| `field`, `record`   | The field, and the record of the form (null for a new record).                                        |
| `panel`             | The element of the panel.                                                                             |

The function can give back `{ focus, destroy }`: a way to put the focus in the editor, and a way to
clean up when the form goes away. The panel sends the text that the editor gave last. The editor is
the one that cleans the HTML that it shows: Trix, Lexxy, TinyMCE and Quill 2 do that, and `cleanHtml`
does it for an editor of your own. When an editor does not start, because the page did not load it,
the panel says so in the console and shows a plain text box with the text.

The demo has a page with each of these editors (`npm run dev`, then **Editors of other projects**
in the menu).

### Live updates

With `live`, the panel keeps a connection to the server, and loads the records again when a
message comes. The page, the order and the open forms stay as they are.

```js
// A WebSocket. Each message says that the records changed.
panel.config = { live: "/ws/users" }

// Action Cable: subscribe to a channel when the connection opens.
panel.config = {
  live: {
    url: "/cable",
    subscribe: { command: "subscribe", identifier: JSON.stringify({ channel: "UsersChannel" }) },
  },
}

// Server-sent events, and only the messages about this resource.
panel.config = {
  live: { url: "/api/events", type: "sse", changed: (data) => data.resource === "users" },
}
```

`live` takes `url`, `type` (`"websocket"` or `"sse"`), `protocols`, `subscribe` (a message, a
list of messages, or a function that gets the socket), `events` (the names of the server-sent
events to hear, beside the events with no name), `withCredentials` (send cookies to an event stream at another origin) and
`changed` (a function from the message to true or false). Without `changed`, every message
counts, except those that only keep the connection alive.

`changed` can also name the one record that changed: it returns `{ id }`, the primary key of the
record. The panel then asks the API for that record only, and puts it in the place of the old
one. With `{ id, record }` the panel sends no request: it takes the record from the message,
which can have only the fields that changed.

```js
// Each message is `{ action, id }`. Only an update is a change of one record.
panel.config = {
  live: {
    url: "/ws/users",
    changed: (data) => (data.action === "update" ? { id: data.id } : true),
  },
}

// The same with Action Cable. What the channel says is in `message`. A message with a type is
// not from the channel, and a ping has a number as its `message`.
panel.config = {
  live: {
    url: "/cable",
    subscribe: { command: "subscribe", identifier: JSON.stringify({ channel: "UsersChannel" }) },
    changed: ({ type, message }) =>
      !type && (message.action === "update" ? { id: message.id } : true),
  },
}
```

- The panel changes only a record that it has: one of the page, or with `clientSide` one of the
  list. It does nothing for another record, so return `true` for a new record and for one that is
  gone: the list loads then.
- In a list that the server sorts and filters, the record stays in its row until the next load.
  With `clientSide`, the browser puts it in its new place.
- The parts of one record that come in one burst add up. If one of those messages has no record,
  the API gives all of it.
- One record loads once at a time. Changes that come during the load give one more load after it.
- More than 5 such records in one burst give one load of the list. So do the changes that come
  during a pause, and a record that the API does not have any more.
- A burst of messages gives one load. A write of the panel loads the records when it ends, so a
  message about that write gives no second load.
- The panel loads the records when the connection opens, unless it opened before the first load:
  a change can come between the two.
- When the connection is lost, the header and the status button say so (see below), and the
  panel connects again: after about 1 second, then after longer waits, up to 30 seconds. When
  the connection is back, the panel loads the records, because it can have missed a message.
- A click on the status button pauses the updates. The changes that come during a pause, or
  while the page is hidden, show when the updates go on.
- The browser sends no `headers` with these connections. Use the cookie of the page, or put a
  token in the URL.

For an API with no such connection, `autoRefreshSeconds` loads the records at an interval, with
the same status button.

### Refresh, and the state of the server

One place has the refresh of the records: the head of the last column of the table, after the
Columns button. A panel with no table (a resource that is one record, or a list that did not
load) has it at the end of its header. A narrow panel has it at the start of the buttons of its
header, before Filters: the head of its last column has room for the Columns button only.

- With no automatic updates, the place has a Refresh button.
- With `autoRefreshSeconds` or `live`, the records load by themselves, so the place has a
  status button and no Refresh button. `canRefresh: true` keeps the Refresh button too, and
  `canRefresh: false` takes it away from every panel. After a load that failed, such a panel
  has the Refresh button until the records load: the next automatic load can be far away.

The status button shows the state of the server by its icon and its color, and says it when
the pointer is over it, with what a click does:

| State                             | A click                                         |
| --------------------------------- | ----------------------------------------------- |
| The server answers.               | Pauses the automatic updates.                   |
| The automatic updates are paused. | Lets them go on, and loads the records at once. |
| The connection of `live` is lost. | Connects now, with no wait.                     |
| The server does not answer.       | Asks the server now, with no wait.              |

A short message beside the button says what the click did.

The server does not answer when a request of the panel fails with no response (no network, or
no server), or with the status 502, 503 or 504 of a proxy. The newest request tells the state:
an answer that comes late, to an older request, changes nothing. Then:

- The status button shows it, and the header says so where it has room. Each try gives no new
  error message.
- The buttons that need the server stop: New, Show, Edit, Delete, the actions, Save, the pages,
  the order and the scopes. An open menu of actions closes, and a question that is open cannot
  be confirmed. With `clientSide`, the pages and the order go on. The records stay, and so does
  an open form with its text. The search and the filters stay too.
- The panel asks again every 5 seconds, or at the interval of `autoRefreshSeconds` when that is
  shorter, and when the browser says that the network is back. Not during a pause: a pause
  stops every request that the panel makes by itself.
- When the server answers, the buttons go on and the header says so for a moment.

The panel sends `dp-connection` with `{ up: false }` and then `{ up: true }`. A panel with no
automatic updates does not follow the state of its server: it says that the request failed,
and the user tries again.

With `live`, the connection for updates can go away with the server. So when it is lost, the
panel loads the records once: the answer tells if the server is there, and the list gets the
changes that the connection would have told. Not during a pause.

A server that gave no answer at the start gave no schema (see `schema`). Each panel then asks
for the schema again before it loads the records, until the server answers.

### Words and locale

The panel says its texts in English. Change any of them with `words`, for another language or
another style: a table with the other text for each English text, as gettext has it.

```js
import { defaults } from "data-panels"

// For every panel of the page. The `words` of one panel go over these.
defaults.words = {
  New: "Neu",
  "New {record}": "{record} anlegen",
  "Deleted {count} records.": ({ count }) =>
    count === 1 ? "1 Eintrag gelöscht." : `${count} Einträge gelöscht.`,
}
defaults.locale = "de-DE"
```

The package has the table of some languages: Arabic (`ar`), Chinese with the simplified
characters (`zh`), French (`fr`), German (`de`), Japanese (`ja`), Portuguese as Brazil writes it
(`pt`) and Spanish (`es`). Give your own words over one of them, if you like.

```js
import { defaults } from "data-panels"
import es from "data-panels/words/es"

defaults.words = { ...es, New: "Alta" }
defaults.locale = "es"
```

A program wrote these tables, and no native speaker has checked them yet. The panel does not set
the direction of the text: for Arabic, set `dir="rtl"` on the page or around the panel.

Each table of the package has every text of the panel, so a copy of one, such as
[`src/words/de.js`](src/words/de.js), is the start of a table for another language. `{name}`
marks a value. An entry can also be a function from the values to the text, for a language with
more than one form. A text with a count has two forms in English ("Deleted 1 record."), and
its entry is by the text for many ("Deleted {count} records."). The panel says the English
text where the table has no entry. It does not tell of an entry for a text that it does not
have: TypeScript does (see below).

`locale` sets the form of numbers and dates, and the order of text. The default is the locale of
the browser.

The labels of the fields and the messages of the API are not in the table. They come from the
API, or from `fieldConfig`.

When the API gives no label, the panel makes one from the name: `last_reviewed_on` and
`lastReviewedOn` become "Last Reviewed On". Some words have a form of their own, so `user_id`
becomes "User ID" and `api_url` becomes "API URL". The panel knows the common ones (ID, UUID, GUID,
URL, API, IP, JSON and more: see `INFLECTIONS` in [`src/core/format.js`](src/core/format.js)). Add
yours with `inflections`, by the word in lower case:

```js
// For every panel of the page: "SKU", "Quantity", and "Os" in place of "OS".
defaults.inflections = { sku: "SKU", qty: "Quantity", os: null }

// For one panel, with none of the words that the panel knows.
panel.config = { inflections: { id: "Id" }, defaultInflections: false }
```

The titles of the panel and of its actions use the same words, when the panel makes them from a
name.

### Theme

Set the `--dp-*` custom properties on `data-panel`, or on any element around it. The defaults use
`light-dark()`, so they follow the `color-scheme` of the page.

```css
:root {
  --dp-accent: rebeccapurple;
  --dp-radius: 0;
}
```

The properties are `--dp-accent`, `--dp-accent-fg`, `--dp-bg`, `--dp-fg`, `--dp-muted`,
`--dp-border`, `--dp-control-border`, `--dp-surface`, `--dp-stripe`, `--dp-hover`, `--dp-danger`,
`--dp-radius`, `--dp-font-family`, `--dp-font-size`, `--dp-search-width` (the width of the
search box, `11em` by default) and `--dp-show-width` (the greatest width of the dialog of a
record, `76em` by default), a `-bg` and `-fg` pair for each of `--dp-info`, `--dp-success`,
`--dp-warning` and `--dp-error`, and `--dp-status-up` and `--dp-status-lost` (the colors of the
status button for a server that answers, and for a lost connection of `live`).

### Element

| Member                | Purpose                                                                                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src`, `singular`     | Attributes and properties.                                                                                                                                      |
| `config`              | A JSON attribute, or a property.                                                                                                                                |
| `refresh()`           | Load the records again.                                                                                                                                         |
| `records`, `selected` | The records on screen, and those that the user selected.                                                                                                        |
| `resource`            | The normalized options, with what the API said.                                                                                                                 |
| `dp-load` event       | After each good load, also of one record: `{ records, page }`.                                                                                                  |
| `dp-change` event     | After a write: `{ action, record }`. An action on several records gives one event, with `records`. A delete of several records gives one event for each record. |
| `dp-error` event      | After a failed load: `{ error }`. Not for each try while the server gives no answer.                                                                            |
| `dp-export` event     | After the panel gave the list as a CSV file: `{ records }`.                                                                                                     |
| `dp-cancel` event     | With `mode: "create"`: the user pressed Cancel.                                                                                                                 |
| `dp-live` event       | With `live`: the connection is `open` or `lost`: `{ state }`.                                                                                                   |
| `dp-connection` event | With automatic updates: the server gives no answer, or answers again: `{ up }`.                                                                                 |

### TypeScript

The package from npm has type declarations, so a page in TypeScript needs nothing more. The tag
gives the element, and the events have their details:

```ts
import "data-panels"
import type { Config } from "data-panels"

const config: Config = { pagination: { pageSize: [10, 25] }, canExport: true }
const panel = document.querySelector("data-panel")!
panel.config = config
panel.addEventListener("dp-load", (event) => console.log(event.detail.records.length))
```

The types of the options are `Config`, `FieldConfig`, `AssociationConfig`, `Action`,
`ScopeConfig`, `ScopeGroupConfig`, `SummaryRowConfig`, `SummaryCellConfig`, `LiveConfig` and
`Words`. An editor of your own is an `EditorMount`, which takes an `EditorContext` and can give an
`EditorHandle`. The compiler refuses an option that the panel does not have, and an entry of
`words` for a text that the panel does not have.

## Browsers

The panel needs a browser from 2024 or later: Chrome 123, Safari 17.5 or Firefox 125. The icons of
a narrow panel also need CSS `@scope`, which Firefox got later. A browser without it shows the
words at every width.

The demo was checked in Chrome, in Firefox 162 and in WebKit 27 (the engine of Safari), at the
width of a desktop and of a phone. The list, a menu, a form and the dark colors were also
checked in Chromium 123 and 128, in Firefox 125 and 128, and in the WebKit builds of that time
(17.4 and 18.0). Firefox 123 opens no menu: it has no popover.

## Another user interface

The parts that do not touch the DOM are a separate entry point, for a different front end:

```js
import { describeOpenAPI, buildResource, parseList, request } from "data-panels/core"
```

## Development

```sh
npm install       # Only for the tests, the formatter, the type check and the demo.
npm run dev       # The demo and a mock API, at http://localhost:8080.
npm test
npm run format
npm run types     # Check the types (see below).
npm run vendor    # Download the pinned Lit bundle again.
npm run editors   # Collect the editors of other projects for the demo again.
npm run test:rrf  # Live tests against Rails REST Framework. Needs Ruby.
npm run test:drf  # Live tests against Django REST Framework. Needs uv.
```

`src/core` has no DOM access and its tests run in plain Node. The element's tests run in
[happy-dom](https://github.com/capricorn86/happy-dom) against the mock API in `dev/mock-api.js`.
The fixtures in `test/fixtures/rrf` are real responses of the Rails REST Framework demo app.
The live tests are in [harness](harness/README.md). [TODO.md](TODO.md) lists what is not done.

Lit is one file, `src/vendor/lit-all.min.js`. The modules of the package import it from
`src/lit.js`, which keeps the warning of that bundle out of the console of the page.

A text that a panel says is in English in the source: `this._t("No records.")`, or `_n` for a
text with a count. Each table of `src/words` has an entry for it. A test finds the texts of the
source and compares the tables with them, so add a new text to each table.

The demo is in `dev`: `index.html` is its first page, and `examples` has a page for each
subject. To add a page, write it there and name it in `dev/pages.js`, which is the menu. A
script with the class `shown` gives one panel its configuration, and the page shows the text of
that script below the panel. A test runs each of those scripts. The Advanced button of the
demo makes each answer of the API late, to show the panels with a slow API, and cuts the
connection, to show them with no server.

Two pages of the demo use other projects: editors (Trix, Lexxy, TinyMCE, Quill, CodeMirror,
Lexical), and the parser markdown-it. They are development dependencies, and the package has
none of them. `npm run dev` collects their files in `dev/vendor/editors`, which is not in git,
and writes the licenses of their packages in a `LICENSES.txt` in each folder. `lexical` and
its parts have the exact version that Lexxy uses, because two copies of Lexical in one page do
not work together.

The types are JSDoc comments in the source. `npm run types` does three things with them: it
checks the source, it writes the declaration files of the package to `types/`, and it compiles
`test/types/use.ts`, a page in TypeScript, against those files. `npm pack` and `npm publish`
write the declaration files again, so they are not in git. Two declaration files are written by
hand: `src/global.d.ts` (the tag and the events) and `src/vendor/lit-all.min.d.ts` (the parts
of Lit that the source uses).

CI runs the formatter check, the type check and the fast tests on each push. From `master`, it
then puts the demo on GitHub Pages. That copy has no server, so its pages run the mock API in
the browser.

To release: give the "Unreleased" part of [CHANGELOG.md](CHANGELOG.md) its version, then

```sh
npm version minor       # Sets the version, and makes the commit and the tag.
npm publish             # Runs the checks and the fast tests first.
git push --follow-tags
```

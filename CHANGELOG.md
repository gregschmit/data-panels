# Changelog

## Unreleased

- One place has the refresh of the records: the head of the last column, after the Columns
  button. It has a Refresh button with no word. With `autoRefreshSeconds` or `live` it has a
  status button in its place, which shows the state of the server, and a click on it pauses
  the automatic updates. The header has no Refresh button and no Pause button any more.
  `canRefresh: true` keeps the Refresh button beside the status button. After a load that
  failed, a panel with automatic updates has the Refresh button until the records load.
- A panel with automatic updates knows when its server gives no answer. It says so, stops the
  buttons that need the server, and asks again until the server answers. It sends
  `dp-connection`. It does not send `dp-error` for each of those tries. The theme has
  `--dp-status-up` and `--dp-status-lost` for the colors of the status button.
- The records load at once when the user ends a pause of the automatic updates.
- A panel that got no answer to its request for the schema asks for the schema again before
  it loads the records, until the server answers. In 0.1.0 such a panel went on with no
  schema until the page loaded again.
- A tooltip, and a menu, stays clear of the scroll bar of the page.
- A narrow panel has Show and a menu with the other actions in each row, in a last column that
  stays in sight and is two buttons wide. The head of that column has the Columns button and
  the button for the refresh. The column takes only the width of its buttons, also in a table
  that is wider than its values.
- A menu item is large enough for a finger in a narrow panel and on a touch screen. A long
  tooltip wraps in a narrow window.
- When the width of a panel changes, the focus stays on the action of the row that had it. It
  goes to the button of the menu of the row when the action goes in that menu.
- A panel with `live` loads its records once when the connection is lost, so it learns when
  its server is down.
- The detail view of a record has a row for each value, with a line between two rows, and a
  dim word in the place of a value that is not there. An object in `showFields` makes a
  section with a title. `showSide` puts fields in a side panel, which is beside the sections
  when the view is wide. A nested panel has a section of its own, with the title of the panel.
- `showTabs` gives a tab to a nested panel. The panel asks for its records when the user opens
  the tab. A narrow view has a list in the place of the tabs.
- `showModal` shows a record in a large dialog, one record at a time. Edit in the dialog puts
  the form there. With `urlState`, the address of the page names the record (`?users.show=7`),
  so a link opens it, also when the record is on another page of the list. `showTitle` gives
  the title of the view: a field, or a function of the record.
- A record of a subform can have a subform of its own, to three levels. The records go in one
  write, each inside its record, and the errors of the API show at the record that they name.
- `partNames: "brackets"` gives the parts of a write that has a file the names that Rails and
  PHP read: `tags[]`, `emails_attributes[0][address]`. A record of a subform can then have a
  file that goes as a part of the form.
- A subform has an input for a file of its records, when the write has a place for the file:
  as a value of JSON (`upload: "base64"`, `"rrf"` or a function), or as a part with
  `partNames: "brackets"`.
- A write that replaces the record (`PUT`) has the records of a subform with `replace` also
  when the user changed none of them. In 0.1.0 the write had the list only after a change.
- A file that is an image shows above its name in the detail view and in the form, and the
  form shows the images that the user chose, below the input. `preview: false` of a field
  leaves the link only.
- A field of the type `markdown` or `html` holds rich text. The table shows its first words,
  and the detail view shows the text with its marks. The panel cleans the HTML before it shows
  it: no script, no handler, no address that runs a script. The panel knows such a field from
  `format` or `contentMediaType` of an OpenAPI document, and from a text of Action Text that
  Rails REST Framework describes. The package exports `cleanHtml`.
- The package has no parser of Markdown. The panel uses markdown-it when the page has loaded
  it, and the `markdown` option gives another parser, or the settings of the page. With no
  parser, Markdown is text.
- The form has a text box for rich text, with the text as the API keeps it and a Preview
  button. With `inlineEdit`, a rich text opens in a dialog.
- `editors` and `editor` of a field put an editor that the page has loaded in the form, in
  place of the input of the panel: `"trix"`, `"lexxy"`, `"tinymce"`, `"quill"`, `"codemirror"`,
  `lexical(…)`, or a function of your own. The package brings none of these editors. The
  demo has a page with each of them.
- `scopeCounts` shows the count of the records of each scope after its label, as Active Admin
  does: `true` asks the API for the smallest page of each scope, a text names a key of the
  response of the list, and `{ src, key }` names an endpoint.
- `summary` gives the table rows at its foot, with a value below a column: `sum`, `average`,
  `min`, `max`, `count`, or a function of the page. A value comes from the records of the
  page, from a key of the response of the list, or from an endpoint of its own (`src`), which
  gets the search, the filters and the scopes of the list. With `clientSide`, a row with `all`
  calculates from every record of the list. `data-panels/core` has `summaryQuery`,
  `buildSummary`, `summaryValue` and `summaryText`.
- `scopes` gives the list a bar of buttons above the records, as Active Admin has them. A
  scope sends its name in the `scope` parameter (`scopeParam`), or it sets filters, and the
  user then gets no filter of those fields. Scopes come in groups: the user chooses one scope
  of a group, or with `multiple` any number, and the groups go together in one request. The
  address of the page keeps the scopes with `urlState`.
- The keys of `words` are the English texts, as gettext has them: `{ "No records.": "…" }`, not
  `{ noRecords: "…" }`. An entry with a key of 0.1.0 changes nothing, so give each entry its
  English text: the tables of `data-panels/words` have them all. A message with a count has
  its entry by the text for many (`"Deleted {count} records."`). The button and the heading of
  the filters have one text, "Filters". The package no longer exports `WORDS`, and
  `data-panels/core` has `phraseCount` for a text with a count.
- A read-only record beside a write-only key (`team` and `team_id`, as a serializer of Django
  REST Framework often has) is one input in the form: that of the record, which sends the key.
  The panel finds the pair in an OpenAPI document of a whole API. A field that is the `param`
  of the association of another field has no input of its own.
- The package no longer writes the warning of the Lit bundle in the console of the page.
- A nested panel opens from the table: the value of an association with a panel is a link
  that names the first records (`limit` of the association, default 3) and counts the others.
  A click opens the panel of those records below the row.
- `resources` is a registry: the configuration of each resource of the API, by its address
  (`defaults.resources = { "/api/emails": { … } }`). Each panel of that address starts from
  it, and so does a nested panel, the form of a new associated record, and a subform.
- The `association` of a field in `fieldConfig` goes over that of `defaults` part by part. In
  0.1.0 it took the place of the whole association.
- `inlineEdit` now works in the table too, and a click on a value opens its input. In 0.1.0 it
  put a pencil beside each value of the detail view. For a pencil, set `inlinePencil`: the
  pencil is dim until the pointer or the focus is on it. A drag that selects text, and a long
  press of a finger, open no input.
- `inlineModal` shows the input of the one value in a dialog, with a message that can be an
  alert.
- A field can have its own `inlineEdit`, `inlinePencil` and `inlineModal` in `fieldConfig`.
- `searchWidth` gives the search box another width, and so does `--dp-search-width` in the
  theme.
- `title: false` gives a panel with no heading. With no description either, the search box is
  at the start of the header, and the buttons stay at its end.
- In a narrow panel, the search box is above the buttons, and the buttons are just above the
  records.
- The words below the list are in lower case: "12 total", "page", "per page".
- The Columns button is in the heading of the last column of the table, as an icon. It is no
  longer with the buttons of the panel.
- The Close button of a view is an icon with no text. Its name shows when the pointer is on
  it.
- The button that opens the filters is named "Filters". The tables of words for the other
  languages name it with their word for the filters too.
- Live updates can change one record: `changed` of the `live` option returns `{ id }`, and the
  panel loads only that record. With `{ id, record }` it sends no request.
- Delete the selected records with one request, for an API that can (`endpoints.deleteMany`).
  The panel finds the request of Rails REST Framework with `bulk` by itself.
- An error that names the field of a subform but not the record, as Rails gives by default,
  shows at the record that the user made or changed, when that is one record.
- Tables of words for Arabic, Chinese, French, German, Japanese, Portuguese and Spanish
  (`data-panels/words/es`).
- In an OpenAPI document of a whole API, such as that of drf-spectacular, the panel finds the
  resource of a field that holds keys by the name of the field (`user`, `team_ids`). It shows
  the records in place of the keys, and the form lets the user choose them.
- A field has its type when the schema keeps the type one level down: beside a null in `anyOf`
  (Pydantic, FastAPI), or alone in `allOf`. Such a field was text before.
- A column of an association sorts when the schema says that its values are keys.
- Type declarations for a page in TypeScript: the options (`Config`), the element behind the
  `data-panel` tag, and the details of its events.
- File inputs: a field of the type `file` shows its files as links, and the form has an input
  for them, with a box that removes a file of the record. `upload` says how a write carries a
  file: as a part of a form, as a `data:` URL, as Rails REST Framework takes it for Active
  Storage, or as what a function of the page gives. The panel knows the attachments of Rails
  REST Framework, a `binary` format in OpenAPI, and the file fields of Django REST Framework.
  It also reads the form of a write (`multipart/form-data`) that stands beside its JSON.
- The panel reads the words that stand beside a `$ref` in OpenAPI 3.1, such as a title or
  `readOnly`.
- In the list of the Columns button, a drag of the handle of a row moves the column.
- The description stands below the title, so the search box and the buttons stay just above the
  table.
- The arrows of a column that sorts stand at the end of the heading, and they are wider.
- `pinnedFilters: false` pins no filter. The panel failed with it before.
- A label that is a template gives its text to the names of the inputs and the buttons of its
  field. Such a name was "[object Object]" before.
- The `headers` of `defaults` do not go to a nested panel, or to the form of a new associated
  record, of an API at another origin. Give such a panel its own `headers`. Such a panel sends
  no CSRF token either, unless its own configuration has `csrf`.
- A record makes no nested panel when a value that the address needs is blank, or when it has
  no key to filter by. Such a panel read another address, or the records of every owner.
- `association: { param: null }` keeps the form from a change of an association that the schema
  describes.

## 0.1.0 - 2027-01-01

The first version for use. Version 0.0.1 only held the name on npm.

- `<data-panel>` lists, shows, creates, updates and deletes the records of a resource. The
  resource can be a list (`/api/users`) or one record (`/api/account`).
- The panel reads the description that the API gives of itself: an OpenAPI document (Rails REST
  Framework, drf-spectacular) or the `OPTIONS` metadata of Django REST Framework. It also works
  with no description, from the configuration or from the first record.
- The description that the API gives of the resource shows below the title (`description`).
- Sort, search, filter and page, on the server or in the browser (`clientSide`). Pages by a
  number, by an offset or by a cursor (`pagination.params`).
- Filters that the user adds from a list of the fields, pinned filters, filters that show from
  the start when the user adds them often, ranges for numbers and dates, a choice of the records
  of an association, and a place beside the records for a wide panel (`filterPlace`).
- Keep the page, the order, the search and the filters in the address of the page (`urlState`).
- Export the list as a CSV file (`canExport`).
- Extra actions on a record, on the selected records and on the collection, with a question
  first when the action asks for one.
- Associations: a list, an input that searches, a subform, and a nested panel. An association
  that the API takes only as nested records, with fields that the API names, gets a subform by
  itself.
- Edit one field at a time in the detail view (`inlineEdit`).
- The keyboard of a phone for an email address or a URL, and a hidden input for a password, when
  the API describes a text as one.
- Load the record for Show and Edit when the list leaves fields out (`fetchRecord`).
- Live updates over a WebSocket or server-sent events (`live`), and a load at an interval
  (`autoRefreshSeconds`). The user can pause both.
- Icons in place of words when the panel is narrow. The table stays a table, and scrolls
  sideways.
- Columns that a narrow panel leaves out (`hideBelow`), and a Columns button with which the user
  hides, shows and moves the columns (`chooseColumns`).
- A theme of `--dp-*` custom properties, for light and dark pages.
- Every word of the panel from one table (`words`), and a `locale` for numbers and dates.
- Labels from the names of the fields, with words such as ID, UUID and URL in their own form
  (`inflections`).

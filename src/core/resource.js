// Turn the developer's configuration, plus what the API says about itself, into one normalized
// description of a resource. The element layer renders from that description only.

import { humanize, INFLECTIONS, linkUrl } from "./format.js"
import { normalizeLive } from "./live.js"
import { buildSummary } from "./summary.js"
import { phrase } from "./words.js"

/** @typedef {import("./openapi.js").FieldType} FieldType */
/** @typedef {import("./openapi.js").Option} Option */
/** @typedef {import("./openapi.js").ResourceSchema} ResourceSchema */

/**
 * How a field relates its record to other records. The developer writes this in
 * `fieldConfig.<name>.association`. A schema can supply `many`, `param`, `pk` and `src`.
 *
 * @typedef {object} Association
 * @property {"belongsTo"|"hasOne"|"hasMany"|"habtm"|null} kind  Sets the defaults below.
 * @property {boolean} many  The field holds a list of records.
 * @property {string} pk  The primary key of the associated records.
 * @property {string|null} param  The key that takes the primary keys in a write, such as
 *   `manager_id` or `movie_ids`. Null: the form cannot change the association.
 * @property {string|null} src  The URL of the associated resource.
 * @property {boolean} select  The form lets the user choose from the records at `src`.
 * @property {"list"|"search"|"form"} input  How a form edits the association.
 *   `"list"`: the user chooses from a list of the records at `src` (a dropdown for one record,
 *   checkboxes for many). This is the default for one record.
 *   `"search"`: the user searches the records at `src`, and chooses from the results. This is
 *   the default for many records.
 *   `"form"`: the form of this record holds a form for each associated record (a subform). The
 *   user can add, change and remove them there, and they go to the API with this record. The
 *   API must send the associated records, not only their keys.
 * @property {NestedWrite|null} nested  With a subform: how the associated records go in a write.
 * @property {Record<string, *>|null} form  With a subform: the configuration of the associated
 *   resource,
 *   such as `createFields`, `updateFields`, `fieldConfig` and `recordTitle`. With `src`, the API
 *   describes that resource.
 * @property {string[]|null} fields  The fields of an associated record that the API gives, when
 *   its description says so. A subform with no `src` has these fields.
 * @property {Record<string, *>|null} create  The form lets the user make a new associated
 *   record. The
 *   object is the configuration of that form's panel.
 * @property {string|null} foreignKey  The field of the associated records that points back to
 *   this record. With `src`, it gives a nested panel: `src` filtered by this record. The forms of
 *   a nested panel and of a subform do not ask for it.
 * @property {string|null} nestedSrc  The URL of a nested resource, such as
 *   `/api/users/{id}/emails`. Gives a nested panel.
 * @property {Record<string, *>|null} panel  The configuration of the nested panel, or null for
 *   no nested panel. The detail view shows the panel. In the table, the value of the field is a
 *   link that opens the panel below the row.
 * @property {number} limit  The number of associated records that a cell of the table names.
 *   The cell counts the rest. The default is 3.
 */

/**
 * How the records of a subform go to the API, in a write of the record that holds them.
 *
 * @typedef {object} NestedWrite
 * @property {string} param  The key that takes the records. The default is the name that Rails
 *   gives it: `emails_attributes` for the field `emails`.
 * @property {string|null} destroyKey  A record with its primary key and this key set to true is
 *   removed. The default is `_destroy`. Null: the API has no such key.
 * @property {boolean} replace  The write replaces the list: it has every record in full, and a
 *   record that is not in it is removed. The default is false: the write has only the records
 *   that changed.
 */

/**
 * One field of a record, ready to render.
 *
 * @typedef {object} Field
 * @property {string} name
 * @property {string} label
 * @property {FieldType} type
 * @property {boolean} readonly  Not shown in forms.
 * @property {boolean} writeOnly  Not shown in the table or the detail view.
 * @property {boolean} required
 * @property {boolean} sortable
 * @property {Option[]|null} options  The permitted values, when the field has a fixed set.
 * @property {boolean} multiple  The value is a list of options, or of files.
 * @property {"multipart"|"base64"|"rrf"|((file: File, context: {field: Field,
 *   record: Record<string, *>|null}) => *)|null} upload  For a file: the form that the API takes
 *   it in.
 *   `"multipart"`: a write with a file goes as the parts of a form, not as JSON.
 *   `"base64"`: the file goes in the JSON as a `data:` URL.
 *   `"rrf"`: the file goes in the JSON as Rails REST Framework takes it for Active Storage.
 *   A function gives the value to send for a file, or a promise of it. It can send the file to
 *   a store first, and give the key that the store answered.
 * @property {boolean} preview  For a file: an image shows, in the detail view and in the form.
 * @property {*} default  The value that a new record's form starts with.
 * @property {*} serverDefault  The value that the server gives a new record by itself.
 * @property {*} format  Options for the formatter of the field's type.
 * @property {Record<string, *>|null} inputOptions  Extra attributes for the form input.
 * @property {"value"|"range"} filter  The filter takes one value, or the two ends of a range.
 * @property {string|string[]|null} filterParam  The query parameter of this field's filter. For
 *   a range: the parameters of its two ends.
 * @property {string[]|null} displayFields  For an association: the sub-fields to show.
 * @property {Association|null} association
 * @property {Function|null} render  `(record, context) => content` for the table and detail view.
 * @property {Function|null} renderShow  Same, for the detail view only.
 * @property {Function|null} renderInput  `(context) => content` for the form.
 * @property {string|import("../elements/editors.js").EditorMount|null} editor  The editor of the text
 *   of the field, in place of the input of the panel: a name of `editors`, or a function that
 *   puts an editor in the page.
 * @property {boolean} inlineEdit  The user can change the value in place. See `inlineEdit` in
 *   `DEFAULTS`.
 * @property {boolean} inlinePencil  A pencil button opens the input of `inlineEdit`.
 * @property {InlineModal|null} inlineModal  The input of `inlineEdit` shows in a dialog.
 */

/**
 * What the dialog of `inlineModal` says above the input: a text, a template of `html`, or a
 * function of the record that gives one of those.
 *
 * @typedef {string|{strings: TemplateStringsArray, values: unknown[]}|((
 *   record: Record<string, *>, context: *) => Content)} InlineMessage
 */

/**
 * The dialog that holds the input of one field.
 *
 * @typedef {object} InlineModal
 * @property {InlineMessage|null} message
 * @property {"info"|"success"|"warning"|"error"|null} alert  The message shows as an alert of
 *   this kind.
 */

/**
 * `inlineModal` as the page gives it: true, the message, or the message with the kind of its
 * alert (true: a warning).
 *
 * @typedef {boolean|InlineMessage|{message?: InlineMessage,
 *   alert?: boolean|"info"|"success"|"warning"|"error"}} InlineModalConfig
 */

/**
 * A list of field names for a form, or for the detail view. An object makes a named group:
 * `{ Contact: ["email"] }`.
 *
 * @typedef {Array<string|Record<string, FieldList>>} FieldList
 */

/**
 * A part of the detail view: fields below a title.
 *
 * @typedef {object} ShowSection
 * @property {string|null} title  Null for the fields outside a group.
 * @property {string[]} fields
 */

/**
 * What can show in the panel: a text, a number, a template of `html`, a node, or a list of
 * those.
 *
 * @typedef {*} Content
 */

/**
 * The options of one field, in `fieldConfig`.
 *
 * @typedef {object} FieldConfig
 * @property {string} [label]  The column heading and the input label.
 * @property {FieldType} [type]
 * @property {Option[]} [options]  The permitted values: `[{ value, label }]`.
 * @property {boolean} [multiple]  The value is a list of options, or of files.
 * @property {Field["upload"]} [upload]  For a file: the form that the API takes it in.
 * @property {boolean} [preview]  For a file: false shows an image as a link only, with no
 *   picture of it.
 * @property {Record<string, *>} [format]  `Intl` options for a number, a date or a time. For a
 *   boolean: `{ style, true, false, null }`.
 * @property {boolean} [readonly]  Not in the forms.
 * @property {boolean} [writeOnly]  Not in the table and not in the detail view.
 * @property {boolean} [required]
 * @property {boolean} [sortable]
 * @property {*} [default]  The value that the form of a new record starts with.
 * @property {"value"|"range"} [filter]  `"range"` for a filter with two ends.
 * @property {string|[string, string]} [filterParam]  The query parameter of the filter. For a
 *   range: the parameters of its two ends.
 * @property {Record<string, *>} [inputOptions]  Extra attributes for the input.
 * @property {string[]} [displayFields]  For an associated record: the fields that name it.
 * @property {AssociationConfig|false} [association]  How the field relates to other records.
 *   False: the field is no association, whatever the API says.
 * @property {(record: Record<string, *>, context: *) => Content} [render]  For the table and
 *   the detail view.
 * @property {(record: Record<string, *>, context: *) => Content} [renderShow]  For the detail
 *   view only.
 * @property {(context: *) => Content} [renderInput]  For the form.
 * @property {string|import("../elements/editors.js").EditorMount|false} [editor]  The editor of the
 *   text of this field (see the `editors` option). False: the input of the panel.
 * @property {boolean} [inlineEdit]  The answer of this field to `inlineEdit` of the panel.
 * @property {boolean} [inlinePencil]  The answer of this field to `inlinePencil` of the panel.
 * @property {InlineModalConfig} [inlineModal]  The answer of this field to `inlineModal` of
 *   the panel.
 */

/**
 * The `association` option of a field (see `Association`).
 *
 * @typedef {object} AssociationConfig
 * @property {"belongsTo"|"hasOne"|"hasMany"|"habtm"} [kind]  Sets the defaults of the other
 *   options.
 * @property {boolean} [many]  The field holds a list of records.
 * @property {string} [src]  The URL of the associated resource.
 * @property {string|null} [param]  The key that takes the primary keys in a write, such as
 *   `manager_id`. Null: the form cannot change the association.
 * @property {string} [pk]  The primary key of the associated records. Default `id`.
 * @property {boolean} [select]  The form lets the user choose from the records at `src`.
 * @property {"list"|"search"|"form"} [input]  How the form edits the association.
 * @property {Config|boolean} [create]  The form lets the user make a new associated record. An
 *   object is the configuration of the panel of that form.
 * @property {string} [foreignKey]  The field of the associated records that points back to
 *   this record.
 * @property {string} [nestedSrc]  The URL of a nested resource, such as
 *   `/api/users/{id}/emails`.
 * @property {Config|boolean} [panel]  A panel of the associated records: in the detail view,
 *   and below a row of the table, where the value of the field is a link that opens it. An
 *   object is its configuration. False: no such panel.
 * @property {number} [limit]  The number of associated records that a cell of the table names.
 *   The cell counts the rest. Default 3.
 * @property {Partial<NestedWrite>} [nested]  With a subform: how the records go in a write.
 * @property {Config} [form]  With a subform: the configuration of the associated resource.
 */

/**
 * An action beside the builtin ones. The developer adds these, and a schema can list more.
 *
 * @typedef {object} Action
 * @property {string} name
 * @property {string} [label]
 * @property {string} [method]  Default `POST`.
 * @property {string} [path]  Path under the record or collection URL. Default: the name.
 * @property {string} [confirm]  Ask this question first.
 * @property {boolean} [danger]
 * @property {string} [icon]  The name of a bundled icon.
 * @property {boolean} [inline]  Show the action as its own button, not in the menu.
 * @property {boolean} [hidden]  Remove an action that the schema lists.
 * @property {boolean} [batch]  A member action that also works on the selected records.
 * @property {boolean} [refresh]  Load the records again after the action. Default: true, but
 *   false for a `GET`.
 * @property {(context: {record: Record<string, *>|null, records: Record<string, *>[],
 *   panel: import("../elements/data-panel.js").DataPanel}) => *} [run]  Replaces the request. `record` is the one record of the
 *   action, or null. The action can give a message for the user, or a promise of one.
 */

/**
 * A part of the records that the user can choose with one press, such as "Staff".
 *
 * @typedef {object} ScopeConfig
 * @property {string} name  What the scope parameter gets, and the name of the scope in the
 *   address of the page. It has no comma.
 * @property {string} [label]  Default: made from the name.
 * @property {Record<string, *>} [filters]  The filters that the scope sets, by field, with
 *   values as the API takes them. A range takes `[from, to]`. A name that is no field is a
 *   query parameter (and `[from, to]` makes `name_gte` and `name_lte` of it). For a field with
 *   a fixed set of choices, a list is a list of choices, which goes to the API as it is. A
 *   scope with filters sends no scope parameter, and the user gets no filter of these fields.
 */

/**
 * Scopes that go together. The user chooses one of them, or with `multiple` any number.
 *
 * @typedef {object} ScopeGroupConfig
 * @property {Array<string|ScopeConfig>} scopes  A text is the name of a scope.
 * @property {string} [name]  The name of the group in the address of the page.
 * @property {string} [label]  Shows before the scopes.
 * @property {boolean} [multiple]  The user can choose more than one scope.
 * @property {boolean|string} [all]  The choice that takes every scope off. A text gives its
 *   words. False: the group has no such choice, and without `multiple` one scope is always on.
 *   Default: true without `multiple`.
 * @property {string} [param]  The query parameter of the scopes that have no filters.
 *   Default: the `scopeParam` option.
 * @property {string|string[]} [default]  The scopes that are on at the start.
 */

/**
 * @typedef {object} Scope
 * @property {string} name
 * @property {string} label
 * @property {Record<string, *>|null} filters  As the page gave them. Null: the scope sends
 *   its name.
 */

/**
 * @typedef {object} ScopeGroup
 * @property {string} key  Names the group in the state of the list, and in the address.
 * @property {string} label
 * @property {boolean} multiple
 * @property {string|null} all  The words of the choice that takes every scope off.
 * @property {string} param
 * @property {string[]} initial  The names of the scopes that are on at the start.
 * @property {Scope[]} scopes
 */

/**
 * Everything the developer can set. Unknown keys are reported with a console warning.
 */
export const DEFAULTS = {
  /** URL of the resource. A query string becomes a fixed filter. */
  src: "",
  /**
   * True for a resource that is one record, such as `/api/account`. Null: decide from the API.
   *
   * @type {boolean|null}
   */
  singular: null,
  /**
   * An OpenAPI document, the URL of one, or false. Default: ask `src` with `OPTIONS`.
   *
   * @type {Record<string, *>|string|false|null|undefined}
   */
  schema: undefined,
  /**
   * `panel` for the full panel. `create` for only the form of a new record.
   *
   * @type {"panel"|"create"}
   */
  mode: "panel",
  /**
   * The primary key. Default: what the API says, else `id`.
   *
   * @type {string|null}
   */
  pkField: null,
  /**
   * The name of the panel. Default: from the API, else from the last part of `src`. False, or a
   * blank text: the panel has no name above it.
   *
   * @type {string|false|null}
   */
  title: null,
  /**
   * The name of one record, as in "New User". Default: from the API, else "Record".
   *
   * @type {string|null}
   */
  recordTitle: null,
  /**
   * Text, or a template, below the title. Null: what the API says of the resource. False:
   * nothing.
   *
   * @type {Content}
   */
  description: null,
  /**
   * Text, or a template, shown by the Help action.
   *
   * @type {Content}
   */
  help: null,
  /**
   * Other words for the panel, by the English text: `{ New: "Add" }`. A table of `src/words`
   * has every text.
   *
   * @type {import("./words.js").Words}
   */
  words: {},
  /**
   * The locale of numbers, of dates and of the order of text, such as `de-DE`. Default: that
   * of the browser.
   *
   * @type {string|null}
   */
  locale: null,
  /**
   * The words of a name that get a form of their own in a label, by the word in lower case:
   * `{ sku: "SKU" }`. They add to `INFLECTIONS` in `format.js`. A word with `null` has no form
   * of its own.
   *
   * @type {Record<string, string|null>}
   */
  inflections: {},
  /** False: only the words of `inflections` have a form of their own. */
  defaultInflections: true,
  /**
   * A registry: the configuration of each resource of the API, by its address, such as
   * `{ "/api/emails": { recordTitle: "Email" } }`. A panel of that address starts from it, and
   * so does each panel that a panel makes for an association. `{id}` in an address stands for
   * any one part of a path: `/api/users/{id}/emails`.
   *
   * @type {Record<string, Record<string, *>>}
   */
  resources: {},

  /**
   * The names of the fields, in order. Default: from the API, else from the first record.
   *
   * @type {string[]|null}
   */
  fields: null,
  /**
   * Options by the name of the field.
   *
   * @type {Record<string, FieldConfig>}
   */
  fieldConfig: {},
  /**
   * The columns of the table. Default: `fields`.
   *
   * @type {string[]|null}
   */
  listFields: null,
  /**
   * The fields of the detail view. Default: `fields`. An object makes a section with a title:
   * `{ Contact: ["email"] }`.
   *
   * @type {FieldList|null}
   */
  showFields: null,
  /**
   * The fields of the side panel of the detail view, which is beside the other fields on a
   * wide screen: `["created_at", "updated_at"]`. An object makes a section with a title.
   *
   * @type {FieldList|null}
   */
  showSide: null,
  /**
   * The fields that have a tab in the detail view, after the tab of the other fields. Each
   * must have a nested panel (see `panel` of an association).
   *
   * @type {string[]|null}
   */
  showTabs: null,
  /**
   * The title of the detail view of a record: the name of a field, or a function of the
   * record. Default: "Show" and `recordTitle`.
   *
   * @type {string|((record: Record<string, *>) => string)|null}
   */
  showTitle: null,
  /**
   * Show a record in a large dialog, one record at a time, in place of the view below its
   * row. With `urlState`, the address of the page keeps the record, so that a link opens it.
   * True, or `{ width }`: the greatest width of the dialog, as a length of CSS.
   *
   * @type {boolean|{width?: string}}
   */
  showModal: false,
  /**
   * The fields of the form of a new record. Default: those that the API takes.
   *
   * @type {FieldList|null}
   */
  createFields: null,
  /**
   * The fields of the form of a record. Default: those that the API takes.
   *
   * @type {FieldList|null}
   */
  updateFields: null,
  /**
   * Renderers by field type: `{ boolean: (value, context) => content }`.
   *
   * @type {Record<string, (value: *, context: *) => Content>}
   */
  renderers: {},
  /**
   * Editors by field type, in place of the input of the panel: `{ html: "trix" }`. A value is
   * a name of `editors` (`"trix"`, `"lexxy"`, `"tinymce"`, `"quill"`, `"codemirror"`), for an
   * editor that the page has loaded, or a function that puts an editor in the page.
   *
   * @type {Record<string, string|import("../elements/editors.js").EditorMount>}
   */
  editors: {},
  /**
   * The parser of Markdown, which the package does not bring: a function of the text that
   * gives HTML, or a thing with such a function as its `render` (a parser of markdown-it).
   * The panel cleans the HTML. Not set: markdown-it, when the page has loaded it. With no
   * parser, and with false, Markdown is text.
   *
   * @type {((text: string) => string)|{render: (text: string) => string}|false|null}
   */
  markdown: null,

  canShow: true,
  canCreate: true,
  canUpdate: true,
  canDelete: true,
  /**
   * Show a Refresh button. Default: only when the records do not load by themselves (see
   * `autoRefreshSeconds` and `live`).
   *
   * @type {boolean|null}
   */
  canRefresh: null,
  /** Show an Export button, which gives the list as a CSV file. */
  canExport: false,
  /**
   * The fields of the CSV file. Null: those of the list.
   *
   * @type {string[]|null}
   */
  exportFields: null,
  /** A record can refuse an action with a false value in this field, e.g. `can_update?`. */
  actionPermissionField: "can_$action?",
  /** @type {Action[]} */
  collectionActions: [],
  /** @type {Action[]} */
  memberActions: [],
  /** Show the extra actions that the schema lists. */
  discoverActions: true,
  /**
   * Ask the user before a delete, and before an action with `confirm`:
   * `(message, { action, records, panel }) => boolean`, or a promise of one. Default: a dialog
   * of the panel.
   *
   * @type {((message: string, context: {action: string, records: Record<string, *>[],
   *   panel: import("../elements/data-panel.js").DataPanel}) => boolean|Promise<boolean>)|null}
   */
  confirm: null,
  /**
   * Edit one field at a time, in the table and in the detail view: a click on a value opens
   * its input. A field can have its own answer in `fieldConfig`.
   */
  inlineEdit: false,
  /**
   * Open the input of `inlineEdit` with a pencil button beside the value, and not with a click
   * on the value. A field can have its own answer in `fieldConfig`.
   */
  inlinePencil: false,
  /**
   * Show the input of `inlineEdit` in a dialog over the page, and not in the place of the
   * value. A text is the message of the dialog. `{ message, alert }` shows the message as an
   * alert: `alert` is true (a warning) or the kind of the alert. A field can have its own
   * answer in `fieldConfig`.
   *
   * @type {InlineModalConfig}
   */
  inlineModal: false,
  /** Give each row a checkbox, to delete (or act on) several records at once. */
  selectable: false,
  /** Ask the API for the record when the user opens Show or Edit, for a list that leaves
   * fields out. */
  fetchRecord: false,

  /** How to do each write. `path` goes after the URL of the record (of the list, for create). */
  endpoints: {
    create: { method: "POST", path: "" },
    /**
     * A null method means `PATCH`, or `PUT` when the schema has no `PATCH`.
     *
     * @type {{method: string|null, path: string}}
     */
    update: { method: null, path: "" },
    delete: { method: "DELETE", path: "" },
    /**
     * One request to the list, for all the selected records. A null method means what the
     * schema says, and with no such words one request for each record. `body` is a function
     * from the keys and the records to what the request sends: by default, the list of the keys.
     *
     * False: always one request for each record.
     *
     * @type {{method: string|false|null, path: string,
     *   body: ((keys: *[], records: Record<string, *>[]) => *)|null}}
     */
    deleteMany: { method: null, path: "", body: null },
  },
  /**
   * Fixed values for each new record. A nested panel uses this to point at its parent.
   *
   * @type {Record<string, *>}
   */
  createValues: {},

  /**
   * Extra query parameters for the list request.
   *
   * @type {Record<string, *>}
   */
  query: {},
  /**
   * Extra request headers: an object, or `({ url, method }) => object`. Only the origin of
   * `src` gets them.
   *
   * @type {Record<string, string>|((request: {url: string, method: string}) => Record<string, string>)|null}
   */
  headers: null,
  /** Send the CSRF token of a Rails or Django page with same-origin writes. */
  csrf: true,
  /**
   * A replacement for `fetch`.
   *
   * @type {typeof fetch|null}
   */
  fetch: null,
  /**
   * The names of the parts of a write that has a file (`multipart/form-data`). `"plain"`: a
   * list repeats its name, and the records of a subform go as JSON in one part. `"brackets"`:
   * the names that Rails and PHP read, such as `tags[]` and `emails_attributes[0][scan]`. A
   * record of a subform can then have a file.
   *
   * @type {"plain"|"brackets"}
   */
  partNames: "plain",
  /** Where an error response keeps the errors by field, when they are not at the top level. */
  errorsKey: "errors",
  /** Where an error response keeps errors that belong to no field. */
  nonFieldErrorKeys: ["base", "non_field_errors", "root"],

  /** Load every record once, then sort, search, filter and page in the browser. */
  clientSide: false,
  /**
   * Null: yes when the schema says that the API can sort, or with `clientSide`.
   *
   * @type {boolean|null}
   */
  sortable: null,
  /**
   * The parameter that takes `name,-age`. Or a function from the sort keys
   * (`[{ field, desc }]`) to parameters, for an API with another form.
   *
   * @type {string|((sort: Array<{field: string, desc: boolean}>) => Record<string, *>)}
   */
  sortParam: "ordering",
  initialSort: "",
  /**
   * Show a search box. Null: yes when the schema says that the API can search.
   *
   * @type {boolean|null}
   */
  searchable: null,
  searchParam: "search",
  /**
   * The width of the search box: a CSS width (`"24em"`, `"40%"`), or a number of pixels. Null:
   * the width of the theme (`--dp-search-width`). A narrow panel gives the box a line of its
   * own at any width.
   *
   * @type {string|number|null}
   */
  searchWidth: null,
  /**
   * The fields that the user can filter by. Null: those that the schema names as parameters.
   *
   * @type {string[]|null}
   */
  filterFields: null,
  /**
   * The filters that show without a choice of the user: a list of fields, or `true` for all.
   * False, or null: none.
   *
   * @type {string[]|boolean|null}
   */
  pinnedFilters: null,
  /**
   * Where the filters show: `top`, or `side` (beside the records, when the panel is wide).
   *
   * @type {"top"|"side"}
   */
  filterPlace: "top",
  /**
   * A filter that the user added this many times shows from the start, in this browser. The
   * panel keeps the count in `localStorage`. False: no count.
   *
   * @type {number|false}
   */
  frequentFilters: 3,
  /**
   * Parts of the records that the user chooses with one press each: a list of scopes (one
   * group), or a list of groups. See `ScopeConfig` and `ScopeGroupConfig`.
   *
   * @type {Array<string|ScopeConfig|ScopeGroupConfig>|null}
   */
  scopes: null,
  /** The parameter that takes the names of the scopes: `staff`, or `staff,enabled`. */
  scopeParam: "scope",
  /**
   * Show the count of the records of each scope, after its label. True: the panel asks the
   * API for the list of each scope, and reads the count of its smallest page. A text: the key
   * of the response of the list that has the counts, by the name of the scope (and `all`).
   * `{ src, key }`: an endpoint that answers with the counts (at `key`, when it has one).
   *
   * @type {boolean|string|{src?: string, key?: string}}
   */
  scopeCounts: false,
  /**
   * Rows at the foot of the table, with a value below a column, such as a sum: one row, or a
   * list of rows. See `SummaryRowConfig` in `summary.js`. Null: no such row.
   *
   * @type {import("./summary.js").SummaryRowConfig|import("./summary.js").SummaryRowConfig[]|null}
   */
  summary: null,

  pagination: {
    /**
     * The names of the query parameters. With `offset`, the panel sends the place of the
     * first record of the page in place of the number of the page. With `cursor`, it sends
     * the cursor that the `next` of the page before gave.
     *
     * @type {{page: string, pageSize: string, offset: string|null, cursor: string|null}}
     */
    params: { page: "page", pageSize: "page_size", offset: null, cursor: null },
    /**
     * Where a page of results keeps its parts. A key can be a path, such as `meta.total`.
     * `next` is for the cursor of the next page, and can be a function from the response to
     * the cursor.
     *
     * @type {{results: string, count: string, page: string, pageSize: string,
     *   totalPages: string, next: string|((response: *) => *)}}
     */
    keys: {
      results: "results",
      count: "count",
      page: "page",
      pageSize: "page_size",
      totalPages: "total_pages",
      next: "next",
    },
    /**
     * One page size, or a list to let the user choose. Null: the server's default.
     *
     * @type {number|number[]|null}
     */
    pageSize: null,
    /** How many page links to show on each side of the current page. */
    window: 1,
    /**
     * The page that the panel starts at.
     *
     * @type {number|null}
     */
    initialPage: null,
  },

  /**
   * Keep the page, the order, the search and the filters in the address of the page. True,
   * or a name to tell the panels of one page apart. True uses the `id` of the element.
   *
   * @type {boolean|string}
   */
  urlState: false,
  /**
   * Load the records again after this many seconds, again and again.
   *
   * @type {number|null}
   */
  autoRefreshSeconds: null,
  /**
   * Load the records again when the server says that they changed: the URL of a WebSocket,
   * or an object (see `LiveConfig` in `live.js`). The user can pause it.
   *
   * @type {string|import("./live.js").LiveConfig|null}
   */
  live: null,
  /**
   * Icons in place of words, for a narrow panel: `auto` (by width), true or false.
   *
   * @type {"auto"|boolean}
   */
  compact: "auto",
  /** With `compact: "auto"`: the width in pixels below which the panel is compact. */
  compactWidth: 640,
  /** The columns that a narrow panel leaves out: the name of a field, and the width of the
   * panel in pixels below which its column goes, such as `{ created_at: 900 }`. The detail view
   * still has the field, and the user can show the column again (see `chooseColumns`).
   *
   * @type {Record<string, number>}
   */
  hideBelow: {},
  /** The user can hide, show and move the columns of the list. The panel keeps the choice in
   * `localStorage`. */
  chooseColumns: true,
}

/**
 * Everything that a page can set: the `config` of a panel, and `defaults`. `DEFAULTS` has each
 * option. A set of named parts, such as `pagination`, takes only the parts that change.
 *
 * @typedef {Partial<Omit<typeof DEFAULTS, "pagination"|"endpoints"|"resources">> & {
 *   resources?: Record<string, Config>,
 *   pagination?: Partial<Omit<typeof DEFAULTS["pagination"], "params"|"keys">> & {
 *     params?: Partial<typeof DEFAULTS["pagination"]["params"]>,
 *     keys?: Partial<typeof DEFAULTS["pagination"]["keys"]>,
 *   },
 *   endpoints?: {
 *     [Write in keyof typeof DEFAULTS["endpoints"]]?:
 *       Partial<typeof DEFAULTS["endpoints"][Write]>
 *   },
 * }} Config
 */

/**
 * Defaults for every panel on the page. Set these before the panels load.
 *
 * @type {Config}
 */
export const defaults = {}

/**
 * @param {*} value
 * @returns {value is Record<string, *>}
 */
function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

/** @param {string} method */
function upper(method) {
  return String(method).toUpperCase()
}

/**
 * Options that hold a set of named parts. A later configuration changes parts, not the whole set.
 *
 * @type {Record<string, number>}
 */
const MERGED = {
  pagination: 2,
  endpoints: 2,
  fieldConfig: 2,
  renderers: 1,
  editors: 1,
  words: 1,
  inflections: 1,
  query: 1,
  createValues: 1,
  resources: 1,
}

/**
 * Lays one set of named parts on another.
 *
 * @typedef {(base: Record<string, *>, over: Record<string, *>) => Record<string, *>} Layer
 */

/**
 * Lay `over` on `base`, down to `depth` levels of plain objects.
 *
 * @param {Record<string, *>} base
 * @param {Record<string, *>} over
 * @param {number} depth
 * @returns {Record<string, *>}
 */
function layer(base, over, depth) {
  const result = { ...base }
  for (const [key, value] of Object.entries(over)) {
    // An assignment to this name would change the object itself, not give it a part.
    if (key === "__proto__") {
      continue
    }
    result[key] =
      depth > 1 && isObject(value) && isObject(base[key])
        ? layer(base[key], value, depth - 1)
        : value
  }

  return result
}

/**
 * The entries of a later registry go after those of an earlier one, also an entry with an
 * address that the earlier one has: the last entry of a place wins (see `registered`).
 *
 * @param {Record<string, Config>} base
 * @param {Record<string, Config>} over
 */
function layerRegistry(base, over) {
  const result = { ...base }
  for (const [address, config] of Object.entries(over)) {
    if (address !== "__proto__") {
      delete result[address]
      result[address] = config
    }
  }

  return result
}

/**
 * The association of a field is a set of parts too: a panel can change one part of an
 * association that the page registered, and keep its address.
 *
 * @param {Record<string, FieldConfig>} base
 * @param {Record<string, FieldConfig>} over
 */
function layerFields(base, over) {
  const result = layer(base, over, MERGED.fieldConfig)
  for (const [name, field] of Object.entries(over)) {
    const under = base[name]?.association
    if (isObject(under) && isObject(field?.association)) {
      result[name].association = { ...under, ...field.association }
    }
  }

  return result
}

/**
 * The options of a panel with a value for each: `DEFAULTS`, with what the page gave over them.
 *
 * @typedef {Omit<typeof DEFAULTS, "pagination"> & {
 *   pagination: Omit<typeof DEFAULTS["pagination"], "pageSize"> & {pageSize: number[]},
 * }} Merged
 */

/**
 * Lay the given configurations on each other. Later ones win. The result has only the options
 * that they give: `mergeConfig` gives one with every option. An option that the panel does not
 * know stays, for `mergeConfig` to report.
 *
 * @param {...(Config|null|undefined)} configs
 * @returns {Config}
 */
export function layerConfig(...configs) {
  /** @type {Record<string, *>} */
  const merged = {}

  for (const config of configs) {
    for (const [key, value] of Object.entries(config || {})) {
      // An assignment to `__proto__` would change the object itself, not give it an option.
      if (value === undefined || key === "__proto__") {
        continue
      }

      if (Object.hasOwn(MERGED, key)) {
        // Anything but an object leaves the set as it is.
        if (isObject(value)) {
          const base = merged[key] ?? {}
          const put = /** @type {Record<string, Layer|undefined>} */ ({
            fieldConfig: layerFields,
            resources: layerRegistry,
          })[key]
          merged[key] = put ? put(base, value) : layer(base, value, MERGED[key])
        }
      } else {
        merged[key] = value
      }
    }
  }

  return merged
}

/**
 * The place of a resource: its address with no query and no slash at the end. An address of
 * the page's own origin is only a path, so `/api/users` and the full URL of it are one place.
 *
 * @param {string} src
 */
function placeOf(src) {
  try {
    const here = globalThis.location?.href ?? "http://localhost"
    const url = new URL(src, here)
    const path = url.pathname.replace(/\/+$/, "")

    return url.origin === new URL(here).origin ? path : url.origin + path
  } catch {
    return null
  }
}

// A `{name}` mark in a registered address: it stands for one part of a path.
const MARK = /\{[^/{}]*\}/g

/**
 * The pattern of a registered address that has marks. Null when the address is no URL.
 *
 * @param {string} address
 * @param {string} place
 */
function patternOf(address, place) {
  // A URL keeps this text as it is, and neither address has it: only a mark gives it.
  let any = "~any~"
  while (address.includes(any) || place.includes(any)) {
    any += "~"
  }
  const parts = placeOf(address.replace(MARK, any))?.split(any).map(escapeRegExp)

  return parts ? new RegExp(`^${parts.join("[^/]+")}$`) : null
}

/**
 * What the page registered for a resource (see the `resources` option).
 *
 * @param {Record<string, Record<string, *>>|null|undefined} resources
 * @param {string|null|undefined} src  The address of the resource.
 * @returns {Config|null}
 */
export function registered(resources, src) {
  const place = src ? placeOf(src) : null
  if (place === null || !isObject(resources)) {
    return null
  }

  // An address with no mark goes first: `/api/users/new` is not `/api/users/{id}`. The last
  // entry of a place wins: the registry of a panel comes after that of the page, and the two
  // can spell one place in two ways.
  const entries = Object.entries(resources).filter(([, config]) => isObject(config))
  /** @param {string} address */
  const marked = (address) => address.search(MARK) >= 0
  const found =
    entries.findLast(([address]) => !marked(address) && placeOf(address) === place) ??
    entries.findLast(([address]) => marked(address) && patternOf(address, place)?.test(place))
  if (!found) {
    return null
  }

  // The entry of a resource is not a place for another registry.
  const { resources: _resources, ...config } = found[1]

  return config
}

/** @param {string} text */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * The configuration of a panel, with every option: the shared configurations (such as
 * `defaults`), then what the page registered for the resource, then the panel's own.
 *
 * @param {Array<Config|null|undefined>} shared
 * @param {Config|null|undefined} own
 * @returns {Merged}
 */
export function panelConfig(shared, own) {
  const given = layerConfig(...shared, own)

  return mergeConfig(...shared, registered(given.resources, given.src), own)
}

/**
 * Lay the given configurations over `DEFAULTS`. Later ones win.
 *
 * @param {...(Config|null|undefined)} configs
 * @returns {Merged}
 */
export function mergeConfig(...configs) {
  const known = configs.map((config) => {
    const unknown = Object.keys(config || {}).filter((key) => !Object.hasOwn(DEFAULTS, key))
    if (!unknown.length) {
      return config
    }

    unknown.forEach((key) => console.warn(`data-panels: unknown option "${key}"`))

    return Object.fromEntries(
      Object.entries(config ?? {}).filter(([key]) => Object.hasOwn(DEFAULTS, key)),
    )
  })
  const merged = { ...DEFAULTS, ...layerConfig(DEFAULTS, ...known) }

  merged.pagination = {
    ...merged.pagination,
    params: { ...merged.pagination.params },
    keys: { ...merged.pagination.keys },
    pageSize: /** @type {number[]} */ ([]).concat(merged.pagination.pageSize ?? []).filter(Boolean),
  }

  return /** @type {Merged} */ (merged)
}

/**
 * Guess a field's type from a value, for an API with no schema.
 *
 * @param {*} value
 */
function inferType(value) {
  if (typeof value === "boolean") return "boolean"
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number"
  if (Array.isArray(value)) return "array"
  if (isObject(value)) return "object"
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return "datetime"
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return "date"
  }

  return "string"
}

/**
 * The names in a list for a form, with the groups taken apart.
 *
 * @param {FieldList} list
 * @returns {string[]}
 */
function flatten(list) {
  return list.flatMap((item) => (isObject(item) ? Object.values(item).flatMap(flatten) : [item]))
}

/**
 * The sections of a list for the detail view. Each group is a section, and so are the names
 * between two groups.
 *
 * @param {FieldList} list
 * @param {(name: string) => boolean} keeps  False for a name that is not for this part.
 * @returns {ShowSection[]}  No section is empty, and no name is there two times.
 */
function showSections(list, keeps) {
  const seen = new Set()
  const take = (/** @type {string[]} */ names) =>
    names.filter((name) => keeps(name) && !seen.has(name) && Boolean(seen.add(name)))
  /** @type {ShowSection[]} */
  const sections = []
  /** @type {ShowSection|null} */
  let loose = null
  for (const item of list) {
    if (isObject(item)) {
      loose = null
      for (const [title, names] of Object.entries(item)) {
        sections.push({ title, fields: take(flatten(names)) })
      }
      continue
    }
    if (!loose) {
      loose = { title: null, fields: [] }
      sections.push(loose)
    }
    loose.fields.push(...take([item]))
  }

  return sections.filter((section) => section.fields.length > 0)
}

/**
 * @param {*} given  The `showModal` option.
 * @returns {string|null}  The greatest width of the show dialog, or null for the width of the
 *   panel's styles.
 */
function showWidth(given) {
  const width = isObject(given) ? given.width : null

  return typeof width === "string" && width.trim() ? width.trim() : null
}

const KINDS = ["belongsTo", "hasOne", "hasMany", "habtm"]
const ALERTS = ["info", "success", "warning", "error"]

/**
 * @param {InlineModalConfig|null|undefined} given
 * @returns {InlineModal|null}
 */
function inlineModal(given) {
  if (!given) {
    return null
  }

  const value = /** @type {*} */ (given)
  // A template is an object too, so the options are known by their names.
  const options = isObject(value) && ("message" in value || "alert" in value) ? value : null
  const message = options ? options.message : value
  const alert = options?.alert === true ? "warning" : options?.alert

  return {
    message: message === true ? null : (message ?? null),
    alert: ALERTS.includes(alert) ? alert : null,
  }
}

/**
 * @param {string} name  The field's name.
 * @param {FieldType} type
 * @param {import("./openapi.js").SchemaAssociation|undefined} found  From the schema.
 * @param {Record<string, *>|false|undefined} given  From the configuration.
 * @param {*} sample  The field's value in a record, or undefined.
 * @returns {Association|null}
 */
function buildAssociation(name, type, found, given, sample) {
  if (given === false || (!given && !found)) {
    return null
  }
  given = isObject(given) ? given : {}

  const kind = KINDS.includes(given.kind) ? given.kind : null
  const many =
    given.many ??
    (kind ? kind === "hasMany" || kind === "habtm" : (found?.many ?? type === "array"))

  // An API can send the associated records, or only their primary keys. In the second case a
  // write takes the keys under the field's own name.
  const first = Array.isArray(sample) ? sample[0] : sample
  const bare =
    first === undefined || first === null ? type !== "object" && type !== "array" : !isObject(first)
  // A null from the page says that the form cannot change the association.
  let param = given.param === undefined ? (found?.param ?? null) : given.param
  if (param === null && given.param !== null && !found) {
    if (bare) {
      param = name
    } else if (kind === "belongsTo") {
      param = `${name}_id`
    }
  }

  const src = given.src ?? found?.src ?? null
  const foreignKey = given.foreignKey ?? null
  const nestedSrc = given.nestedSrc ?? null
  const ownsRecords = kind === "hasOne" || kind === "hasMany"

  let create = given.create ?? null
  if (create === true) {
    create = {}
  }

  let panel = given.panel
  if (panel === undefined || panel === true) {
    panel = nestedSrc || (src && foreignKey) ? {} : null
  }

  // An API that takes the association only as nested records gets a subform, when the fields
  // of those records are known: a subform with no input would write empty records.
  const pk = given.pk ?? found?.pk ?? "id"
  const own = isObject(given.form) ? given.form : {}
  // The fields that a subform would have, as `_subResource` makes them: those that the page
  // lists, else those that the API names, else those that the page configures. A form can
  // name more.
  const listed = Array.isArray(own.fields)
    ? own.fields
    : (found?.fields ?? Object.keys(own.fieldConfig ?? {}))
  const named = [...listed, ...flatten(own.createFields ?? []), ...flatten(own.updateFields ?? [])]
  // The keys are no inputs: the record has the one, and its owner gives the other. An API of
  // the association describes the fields itself.
  const keys = [own.pkField ?? pk, foreignKey]
  const described = Boolean(src) || named.some((field) => !keys.includes(field))
  // A null from the page keeps the form away from the association, so it asks for no subform.
  const onlyNested = Boolean(found?.nested) && !param && given.param !== null && described
  /** @type {Association["input"]} */
  let input = many ? "search" : "list"
  if (["list", "search", "form"].includes(given.input)) {
    input = given.input
  } else if (onlyNested) {
    input = "form"
  }
  /** @type {NestedWrite|null} */
  let nested = null
  if (input === "form") {
    const own = isObject(given.nested) ? given.nested : {}
    const replace = own.replace ?? false
    const destroyKey = replace ? null : found?.nested ? found.nested.destroyKey : "_destroy"
    nested = {
      param: own.param ?? found?.nested?.param ?? `${name}_attributes`,
      destroyKey: own.destroyKey === undefined ? destroyKey : own.destroyKey,
      replace,
    }
  }

  return {
    kind,
    many,
    pk,
    param,
    src,
    // The records of a `hasOne` or `hasMany` belong to this record, so the user makes them here.
    select: input === "form" ? false : (given.select ?? Boolean(src && param && !ownsRecords)),
    input,
    nested,
    form: isObject(given.form) ? given.form : null,
    fields: found?.fields ?? null,
    create: isObject(create) && (src || create.src) ? create : null,
    foreignKey,
    nestedSrc,
    panel: isObject(panel) ? panel : null,
    limit: Number.isInteger(given.limit) && given.limit >= 0 ? given.limit : 3,
  }
}

/**
 * The configured actions, then those that the schema lists and the configuration does not name.
 * A configured action with the name of a listed one changes parts of it.
 *
 * @param {Action[]} configured
 * @param {import("./openapi.js").ExtraAction[]} discovered
 * @returns {Action[]}
 */
function mergeActions(configured, discovered) {
  const listed = new Map(discovered.map((action) => [action.name, action]))
  const names = new Set(configured.map((action) => action.name))

  return [
    ...configured.map((action) => ({ ...listed.get(action.name), ...action })),
    ...discovered.filter((action) => !names.has(action.name)),
  ].filter((/** @type {Action} */ action) => !action.hidden)
}

/**
 * The groups of scopes. A list with no group in it is one group. In a list that has a group,
 * the scopes that are in no group make one, at the place of the first of them.
 *
 * @param {Merged} config
 * @param {Record<string, string|null>} inflections
 * @returns {ScopeGroup[]}
 */
function buildScopes(config, inflections) {
  const given = Array.isArray(config.scopes) ? config.scopes : []
  /**
   * @param {*} entry
   * @returns {entry is ScopeGroupConfig}
   */
  const isGroup = (entry) => isObject(entry) && Array.isArray(entry.scopes)
  const loose = given.filter(
    /** @returns {entry is string|ScopeConfig} */ (entry) => !isGroup(entry),
  )
  const groups = given
    .filter((entry, i) => isGroup(entry) || i === given.indexOf(loose[0]))
    .map(/** @returns {ScopeGroupConfig} */ (entry) => (isGroup(entry) ? entry : { scopes: loose }))

  const keys = new Set()
  return groups.flatMap((group, i) => {
    const names = new Set()
    const scopes = group.scopes
      .map(/** @returns {ScopeConfig} */ (scope) => (isObject(scope) ? scope : { name: scope }))
      // A name is what tells the scopes of a group apart. A comma parts the names of a list.
      .filter(({ name }) => {
        const good = typeof name === "string" && name !== "" && !name.includes(",")
        const fresh = good && !names.has(name)
        names.add(name)
        return fresh
      })
      .map((scope) => ({
        name: scope.name,
        label: String(scope.label ?? humanize(scope.name, inflections)),
        filters: isObject(scope.filters) ? scope.filters : null,
      }))
    if (!scopes.length) {
      return []
    }

    // The first group with no name is `scope` in the address of the page. Another goes by its
    // place in the list.
    let key = typeof group.name === "string" ? group.name : keys.has("") ? String(i) : ""
    while (keys.has(key)) {
      key += "_"
    }
    keys.add(key)

    const multiple = Boolean(group.multiple)
    const everything = group.all ?? !multiple
    const all = everything === true ? phrase(config.words, "All") : everything || null
    const wanted = /** @type {string[]} */ ([]).concat(group.default ?? [])
    const initial = scopes.map((scope) => scope.name).filter((name) => wanted.includes(name))
    // With no choice for all the records, one scope is on.
    const one = initial.length || all !== null ? initial.slice(0, 1) : [scopes[0].name]

    return {
      key,
      label: String(group.label ?? ""),
      multiple,
      all: all === null ? null : String(all),
      param: String(group.param ?? config.scopeParam),
      initial: multiple ? initial : one,
      scopes,
    }
  })
}

/**
 * Where the counts of the scopes come from (see the `scopeCounts` option).
 *
 * @param {Merged["scopeCounts"]} given
 * @returns {Resource["scopeCounts"]}
 */
function buildScopeCounts(given) {
  /** @param {*} value */
  const text = (value) => (typeof value === "string" && value ? value : null)
  if (given === true) {
    return { each: true, src: null, key: null }
  }

  const src = isObject(given) ? text(given.src) : null
  const key = isObject(given) ? text(given.key) : text(given)

  return src || key ? { each: false, src, key } : null
}

/**
 * The normalized description of a resource: the merged configuration, plus the parts below.
 *
 * @typedef {Omit<Merged, "pkField"|"title"|"recordTitle"|"fields"|"listFields"|"showFields"
 *   |"showSide"|"showTabs"|"showModal"|"createFields"|"updateFields"|"filterFields"|"scopes"
 *   |"scopeCounts"|"summary"|"sortable"|"searchable"|"live"|"locale"|"endpoints"> & {
 *   url: string,
 *   trailingSlash: boolean,
 *   baseQuery: Array<[string, string]>,
 *   pkField: string,
 *   title: string,
 *   recordTitle: string,
 *   description: *,
 *   inflections: Record<string, string|null>,
 *   givenPageParams: {page: string, pageSize: string, offset: string|null, cursor: string|null},
 *   fields: Record<string, Field>,
 *   listFields: string[],
 *   showFields: string[],
 *   showSections: ShowSection[],
 *   showSide: ShowSection[],
 *   showTabs: string[],
 *   showModal: {width: string|null}|null,
 *   createFields: FieldList,
 *   updateFields: FieldList,
 *   filterFields: string[],
 *   scopes: ScopeGroup[],
 *   scopeCounts: {each: boolean, src: string|null, key: string|null}|null,
 *   summary: import("./summary.js").SummaryRow[],
 *   sortable: boolean,
 *   searchable: boolean,
 *   live: import("./live.js").Live|null,
 *   locale: string|undefined,
 *   endpoints: {
 *     create: {method: string, path: string},
 *     update: {method: string, path: string},
 *     delete: {method: string, path: string},
 *     deleteMany: {method: string, path: string,
 *       body: ((keys: *[], records: Record<string, *>[]) => *)|null}|null,
 *   },
 *   can: {show: boolean, create: boolean, update: boolean, delete: boolean, refresh: boolean,
 *     export: boolean},
 * }} Resource
 */

/**
 * @param {Merged} config  From `mergeConfig`.
 * @param {ResourceSchema|null} [schema]
 * @param {Record<string, *>|null} [sample]  A record, to infer the fields when nothing else names
 *   them.
 * @returns {Resource}
 */
export function buildResource(config, schema = null, sample = null) {
  const [path, queryString = ""] = config.src.split("#")[0].split("?")
  const pkField = config.pkField || schema?.pkField || "id"
  const fieldConfig = config.fieldConfig || {}
  const schemaFields = schema?.fields || {}
  const inflections = inflectionsOf(config)

  // The configuration can add fields that the schema or the records do not have (virtual ones,
  // mostly).
  const known = Object.keys(schemaFields).length ? schemaFields : sample || {}
  const names = config.fields || [...new Set([...Object.keys(known), ...Object.keys(fieldConfig)])]

  const lists = {
    listFields: config.listFields,
    showFields: config.showFields,
    showSide: config.showSide,
    showTabs: config.showTabs,
    createFields: config.createFields,
    updateFields: config.updateFields,
    exportFields: config.exportFields,
  }

  // A field that only a list names must still exist. So must a field that only filters, when
  // the fields are known. When the first record will tell them, its filter waits for that
  // record, because the type of the field decides what the filter sends.
  const decided = Boolean(config.fields) || Object.keys(known).length > 0
  const allNames = new Set(names)
  for (const list of [...Object.values(lists), decided ? config.filterFields : null]) {
    flatten(list || []).forEach((name) => allNames.add(name))
  }

  const scopes = buildScopes(config, inflections)
  const scopeFilters = scopes.flatMap((group) =>
    group.scopes.flatMap((scope) => Object.entries(scope.filters ?? {})),
  )
  // A scope sets the filters that it names: a filter of the user would go against it.
  const scoped = new Set(scopeFilters.map(([name]) => name))
  // A list of two ends is a range, whatever filter the field has for the user.
  const ranged = new Set(
    scopeFilters.filter(([, value]) => Array.isArray(value)).map(([name]) => name),
  )

  const editors = isObject(config.editors) ? config.editors : {}
  const canSort =
    config.sortable ??
    (config.clientSide ||
      Boolean(schema?.anyQuery) ||
      Boolean(schema?.queryParams?.includes(/** @type {string} */ (config.sortParam))))

  /** @type {Record<string, Field>} */
  const fields = {}
  for (const name of allNames) {
    /** @type {Partial<import("./openapi.js").SchemaField>} */
    const fromSchema = schemaFields[name] || {}
    const fromConfig = fieldConfig[name] || {}
    const type = fromConfig.type || fromSchema.type || (sample ? inferType(sample[name]) : "string")
    const computed = type === "virtual"
    const rich = type === "markdown" || type === "html"
    const nested = type === "object" || type === "array"
    const options = fromConfig.options ?? fromSchema.options ?? null
    const file = type === "file"
    const multiple =
      (Boolean(options) || file) && (fromConfig.multiple ?? fromSchema.multiple ?? false)
    const association = buildAssociation(
      name,
      type,
      fromSchema.association,
      fromConfig.association,
      sample?.[name],
    )
    // The API sorts by a value of its own, not by a record of another resource. A key is such
    // a value, when the schema says that the field holds one: a first record can have null
    // where the others have a record, or a list.
    const keyed = association !== null && !association.many && Boolean(fromSchema.type)
    const byValue = !nested && (!association || keyed)
    const editable = association
      ? Boolean(
          association.input === "form" ||
          (association.param && (association.select || association.create)),
        )
      : !nested || multiple

    // The attributes from the schema are for a text input: the page can make the field a
    // checkbox or a list of choices.
    // What the schema says of the input is for the type that the schema gives.
    const hinted = type === "string" || (type === "file" && fromSchema.type === "file")
    const hints = hinted && !options && !association ? fromSchema.inputOptions : null

    fields[name] = {
      name,
      type,
      label: fromConfig.label ?? fromSchema.label ?? humanize(name, inflections),
      // A computed value is never editable. The primary key is not, unless the developer says so.
      readonly:
        computed ||
        (fromConfig.readonly ?? (name === pkField || (fromSchema.readonly ?? !editable))),
      writeOnly: fromConfig.writeOnly ?? fromSchema.writeOnly ?? false,
      required: fromConfig.required ?? fromSchema.required ?? false,
      sortable: computed ? false : (fromConfig.sortable ?? (byValue && !file ? canSort : false)),
      options,
      multiple,
      upload: file ? (fromConfig.upload ?? fromSchema.upload ?? "multipart") : null,
      preview: file && fromConfig.preview !== false,
      default: fromConfig.default ?? fromSchema.default,
      serverDefault: fromSchema.default,
      format: fromConfig.format ?? null,
      inputOptions:
        hints || fromConfig.inputOptions ? { ...hints, ...fromConfig.inputOptions } : null,
      filter:
        ranged.has(name) && !options
          ? "range"
          : fieldFilter(name, type, options, fromConfig, config, schema, association),
      filterParam: fromConfig.filterParam ?? null,
      displayFields: fromConfig.displayFields ?? fromSchema.displayFields ?? null,
      association,
      render: fromConfig.render ?? null,
      renderShow: fromConfig.renderShow ?? null,
      renderInput: fromConfig.renderInput ?? null,
      editor: (fromConfig.editor ?? (Object.hasOwn(editors, type) ? editors[type] : null)) || null,
      inlineEdit: Boolean(fromConfig.inlineEdit ?? config.inlineEdit),
      inlinePencil: Boolean(fromConfig.inlinePencil ?? config.inlinePencil),
      // An editor of rich text needs more room than the cell of a table has.
      inlineModal: inlineModal(fromConfig.inlineModal ?? (config.inlineModal || rich)),
    }
  }

  for (const field of Object.values(fields)) {
    // Rails REST Framework filters a list of associated records by a field of them.
    if (field.association?.many && schema?.anyQuery && !field.filterParam) {
      field.filterParam = `${field.name}.${field.association.pk}`
    }
    if (field.filter === "range" && !Array.isArray(field.filterParam)) {
      // One name is the start of both parameters.
      const start = field.filterParam || field.name
      field.filterParam = (!field.filterParam && rangeParams(start, schema?.queryParams)) || [
        `${start}_gte`,
        `${start}_lte`,
      ]
    }
  }

  const endpoints = {
    create: { ...config.endpoints.create, method: upper(config.endpoints.create.method || "POST") },
    update: {
      ...config.endpoints.update,
      method: upper(config.endpoints.update.method || schema?.updateMethod || "PATCH"),
    },
    delete: {
      ...config.endpoints.delete,
      method: upper(config.endpoints.delete.method || "DELETE"),
    },
    deleteMany: /** @type {Resource["endpoints"]["deleteMany"]} */ (null),
  }
  const many = config.endpoints.deleteMany
  const manyMethod = many.method ?? schema?.deleteManyMethod
  if (manyMethod) {
    endpoints.deleteMany = { ...many, method: upper(manyMethod) }
  }

  // A write takes the key of an association in the place of its record. When the API has a
  // field for that key too (`team_id` beside `team`), the input of the record is its input.
  // Only a record that a form can have takes the place of its key. The records of a subform
  // go under a name of their own, so the key stays an input.
  const keys = new Set(
    names
      .map((name) => fields[name])
      .filter((field) => !field.readonly && field.association?.input !== "form")
      .filter((field) => field.association?.param !== field.name)
      .map((field) => field.association?.param)
      .filter((param) => typeof param === "string" && param in fields),
  )
  // A write can take fewer fields than the others do. A field that the schema does not have
  // comes from the configuration, and stays.
  /** @param {string} method */
  const takenBy = (method) => {
    const taken = /** @type {Record<string, string[]|null>|undefined} */ (schema?.writable)?.[
      method
    ]
    /** @param {string} name */
    const inBody = (name) => {
      if (!taken || !(name in schemaFields)) {
        return true
      }

      // A write can name the record of a key without taking its key: then the record is not an
      // input of this write. The key counts also when the page left it out of `fields`.
      const association = fields[name].association
      const param = association?.param
      const pair = association && association.input !== "form" && param !== name
      const keyed = pair && typeof param === "string" && Object.hasOwn(schemaFields, param)

      return taken.includes(keyed ? param : name)
    }

    return names.filter((name) => !keys.has(name) && inBody(name))
  }

  const readable = names.filter((name) => !fields[name].writeOnly)
  // A field that exists only to open a nested panel is in the table when the page lists it:
  // by default its link would take a column of each list.
  const listable = readable.filter((name) => {
    const field = fields[name]
    return !(field.type === "virtual" && field.association?.panel && !field.render)
  })
  // The detail view: the tabs, the side panel, then the sections of the other fields. A field
  // is in one of them.
  const shows = (/** @type {string} */ name) => Boolean(fields[name]) && !fields[name].writeOnly
  const tabs = [...new Set(lists.showTabs || [])].filter(
    (name) => shows(name) && Boolean(fields[name].association?.panel),
  )
  const side = showSections(lists.showSide || [], (name) => shows(name) && !tabs.includes(name))
  const aside = new Set([...tabs, ...side.flatMap((section) => section.fields)])
  const sections = showSections(
    lists.showFields || readable,
    (name) => shows(name) && !aside.has(name),
  )
  const can = schema?.can
  const discovered = config.discoverActions ? schema?.extraActions || [] : []
  const params = schema?.queryParams || []
  const filterFields =
    config.filterFields ??
    Object.keys(fields).filter(
      (name) =>
        params.includes(name) ||
        // The two ends of a range are of no use to a field that takes one value.
        (fields[name].filter === "range" && rangeParams(name, params)),
    )

  return {
    ...config,
    url: path.replace(/\/+$/, ""),
    trailingSlash: path.endsWith("/"),
    baseQuery: [...new URLSearchParams(queryString)],
    pkField,
    title:
      config.title === false
        ? ""
        : (config.title ??
          schema?.title ??
          (humanize(path.split("/").findLast(Boolean) ?? "", inflections) ||
            phrase(config.words, "Records"))),
    recordTitle: config.recordTitle ?? schema?.recordTitle ?? phrase(config.words, "Record"),
    description: (config.description ?? schema?.description) || null,
    locale: validLocale(config.locale),
    inflections,
    pagination: { ...config.pagination, params: pageParams(config.pagination.params, schema) },
    // The names of the configuration, for the resources of the fields: each of them has a
    // description of its own.
    givenPageParams: config.pagination.params,
    live: normalizeLive(config.live),
    fields,
    listFields: lists.listFields || listable,
    showFields: sections.flatMap((section) => section.fields),
    showSections: sections,
    showSide: side,
    showTabs: tabs,
    showModal: config.showModal ? { width: showWidth(config.showModal) } : null,
    createFields: lists.createFields || takenBy(endpoints.create.method),
    updateFields: lists.updateFields || takenBy(endpoints.update.method),
    filterFields: filterFields.filter((name) => name in fields && !scoped.has(name)),
    scopes,
    scopeCounts: scopes.length ? buildScopeCounts(config.scopeCounts) : null,
    summary: buildSummary(config.summary),
    sortable: canSort,
    searchable:
      config.searchable ??
      (config.clientSide ||
        Boolean(schema?.anyQuery) ||
        Boolean(schema?.queryParams?.includes(config.searchParam))),
    can: {
      show: config.canShow && (can?.show ?? true),
      create: config.canCreate && (can?.create ?? true),
      update: config.canUpdate && (can?.update ?? true),
      delete: config.canDelete && (can?.delete ?? true),
      refresh: config.canRefresh ?? !(config.autoRefreshSeconds || normalizeLive(config.live)),
      export: config.canExport,
    },
    endpoints,
    collectionActions: mergeActions(
      config.collectionActions,
      discovered.filter((action) => !action.member),
    ),
    memberActions: mergeActions(
      config.memberActions,
      discovered.filter((action) => action.member),
    ),
  }
}

const RANGE_TYPES = ["integer", "number", "decimal", "date", "datetime"]
// How APIs name the two ends of a range: django-filter, Rails REST Framework, and others.
const RANGE_SUFFIXES = [
  ["__gte", "__lte"],
  ["_gte", "_lte"],
  ["_min", "_max"],
  ["_after", "_before"],
]

/**
 * The two parameters that the schema lists for a range of this field.
 *
 * @param {string} name
 * @param {string[]|null|undefined} queryParams
 */
function rangeParams(name, queryParams) {
  const pair = RANGE_SUFFIXES.find((suffixes) =>
    suffixes.every((suffix) => queryParams?.includes(name + suffix)),
  )

  return pair ? pair.map((suffix) => name + suffix) : null
}

/**
 * A number or a date gets a range when the panel knows that the API takes one. In the browser,
 * every such field can have one. Rails REST Framework takes one for every field, but a number
 * there is more often one exact value.
 *
 * @param {string} name
 * @param {FieldType} type
 * @param {Option[]|null} options
 * @param {FieldConfig} fromConfig
 * @param {Merged} config
 * @param {ResourceSchema|null} schema
 * @param {Association|null} association
 */
function fieldFilter(name, type, options, fromConfig, config, schema, association) {
  if (options) {
    return "value"
  }
  // The word of the developer counts before the type is known: with no schema, the first
  // record gives the type.
  if (fromConfig.filter) {
    return fromConfig.filter === "range" ? "range" : "value"
  }
  // The key of an associated record is a number, but a range of keys says nothing.
  if (association || !RANGE_TYPES.includes(type)) {
    return "value"
  }

  const dated = type === "date" || type === "datetime"
  const known =
    config.clientSide ||
    Boolean(rangeParams(name, schema?.queryParams)) ||
    (dated && Boolean(schema?.anyQuery))

  return known ? "range" : "value"
}

/**
 * An API that lists `offset` (or `cursor`) and no page number pages in that way: the
 * `LimitOffsetPagination` and the `CursorPagination` of Django REST Framework, for two.
 *
 * @param {Merged["pagination"]["params"]} params
 * @param {ResourceSchema|null} schema
 */
function pageParams(params, schema) {
  const known = schema?.queryParams || []
  if (params.offset || params.cursor || known.includes(params.page)) {
    return params
  }
  if (known.includes("offset")) {
    const limit = !known.includes(params.pageSize) && known.includes("limit")
    return { ...params, offset: "offset", pageSize: limit ? "limit" : params.pageSize }
  }

  return known.includes("cursor") ? { ...params, cursor: "cursor" } : params
}

/**
 * The words that get a form of their own in a label that the panel makes from a name: those of
 * the panel, then those of the page. A word with no text has no form of its own.
 *
 * @param {{inflections?: object, defaultInflections?: boolean}} config
 * @returns {Record<string, string|null>}
 */
export function inflectionsOf(config) {
  /** @type {Record<string, string|null>} */
  const table = config.defaultInflections === false ? {} : { ...INFLECTIONS }
  for (const [word, text] of Object.entries(config.inflections || {})) {
    // A null stays in the table: a resource of a field gets the table, and must not take
    // the word from the defaults of the page again.
    table[word.toLowerCase()] = typeof text === "string" && text ? text : null
  }

  return table
}

/**
 * A name that the browser does not take, such as `en_US`, would make each number and each date
 * throw an error.
 *
 * @param {string|null} locale
 */
function validLocale(locale) {
  if (!locale) {
    return undefined
  }

  try {
    Intl.getCanonicalLocales(locale)
    return locale
  } catch {
    console.warn(`data-panels: "${locale}" is not a locale`)
    return undefined
  }
}

/**
 * The editable fields of a form.
 *
 * @param {Resource} resource
 * @param {FieldList} list
 * @returns {Field[]}
 */
export function formFields(resource, list) {
  return flatten(list)
    .map((name) => resource.fields[name])
    .filter((field) => field && !field.readonly)
}

/**
 * The URL of the collection (or of a singular resource), or of an action under it.
 *
 * @param {Pick<Resource, "url"|"trailingSlash">} resource
 * @param {string} [action]
 */
export function collectionUrl(resource, action = "") {
  return [resource.url, action].filter(Boolean).join("/") + (resource.trailingSlash ? "/" : "")
}

/**
 * The URL of one record, or of an action under it.
 *
 * @param {Pick<Resource, "url"|"trailingSlash">} resource
 * @param {string|number} pk
 * @param {string} [action]
 */
export function memberUrl(resource, pk, action = "") {
  const parts = [resource.url, encodeURIComponent(pk)]
  if (action) {
    parts.push(action)
  }

  return parts.join("/") + (resource.trailingSlash ? "/" : "")
}

/**
 * False when the record itself refuses the action (see `actionPermissionField`).
 *
 * @param {*} resource  A `Resource`. The element gives the one that it holds, which its type lets
 *   be null.
 * @param {Record<string, *>|null|undefined} record
 * @param {string} action
 */
export function recordPermits(resource, record, action) {
  if (!resource.actionPermissionField || !record) {
    return true
  }

  return record[resource.actionPermissionField.replace("$action", action)] !== false
}

/**
 * Put a record's values into a template: `/api/users/{id}/emails` becomes `/api/users/7/emails`.
 * In an object, each value is a template. A text that is one placeholder keeps the value's type.
 *
 * @param {*} template
 * @param {Record<string, *>} record
 * @returns {*}
 */
export function fillTemplate(template, record) {
  if (typeof template === "string") {
    const whole = template.match(/^\{([^{}]+)\}$/)
    if (whole) {
      return record[whole[1]]
    }

    return template.replace(/\{([^{}]+)\}/g, (_, name) => encodeURIComponent(record[name] ?? ""))
  }
  if (isObject(template)) {
    return Object.fromEntries(
      Object.entries(template).map(([key, value]) => [key, fillTemplate(value, record)]),
    )
  }

  return template
}

/** @param {string} url */
function originOf(url) {
  try {
    return new URL(url, globalThis.location?.href ?? "http://localhost").origin
  } catch {
    return null
  }
}

/**
 * A path segment of "." or ".." makes a URL point at the directory, or above it.
 *
 * @param {string} url
 */
const dotSegments = (url) =>
  url
    .split(/[?#]/)[0]
    .split("/")
    .filter((segment) => segment === "." || segment === "..").length

/**
 * The URL that a template and a record give. Null when a value of the record is not there, or
 * when it would make the URL point at another resource.
 *
 * @param {*} template
 * @param {Record<string, any>} record
 * @returns {string | null}
 */
function fillSrc(template, record) {
  if (typeof template !== "string") {
    return null
  }

  // A template that is one name takes the URL that the record has.
  const whole = template.match(/^\{([^{}]+)\}$/)
  if (whole) {
    const url = ownText(record, whole[1]).trim()
    // An address that the panel can ask: not `data:`, and not text that is no address.
    return linkUrl(url)
  }

  // An empty part would join its neighbors: "/api//emails", or "//emails" at another host.
  let blank = false
  const src = template.replace(/\{([^{}]+)\}/g, (_, name) => {
    const value = ownText(record, name)
    blank ||= value === ""
    return encodeURIComponent(value)
  })

  return blank || dotSegments(src) !== dotSegments(template) ? null : src
}

/**
 * A value of a record as text, when it is one value: a text, a number or a boolean. A list or
 * an object is no part of an address, and no key of a record. Then, and for a value that the
 * record does not have, the text is empty.
 *
 * @param {Record<string, *>|null|undefined} record
 * @param {string} name
 */
function ownText(record, name) {
  const value = record && Object.hasOwn(record, name) ? record[name] : null
  const one =
    typeof value === "string" ||
    typeof value === "boolean" ||
    typeof value === "bigint" ||
    (typeof value === "number" && Number.isFinite(value))

  return one ? String(value) : ""
}

/**
 * The options that say how the API works. A panel for another resource of the same API (a nested
 * panel, or the form of an associated record) starts from these.
 *
 * @param {Resource} resource
 * @param {string} src  The URL of the other resource.
 * @returns {Config}
 */
export function inheritedConfig(resource, src) {
  const origin = originOf(src)
  // An address with no origin of its own, such as `data:`, is at no origin that the panel knows.
  const same = Boolean(origin) && origin !== "null" && origin === originOf(resource.src)

  return {
    // The headers can hold a secret, so an API at another origin does not get them.
    // A null keeps the defaults of the page away too.
    headers: same ? resource.headers : null,
    // An API at another origin can name an address of the page (a record can have the URL of
    // its nested resource). A write there must not pass for a write of the page.
    csrf: same ? resource.csrf : false,
    fetch: resource.fetch,
    confirm: resource.confirm,
    markdown: resource.markdown,
    words: resource.words,
    locale: resource.locale ?? null,
    // The table of the resource already has the defaults that it wants.
    inflections: resource.inflections,
    defaultInflections: false,
    schema: resource.schema === false ? false : undefined,
    partNames: resource.partNames,
    errorsKey: resource.errorsKey,
    nonFieldErrorKeys: resource.nonFieldErrorKeys,
    actionPermissionField: resource.actionPermissionField,
    sortParam: resource.sortParam,
    searchParam: resource.searchParam,
    scopeParam: resource.scopeParam,
    pagination: {
      params: resource.givenPageParams ?? resource.pagination.params,
      keys: resource.pagination.keys,
    },
    compact: resource.compact,
    compactWidth: resource.compactWidth,
    chooseColumns: resource.chooseColumns,
    resources: resource.resources,
  }
}

/**
 * The configuration of the nested panel that a field opens in the detail view of a record.
 *
 * @param {Resource} resource
 * @param {Field} field
 * @param {Record<string, *>} record
 * @returns {Record<string, *>|null}
 */
export function nestedConfig(resource, field, record) {
  const association = field.association
  if (!association?.panel) {
    return null
  }

  const given = association.panel
  const key = association.foreignKey
  // A key is one value: a list in its place would send no filter at all.
  const has = ownText(record, resource.pkField) !== ""
  // A filter with no value would give the records of every owner. A nested resource has an
  // address of its own, and a singular owner can have no key.
  if (key && !has && !association.nestedSrc) {
    return null
  }

  // The URL names the owner already. With the key, the form does not ask for it.
  const owner = key && has ? { [key]: record[resource.pkField] } : {}
  // A nested resource is under the record's URL. Else the panel filters a top-level resource.
  const base = association.nestedSrc
    ? { src: association.nestedSrc, singular: association.many ? null : true, createValues: owner }
    : { src: association.src, query: owner, createValues: owner }

  const src = fillSrc(given.src ?? base.src, record)
  if (src === null) {
    return null
  }

  // What the page registered for the resource goes over what this panel hands down, and below
  // what the association says of its own panel.
  return layerConfig(
    inheritedConfig(resource, src),
    { title: field.label },
    registered(resource.resources, src),
    /** @type {Config} */ (base),
    given,
    {
      src,
      query: fillTemplate(given.query || {}, record),
      createValues: fillTemplate(given.createValues || {}, record),
    },
  )
}

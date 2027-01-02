# TODO

What is left before Data Panels is ready for production use, starting with m8r. The order in
each list is the order of importance.

## To use it in m8r

m8r is a Loco (Rust) application. Its API gives a plain JSON array for a list, takes `PATCH`
for an update, and answers a refused request with `{ "error", "description" }`. It keeps its
scripts in `assets/static/vendor`. The panel works with all of that today.

- [ ] Put the package in m8r: copy `src/` of the release (version 0.1.0 on npm) to
      `assets/static/vendor/data-panels/`, and load `index.js` with
      `<script type="module">`. No build step and no other file is necessary.
- [ ] Write the configuration of each panel. m8r has no `OPTIONS` description, so set
      `schema: false` and give `fields`, `fieldConfig` (labels, types, choices) and the
      actions. Set `clientSide: true` where the user must sort, search or page a list: m8r
      sends the whole list.
- [ ] Decide how a panel signs in. A page of m8r has a session cookie, which `fetch` sends by
      itself. For a token, set `defaults.headers`.
- [ ] Check that m8r's error for one field can reach that field. Today the panel shows the
      `description` above the form, because the answer does not name a field.
- [ ] Look at the panels on a phone. The narrow layout was checked in WebKit as an iPhone and
      in Chrome as a Pixel (touch, and the viewport of a phone), not on a device.

## Release

- [ ] Test by hand in Safari on a Mac and on an iPhone. The demo was driven in Chrome, in
      Firefox and in WebKit (the engine of Safari) on a desktop, not in Safari itself.

## Features

- [ ] Scopes: pills above the table, as Active Admin has them. A scope sets the `scope`
      parameter of the request, or one or more filters, and the panel then hides those
      filters. Scopes come in groups: the scopes of one group exclude each other, or the user
      can choose more than one of them, and the groups go together in one request.
- [ ] A summary row at the bottom of the table: sums, counts, averages and the like, for any
      column, as the developer defines them. A value comes from the records of the page, or
      from all the records: a key of the paged response, or an endpoint of its own. With
      nothing defined, the row does not show.
- [ ] Have native speakers check the tables of words in `src/words`. Programs wrote them, and
      read them once more.
- [ ] Rich text (`x-rrf-rich_text` of Rails REST Framework, and Markdown). The panel brings
      a simple editor of its own, with no dependency: it shows and edits Markdown. A hook lets
      the page mount an editor of its own. For an editor that the page already loads (Trix,
      Lexxy, TinyMCE, CodeMirror, Quill, Lexical), the panel has an adapter that is easy to
      turn on. Rails moves from Trix to Lexxy. A page of the demo shows the editors. HTML from
      the API is cleaned before the panel shows it.
- [ ] A preview of an image, in the detail view and beside the file input.
- [ ] A file input in a subform for a write of parts (`upload: "multipart"`). Today a subform
      has a file input only when the file goes as a value of JSON.
- [ ] A subform inside a subform. Today a subform has one level.

## Frameworks

- [ ] Rails REST Framework: the application must load Active Storage, or each request fails
      (reported as gregschmit/rails-rest-framework#41). Take the `require` out of
      `harness/rrf/app.rb` when a release of the gem has the fix.

## Quality

- [ ] Make the type check strict. `npm run types` runs TypeScript without `strict`, so it does
      not look for a value that can be null.
- [ ] Run the live tests (`npm run test:rrf`, `npm run test:drf`) before each release. They are
      not in CI, because they need Ruby and Python.
- [ ] Test with a screen reader. The roles and names were checked in the DOM, not by ear.
- [ ] Decide the oldest browsers to support, and test them. The panel uses `light-dark()`,
      popovers and `@scope`. Only the newest version of each browser was checked.

# TODO

What is left before Data Panels is ready for production use, starting with m8r. The order in
each list is the order of importance.

## To use it in m8r

m8r is a Loco (Rust) application. Its API gives a plain JSON array for a list, takes `PATCH`
for an update, and answers a refused request with `{ "error", "description" }`. It keeps its
scripts in `assets/static/vendor`. The panel works with all of that today.

- [ ] Publish a release with the current features (see "Release" below). Version 0.0.1 on npm
      only holds the name.
- [ ] Put the package in m8r: copy `src/` of the release to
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
- [ ] Look at the panels on a phone. The compact layout was only checked in the device
      emulation of Chrome.

## Release

- [ ] Set the version in `package.json`, tag it, and run `npm publish`. CI does not publish.
- [ ] Keep a changelog from the first release that others use.
- [ ] Test by hand in Safari and Firefox. The visual checks used Chrome only.
- [ ] Put the demo on GitHub Pages. The mock API is plain JavaScript, so it can run in the
      page through the `fetch` option.

## Features

- [ ] Live updates: change only the record that a message names, in place of a load of the
      whole page. Today each message loads the records again (`live`).
- [ ] Live updates: test against Action Cable and Django Channels in the harnesses. The fast
      tests use a fake socket, and the demo uses server-sent events.
- [ ] A dialog of the panel in place of the browser's `confirm()`.
- [ ] Words in other languages: every word of the panel from one table that the page can
      change, and a `locale` option for numbers and dates.
- [ ] Load the full record for Show and Edit, for an API whose list leaves fields out.
- [ ] More filters: a range for numbers and dates, and a choice of records for an association.
- [ ] File inputs (attachments), and an editor for rich text.
- [ ] Delete several records in one request, for an API that can.
- [ ] Keep the order, the filters and the page in the URL, so that a reload does not lose them.
- [ ] Export the list as CSV.
- [ ] A subform inside a subform. Today a subform has one level.

## Frameworks

- [ ] Rails REST Framework: use a subform by default when the API accepts nested attributes for
      an association. Today the page must ask for `input: "form"`.
- [ ] Rails REST Framework: show the error of a nested record on that record. The API names the
      field (`emails.email`) but not the record, unless the model sets `index_errors`.
- [ ] Rails REST Framework: the application must load Active Storage, or the API fails to start.
      Report it upstream.
- [ ] Django REST Framework: the `OPTIONS` metadata does not say which fields are associations,
      or whether a choice can be blank or null. The page must say it, or use drf-spectacular.
- [ ] Django REST Framework: a subform needs a serializer that writes nested records. Add one to
      the harness, and a live test.
- [ ] Read the associations of a drf-spectacular document (a field that is a key of another
      resource).

## Quality

- [ ] Check the types with `tsc --checkJs` in CI. The source has JSDoc types, but nothing reads
      them.
- [ ] Ship type declarations for TypeScript users.
- [ ] Make the fast tests independent of the locale of the machine. They expect `en-US`.
- [ ] Run the live tests (`npm run test:rrf`, `npm run test:drf`) before each release. They are
      not in CI, because they need Ruby and Python.
- [ ] Test with a screen reader. The roles and names were checked in the DOM, not by ear.
- [ ] Decide the oldest browsers to support, and test them. The panel uses `light-dark()`,
      popovers and `@scope`.

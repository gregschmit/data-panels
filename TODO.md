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

- [ ] The demo: a page with two panels of one API that is slow (3 seconds for each request).
      An Advanced button in the bar at the top opens a dialog that sets the lag of the API.
- [ ] Nested panels from the table. A column of a has-many association lists the records up to
      a limit, as a link. A click on the link opens a panel of those records below the row: it
      asks the API of the association, with a filter for the record of the row.
- [ ] A registry of configurations: the page gives the configuration of each resource of the
      API once, by its address. Every panel of that resource uses it, and so does a nested panel,
      so a resource looks the same wherever it shows.
- [ ] Words as gettext has them: the source has the English text, in a helper (`_("No
records.")`), and only the other languages have a table, by the English text. Today the
      source has a name for each text (`noRecords`), and the English text is in a table too.
- [ ] The bundle of Lit writes a warning in the console of each page ("Lit has been loaded from
      a bundle"). The package uses the bundle on purpose, so it must not show.
- [ ] Have native speakers check the tables of words in `src/words`. Programs wrote them, and
      read them once more.
- [ ] An editor for rich text (`x-rrf-rich_text` of Rails REST Framework). The text is HTML, so
      the panel must clean it before it shows it.
- [ ] A file input in a subform, and a preview of an image.
- [ ] A subform inside a subform. Today a subform has one level.
- [ ] Pair a key that the API only takes with the record that it only gives: a write-only
      `team_id` beside a read-only `team`, as a serializer of Django REST Framework often has.
      Today the key is a number input in the form, unless `fieldConfig` describes the
      association.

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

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

- [ ] Test by hand in Safari on a Mac and on an iPhone, also in Safari 17.5, the oldest that
      the README names. The demo was driven in Chrome, in Firefox and in WebKit (the engine of
      Safari) on a desktop, not in Safari itself.

## Features

- [ ] Show one record in a large dialog, when an option says so: one record at a time, with a
      greatest width that the page can set. With the option on, the address of the page keeps
      the record that shows (`users_show=1`), so that a link opens that record, also when it
      is not on the page of the list. No record shows at the top of the panel: a record shows
      below its row, or in the dialog.
- [ ] Make the two show views (below the row, and the dialog) look as the show page of Active
      Admin does (the owner sent two screenshots):
  - rows of a label and a value with more room on a wide screen, a line between the rows, and
    a dim word for a value that is empty;
  - sections with a title (panels of attributes), by the groups of `showFields`;
  - a side panel for the metadata of the record (as "Meta" with the dates), at the side on a
    wide screen and below the main part on a narrow one;
  - the records of a has-many association in a section below the main part, as a table;
  - tabs for other has-many associations, each with a nested data panel. On a narrow screen
    the tabs are a dropdown.
- [ ] Test the editors of other projects in a Rails application, with files: Trix and Lexxy
      with Action Text and direct uploads. The demo has no place for a file to go to.

## Frameworks

- [ ] Rails REST Framework: the application must load Active Storage, or each request fails
      (reported as gregschmit/rails-rest-framework#41). Take the `require` out of
      `harness/rrf/app.rb` when a release of the gem has the fix.

## Quality

- [ ] Make the loose types exact, and remove the casts that they need: `ListResult` of
      `src/core/list.js` does not tell a list, one record and a failure apart; `recordPermits`
      takes any resource; `Field.association` and `SummaryRow.src` are nullable where the
      panel knows that they are set.
- [ ] Run the live tests (`npm run test:rrf`, `npm run test:drf`) before each release. They are
      not in CI, because they need Ruby and Python.
- [ ] Test with a screen reader. The roles and names were checked in the DOM, not by ear.

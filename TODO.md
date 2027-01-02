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

- [ ] One place for refresh, to the right of the Columns button. With `autoRefreshSeconds`
      (or live updates), it is a status button: it shows if the server answers, and a click
      pauses and continues the automatic refresh, with a short message that says what the
      click did. The text on hover says the state of the server and what a click does.
      Without automatic refresh, it is an icon-only Refresh button. The header has no Refresh
      button when the refresh is automatic.
- [ ] Show that the server does not answer, and disable the buttons until it answers again.
- [ ] Demo: an Advanced option that cuts the connection to the server.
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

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

- [ ] Have native speakers check the tables of words in `src/words`. Programs wrote them, and
      read them once more.
- [ ] Test the visual mode of the editor by hand in Safari, on a phone, and with a way to write
      Chinese or Japanese. The tests drive Chrome, Firefox and WebKit with a keyboard.
- [ ] The visual mode has no buttons for tables and images, and its bar does not show the marks
      of the text at the cursor.
- [ ] In the visual mode, text that the user writes at the end of a code stays in the code (the
      browsers do this), and the list buttons do nothing for an item of a list in another list.
      Some changes are not in what Ctrl+Z takes back (see the README). An editor with its own
      model of the text, in place of the commands of the browser, would end these limits.
- [ ] Test the editors of other projects in a Rails application, with files: Trix and Lexxy
      with Action Text and direct uploads. The demo has no place for a file to go to.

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

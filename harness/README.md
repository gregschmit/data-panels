# Harnesses

Two small applications for live tests of data-panels against real frameworks. The fast tests
(`npm test`) use a mock API and run on each commit. These tests are for a person to start: they
need Ruby or Python on the machine.

| Command            | Application                                  | Needs                            |
| ------------------ | -------------------------------------------- | -------------------------------- |
| `npm run test:rrf` | Rails with Rails REST Framework, in `rrf/`   | Ruby 3.4 and Bundler             |
| `npm run test:drf` | Django with Django REST Framework, in `drf/` | [uv](https://docs.astral.sh/uv/) |

Each command starts the application, waits until it answers, runs the tests in `tests/`, and
stops the application. The first run installs the gems or the Python packages. Each start makes
the database again with the same records: 57 users, 4 teams and 2 emails for each user, the same
as the mock API, and 2 documents, of which one has files. Rails keeps the files with Active
Storage, and Django in a `FileField`.

To look at an application in a browser, or to try requests by hand, start it alone:

```sh
node harness/run.js rrf --serve   # http://127.0.0.1:8101/api/users
node harness/run.js drf --serve   # http://127.0.0.1:8102/api/users/
```

Set `PORT` to use another port. Set `RRF_PATH` to test a checkout of Rails REST Framework in
place of the released gem.

## What the tests cover

- **Rails REST Framework.** The panel reads the `OPTIONS` response (OpenAPI with the `x-rrf-*`
  extensions). Pages, order, search and filters; create, update and delete with validation
  errors; the delete of many records in one request; extra actions; associations by a dropdown
  and by a search; nested panels by a filter and by a nested resource; subforms with nested
  attributes, and their errors with and without `index_errors`; a singular resource; live
  updates over Action Cable.
- **Django REST Framework.** The panel reads the `OPTIONS` metadata of DRF, then the OpenAPI
  document of drf-spectacular, then a configuration with no schema at all. Pages, order, search
  and filters; create, update and delete with validation errors; extra actions; associations by
  primary key; a nested panel by a filter; a singular resource; live updates over Django
  Channels.

Each application tells over a socket which user changed: Action Cable at `/cable` (the channel
`UsersChannel`), and Django Channels at `/ws/users/`. The tests change a user from outside the
panel, and then look at what the panel loads. A `POST` to `/harness/hangup` (`/harness/hangup/`
in Django) closes the open sockets, so that a test sees the panel lose the connection and get it
back.

## How the tests work

`support.js` puts the page of the DOM emulator at the origin of the application, and gives the
panel the network of Node. A socket is that of the emulator, which sends the `Origin` of the page
as a browser does. The tests drive a real `<data-panel>` element, as the tests in
`test/elements` do.

The application keeps its records through a run. Each test makes the records that it changes.

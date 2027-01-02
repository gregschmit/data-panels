# A small Django application with Django REST Framework, for the live tests of data-panels. It
# has the same records as the Rails harness (`harness/rrf/app.rb`): users, teams and emails.
#
# The database is a file in `tmp`, made again at each start.
#
#   uv run python serve.py [PORT]

import os
import signal
import sys
from pathlib import Path

import django
from django.conf import settings
from django.core.management import call_command
from django.core.servers.basehttp import run
from django.core.wsgi import get_wsgi_application

os.environ["DJANGO_SETTINGS_MODULE"] = "harness.settings"
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8102

database = Path(settings.DATABASES["default"]["NAME"])
database.parent.mkdir(exist_ok=True)
for path in database.parent.glob(f"{database.name}*"):
    path.unlink()

django.setup()
# The app has no migrations: the tables come from the models, so they cannot be out of date.
call_command("migrate", run_syncdb=True, verbosity=0)

# The models cannot be imported before `django.setup()`.
from api.seed import seed  # noqa: E402

seed()

# Stop without a traceback.
signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
signal.signal(signal.SIGINT, lambda *_: sys.exit(0))

# One process with no reloader, so that one signal stops it. `on_bind` runs when the socket
# listens.
run(
    "127.0.0.1",
    port,
    get_wsgi_application(),
    threading=True,
    on_bind=lambda _port: print("ready", flush=True),
)

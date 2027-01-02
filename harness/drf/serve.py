# A small Django application with Django REST Framework, for the live tests of data-panels. It
# has the same records as the Rails harness (`harness/rrf/app.rb`): users, teams and emails,
# and documents with a file.
#
# The database is a file in `tmp`, made again at each start. So is the folder of the files.
#
#   uv run python serve.py [PORT]

import os
import shutil
import sys
from pathlib import Path

import django
import uvicorn
from django.conf import settings
from django.core.management import call_command

os.environ["DJANGO_SETTINGS_MODULE"] = "harness.settings"
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8102

database = Path(settings.DATABASES["default"]["NAME"])
database.parent.mkdir(exist_ok=True)
for path in database.parent.glob(f"{database.name}*"):
    path.unlink()
shutil.rmtree(settings.MEDIA_ROOT, ignore_errors=True)

django.setup()
# The app has no migrations: the tables come from the models, so they cannot be out of date.
call_command("migrate", run_syncdb=True, verbosity=0)

# The models cannot be imported before `django.setup()`.
from api.seed import seed  # noqa: E402
from harness.asgi import application  # noqa: E402

seed()

# One process with no reloader, so that one signal stops it. An ASGI server, because the live
# updates go over a socket (see `api/live.py`). It does not wait for open sockets when it stops.
uvicorn.run(
    application,
    host="127.0.0.1",
    port=port,
    log_level=os.environ.get("LOG_LEVEL", "error").lower(),
    timeout_graceful_shutdown=1,
)

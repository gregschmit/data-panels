# An API and nothing else: no auth, admin, sessions, templates or static files.

import logging
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

SECRET_KEY = "harness"
DEBUG = False
ALLOWED_HOSTS = ["*"]
USE_TZ = True
TIME_ZONE = "UTC"
ROOT_URLCONF = "harness.urls"
# Django 5.2 (on Python 3.11) and Django 6 have different defaults.
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

INSTALLED_APPS = [
    "rest_framework",
    "django_filters",
    "drf_spectacular",
    "api",
]

# No CommonMiddleware: a URL without its trailing slash is a 404, not a redirect that hides
# the mistake for GET and loses the body for POST.
MIDDLEWARE = []

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "tmp" / "harness.sqlite3",
    }
}

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    # Without django.contrib.auth there is no AnonymousUser to give to a request.
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PAGINATION_CLASS": "api.pagination.Pagination",
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
}

# The files of the documents, made again at each start.
MEDIA_ROOT = BASE_DIR / "tmp" / "media"
MEDIA_URL = "/media/"

# The live updates stay in this one process.
CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}

SPECTACULAR_SETTINGS = {
    "TITLE": "data-panels harness",
}

# Django's own logging says nothing about a 500 when DEBUG is off. Log errors only, as the
# Rails harness does: a test that does not read stderr must not fill the pipe.
LOGGING_CONFIG = None
logging.basicConfig(level=os.environ.get("LOG_LEVEL", "ERROR").upper())

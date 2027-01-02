# HTTP goes to Django, and a socket goes to Django Channels.

from channels.routing import ProtocolTypeRouter, URLRouter
from django.core.asgi import get_asgi_application
from django.urls import path

# Django must be ready before the models load.
http = get_asgi_application()

from api.live import UsersConsumer  # noqa: E402

application = ProtocolTypeRouter(
    {
        "http": http,
        "websocket": URLRouter([path("ws/users/", UsersConsumer.as_asgi())]),
    }
)

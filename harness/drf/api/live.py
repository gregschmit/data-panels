# Live updates with Django Channels: a socket at `/ws/users/` says which user changed, and how.

from asgiref.sync import async_to_sync
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.layers import get_channel_layer
from django.db import transaction
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver
from django.http import HttpResponse

from .models import User

GROUP = "users"


class UsersConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        await self.channel_layer.group_add(GROUP, self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        await self.channel_layer.group_discard(GROUP, self.channel_name)

    async def user_changed(self, event):
        await self.send_json({"action": event["action"], "id": event["id"]})

    async def hang_up(self, event):
        await self.close()


def tell(message):
    async_to_sync(get_channel_layer().group_send)(GROUP, message)


# The key is gone from the instance when a delete commits, so read it now.
def changed(action, user):
    message = {"type": "user.changed", "action": action, "id": user.pk}
    transaction.on_commit(lambda: tell(message))


@receiver(post_save, sender=User)
def user_saved(sender, instance, created, **kwargs):
    changed("create" if created else "update", instance)


@receiver(post_delete, sender=User)
def user_deleted(sender, instance, **kwargs):
    changed("destroy", instance)


# Close the sockets, as a server does when it starts again.
def hang_up(request):
    tell({"type": "hang.up"})
    return HttpResponse(status=204)

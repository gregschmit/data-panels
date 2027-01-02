# The same tables as the Rails harness (`harness/rrf/app.rb`).
#
# Each model orders by id, so that pages and the ids of an association have one order.

from django.db import models
from django.utils import timezone


class Team(models.Model):
    name = models.CharField(max_length=255)

    class Meta:
        ordering = ["id"]


class User(models.Model):
    STATUSES = [
        ("", "Unknown"),
        ("online", "Online"),
        ("offline", "Offline"),
        ("busy", "Busy"),
    ]

    login = models.CharField(max_length=255, unique=True)
    name = models.CharField(max_length=255, blank=True, default="")
    is_admin = models.BooleanField(default=False)
    age = models.PositiveIntegerField(null=True, blank=True)
    balance = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    status = models.CharField(max_length=255, blank=True, default="", choices=STATUSES)
    last_reviewed_on = models.DateField(null=True, blank=True)
    # Not auto_now_add, because the seed sets this value.
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    manager = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="reports"
    )
    teams = models.ManyToManyField(Team, blank=True, related_name="users")

    class Meta:
        ordering = ["id"]


class Email(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="emails")
    email = models.CharField(max_length=255)
    is_primary = models.BooleanField(default=False)

    class Meta:
        ordering = ["id"]


# A record with a file, which Django keeps in a folder.
class Document(models.Model):
    title = models.CharField(max_length=255)
    file = models.FileField(upload_to="documents", null=True, blank=True)

    class Meta:
        ordering = ["id"]

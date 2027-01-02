# The same records as the Rails harness (`harness/rrf/app.rb`), with the same ids.

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from django.core.files.base import ContentFile
from django.db import transaction

from .models import Document, Email, Team, User

FIRST_NAMES = ["Alice", "Bob", "Carol", "Dave", "Erin", "Frank", "Grace", "Heidi", "Ivan"]
LAST_NAMES = ["Smith", "Jones", "Nguyen", "Garcia", "Kim", "Okafor", "Rossi"]
STATUSES = [value for value, _label in User.STATUSES]


# One transaction, because a commit for each record makes the start slow.
@transaction.atomic
def seed():
    names = ["Support", "Sales", "Engineering", "Design"]
    teams = [Team.objects.create(name=name) for name in names]
    for i in range(57):
        first = FIRST_NAMES[i % len(FIRST_NAMES)]
        login = f"{first.lower()}{i + 1}"
        user = User.objects.create(
            login=login,
            name=f"{first} {LAST_NAMES[i % len(LAST_NAMES)]}",
            is_admin=i % 5 == 0,
            age=20 + (i * 7) % 50,
            # Exact arithmetic gives the values that the Rails harness gets when it rounds floats.
            balance=Decimal("137.31") * i % 5000,
            status=STATUSES[i % len(STATUSES)],
            last_reviewed_on=date(2026, i % 12 + 1, 15),
            created_at=datetime(2026, 1, 1, 9, 30, tzinfo=timezone.utc) + timedelta(days=i),
            manager_id=None if i == 0 else 1,
        )
        user.teams.set([teams[0], teams[2]] if i % 3 == 0 else [teams[i % len(teams)]])
        Email.objects.create(user=user, email=f"{login}@example.com", is_primary=True)
        Email.objects.create(user=user, email=f"{login}@work.example")

    manual = Document.objects.create(title="Manual")
    manual.file.save("manual.txt", ContentFile(b"The manual.\n"))
    Document.objects.create(title="Empty")

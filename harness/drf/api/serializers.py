from rest_framework import serializers

from .models import Document, Email, Team, User


class TeamSerializer(serializers.ModelSerializer):
    class Meta:
        model = Team
        fields = ["id", "name"]


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        # `manager` and `teams` are primary keys: the default of ModelSerializer.
        fields = [
            "id",
            "login",
            "name",
            "is_admin",
            "age",
            "balance",
            "status",
            "last_reviewed_on",
            "created_at",
            "manager",
            "teams",
        ]
        read_only_fields = ["created_at"]


class EmailSerializer(serializers.ModelSerializer):
    class Meta:
        model = Email
        fields = ["id", "user", "email", "is_primary"]


class NestedEmailSerializer(serializers.ModelSerializer):
    # A write names the email that it changes, so the key is not read-only here.
    id = serializers.IntegerField(required=False)

    class Meta:
        model = Email
        fields = ["id", "email", "is_primary"]


# A user with its emails. The framework has no nested write of its own. This is the usual form:
# a write gives the whole list of the emails, and an email that is not in it is removed.
class NestedUserSerializer(serializers.ModelSerializer):
    emails = NestedEmailSerializer(many=True, required=False)

    class Meta:
        model = User
        fields = ["id", "login", "name", "emails"]

    def create(self, validated_data):
        emails = validated_data.pop("emails", [])
        user = super().create(validated_data)
        self.write_emails(user, emails)

        return user

    def update(self, instance, validated_data):
        emails = validated_data.pop("emails", None)
        user = super().update(instance, validated_data)
        if emails is not None:
            self.write_emails(user, emails)

        return user

    def write_emails(self, user, emails):
        kept = []
        for values in emails:
            key = values.pop("id", None)
            if key is None:
                kept.append(user.emails.create(**values).id)
            else:
                user.emails.filter(id=key).update(**values)
                kept.append(key)
        user.emails.exclude(id__in=kept).delete()


class DocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Document
        fields = ["id", "title", "file"]


class AccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "login", "name", "is_admin", "age", "status"]


# Only for the schema: the answer of the extra actions.
class MessageSerializer(serializers.Serializer):
    message = serializers.CharField()

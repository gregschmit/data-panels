from rest_framework import serializers

from .models import Email, Team, User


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


class AccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "login", "name", "is_admin", "age", "status"]


# Only for the schema: the answer of the extra actions.
class MessageSerializer(serializers.Serializer):
    message = serializers.CharField()

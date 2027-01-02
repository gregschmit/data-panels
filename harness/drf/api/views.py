# The pagination and the filter backends of each list are in the settings.

from django.http import Http404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.response import Response

from .models import Document, Email, Team, User
from .pagination import ByCursorPagination, OffsetPagination
from .serializers import (
    AccountSerializer,
    DocumentSerializer,
    EmailSerializer,
    MessageSerializer,
    NestedUserSerializer,
    TeamSerializer,
    UserSerializer,
)


class UserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.all()
    serializer_class = UserSerializer
    filterset_fields = {
        "status": ["exact"],
        "is_admin": ["exact"],
        "manager": ["exact"],
        "teams": ["exact"],
        "age": ["exact", "gte", "lte"],
    }
    search_fields = ["login", "name"]
    ordering_fields = ["id", "login", "name", "age", "balance", "status", "created_at"]

    # Without `extend_schema`, the schema says that these actions take and answer a user.
    @extend_schema(request=None, responses=MessageSerializer)
    @action(detail=True, methods=["post"])
    def promote(self, request, pk=None):
        user = self.get_object()
        user.is_admin = True
        user.save()
        return Response({"message": f"{user.login} is now an admin."})

    @extend_schema(responses=MessageSerializer)
    @action(detail=False)
    def ping(self, request):
        return Response({"message": "pong"})


# The same users, in pages that start at an offset.
class OffsetUserViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = User.objects.all()
    serializer_class = UserSerializer
    pagination_class = OffsetPagination
    ordering_fields = ["id", "login"]


# The same users, in pages that a cursor leads to. This pagination sets the order by itself.
class CursorUserViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = User.objects.all()
    serializer_class = UserSerializer
    pagination_class = ByCursorPagination
    filter_backends = []


# The same users, each with its emails: a write of a user writes them too.
class NestedUserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.prefetch_related("emails")
    serializer_class = NestedUserSerializer
    search_fields = ["login"]


class TeamViewSet(viewsets.ModelViewSet):
    queryset = Team.objects.all()
    serializer_class = TeamSerializer
    search_fields = ["name"]
    ordering_fields = ["id", "name"]


class EmailViewSet(viewsets.ModelViewSet):
    queryset = Email.objects.all()
    serializer_class = EmailSerializer
    filterset_fields = ["user", "is_primary"]
    search_fields = ["email"]
    ordering_fields = ["id", "user", "email", "is_primary"]


# A write with a file comes as the parts of a form. A write with no file comes as JSON.
class DocumentViewSet(viewsets.ModelViewSet):
    queryset = Document.objects.all()
    serializer_class = DocumentSerializer
    parser_classes = [MultiPartParser, JSONParser]


# The first user, as a resource that is one record.
class AccountView(generics.RetrieveUpdateAPIView):
    serializer_class = AccountSerializer

    def get_object(self):
        user = User.objects.first()
        if user is None:
            raise Http404
        return user

from django.conf import settings
from django.urls import include, path, re_path
from django.views.static import serve
from drf_spectacular.views import SpectacularAPIView
from rest_framework.routers import DefaultRouter

from api import live, views

router = DefaultRouter()
router.register("users", views.UserViewSet)
router.register("offset-users", views.OffsetUserViewSet, basename="offset-user")
router.register("cursor-users", views.CursorUserViewSet, basename="cursor-user")
router.register("nested-users", views.NestedUserViewSet, basename="nested-user")
router.register("teams", views.TeamViewSet)
router.register("emails", views.EmailViewSet)
router.register("documents", views.DocumentViewSet)

urlpatterns = [
    path("harness/hangup/", live.hang_up),
    path("api/account/", views.AccountView.as_view()),
    path("api/schema/", SpectacularAPIView.as_view()),
    path("api/", include(router.urls)),
    # The files of the documents.
    re_path(r"^media/(?P<path>.*)$", serve, {"document_root": settings.MEDIA_ROOT}),
]

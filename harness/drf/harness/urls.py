from django.urls import include, path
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

urlpatterns = [
    path("harness/hangup/", live.hang_up),
    path("api/account/", views.AccountView.as_view()),
    path("api/schema/", SpectacularAPIView.as_view()),
    path("api/", include(router.urls)),
]

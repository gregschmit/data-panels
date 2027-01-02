# In its own module, because the settings name this class and `views` cannot be imported
# while Django REST Framework reads them.

from rest_framework.pagination import (
    CursorPagination,
    LimitOffsetPagination,
    PageNumberPagination,
)


class Pagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 100


class OffsetPagination(LimitOffsetPagination):
    default_limit = 10
    max_limit = 50


class ByCursorPagination(CursorPagination):
    page_size = 10
    ordering = "id"

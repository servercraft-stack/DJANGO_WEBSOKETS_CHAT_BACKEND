from rest_framework.pagination import PageNumberPagination, CursorPagination


class StandardResultsSetPagination(PageNumberPagination):
    """Standard page-number pagination for general REST endpoints."""
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100


class ChatMessageCursorPagination(CursorPagination):
    """
    Cursor-based pagination for high-throughput message history.
    Guarantees stable pagination even as new messages are inserted in real time.
    """
    page_size = 30
    page_size_query_param = 'page_size'
    max_page_size = 100
    ordering = '-created_at'  # Fetch newest messages first, client reverses for chat feed

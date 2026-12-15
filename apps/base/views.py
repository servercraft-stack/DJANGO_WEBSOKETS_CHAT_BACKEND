from rest_framework.response import Response
from rest_framework import status


def ratelimited(request, exception=None):
    """Fallback rate limit error response."""
    return Response({
        'status': 'error',
        'message': 'Rate limit exceeded. Please wait before retrying this request.'
    }, status=status.HTTP_429_TOO_MANY_REQUESTS)

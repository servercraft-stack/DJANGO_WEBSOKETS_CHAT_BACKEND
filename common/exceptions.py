import logging
from rest_framework.views import exception_handler
from rest_framework.response import Response
from rest_framework import status

logger = logging.getLogger(__name__)


def custom_exception_handler(exc, context):
    """
    Standardized REST API exception handler.
    Normalizes errors into { "status": "error", "message": "...", "errors": {...} }
    """
    response = exception_handler(exc, context)

    if response is not None:
        custom_data = {
            'status': 'error',
            'code': response.status_code,
            'message': 'Request processing failed.',
            'errors': response.data
        }
        if isinstance(response.data, dict) and 'detail' in response.data:
            custom_data['message'] = str(response.data['detail'])
        response.data = custom_data
    else:
        logger.exception("Unhandled server exception: %s", exc, exc_info=exc)
        return Response(
            {
                'status': 'error',
                'code': status.HTTP_500_INTERNAL_SERVER_ERROR,
                'message': 'An unexpected internal server error occurred.',
                'errors': {'detail': str(exc)}
            },
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )

    return response

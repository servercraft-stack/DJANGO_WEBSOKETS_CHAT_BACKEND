from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.contrib.auth import get_user_model
from .models import WebPushSubscription

User = get_user_model()


class WebPushSubscribeView(APIView):
    """
    POST: Register a Web Push subscription for the authenticated user.
    Body: { endpoint, p256dh_key, auth_key }
    """
    permission_classes = (IsAuthenticated,)

    def post(self, request):
        endpoint = request.data.get('endpoint', '').strip()
        p256dh_key = request.data.get('p256dh_key', '').strip()
        auth_key = request.data.get('auth_key', '').strip()

        if not all([endpoint, p256dh_key, auth_key]):
            return Response(
                {
                    'status': 'error',
                    'message': 'endpoint, p256dh_key, and auth_key are required.',
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        subscription, created = WebPushSubscription.objects.update_or_create(
            user=request.user,
            endpoint=endpoint,
            defaults={
                'p256dh_key': p256dh_key,
                'auth_key': auth_key,
                'is_active': True,
            },
        )

        return Response(
            {
                'status': 'success',
                'message': 'Push subscription registered.' if created else 'Push subscription updated.',
                'data': {
                    'id': str(subscription.id),
                    'endpoint': subscription.endpoint,
                },
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class WebPushUnsubscribeView(APIView):
    """
    DELETE: Remove a Web Push subscription by endpoint.
    Body: { endpoint }
    """
    permission_classes = (IsAuthenticated,)

    def delete(self, request):
        endpoint = request.data.get('endpoint', '').strip()
        if not endpoint:
            return Response(
                {
                    'status': 'error',
                    'message': 'endpoint is required.',
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        deleted_count, _ = WebPushSubscription.objects.filter(
            user=request.user,
            endpoint=endpoint,
        ).delete()

        return Response(
            {
                'status': 'success',
                'message': 'Push subscription removed.' if deleted_count else 'No matching subscription found.',
            },
            status=status.HTTP_200_OK,
        )


class VAPIDPublicKeyView(APIView):
    """
    GET: Returns the VAPID public key for the frontend to use when subscribing to push notifications.
    """
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        from django.conf import settings
        public_key = getattr(settings, 'VAPID_PUBLIC_KEY', '')
        return Response({
            'status': 'success',
            'data': {
                'public_key': public_key,
            },
        }, status=status.HTTP_200_OK)

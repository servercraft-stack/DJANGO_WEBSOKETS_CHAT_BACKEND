import json
import logging
from typing import Optional, Dict
from django.contrib.auth import get_user_model
from django.conf import settings
from .models import DeviceToken, WebPushSubscription

logger = logging.getLogger(__name__)
User = get_user_model()


class PushNotificationService:
    """
    Service for dispatching push notifications via FCM / APNs to registered device tokens.
    """

    @classmethod
    def send_to_user(cls, user_id: str, title: str, body: str, data: Optional[Dict] = None):
        tokens = DeviceToken.objects.filter(user_id=user_id, is_active=True)
        if not tokens.exists():
            return

        logger.info(f"Dispatching push notification to user {user_id} ({tokens.count()} devices): '{title}'")

        for dt in tokens:
            try:
                cls._dispatch_to_device(dt.token, dt.platform, title, body, data)
            except Exception as e:
                logger.error(f"Failed to send notification to token {dt.token[:10]}...: {e}")

    @classmethod
    def _dispatch_to_device(cls, token: str, platform: str, title: str, body: str, data: Optional[Dict] = None):
        # Stub for FCM / APNs payload dispatch
        pass


class WebPushService:
    """
    Service for sending Web Push notifications via the Web Push Protocol.
    Uses pywebpush to deliver notifications to browser service workers.
    """

    @classmethod
    def _get_vapid_private_key(cls) -> str:
        return getattr(settings, 'VAPID_PRIVATE_KEY', '')

    @classmethod
    def _get_vapid_claims(cls) -> Dict:
        return {
            'sub': getattr(settings, 'VAPID_CLAIMS_EMAIL', 'mailto:admin@streams.app'),
        }

    @classmethod
    def send_to_user(cls, user_id: str, title: str, body: str, url: str = '/', data: Optional[Dict] = None):
        """
        Sends a web push notification to all active subscriptions of a user.
        Cleans up expired/invalid subscriptions automatically.
        """
        from pywebpush import webpush, WebPushException

        vapid_private_key = cls._get_vapid_private_key()
        if not vapid_private_key:
            logger.warning("VAPID_PRIVATE_KEY not configured — skipping web push.")
            return

        subscriptions = WebPushSubscription.objects.filter(
            user_id=user_id,
            is_active=True,
        )

        if not subscriptions.exists():
            return

        logger.info(f"Sending web push to user {user_id} ({subscriptions.count()} subscriptions): '{title}'")

        payload = json.dumps({
            'title': title,
            'body': body,
            'url': url,
            'icon': '/icon-192x192.png',
            'data': data or {},
        })

        vapid_private_key = cls._get_vapid_private_key()
        vapid_claims = cls._get_vapid_claims()

        failed_subs = []
        for sub in subscriptions:
            try:
                subscription_info = {
                    'endpoint': sub.endpoint,
                    'keys': {
                        'p256dh': sub.p256dh_key,
                        'auth': sub.auth_key,
                    },
                }
                webpush(
                    subscription_info=subscription_info,
                    data=payload,
                    vapid_private_key=vapid_private_key,
                    vapid_claims=vapid_claims,
                )
            except WebPushException as e:
                status_code = getattr(e, 'response', None)
                if status_code is not None and hasattr(status_code, 'status_code'):
                    status_code = status_code.status_code
                # 404 = subscription expired, 410 = subscription revoked
                if status_code in (404, 410):
                    logger.info(f"Removing expired web push subscription {sub.id}")
                    failed_subs.append(sub.id)
                else:
                    logger.error(f"Web push failed for subscription {sub.id}: {e}")
            except Exception as e:
                logger.error(f"Unexpected error sending web push to {sub.id}: {e}")

        # Clean up expired subscriptions
        if failed_subs:
            WebPushSubscription.objects.filter(id__in=failed_subs).delete()

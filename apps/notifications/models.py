import uuid
from django.conf import settings
from django.db import models


class DevicePlatform(models.TextChoices):
    ANDROID = 'ANDROID', 'Android'
    IOS = 'IOS', 'iOS'
    WEB = 'WEB', 'Web'


class DeviceToken(models.Model):
    """
    Stores FCM / APNs device push tokens registered per user.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='device_tokens'
    )
    token = models.CharField(max_length=255, unique=True, db_index=True)
    platform = models.CharField(
        max_length=20,
        choices=DevicePlatform.choices,
        default=DevicePlatform.ANDROID
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'notification_device_tokens'
        ordering = ['-updated_at']

    def __str__(self):
        return f"{self.platform} token for {self.user.username}"


class WebPushSubscription(models.Model):
    """
    Stores Web Push API subscriptions for browser push notifications.
    Each subscription corresponds to a browser/service-worker registration.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='web_push_subscriptions'
    )
    endpoint = models.URLField(max_length=512, db_index=True)
    p256dh_key = models.CharField(max_length=255, help_text="Base64-encoded P-256 DH public key")
    auth_key = models.CharField(max_length=255, help_text="Base64-encoded auth secret")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'web_push_subscriptions'
        ordering = ['-updated_at']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'endpoint'],
                name='unique_web_push_subscription',
            ),
        ]

    def __str__(self):
        return f"Web push for {self.user.email} ({self.endpoint[:50]}...)"

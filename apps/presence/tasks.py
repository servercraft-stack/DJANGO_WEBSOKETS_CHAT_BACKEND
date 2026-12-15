import logging
from celery import shared_task
from django.utils import timezone
from django.contrib.auth import get_user_model
from .services import PresenceService

logger = logging.getLogger(__name__)
User = get_user_model()


@shared_task(name='apps.presence.tasks.sync_stale_presence')
def sync_stale_presence():
    """
    Periodic task: checks users marked as is_online=True in DB,
    verifies if their Redis presence key is still valid,
    and marks expired users as offline.
    """
    online_users = User.objects.filter(is_online=True).values_list('id', flat=True)
    stale_count = 0
    now = timezone.now()

    for uid in online_users:
        if not PresenceService.is_user_online(str(uid)):
            User.objects.filter(id=uid).update(is_online=False, last_seen=now)
            stale_count += 1

    if stale_count > 0:
        logger.info(f"Cleaned up {stale_count} stale online user presence states.")
    return stale_count

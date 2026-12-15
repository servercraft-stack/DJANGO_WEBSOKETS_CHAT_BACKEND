from django.db.models.signals import post_save
from django.dispatch import receiver
from apps.chat.models import Message
from apps.chat.tasks import fan_out_offline_notifications


@receiver(post_save, sender=Message)
def handle_message_post_save(sender, instance, created, **kwargs):
    """Dispatches background tasks when a new message is saved to PostgreSQL."""
    if created and not instance.is_deleted:
        # Fan out notifications to offline users asynchronously
        fan_out_offline_notifications.delay(str(instance.id))

import logging
from celery import shared_task
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.contrib.auth import get_user_model
from apps.chat.constants import WSEventType
from apps.chat.models import Message, Membership
from apps.chat.services.message_service import create_message
from apps.presence.services import PresenceService
from apps.notifications.tasks import send_push_notification_task

logger = logging.getLogger(__name__)
User = get_user_model()


def _broadcast(group_name: str, event: str, data: dict) -> None:
    """Publish from a Celery process through the shared Channels layer."""
    channel_layer = get_channel_layer()
    if channel_layer:
        async_to_sync(channel_layer.group_send)(group_name, {
            'type': 'chat_broadcast_event', 'event': event, 'data': data,
        })


@shared_task(
    bind=True,
    name='apps.chat.tasks.persist_realtime_message',
    max_retries=3,
    acks_late=True,
    reject_on_worker_lost=True,
)
def persist_realtime_message(
    self, conversation_id: str, sender_id: str, content: str, message_type: str,
    parent_message_id: str | None, client_id: str, client_sent_at: float | None = None,
    queued_at: float | None = None,
):
    """Durably write an already-rendered WebSocket message and reconcile clients."""
    try:
        import uuid
        from apps.chat.serializers import MessageSerializer

        sender = User.objects.get(id=sender_id, is_active=True)
        message, _ = create_message(
            conversation_id=uuid.UUID(conversation_id), sender=sender, content=content,
            message_type=message_type,
            parent_message_id=uuid.UUID(parent_message_id) if parent_message_id else None,
            client_id=client_id,
        )
        payload = MessageSerializer(message).data
        payload['client_sent_at'] = client_sent_at
        payload['queued_at'] = queued_at
        _broadcast(f'conversation_{conversation_id}', WSEventType.MESSAGE_NEW, payload)
        return str(message.id)
    except Exception as exc:
        logger.exception('Failed to persist realtime message %s', client_id)
        if self.request.retries < self.max_retries:
            raise self.retry(exc=exc, countdown=2 ** self.request.retries)
        _broadcast(f'user_{sender_id}', WSEventType.MESSAGE_FAILED, {
            'conversation_id': conversation_id,
            'client_id': client_id,
            'message': 'Message could not be saved. Please try again.',
        })
        raise


@shared_task(name='apps.chat.tasks.fan_out_offline_notifications')
def fan_out_offline_notifications(message_id: str):
    """
    Identifies offline recipients of a newly sent message and triggers push notifications.
    """
    try:
        message = Message.objects.select_related('conversation', 'sender').get(id=message_id)
    except Message.DoesNotExist:
        return

    # Find members who are not the sender
    recipients = (
        Membership.objects.filter(conversation=message.conversation)
        .exclude(user=message.sender)
        .select_related('user')
    )

    for member in recipients:
        if member.is_muted:
            continue

        # Check if recipient is offline in Redis
        is_online = PresenceService.is_user_online(str(member.user_id))
        if not is_online:
            title = message.conversation.title if message.conversation.is_group else message.sender.display_name
            body = message.content if message.content else f"Sent an attachment: {message.message_type}"
            send_push_notification_task.delay(
                user_id=str(member.user_id),
                title=title,
                body=body,
                data={
                    'conversation_id': str(message.conversation_id),
                    'message_id': str(message.id),
                    'sender_id': str(message.sender_id),
                }
            )


@shared_task(name='apps.chat.tasks.process_media_attachment')
def process_media_attachment(attachment_id: str):
    """Background task to generate thumbnails or transcode media."""
    logger.info(f"Processing media attachment {attachment_id}")
    # Processing hooks for Pillow image resizing / ffmpeg video thumbnailing

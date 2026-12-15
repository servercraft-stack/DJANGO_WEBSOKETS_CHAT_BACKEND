from typing import TYPE_CHECKING, List, Optional, Tuple
import uuid
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from apps.chat.models import Conversation, Membership, Message, Attachment, MessageStatus
from apps.chat.constants import ConversationType, MessageType, DeliveryStatus
from apps.friends.models import FriendRequest

if TYPE_CHECKING:
    from apps.user.models import User
else:
    User = get_user_model()


def create_message(
    conversation_id: uuid.UUID,
    sender: User,
    content: str,
    message_type: str = MessageType.TEXT,
    parent_message_id: Optional[uuid.UUID] = None,
    client_id: Optional[str] = None,
    attachments_data: Optional[List[dict]] = None
) -> Tuple[Message, bool]:
    """
    Atomically creates a new message, seeds recipient MessageStatus records,
    and updates conversation activity timestamp.
    Supports client_id idempotency to prevent duplicates from network retries.
    """
    # 1. Verify membership
    is_member = Membership.objects.filter(
        conversation_id=conversation_id,
        user=sender
    ).exists()
    if not is_member and not sender.is_superuser:
        raise PermissionDenied("User is not a member of this conversation.")

    # 2. Check client_id idempotency if provided
    if client_id:
        existing = Message.objects.filter(
            conversation_id=conversation_id,
            sender=sender,
            client_id=client_id
        ).first()
        if existing:
            return existing, False

    try:
        with transaction.atomic():
            # NOTE: select_for_update() is intentionally avoided because Neon uses
            # PgBouncer in transaction-mode pooling where row-level locks are not
            # reliable.  We rely on the transaction + unique constraints instead.
            conversation = Conversation.objects.get(id=conversation_id)

            # 3. For direct conversations, verify friendship
            if conversation.type == ConversationType.DIRECT:
                other_member = Membership.objects.filter(
                    conversation=conversation
                ).exclude(user=sender).first()
                if other_member and not FriendRequest.are_friends(sender, other_member.user):
                    raise PermissionDenied("You must be friends with this user to send messages.")

            parent_message = None
            if parent_message_id:
                parent_message = Message.objects.filter(
                    id=parent_message_id,
                    conversation_id=conversation_id
                ).first()

            message = Message.objects.create(
                conversation=conversation,
                sender=sender,
                message_type=message_type,
                content=content or '',
                parent_message=parent_message,
                client_id=client_id
            )

            # Process optional attachments
            if attachments_data:
                attachments = [
                    Attachment(
                        message=message,
                        file=att.get('file'),
                        file_type=att.get('file_type', ''),
                        file_size=att.get('file_size', 0),
                        thumbnail=att.get('thumbnail'),
                        duration_seconds=att.get('duration_seconds')
                    )
                    for att in attachments_data if att.get('file')
                ]
                if attachments:
                    Attachment.objects.bulk_create(attachments)

            # Create MessageStatus for all other members
            recipient_user_ids = list(
                Membership.objects.filter(conversation=conversation)
                .exclude(user=sender)
                .values_list('user_id', flat=True)
            )
            if recipient_user_ids:
                statuses = [
                    MessageStatus(
                        message=message,
                        user_id=uid,
                        status=DeliveryStatus.SENT
                    )
                    for uid in recipient_user_ids
                ]
                MessageStatus.objects.bulk_create(statuses, ignore_conflicts=True)

            # Update last_message_at timestamp
            conversation.last_message_at = message.created_at
            conversation.save(update_fields=['last_message_at', 'updated_at'])

            return message, True
    except IntegrityError:
        if client_id:
            existing = Message.objects.filter(
                conversation_id=conversation_id, sender=sender, client_id=client_id
            ).first()
            if existing:
                return existing, False
        raise


def mark_messages_delivered(
    user: User,
    message_ids: Optional[List[uuid.UUID]] = None,
    conversation_id: Optional[uuid.UUID] = None
) -> List[MessageStatus]:
    """
    Marks messages as DELIVERED for the specified recipient user.
    """
    now = timezone.now()
    qs = MessageStatus.objects.filter(
        user=user,
        status=DeliveryStatus.SENT
    )

    if message_ids:
        qs = qs.filter(message_id__in=message_ids)
    elif conversation_id:
        qs = qs.filter(message__conversation_id=conversation_id)

    updated_statuses = []
    with transaction.atomic():
        statuses_to_update = list(qs.select_related('message'))
        for status_obj in statuses_to_update:
            status_obj.status = DeliveryStatus.DELIVERED
            status_obj.delivered_at = now
            status_obj.save(update_fields=['status', 'delivered_at'])
            updated_statuses.append(status_obj)

    return updated_statuses


def mark_messages_read(
    user: User,
    conversation_id: uuid.UUID,
    up_to_message_id: Optional[uuid.UUID] = None
) -> List[MessageStatus]:
    """
    Marks all unread messages in a conversation as READ for this user,
    and updates the user's membership last_read timestamp.
    """
    now = timezone.now()
    qs = MessageStatus.objects.filter(
        user=user,
        message__conversation_id=conversation_id
    ).exclude(status=DeliveryStatus.READ)

    if up_to_message_id:
        # Only mark messages up to the given message's created_at
        target_msg = Message.objects.filter(id=up_to_message_id).first()
        if target_msg:
            qs = qs.filter(message__created_at__lte=target_msg.created_at)

    updated_statuses = []
    with transaction.atomic():
        statuses_to_update = list(qs.select_related('message'))
        for status_obj in statuses_to_update:
            status_obj.status = DeliveryStatus.READ
            status_obj.read_at = now
            if not status_obj.delivered_at:
                status_obj.delivered_at = now
            status_obj.save(update_fields=['status', 'delivered_at', 'read_at'])
            updated_statuses.append(status_obj)

        # Update Membership record
        latest_read_msg = (
            Message.objects.filter(conversation_id=conversation_id)
            .filter(created_at__lte=now)
            .order_by('-created_at')
            .first()
        )
        Membership.objects.filter(
            conversation_id=conversation_id,
            user=user
        ).update(
            last_read_at=now,
            last_read_message=latest_read_msg
        )

    return updated_statuses


def soft_delete_message(message_id: uuid.UUID, requested_by: User) -> Message:
    """
    Soft deletes a message if requested by the sender or a group administrator.
    """
    message = Message.objects.select_related('conversation').get(id=message_id)

    is_sender = (message.sender_id == requested_by.id)
    is_admin = False
    if message.conversation.is_group:
        is_admin = Membership.objects.filter(
            conversation=message.conversation,
            user=requested_by,
            role='ADMIN'
        ).exists()

    if not (is_sender or is_admin or requested_by.is_superuser):
        raise PermissionDenied("You do not have permission to delete this message.")

    message.soft_delete()
    return message


def get_conversation_messages(conversation_id: uuid.UUID, user: User):
    """
    Retrieves message history for a conversation after verifying user membership.
    """
    is_member = Membership.objects.filter(
        conversation_id=conversation_id,
        user=user
    ).exists()
    if not is_member and not user.is_superuser:
        raise PermissionDenied("You are not a participant in this conversation.")

    return (
        Message.objects.filter(conversation_id=conversation_id)
        .select_related('sender', 'parent_message', 'parent_message__sender')
        .prefetch_related('attachments', 'statuses__user')
        .order_by('-created_at')
    )

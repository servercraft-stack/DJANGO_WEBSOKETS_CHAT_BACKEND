import uuid
from django.conf import settings
from django.db import models
from django.utils import timezone
from common.utils import get_avatar_upload_path, get_attachment_upload_path
from .constants import ConversationType, ParticipantRole, MessageType, DeliveryStatus


class Conversation(models.Model):
    """
    Represents a direct 1-on-1 or group chat conversation.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    type = models.CharField(
        max_length=10,
        choices=ConversationType.choices,
        default=ConversationType.DIRECT,
        db_index=True
    )
    title = models.CharField(max_length=128, blank=True, null=True)
    avatar = models.ImageField(upload_to=get_avatar_upload_path, blank=True, null=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_conversations'
    )
    last_message_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'chat_conversations'
        ordering = ['-last_message_at', '-created_at']

    def __str__(self):
        return f"{self.type} - {self.title or str(self.id)}"

    @property
    def is_group(self):
        return self.type == ConversationType.GROUP


class Membership(models.Model):
    """
    Represents membership/participation in a conversation.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.CASCADE,
        related_name='memberships'
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='chat_memberships'
    )
    role = models.CharField(
        max_length=10,
        choices=ParticipantRole.choices,
        default=ParticipantRole.MEMBER
    )
    joined_at = models.DateTimeField(auto_now_add=True)
    is_muted = models.BooleanField(default=False)
    last_read_at = models.DateTimeField(null=True, blank=True)
    last_read_message = models.ForeignKey(
        'Message',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='+'
    )

    class Meta:
        db_table = 'chat_memberships'
        unique_together = ('conversation', 'user')
        indexes = [
            models.Index(fields=['user', 'conversation']),
        ]

    def __str__(self):
        return f"{self.user.username} in {self.conversation_id} ({self.role})"


class Message(models.Model):
    """
    Represents an individual chat message within a conversation.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.CASCADE,
        related_name='messages'
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='sent_messages'
    )
    message_type = models.CharField(
        max_length=20,
        choices=MessageType.choices,
        default=MessageType.TEXT
    )
    content = models.TextField(blank=True, default='')
    parent_message = models.ForeignKey(
        'self',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='replies'
    )
    client_id = models.CharField(
        max_length=64,
        null=True,
        blank=True,
        db_index=True,
        help_text="Client-side ID for message deduplication and optimistic UI"
    )
    is_deleted = models.BooleanField(
        default=False,
        help_text="Soft-delete flag for 'Delete for everyone'"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'chat_messages'
        ordering = ['created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['conversation', 'sender', 'client_id'],
                name='unique_message_client_id_per_sender',
            ),
        ]
        indexes = [
            models.Index(fields=['conversation', 'created_at']),
        ]

    def __str__(self):
        return f"Msg {self.id} from {self.sender.username} in {self.conversation_id}"

    def soft_delete(self):
        self.is_deleted = True
        self.content = "This message was deleted."
        self.save(update_fields=['is_deleted', 'content', 'updated_at'])


class Attachment(models.Model):
    """
    Represents media/file attachments linked to a Message.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    message = models.ForeignKey(
        Message,
        on_delete=models.CASCADE,
        related_name='attachments'
    )
    file = models.FileField(upload_to=get_attachment_upload_path)
    file_type = models.CharField(max_length=64, blank=True)
    file_size = models.PositiveBigIntegerField(default=0)
    thumbnail = models.ImageField(upload_to='thumbnails/', null=True, blank=True)
    duration_seconds = models.PositiveIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'chat_attachments'

    def __str__(self):
        return f"Attachment {self.id} for message {self.message_id}"


class Reaction(models.Model):
    """
    Emoji reaction on a message, one per user per message per emoji.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    message = models.ForeignKey(
        Message,
        on_delete=models.CASCADE,
        related_name='reactions'
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='message_reactions'
    )
    emoji = models.CharField(max_length=32)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'chat_reactions'
        unique_together = ('message', 'user', 'emoji')
        indexes = [
            models.Index(fields=['message', 'emoji']),
        ]

    def __str__(self):
        return f"{self.emoji} by {self.user.username} on msg {self.message_id}"


class MessageStatus(models.Model):
    """
    Tracks delivery and read receipt timestamps per recipient.
    Essential for both 1-on-1 chats and group chats with N participants.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    message = models.ForeignKey(
        Message,
        on_delete=models.CASCADE,
        related_name='statuses'
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='received_message_statuses'
    )
    status = models.CharField(
        max_length=15,
        choices=DeliveryStatus.choices,
        default=DeliveryStatus.SENT,
        db_index=True
    )
    delivered_at = models.DateTimeField(null=True, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'chat_message_statuses'
        unique_together = ('message', 'user')
        indexes = [
            models.Index(fields=['user', 'status']),
            models.Index(fields=['message', 'user']),
        ]

    def __str__(self):
        return f"Status {self.status} for msg {self.message_id} to {self.user.username}"

    def mark_delivered(self):
        if self.status == DeliveryStatus.SENT:
            self.status = DeliveryStatus.DELIVERED
            self.delivered_at = timezone.now()
            self.save(update_fields=['status', 'delivered_at'])

    def mark_read(self):
        if self.status != DeliveryStatus.READ:
            now = timezone.now()
            self.status = DeliveryStatus.READ
            self.read_at = now
            if not self.delivered_at:
                self.delivered_at = now
            self.save(update_fields=['status', 'delivered_at', 'read_at'])

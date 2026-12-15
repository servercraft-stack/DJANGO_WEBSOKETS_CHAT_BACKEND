from django.db import models
from django.utils.translation import gettext_lazy as _


class ConversationType(models.TextChoices):
    DIRECT = 'DIRECT', _('Direct Message')
    GROUP = 'GROUP', _('Group Chat')


class ParticipantRole(models.TextChoices):
    ADMIN = 'ADMIN', _('Admin')
    MEMBER = 'MEMBER', _('Member')


class MessageType(models.TextChoices):
    TEXT = 'TEXT', _('Text')
    IMAGE = 'IMAGE', _('Image')
    VIDEO = 'VIDEO', _('Video')
    AUDIO = 'AUDIO', _('Audio / Voice Note')
    DOCUMENT = 'DOCUMENT', _('Document')
    LOCATION = 'LOCATION', _('Location')
    SYSTEM = 'SYSTEM', _('System Notification')


class DeliveryStatus(models.TextChoices):
    SENT = 'SENT', _('Sent to Server')
    DELIVERED = 'DELIVERED', _('Delivered to Device')
    READ = 'READ', _('Read by Recipient')


class WSEventType:
    """WebSocket event action strings for bidirectional protocol."""
    # Inbound Client Actions
    CHAT_MESSAGE = 'chat.message'
    CHAT_TYPING = 'chat.typing'
    CHAT_READ = 'chat.read'
    CHAT_DELIVERED = 'chat.delivered'
    HEARTBEAT = 'heartbeat'

    # Outbound Broadcast Events
    MESSAGE_NEW = 'message.new'
    MESSAGE_QUEUED = 'message.queued'
    MESSAGE_FAILED = 'message.failed'
    MESSAGE_STATUS_UPDATE = 'message.status_update'
    MESSAGE_DELETED = 'message.deleted'
    MESSAGE_REACTION = 'message.reaction'
    TYPING_STATUS = 'typing.status'
    CONVERSATION_NEW = 'conversation.new'
    CONVERSATION_UPDATED = 'conversation.updated'
    PRESENCE_CHANGED = 'presence.changed'
    FRIEND_REQUEST_NEW = 'friend_request.new'
    FRIEND_REQUEST_ACCEPTED = 'friend_request.accepted'
    ERROR = 'error'
    PONG = 'pong'

from rest_framework import permissions
from apps.chat.models import Membership, Conversation, Message
from apps.chat.constants import ParticipantRole


class IsConversationParticipant(permissions.BasePermission):
    """
    Allows access only to authenticated participants of the conversation.
    """
    def has_object_permission(self, request, view, obj):
        if not request.user or not request.user.is_authenticated:
            return False

        if isinstance(obj, Conversation):
            return Membership.objects.filter(conversation=obj, user=request.user).exists()
        elif isinstance(obj, Message):
            return Membership.objects.filter(conversation=obj.conversation, user=request.user).exists()
        elif isinstance(obj, Membership):
            return obj.conversation.memberships.filter(user=request.user).exists()

        return False


class IsMessageSender(permissions.BasePermission):
    """
    Allows access only to the sender of the message.
    """
    def has_object_permission(self, request, view, obj):
        if not request.user or not request.user.is_authenticated:
            return False
        return obj.sender_id == request.user.id


class IsGroupAdmin(permissions.BasePermission):
    """
    Allows access only to group administrators.
    """
    def has_object_permission(self, request, view, obj):
        if not request.user or not request.user.is_authenticated:
            return False
        if isinstance(obj, Conversation):
            return Membership.objects.filter(
                conversation=obj,
                user=request.user,
                role=ParticipantRole.ADMIN
            ).exists()
        return False

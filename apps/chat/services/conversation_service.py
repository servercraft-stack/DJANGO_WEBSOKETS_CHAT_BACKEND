from typing import TYPE_CHECKING, List, Optional
import uuid
from django.db import transaction
from django.db.models import Count, Q, Max
from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from apps.chat.models import Conversation, Membership, Message, MessageStatus
from apps.chat.constants import ConversationType, ParticipantRole, DeliveryStatus
from apps.friends.models import FriendRequest

if TYPE_CHECKING:
    from apps.user.models import User
else:
    User = get_user_model()


def get_or_create_direct_conversation(user1: User, user2: User) -> tuple[Conversation, bool]:
    """
    Retrieves an existing 1-on-1 direct conversation between user1 and user2,
    or creates a new direct conversation atomically.
    """
    if user1.id == user2.id:
        raise ValidationError("Cannot create a direct conversation with yourself.")

    # Enforce friendship: only friends can start direct conversations
    if not FriendRequest.are_friends(user1, user2):
        raise PermissionDenied("You must be friends with this user to start a conversation.")

    # Find conversations where type is DIRECT and both users are members
    existing_conv = (
        Conversation.objects.filter(type=ConversationType.DIRECT)
        .filter(memberships__user=user1)
        .filter(memberships__user=user2)
        .first()
    )
    if existing_conv:
        return existing_conv, False

    with transaction.atomic():
        conv = Conversation.objects.create(
            type=ConversationType.DIRECT,
            created_by=user1
        )
        Membership.objects.create(conversation=conv, user=user1, role=ParticipantRole.MEMBER)
        Membership.objects.create(conversation=conv, user=user2, role=ParticipantRole.MEMBER)
        return conv, True


def create_group_conversation(
    creator: User,
    title: str,
    participant_ids: Optional[List[uuid.UUID]] = None,
    avatar=None
) -> Conversation:
    """
    Creates a new group conversation with the creator as ADMIN and adds participants.
    """
    if not title or not title.strip():
        raise ValidationError("Group title cannot be empty.")

    with transaction.atomic():
        conv = Conversation.objects.create(
            type=ConversationType.GROUP,
            title=title.strip(),
            avatar=avatar,
            created_by=creator
        )
        # Add creator as Admin
        Membership.objects.create(
            conversation=conv,
            user=creator,
            role=ParticipantRole.ADMIN
        )

        if participant_ids:
            # Filter valid users excluding creator
            users_to_add = User.objects.filter(id__in=participant_ids).exclude(id=creator.id)
            memberships = [
                Membership(conversation=conv, user=u, role=ParticipantRole.MEMBER)
                for u in users_to_add
            ]
            Membership.objects.bulk_create(memberships, ignore_conflicts=True)

        return conv


def add_participants(
    conversation: Conversation,
    user_ids: List[uuid.UUID],
    added_by: User
) -> List[Membership]:
    """Adds new members to a group conversation, ensuring the caller has ADMIN rights."""
    if not conversation.is_group:
        raise ValidationError("Cannot add participants to a direct conversation.")

    admin_membership = Membership.objects.filter(
        conversation=conversation,
        user=added_by,
        role=ParticipantRole.ADMIN
    ).first()

    if not admin_membership and not added_by.is_superuser:
        raise PermissionDenied("Only group administrators can add participants.")

    users = User.objects.filter(id__in=user_ids)
    existing_user_ids = set(
        Membership.objects.filter(conversation=conversation).values_list('user_id', flat=True)
    )

    new_memberships = [
        Membership(conversation=conversation, user=u, role=ParticipantRole.MEMBER)
        for u in users if u.id not in existing_user_ids
    ]
    if new_memberships:
        Membership.objects.bulk_create(new_memberships)

    return new_memberships


def remove_participant(
    conversation: Conversation,
    user_id: uuid.UUID,
    removed_by: User
) -> bool:
    """Removes a user from a group conversation (admin removal or member leaving)."""
    if not conversation.is_group:
        raise ValidationError("Cannot remove participants from a direct conversation.")

    target_membership = Membership.objects.filter(
        conversation=conversation,
        user_id=user_id
    ).first()

    if not target_membership:
        return False

    is_self = (removed_by.id == user_id)
    is_admin = Membership.objects.filter(
        conversation=conversation,
        user=removed_by,
        role=ParticipantRole.ADMIN
    ).exists()

    if not (is_self or is_admin or removed_by.is_superuser):
        raise PermissionDenied("You do not have permission to remove this participant.")

    target_membership.delete()
    return True


def get_user_conversations(user: User):
    """
    Returns queryset of conversations the user belongs to,
    ordered by the most recent message timestamp.
    """
    return (
        Conversation.objects.filter(memberships__user=user)
        .prefetch_related('memberships__user', 'messages')
        .order_by('-last_message_at', '-created_at')
    )

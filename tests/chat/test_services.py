from django.test import TestCase
from django.contrib.auth import get_user_model
from apps.chat.constants import ConversationType, DeliveryStatus
from apps.chat.services.conversation_service import (
    get_or_create_direct_conversation,
    create_group_conversation,
    add_participants,
    remove_participant,
)
from apps.chat.services.message_service import (
    create_message,
    mark_messages_delivered,
    mark_messages_read,
    soft_delete_message,
)

from apps.friends.models import FriendRequest, FriendRequestStatus

User = get_user_model()


class ChatServicesTest(TestCase):
    def setUp(self):
        self.alice = User.objects.create_user(email='alice@example.com', password='password', is_active=True, first_name='Alice')
        self.bob = User.objects.create_user(email='bob@example.com', password='password', is_active=True, first_name='Bob')
        self.charlie = User.objects.create_user(email='charlie@example.com', password='password', is_active=True, first_name='Charlie')
        FriendRequest.objects.create(from_user=self.alice, to_user=self.bob, status=FriendRequestStatus.ACCEPTED)

    def test_direct_conversation_idempotency(self):
        conv1, created1 = get_or_create_direct_conversation(self.alice, self.bob)
        self.assertTrue(created1)

        conv2, created2 = get_or_create_direct_conversation(self.alice, self.bob)
        self.assertFalse(created2)
        self.assertEqual(conv1.id, conv2.id)

        # Reverse order should return same conversation
        conv3, created3 = get_or_create_direct_conversation(self.bob, self.alice)
        self.assertFalse(created3)
        self.assertEqual(conv1.id, conv3.id)

    def test_create_group_and_participants(self):
        group = create_group_conversation(
            creator=self.alice,
            title='Project Team',
            participant_ids=[self.bob.id]
        )
        self.assertEqual(group.type, ConversationType.GROUP)
        self.assertEqual(group.memberships.count(), 2)

        # Add charlie
        add_participants(group, [self.charlie.id], added_by=self.alice)
        self.assertEqual(group.memberships.count(), 3)

        # Remove bob
        removed = remove_participant(group, self.bob.id, removed_by=self.alice)
        self.assertTrue(removed)
        self.assertEqual(group.memberships.count(), 2)

    def test_message_creation_and_receipts(self):
        conv, _ = get_or_create_direct_conversation(self.alice, self.bob)

        # Alice sends message
        msg, created = create_message(
            conversation_id=conv.id,
            sender=self.alice,
            content="Hello Bob!",
            client_id="client-msg-123"
        )
        self.assertTrue(created)
        self.assertEqual(msg.statuses.count(), 1)
        self.assertEqual(msg.statuses.first().user, self.bob)
        self.assertEqual(msg.statuses.first().status, DeliveryStatus.SENT)

        # Test duplicate client_id idempotency
        dup_msg, dup_created = create_message(
            conversation_id=conv.id,
            sender=self.alice,
            content="Hello Bob again!",
            client_id="client-msg-123"
        )
        self.assertFalse(dup_created)
        self.assertEqual(dup_msg.id, msg.id)

        # Bob marks delivered
        delivered_statuses = mark_messages_delivered(user=self.bob, conversation_id=conv.id)
        self.assertEqual(len(delivered_statuses), 1)
        self.assertEqual(delivered_statuses[0].status, DeliveryStatus.DELIVERED)

        # Bob marks read
        read_statuses = mark_messages_read(user=self.bob, conversation_id=conv.id)
        self.assertEqual(len(read_statuses), 1)
        self.assertEqual(read_statuses[0].status, DeliveryStatus.READ)

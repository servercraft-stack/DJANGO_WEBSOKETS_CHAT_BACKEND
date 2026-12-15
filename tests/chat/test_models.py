from django.test import TestCase
from django.contrib.auth import get_user_model
from apps.chat.models import Conversation, Membership, Message, MessageStatus
from apps.chat.constants import ConversationType, ParticipantRole, MessageType, DeliveryStatus

User = get_user_model()


class ChatModelsTest(TestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(email='user1@example.com', password='password', is_active=True)
        self.user2 = User.objects.create_user(email='user2@example.com', password='password', is_active=True)

        self.conv = Conversation.objects.create(
            type=ConversationType.DIRECT,
            created_by=self.user1
        )
        self.m1 = Membership.objects.create(conversation=self.conv, user=self.user1, role=ParticipantRole.ADMIN)
        self.m2 = Membership.objects.create(conversation=self.conv, user=self.user2, role=ParticipantRole.MEMBER)

    def test_create_message_and_status(self):
        msg = Message.objects.create(
            conversation=self.conv,
            sender=self.user1,
            content="Hello world!"
        )
        status = MessageStatus.objects.create(
            message=msg,
            user=self.user2,
            status=DeliveryStatus.SENT
        )
        self.assertEqual(msg.content, "Hello world!")
        self.assertEqual(status.status, DeliveryStatus.SENT)

        status.mark_delivered()
        self.assertEqual(status.status, DeliveryStatus.DELIVERED)
        self.assertIsNotNone(status.delivered_at)

        status.mark_read()
        self.assertEqual(status.status, DeliveryStatus.READ)
        self.assertIsNotNone(status.read_at)

    def test_soft_delete_message(self):
        msg = Message.objects.create(
            conversation=self.conv,
            sender=self.user1,
            content="Sensitive info"
        )
        msg.soft_delete()
        self.assertTrue(msg.is_deleted)
        self.assertEqual(msg.content, "This message was deleted.")

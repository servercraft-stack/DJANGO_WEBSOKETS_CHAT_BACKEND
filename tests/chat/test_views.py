from rest_framework.test import APITestCase
from rest_framework import status
from django.contrib.auth import get_user_model
from apps.chat.models import Conversation
from apps.chat.constants import ConversationType

from apps.friends.models import FriendRequest, FriendRequestStatus

User = get_user_model()


class ChatViewsTest(APITestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(email='user1@example.com', password='password123', is_active=True)
        self.user2 = User.objects.create_user(email='user2@example.com', password='password123', is_active=True)
        FriendRequest.objects.create(from_user=self.user1, to_user=self.user2, status=FriendRequestStatus.ACCEPTED)
        self.client.force_authenticate(user=self.user1)

    def test_create_direct_conversation_via_api(self):
        res = self.client.post('/api/v1/chat/conversations/', {
            'type': ConversationType.DIRECT,
            'recipient_id': str(self.user2.id)
        })
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        conv_id = res.data['id']

        # Send message via REST
        msg_res = self.client.post(f'/api/v1/chat/conversations/{conv_id}/messages/send/', {
            'content': 'Hello from REST endpoint!'
        })
        self.assertEqual(msg_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(msg_res.data['content'], 'Hello from REST endpoint!')

        # List messages
        list_res = self.client.get(f'/api/v1/chat/conversations/{conv_id}/messages/')
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data['results']), 1)

    def test_create_group_conversation_via_api(self):
        res = self.client.post('/api/v1/chat/conversations/', {
            'type': ConversationType.GROUP,
            'title': 'Core Backend Team',
            'participant_ids': [str(self.user2.id)]
        })
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['title'], 'Core Backend Team')

from django.test import TestCase, override_settings
from django.contrib.auth import get_user_model
from channels.testing import WebsocketCommunicator
from rest_framework_simplejwt.tokens import AccessToken
from core.asgi import application
from apps.chat.constants import WSEventType

User = get_user_model()

TEST_CHANNEL_LAYERS = {
    'default': {
        'BACKEND': 'channels.layers.InMemoryChannelLayer',
    }
}


@override_settings(CHANNEL_LAYERS=TEST_CHANNEL_LAYERS, ALLOWED_HOSTS=['*'])
class ChatConsumerTest(TestCase):
    async def test_unauthenticated_connection_rejected(self):
        communicator = WebsocketCommunicator(
            application,
            "/ws/chat/",
            headers=[(b"origin", b"http://localhost"), (b"host", b"localhost")]
        )
        connected, close_code = await communicator.connect()
        self.assertFalse(connected)
        await communicator.disconnect()

    async def test_authenticated_connection_and_heartbeat(self):
        user = await User.objects.acreate_user(email='ws_user@example.com', password='password', is_active=True)
        token = str(AccessToken.for_user(user))

        communicator = WebsocketCommunicator(
            application,
            f"/ws/chat/?token={token}",
            headers=[(b"origin", b"http://localhost"), (b"host", b"localhost")]
        )
        connected, subprotocol = await communicator.connect()
        self.assertTrue(connected)

        # Send heartbeat
        await communicator.send_json_to({'action': WSEventType.HEARTBEAT})
        response = await communicator.receive_json_from()
        self.assertEqual(response.get('event'), WSEventType.PONG)

        await communicator.disconnect()

import json
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.db import database_sync_to_async
from django.contrib.auth import get_user_model
from apps.chat.models import Conversation

User = get_user_model()


class AdminMonitorConsumer(AsyncJsonWebsocketConsumer):
    """
    Read-only WebSocket consumer for admin live monitoring.

    Joins the SAME channel-layer groups that ChatConsumer broadcasts to
    (``conversation_{conversation_id}``) so the admin receives real-time
    messages, typing indicators, and status updates without being a
    participant.

    Actions (client → server):
      watch   {"action": "watch",   "conversation_id": "<uuid>"}
      unwatch {"action": "unwatch"}
    """

    async def connect(self):
        self.user = self.scope.get('user')

        # 1. Reject unauthenticated users
        if not self.user or self.user.is_anonymous:
            await self.close(code=4401)
            return

        # 2. Reject non-admin users
        is_admin = await self._is_admin(self.user.id)
        if not is_admin:
            await self.close(code=4403)
            return

        # 3. Track which conversation groups we've joined
        self.watched_conversation_id: str | None = None

        await self.accept()
        await self.send_json({
            'event': 'connected',
            'data': {
                'message': 'Admin monitor connected',
                'user': self.user.display_name,
            }
        })

    async def disconnect(self, close_code):
        # Leave any conversation group we were watching
        if self.watched_conversation_id:
            group_name = f'conversation_{self.watched_conversation_id}'
            await self.channel_layer.group_discard(group_name, self.channel_name)

    async def receive_json(self, content):
        action = content.get('action')
        data = content.get('data', {})

        if action == 'watch':
            conversation_id = data.get('conversation_id') or content.get('conversation_id')
            if conversation_id:
                await self._watch_conversation(str(conversation_id))

        elif action == 'unwatch':
            await self._unwatch_conversation()

        elif action == 'get_status':
            await self._send_status()

        else:
            await self.send_json({
                'event': 'error',
                'data': {'message': f"Unknown action: '{action}'"}
            })

    # ──────────────────────────────────────────────────────
    # Watch / Unwatch
    # ──────────────────────────────────────────────────────

    async def _watch_conversation(self, conversation_id: str):
        """Subscribe to a conversation group (read-only)."""
        # Unwatch previous if switching
        if self.watched_conversation_id:
            await self._unwatch_conversation()

        group_name = f'conversation_{conversation_id}'
        await self.channel_layer.group_add(group_name, self.channel_name)
        self.watched_conversation_id = conversation_id

        await self.send_json({
            'event': 'monitoring_started',
            'data': {'conversation_id': conversation_id}
        })

    async def _unwatch_conversation(self):
        """Leave the current conversation group."""
        if self.watched_conversation_id:
            group_name = f'conversation_{self.watched_conversation_id}'
            await self.channel_layer.group_discard(group_name, self.channel_name)
            conv_id = self.watched_conversation_id
            self.watched_conversation_id = None

            await self.send_json({
                'event': 'monitoring_stopped',
                'data': {'conversation_id': conv_id}
            })

    async def _send_status(self):
        await self.send_json({
            'event': 'status',
            'data': {
                'watching': self.watched_conversation_id,
            }
        })

    # ──────────────────────────────────────────────────────
    # Channel-layer event receivers
    # These MUST be named to match the `type` field sent by
    # ChatConsumer via group_send. ChatConsumer broadcasts:
    #   {'type': 'chat_broadcast_event', 'event': ..., 'data': ...}
    # ──────────────────────────────────────────────────────

    async def chat_broadcast_event(self, event):
        """Forward any chat broadcast (message, status, typing) to the admin client."""
        await self.send_json({
            'event': event.get('event', 'unknown'),
            'data': event.get('data', {}),
        })

    # ──────────────────────────────────────────────────────
    # DB helpers
    # ──────────────────────────────────────────────────────

    @database_sync_to_async
    def _is_admin(self, user_id):
        try:
            user = User.objects.get(id=user_id)
            return user.is_staff or user.is_superuser or getattr(user, 'user_type', '') == 'admin'
        except User.DoesNotExist:
            return False

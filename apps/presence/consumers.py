from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.db import database_sync_to_async
from .services import PresenceService


class PresenceConsumer(AsyncJsonWebsocketConsumer):
    """
    Dedicated presence websocket consumer for clients that maintain a separate presence stream.
    """
    async def connect(self):
        self.user = self.scope.get('user')
        if not self.user or not self.user.is_authenticated:
            await self.close(code=4401)
            return

        self.presence_group = 'global_presence'
        await self.channel_layer.group_add(self.presence_group, self.channel_name)
        await database_sync_to_async(PresenceService.set_user_online)(str(self.user.id))
        await self.accept()

    async def disconnect(self, close_code):
        if hasattr(self, 'user') and self.user.is_authenticated:
            await self.channel_layer.group_discard(self.presence_group, self.channel_name)
            await database_sync_to_async(PresenceService.set_user_offline)(str(self.user.id))

    async def receive_json(self, content, **kwargs):
        action = content.get('action')
        if action == 'ping':
            await database_sync_to_async(PresenceService.touch_heartbeat)(str(self.user.id))
            await self.send_json({'event': 'pong'})
        elif action == 'query':
            user_ids = content.get('user_ids', [])
            presence_map = await database_sync_to_async(PresenceService.get_users_presence)(user_ids)
            await self.send_json({'event': 'presence_batch', 'data': presence_map})

import logging
import time
import uuid
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.db import database_sync_to_async
from django.utils import timezone
from apps.chat.constants import WSEventType, MessageType, DeliveryStatus
from apps.chat.services.message_service import (
    create_message,
    mark_messages_delivered,
    mark_messages_read,
)
from apps.chat.services.conversation_service import get_user_conversations
from apps.chat.models import Membership, Conversation
from apps.presence.services import PresenceService

logger = logging.getLogger(__name__)


class ChatConsumer(AsyncJsonWebsocketConsumer):
    """
    Production-ready Async WebSocket Consumer for real-time chat,
    supporting 1-on-1 chats, group broadcasts, delivery/read receipts,
    typing indicators, and Redis presence heartbeats.
    """

    async def connect(self):
        self.user = self.scope.get('user')

        # 1. Enforce Authentication
        if not self.user or not self.user.is_authenticated:
            logger.warning("Unauthenticated WebSocket connection rejected.")
            await self.close(code=4401)
            return

        self.user_group_name = f"user_{self.user.id}"
        self.typing_conversation_ids: set[str] = set()
        self.conversation_id = self.scope.get('url_route', {}).get('kwargs', {}).get('conversation_id')
        self.room_group_name = f"conversation_{self.conversation_id}" if self.conversation_id else None

        # 2. Accept the connection IMMEDIATELY so the client can start
        #    receiving messages.  DB work follows below.
        await self.accept()

        # 3. Join personal notification group
        await self.channel_layer.group_add(self.user_group_name, self.channel_name)

        # 4. Auto-join conversations the user belongs to.
        #    Wrapped in try/except so a slow Neon query never kills the socket.
        self.joined_conversation_groups: set[str] = set()
        try:
            conversation_ids = await self._get_user_conversation_ids(self.user.id)
            for cid in conversation_ids:
                group = f"conversation_{cid}"
                await self.channel_layer.group_add(group, self.channel_name)
                self.joined_conversation_groups.add(str(cid))
        except Exception:
            logger.exception(f"Failed to auto-join conversation groups for user {self.user.id}")

        # 5. If connecting to a specific conversation room, verify membership
        if self.conversation_id:
            try:
                is_member = await self._is_conversation_member(self.conversation_id, self.user.id)
                if not is_member:
                    logger.warning(f"User {self.user.id} denied access to conversation {self.conversation_id}")
                    await self.close(code=4403)
                    return
                self.joined_conversation_groups.add(str(self.conversation_id))
            except Exception:
                logger.exception(f"Failed to verify membership for user {self.user.id}")

        # 6. Update online presence in Redis (best-effort)
        try:
            await database_sync_to_async(PresenceService.set_user_online)(str(self.user.id))
        except Exception:
            logger.exception(f"Failed to set user {self.user.id} online")

        logger.info(
            f"WebSocket connected: User {self.user.id} on channel {self.channel_name} "
            f"({len(self.joined_conversation_groups)} conversation rooms)"
        )

    async def disconnect(self, close_code):
        if hasattr(self, 'user') and self.user.is_authenticated:
            # Typing is strictly ephemeral. Clear it for peers even when the
            # browser closes before it can send an explicit stop event.
            for conversation_id in self.typing_conversation_ids:
                await self._broadcast_typing(conversation_id, False, 'typing')

            # Leave user group
            await self.channel_layer.group_discard(self.user_group_name, self.channel_name)

            # Leave all conversation rooms that were joined on connect
            if hasattr(self, 'joined_conversation_groups'):
                for cid in self.joined_conversation_groups:
                    await self.channel_layer.group_discard(
                        f"conversation_{cid}", self.channel_name
                    )

            # Also leave specific conversation room if connected via URL
            if self.room_group_name:
                await self.channel_layer.group_discard(self.room_group_name, self.channel_name)

            # Update presence
            await database_sync_to_async(PresenceService.set_user_offline)(str(self.user.id))
            logger.info(f"WebSocket disconnected: User {self.user.id} with code {close_code}")

    async def receive_json(self, content, **kwargs):
        """Dispatches incoming client action to corresponding handler."""
        action = content.get('action')
        data = content.get('data', {})

        try:
            if action == WSEventType.CHAT_MESSAGE:
                await self.handle_send_message(data)
            elif action == WSEventType.CHAT_READ:
                await self.handle_read_receipt(data)
            elif action == WSEventType.CHAT_DELIVERED:
                await self.handle_delivery_receipt(data)
            elif action == WSEventType.CHAT_TYPING:
                await self.handle_typing(data)
            elif action == WSEventType.HEARTBEAT:
                await self.handle_heartbeat()
            elif action == 'join_conversation':
                await self.handle_join_conversation(data)
            elif action == 'leave_conversation':
                await self.handle_leave_conversation(data)
            else:
                await self.send_json({
                    'event': WSEventType.ERROR,
                    'message': f"Unknown action: '{action}'"
                })
        except Exception as e:
            logger.exception(f"Error processing WebSocket action {action}: {e}")
            await self.send_json({
                'event': WSEventType.ERROR,
                'message': str(e)
            })

    # ==========================================
    # Action Handlers
    # ==========================================

    async def handle_send_message(self, data):
        """Broadcast immediately, then persist on the background worker."""
        conv_id = data.get('conversation_id') or self.conversation_id
        if not conv_id:
            await self.send_json({'event': WSEventType.ERROR, 'message': 'conversation_id is required.'})
            return

        content = data.get('content', '')
        message_type = data.get('message_type', MessageType.TEXT)
        parent_message_id = data.get('parent_message_id')
        client_id = data.get('client_id') or str(uuid.uuid4())

        if not isinstance(content, str) or not content.strip():
            await self.send_json({'event': WSEventType.ERROR, 'message': 'Message content is required.'})
            return

        try:
            # Keep authorization on the socket path, but move the expensive
            # Neon transaction, receipt fan-out, and serialization to Celery.
            if not await self._is_conversation_member(conv_id, self.user.id):
                await self.send_json({'event': WSEventType.ERROR, 'message': 'Not a member of this conversation.'})
                return

            client_sent_at = data.get('client_sent_at')
            queued_at = time.time()
            message_payload = self._pending_message_payload(
                conv_id, content, message_type, client_id, client_sent_at
            )
            conv_group = f"conversation_{conv_id}"
            await self.channel_layer.group_send(
                conv_group,
                {
                    'type': 'chat_broadcast_event',
                    'event': WSEventType.MESSAGE_NEW,
                    'data': message_payload,
                }
            )
            from apps.chat.tasks import persist_realtime_message
            persist_realtime_message.delay(
                conversation_id=str(conv_id), sender_id=str(self.user.id), content=content,
                message_type=message_type,
                parent_message_id=str(parent_message_id) if parent_message_id else None,
                client_id=client_id, client_sent_at=client_sent_at, queued_at=queued_at,
            )
            await self.send_json({
                'event': WSEventType.MESSAGE_QUEUED,
                'data': {'conversation_id': str(conv_id), 'client_id': client_id},
            })
        except Exception as e:
            logger.exception(f"Failed to send message in conversation {conv_id}: {e}")
            await self.send_json({
                'event': WSEventType.MESSAGE_FAILED,
                'data': {
                    'conversation_id': str(conv_id),
                    'client_id': client_id,
                    'message': 'Message could not be queued. Please try again.',
                },
            })

    async def handle_read_receipt(self, data):
        """Processes read receipts for a conversation."""
        conv_id = data.get('conversation_id') or self.conversation_id
        if not conv_id:
            return

        up_to_message_id = data.get('up_to_message_id')
        updated_statuses = await database_sync_to_async(mark_messages_read)(
            user=self.user,
            conversation_id=uuid.UUID(str(conv_id)),
            up_to_message_id=uuid.UUID(str(up_to_message_id)) if up_to_message_id else None
        )

        if updated_statuses:
            conv_group = f"conversation_{conv_id}"
            await self.channel_layer.group_send(
                conv_group,
                {
                    'type': 'chat_broadcast_event',
                    'event': WSEventType.MESSAGE_STATUS_UPDATE,
                    'data': {
                        'conversation_id': str(conv_id),
                        'user_id': str(self.user.id),
                        'status': DeliveryStatus.READ,
                        'message_ids': [str(s.message_id) for s in updated_statuses],
                        'timestamp': timezone.now().isoformat(),
                    }
                }
            )

    async def handle_delivery_receipt(self, data):
        """Processes delivery receipts."""
        conv_id = data.get('conversation_id') or self.conversation_id
        message_ids = data.get('message_ids', [])
        uuid_list = [uuid.UUID(str(mid)) for mid in message_ids] if message_ids else None

        updated_statuses = await database_sync_to_async(mark_messages_delivered)(
            user=self.user,
            message_ids=uuid_list,
            conversation_id=uuid.UUID(str(conv_id)) if conv_id else None
        )

        if updated_statuses:
            conv_group = f"conversation_{conv_id}" if conv_id else self.user_group_name
            await self.channel_layer.group_send(
                conv_group,
                {
                    'type': 'chat_broadcast_event',
                    'event': WSEventType.MESSAGE_STATUS_UPDATE,
                    'data': {
                        'conversation_id': str(conv_id) if conv_id else None,
                        'user_id': str(self.user.id),
                        'status': DeliveryStatus.DELIVERED,
                        'message_ids': [str(s.message_id) for s in updated_statuses],
                        'timestamp': timezone.now().isoformat(),
                    }
                }
            )

    async def handle_typing(self, data):
        """Broadcasts typing indicators to other members in the conversation."""
        conv_id = data.get('conversation_id') or self.conversation_id
        is_typing = data.get('is_typing', True)
        activity = data.get('activity', 'typing')
        if not conv_id:
            return

        if is_typing:
            self.typing_conversation_ids.add(str(conv_id))
        else:
            self.typing_conversation_ids.discard(str(conv_id))

        await self._broadcast_typing(conv_id, is_typing, activity)

    async def _broadcast_typing(self, conversation_id, is_typing, activity):
        """Send a transient typing event; it is never persisted."""
        conv_group = f"conversation_{conversation_id}"
        await self.channel_layer.group_send(
            conv_group,
            {
                'type': 'chat_broadcast_event',
                'event': WSEventType.TYPING_STATUS,
                'data': {
                    'conversation_id': str(conversation_id),
                    'user_id': str(self.user.id),
                    'username': self.user.username,
                    'display_name': self.user.display_name,
                    'is_typing': is_typing,
                    'activity': activity,
                },
                'sender_channel': self.channel_name,  # Do not echo to sender
            }
        )

    async def handle_heartbeat(self):
        """Presence heartbeat keepalive."""
        await database_sync_to_async(PresenceService.touch_heartbeat)(str(self.user.id))
        await self.send_json({
            'event': WSEventType.PONG,
            'timestamp': timezone.now().isoformat()
        })

    async def handle_join_conversation(self, data):
        """Join a conversation room group for live updates."""
        conv_id = data.get('conversation_id')
        if not conv_id:
            await self.send_json({'event': WSEventType.ERROR, 'message': 'conversation_id is required.'})
            return

        is_member = await self._is_conversation_member(conv_id, self.user.id)
        if not is_member:
            await self.send_json({'event': WSEventType.ERROR, 'message': 'Not a member of this conversation.'})
            return

        conv_group = f"conversation_{conv_id}"
        await self.channel_layer.group_add(conv_group, self.channel_name)
        await self.send_json({
            'event': 'conversation.joined',
            'data': {'conversation_id': str(conv_id)}
        })
        logger.info(f"User {self.user.id} joined conversation group {conv_group}")

    async def handle_leave_conversation(self, data):
        """Leave a conversation room group."""
        conv_id = data.get('conversation_id')
        if not conv_id:
            return

        conv_group = f"conversation_{conv_id}"
        await self.channel_layer.group_discard(conv_group, self.channel_name)
        await self.send_json({
            'event': 'conversation.left',
            'data': {'conversation_id': str(conv_id)}
        })
        logger.info(f"User {self.user.id} left conversation group {conv_group}")

    # ==========================================
    # Channel Layer Event Receivers
    # ==========================================

    async def chat_broadcast_event(self, event):
        """Sends broadcast payload directly to WebSocket client."""
        sender_channel = event.get('sender_channel')
        if sender_channel and sender_channel == self.channel_name:
            return  # Skip echoing typing notifications to sender

        await self.send_json({
            'event': event['event'],
            'data': event.get('data', {})
        })

    # ==========================================
    # Helper DB queries
    # ==========================================

    @database_sync_to_async
    def _is_conversation_member(self, conversation_id, user_id):
        return Membership.objects.filter(
            conversation_id=conversation_id,
            user_id=user_id
        ).exists()

    @database_sync_to_async
    def _get_user_conversation_ids(self, user_id):
        """Return up to N conversation IDs the user belongs to,
        ordered by most-recently-active first."""
        from django.conf import settings
        limit = getattr(settings, 'WS_AUTO_JOIN_LIMIT', 20)
        return list(
            Conversation.objects.filter(
                memberships__user_id=user_id
            )
            .order_by('-last_message_at')
            .values_list('id', flat=True)[:limit]
        )

    @database_sync_to_async
    def _serialize_message(self, message):
        from apps.chat.serializers import MessageSerializer
        return MessageSerializer(message).data

    def _pending_message_payload(self, conversation_id, content, message_type, client_id, client_sent_at):
        """Payload clients can render before Neon confirms the durable write."""
        from apps.user.serializers import UserSummarySerializer
        now = timezone.now().isoformat()
        return {
            'id': f'pending_{client_id}', 'conversation_id': str(conversation_id),
            'sender': UserSummarySerializer(self.user).data,
            'message_type': message_type, 'content': content, 'parent_message': None,
            'client_id': client_id, 'is_deleted': False, 'attachments': [],
            'statuses': [], 'reactions': [], 'delivery_status': 'PENDING',
            'created_at': now, 'updated_at': now, 'client_sent_at': client_sent_at,
        }

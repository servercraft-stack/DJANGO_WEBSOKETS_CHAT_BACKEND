import uuid
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from rest_framework import generics, status, views
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from django.contrib.auth import get_user_model
from django.shortcuts import get_object_or_404
from common.pagination import ChatMessageCursorPagination, StandardResultsSetPagination
from .models import Conversation, Message, Membership, Attachment, Reaction
from .constants import ConversationType, ParticipantRole, MessageType, WSEventType
from .permissions import IsConversationParticipant
from .serializers import (
    ConversationListSerializer,
    ConversationDetailSerializer,
    CreateDirectConversationSerializer,
    CreateGroupConversationSerializer,
    MessageSerializer,
    MessageCreateSerializer,
    AttachmentSerializer,
    ReactionSerializer,
)
from .services.conversation_service import (
    get_or_create_direct_conversation,
    create_group_conversation,
    add_participants,
    remove_participant,
    get_user_conversations,
)
from .services.message_service import (
    create_message,
    mark_messages_read,
    soft_delete_message,
    get_conversation_messages,
)

User = get_user_model()


def broadcast_ws_event(group_name: str, event_type: str, data: dict):
    """Utility to broadcast an event to a WebSocket channel group synchronously."""
    channel_layer = get_channel_layer()
    if channel_layer:
        try:
            async_to_sync(channel_layer.group_send)(
                group_name,
                {
                    'type': 'chat_broadcast_event',
                    'event': event_type,
                    'data': data
                }
            )
        except Exception:
            pass


class ConversationListCreateView(views.APIView):
    """
    GET: List all conversations for the authenticated user.
    POST: Create a new Direct (1-on-1) or Group conversation.
    """
    permission_classes = (IsAuthenticated,)
    parser_classes = (JSONParser, MultiPartParser, FormParser)

    def get(self, request):
        qs = get_user_conversations(request.user)
        paginator = StandardResultsSetPagination()
        page = paginator.paginate_queryset(qs, request)
        serializer = ConversationListSerializer(page, many=True, context={'request': request})
        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        conv_type = request.data.get('type', ConversationType.DIRECT)

        if conv_type == ConversationType.GROUP:
            serializer = CreateGroupConversationSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            conv = create_group_conversation(
                creator=request.user,
                title=serializer.validated_data['title'],
                participant_ids=serializer.validated_data.get('participant_ids'),
                avatar=serializer.validated_data.get('avatar')
            )
            conv_data = ConversationListSerializer(conv, context={'request': request}).data
            for member in conv.memberships.all():
                broadcast_ws_event(f"user_{member.user_id}", WSEventType.CONVERSATION_NEW, {'conversation': conv_data})

            return Response(
                ConversationDetailSerializer(conv, context={'request': request}).data,
                status=status.HTTP_201_CREATED
            )
        else:
            serializer = CreateDirectConversationSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            recipient = get_object_or_404(User, id=serializer.validated_data['recipient_id'])
            conv, created = get_or_create_direct_conversation(request.user, recipient)
            conv_data = ConversationListSerializer(conv, context={'request': request}).data

            if created:
                for member in conv.memberships.all():
                    broadcast_ws_event(f"user_{member.user_id}", WSEventType.CONVERSATION_NEW, {'conversation': conv_data})

            return Response(
                ConversationDetailSerializer(conv, context={'request': request}).data,
                status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
            )


class ConversationDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Retrieve, update, or leave a conversation."""
    queryset = Conversation.objects.all()
    serializer_class = ConversationDetailSerializer
    permission_classes = (IsAuthenticated, IsConversationParticipant)
    lookup_field = 'id'

    def perform_destroy(self, instance):
        # Leaving or removing conversation
        remove_participant(instance, self.request.user.id, self.request.user)


class ConversationMessageListView(generics.ListAPIView):
    """
    Retrieve message history for a conversation using Cursor Pagination.
    Provides fast, infinite-scroll message fetching.
    """
    serializer_class = MessageSerializer
    permission_classes = (IsAuthenticated, IsConversationParticipant)
    pagination_class = ChatMessageCursorPagination

    def get_queryset(self):
        conversation_id = self.kwargs['conversation_id']
        return get_conversation_messages(conversation_id, self.request.user)


class MessageCreateView(views.APIView):
    """
    REST endpoint to send a message (text, media, or voice note audio) to a conversation.
    """
    permission_classes = (IsAuthenticated,)
    parser_classes = (MultiPartParser, FormParser, JSONParser)

    def post(self, request, conversation_id):
        conv_uuid = uuid.UUID(str(conversation_id))
        content = request.data.get('content', '')
        message_type = request.data.get('message_type') or MessageType.TEXT
        parent_message_id = request.data.get('parent_message_id')
        client_id = request.data.get('client_id')
        duration_seconds = request.data.get('duration_seconds')

        attachments_data = []
        uploaded_file = request.FILES.get('file') or request.FILES.get('audio')
        if uploaded_file:
            content_type = getattr(uploaded_file, 'content_type', '')
            if message_type == MessageType.TEXT or not message_type:
                if 'audio' in content_type or uploaded_file.name.endswith(('.webm', '.ogg', '.mp3', '.m4a', '.wav')):
                    message_type = MessageType.AUDIO
                elif 'image' in content_type:
                    message_type = MessageType.IMAGE
                elif 'video' in content_type:
                    message_type = MessageType.VIDEO
                else:
                    message_type = MessageType.DOCUMENT

            duration = None
            if duration_seconds:
                try:
                    duration = int(float(duration_seconds))
                except (ValueError, TypeError):
                    pass

            attachments_data.append({
                'file': uploaded_file,
                'file_type': content_type,
                'file_size': uploaded_file.size,
                'duration_seconds': duration,
            })

        message, created = create_message(
            conversation_id=conv_uuid,
            sender=request.user,
            content=content,
            message_type=message_type,
            parent_message_id=uuid.UUID(str(parent_message_id)) if parent_message_id else None,
            client_id=client_id,
            attachments_data=attachments_data if attachments_data else None,
        )

        serialized = MessageSerializer(message, context={'request': request}).data

        # Broadcast to conversation room group
        broadcast_ws_event(f"conversation_{conversation_id}", WSEventType.MESSAGE_NEW, serialized)

        # Broadcast to each participant's user group
        recipient_user_ids = list(
            Membership.objects.filter(conversation_id=conv_uuid)
            .exclude(user=request.user)
            .values_list('user_id', flat=True)
        )
        for uid in recipient_user_ids:
            broadcast_ws_event(f"user_{uid}", WSEventType.MESSAGE_NEW, serialized)

        return Response(serialized, status=status.HTTP_201_CREATED)


class MessageDetailView(views.APIView):
    """Soft delete a message ("Delete for everyone")."""
    permission_classes = (IsAuthenticated,)

    def delete(self, request, message_id):
        msg = soft_delete_message(uuid.UUID(str(message_id)), request.user)
        broadcast_ws_event(
            f"conversation_{msg.conversation_id}",
            WSEventType.MESSAGE_DELETED,
            {
                'conversation_id': str(msg.conversation_id),
                'message_id': str(msg.id),
            }
        )
        return Response(
            {'status': 'success', 'message': 'Message deleted.'},
            status=status.HTTP_200_OK
        )


class MarkConversationReadView(views.APIView):
    """Mark all unread messages in a conversation as read."""
    permission_classes = (IsAuthenticated,)

    def post(self, request, conversation_id):
        up_to_message_id = request.data.get('up_to_message_id')
        updated_statuses = mark_messages_read(
            user=request.user,
            conversation_id=uuid.UUID(str(conversation_id)),
            up_to_message_id=uuid.UUID(str(up_to_message_id)) if up_to_message_id else None
        )
        if updated_statuses:
            broadcast_ws_event(
                f"conversation_{conversation_id}",
                WSEventType.MESSAGE_STATUS_UPDATE,
                {
                    'conversation_id': str(conversation_id),
                    'user_id': str(request.user.id),
                    'status': 'READ',
                    'message_ids': [str(s.message_id) for s in updated_statuses],
                }
            )
        return Response({
            'status': 'success',
            'marked_count': len(updated_statuses)
        }, status=status.HTTP_200_OK)


class AddParticipantsView(views.APIView):
    """Add new participants to a group conversation."""
    permission_classes = (IsAuthenticated,)

    def post(self, request, conversation_id):
        conversation = get_object_or_404(Conversation, id=conversation_id)
        user_ids = request.data.get('user_ids', [])
        added = add_participants(
            conversation=conversation,
            user_ids=[uuid.UUID(str(uid)) for uid in user_ids],
            added_by=request.user
        )
        return Response({
            'status': 'success',
            'added_count': len(added)
        }, status=status.HTTP_200_OK)


class RemoveParticipantView(views.APIView):
    """Remove a participant from a group conversation."""
    permission_classes = (IsAuthenticated,)

    def delete(self, request, conversation_id, user_id):
        conversation = get_object_or_404(Conversation, id=conversation_id)
        removed = remove_participant(
            conversation=conversation,
            user_id=uuid.UUID(str(user_id)),
            removed_by=request.user
        )
        return Response({'status': 'success', 'removed': removed}, status=status.HTTP_200_OK)


class AddReactionView(views.APIView):
    """Add or toggle an emoji reaction on a message."""
    permission_classes = (IsAuthenticated,)

    def post(self, request, message_id):
        message = get_object_or_404(Message.objects.select_related('conversation'), id=message_id)
        emoji = request.data.get('emoji', '').strip()
        if not emoji:
            return Response({'detail': 'emoji is required.'}, status=status.HTTP_400_BAD_REQUEST)

        reaction, created = Reaction.objects.get_or_create(
            message=message,
            user=request.user,
            emoji=emoji,
        )
        action = 'added'
        if not created:
            # Toggle off — user already reacted with this emoji
            reaction.delete()
            action = 'removed'

        reactions_data = ReactionSerializer(message.reactions.select_related('user').all(), many=True).data

        broadcast_ws_event(
            f"conversation_{message.conversation_id}",
            WSEventType.MESSAGE_REACTION,
            {
                'conversation_id': str(message.conversation_id),
                'message_id': str(message.id),
                'user_id': str(request.user.id),
                'emoji': emoji,
                'action': action,
                'reactions': reactions_data,
            }
        )

        return Response(
            {'status': action, 'emoji': emoji, 'reactions': reactions_data},
            status=status.HTTP_201_CREATED if action == 'added' else status.HTTP_200_OK
        )


class RemoveReactionView(views.APIView):
    """Remove a specific reaction from a message."""
    permission_classes = (IsAuthenticated,)

    def delete(self, request, message_id, emoji):
        message = get_object_or_404(Message, id=message_id)
        deleted, _ = Reaction.objects.filter(
            message_id=message_id,
            user=request.user,
            emoji=emoji,
        ).delete()

        reactions_data = ReactionSerializer(message.reactions.select_related('user').all(), many=True).data

        if deleted:
            broadcast_ws_event(
                f"conversation_{message.conversation_id}",
                WSEventType.MESSAGE_REACTION,
                {
                    'conversation_id': str(message.conversation_id),
                    'message_id': str(message.id),
                    'user_id': str(request.user.id),
                    'emoji': emoji,
                    'action': 'removed',
                    'reactions': reactions_data,
                }
            )

        return Response(
            {'status': 'removed' if deleted else 'not_found', 'reactions': reactions_data},
            status=status.HTTP_200_OK
        )


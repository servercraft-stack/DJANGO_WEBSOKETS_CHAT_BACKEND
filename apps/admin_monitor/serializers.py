import uuid
from rest_framework import serializers
from django.contrib.auth import get_user_model
from apps.chat.models import Conversation, Message, Membership
from apps.user.serializers import UserSummarySerializer

User = get_user_model()


class AdminConversationSerializer(serializers.ModelSerializer):
    participants = UserSummarySerializer(many=True, read_only=True, source='memberships.user')
    last_message = serializers.SerializerMethodField()
    member_count = serializers.SerializerMethodField()
    display_title = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = (
            'id', 'type', 'title', 'display_title', 'created_by', 'last_message',
            'member_count', 'participants', 'last_message_at',
            'created_at', 'updated_at'
        )
        read_only_fields = fields

    def get_last_message(self, obj):
        # Uses prefetched _prefetched_last_message if available, else falls back to query
        last_msg = getattr(obj, '_prefetched_last_message', None)
        if last_msg is None:
            last_msg = obj.messages.select_related('sender').order_by('-created_at').first()
        if last_msg:
            return {
                'id': str(last_msg.id),
                'sender_id': str(last_msg.sender_id),
                'sender_name': last_msg.sender.display_name,
                'content': last_msg.content,
                'message_type': last_msg.message_type,
                'created_at': last_msg.created_at.isoformat(),
            }
        return None

    def get_member_count(self, obj):
        # Use prefetched count if available
        return getattr(obj, '_prefetched_member_count', None) or obj.memberships.count()

    def get_display_title(self, obj):
        if obj.is_group:
            return obj.title or 'Group Chat'
        # For DIRECT chats, show the other participant's name
        members = list(obj.memberships.select_related('user').all())
        if len(members) >= 2:
            # Pick the first member (admin view has no "request.user" to exclude)
            return members[0].user.display_name
        if members:
            return members[0].user.display_name
        return 'Direct Chat'


class AdminMessageSerializer(serializers.ModelSerializer):
    sender = UserSummarySerializer(read_only=True)
    reactions = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = (
            'id', 'conversation_id', 'sender', 'message_type',
            'content', 'client_id', 'is_deleted', 'reactions',
            'created_at', 'updated_at'
        )
        read_only_fields = fields

    def get_reactions(self, obj):
        return [
            {
                'id': str(r.id),
                'user': UserSummarySerializer(r.user).data,
                'emoji': r.emoji,
                'created_at': r.created_at.isoformat(),
            }
            for r in obj.reactions.all()
        ]


class AdminUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = (
            'id', 'email', 'first_name', 'last_name', 'display_name',
            'avatar', 'about', 'is_online', 'last_seen',
            'user_type', 'is_active', 'is_staff', 'created_at'
        )
        read_only_fields = fields


class AdminStatsSerializer(serializers.Serializer):
    total_conversations = serializers.IntegerField()
    total_messages = serializers.IntegerField()
    total_users = serializers.IntegerField()
    active_users = serializers.IntegerField()
    group_conversations = serializers.IntegerField()
    direct_conversations = serializers.IntegerField()

import uuid
from rest_framework import serializers
from django.contrib.auth import get_user_model
from apps.user.serializers import UserSummarySerializer
from apps.chat.models import Conversation, Membership, Message, Attachment, MessageStatus, Reaction
from apps.chat.constants import ConversationType, MessageType, ParticipantRole, DeliveryStatus

User = get_user_model()


class AttachmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Attachment
        fields = ('id', 'file', 'file_type', 'file_size', 'thumbnail', 'duration_seconds', 'created_at')
        read_only_fields = ('id', 'created_at')


class MessageStatusSerializer(serializers.ModelSerializer):
    user = UserSummarySerializer(read_only=True)

    class Meta:
        model = MessageStatus
        fields = ('id', 'user', 'status', 'delivered_at', 'read_at')
        read_only_fields = ('id', 'user', 'delivered_at', 'read_at')


class ParentMessageSummarySerializer(serializers.ModelSerializer):
    sender = UserSummarySerializer(read_only=True)

    class Meta:
        model = Message
        fields = ('id', 'sender', 'message_type', 'content', 'created_at', 'is_deleted')


class ReactionSerializer(serializers.ModelSerializer):
    user = UserSummarySerializer(read_only=True)

    class Meta:
        model = Reaction
        fields = ('id', 'user', 'emoji', 'created_at')
        read_only_fields = ('id', 'user', 'created_at')


class MessageSerializer(serializers.ModelSerializer):
    sender = UserSummarySerializer(read_only=True)
    attachments = AttachmentSerializer(many=True, read_only=True)
    statuses = MessageStatusSerializer(many=True, read_only=True)
    reactions = ReactionSerializer(many=True, read_only=True)
    parent_message = ParentMessageSummarySerializer(read_only=True)
    delivery_status = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = (
            'id', 'conversation_id', 'sender', 'message_type',
            'content', 'parent_message', 'client_id', 'is_deleted',
            'attachments', 'statuses', 'reactions', 'delivery_status',
            'created_at', 'updated_at'
        )
        read_only_fields = ('id', 'conversation_id', 'sender', 'is_deleted', 'created_at', 'updated_at')

    def get_delivery_status(self, obj):
        """Calculates aggregated delivery status for the sender's view."""
        statuses = list(obj.statuses.all())
        if not statuses:
            return DeliveryStatus.SENT
        if all(s.status == DeliveryStatus.READ for s in statuses):
            return DeliveryStatus.READ
        if any(s.status in (DeliveryStatus.DELIVERED, DeliveryStatus.READ) for s in statuses):
            return DeliveryStatus.DELIVERED
        return DeliveryStatus.SENT


class MessageCreateSerializer(serializers.Serializer):
    content = serializers.CharField(required=False, allow_blank=True, default='')
    message_type = serializers.ChoiceField(choices=MessageType.choices, default=MessageType.TEXT)
    parent_message_id = serializers.UUIDField(required=False, allow_null=True)
    client_id = serializers.CharField(max_length=64, required=False, allow_blank=True)


class MembershipSerializer(serializers.ModelSerializer):
    user = UserSummarySerializer(read_only=True)

    class Meta:
        model = Membership
        fields = ('id', 'user', 'role', 'joined_at', 'is_muted', 'last_read_at')
        read_only_fields = ('id', 'user', 'joined_at')


class ConversationListSerializer(serializers.ModelSerializer):
    last_message = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()
    display_title = serializers.SerializerMethodField()
    display_avatar = serializers.SerializerMethodField()
    participants = UserSummarySerializer(many=True, read_only=True, source='memberships.user')

    class Meta:
        model = Conversation
        fields = (
            'id', 'type', 'title', 'display_title', 'avatar',
            'display_avatar', 'last_message', 'unread_count',
            'participants', 'last_message_at', 'created_at', 'updated_at'
        )

    def get_last_message(self, obj):
        msg = obj.messages.order_by('-created_at').first()
        if msg:
            return {
                'id': str(msg.id),
                'sender_id': str(msg.sender_id),
                'sender_name': msg.sender.display_name,
                'content': msg.content,
                'message_type': msg.message_type,
                'created_at': msg.created_at.isoformat(),
            }
        return None

    def get_unread_count(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return 0
        return MessageStatus.objects.filter(
            message__conversation=obj,
            user=request.user
        ).exclude(status=DeliveryStatus.READ).count()

    def get_display_title(self, obj):
        if obj.is_group:
            return obj.title or "Group Chat"
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            other_membership = obj.memberships.exclude(user=request.user).first()
            if other_membership and other_membership.user:
                return other_membership.user.display_name
        return "Direct Chat"

    def get_display_avatar(self, obj):
        if obj.avatar:
            request = self.context.get('request')
            return request.build_absolute_uri(obj.avatar.url) if request else obj.avatar.url
        if not obj.is_group:
            request = self.context.get('request')
            other_membership = obj.memberships.exclude(user=request.user).first()
            if other_membership and other_membership.user and other_membership.user.avatar:
                return request.build_absolute_uri(other_membership.user.avatar.url) if request else other_membership.user.avatar.url
        return None


class ConversationDetailSerializer(serializers.ModelSerializer):
    memberships = MembershipSerializer(many=True, read_only=True)
    created_by = UserSummarySerializer(read_only=True)

    class Meta:
        model = Conversation
        fields = (
            'id', 'type', 'title', 'avatar', 'created_by',
            'memberships', 'last_message_at', 'created_at', 'updated_at'
        )
        read_only_fields = fields


class CreateDirectConversationSerializer(serializers.Serializer):
    recipient_id = serializers.UUIDField(required=True)

    def validate_recipient_id(self, value):
        if not User.objects.filter(id=value, is_active=True).exists():
            raise serializers.ValidationError("Recipient user does not exist.")
        return value


class CreateGroupConversationSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=128, required=True)
    participant_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        default=list
    )
    avatar = serializers.ImageField(required=False, allow_null=True)

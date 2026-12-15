from rest_framework import serializers
from django.contrib.auth import get_user_model
from apps.user.serializers import UserSummarySerializer
from .models import FriendRequest, FriendRequestStatus

User = get_user_model()


class SendFriendRequestSerializer(serializers.Serializer):
    """Serializer for sending a friend request."""
    user_id = serializers.UUIDField(required=True)

    def validate_user_id(self, value):
        """Validate the target user exists and is active."""
        try:
            user = User.objects.get(id=value, is_active=True)
        except User.DoesNotExist:
            raise serializers.ValidationError("User not found or inactive.")
        return value

    def validate(self, attrs):
        user_id = attrs['user_id']
        request_user = self.context['request'].user

        # Cannot friend yourself
        if str(user_id) == str(request_user.id):
            raise serializers.ValidationError({"user_id": "You cannot send a friend request to yourself."})

        # Check if already friends
        if FriendRequest.are_friends(request_user, User.objects.get(id=user_id)):
            raise serializers.ValidationError({"user_id": "You are already friends with this user."})

        # Check if a pending request already exists (in either direction)
        if FriendRequest.has_pending_request(request_user, User.objects.get(id=user_id)):
            raise serializers.ValidationError({"user_id": "A pending friend request already exists with this user."})

        return attrs


class FriendRequestSerializer(serializers.ModelSerializer):
    """Serializer for friend request details."""
    from_user = UserSummarySerializer(read_only=True)
    to_user = UserSummarySerializer(read_only=True)

    class Meta:
        model = FriendRequest
        fields = ('id', 'from_user', 'to_user', 'status', 'created_at', 'updated_at')
        read_only_fields = ('id', 'from_user', 'to_user', 'status', 'created_at', 'updated_at')


class FriendSerializer(serializers.Serializer):
    """
    Serialized representation of a friend relationship.
    Returns the friend UserSummary and the friendship ID for removal.
    """
    friendship_id = serializers.UUIDField(source='id')
    friend = serializers.SerializerMethodField()
    since = serializers.DateTimeField(source='created_at')

    class Meta:
        fields = ('friendship_id', 'friend', 'since')

    def get_friend(self, obj):
        """Return the other user in the friendship as the friend."""
        request_user = self.context['request'].user
        if obj.from_user_id == request_user.id:
            friend_user = obj.to_user
        else:
            friend_user = obj.from_user
        return UserSummarySerializer(friend_user, context=self.context).data

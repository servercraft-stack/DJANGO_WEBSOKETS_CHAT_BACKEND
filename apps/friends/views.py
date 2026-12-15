import logging
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.contrib.auth import get_user_model
from django.db.models import Q
from django.core.mail import EmailMessage
from django.template.loader import render_to_string
from django.conf import settings
from apps.chat.constants import WSEventType
from .models import FriendRequest, FriendRequestStatus
from .serializers import (
    SendFriendRequestSerializer,
    FriendRequestSerializer,
    FriendSerializer,
)

User = get_user_model()
logger = logging.getLogger(__name__)


class SendFriendRequestView(APIView):
    """
    POST: Send a friend request to another user.
    Validates that the target user exists, prevents self-requests,
    duplicate requests, and re-requesting existing friendships.
    """
    permission_classes = (IsAuthenticated,)

    def post(self, request):
        serializer = SendFriendRequestSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)

        to_user = User.objects.get(id=serializer.validated_data['user_id'])
        friend_request = FriendRequest.objects.create(
            from_user=request.user,
            to_user=to_user,
        )

        # Send email notification to recipient
        _send_friend_request_email(request.user, to_user)

        # Broadcast real-time WebSocket notification to recipient
        _broadcast_friend_request(request.user, to_user, friend_request)

        # Send push notification if recipient is offline
        if not to_user.is_online:
            try:
                from apps.notifications.tasks import send_friend_request_push_task
                send_friend_request_push_task.delay(
                    recipient_id=str(to_user.id),
                    sender_name=request.user.get_full_name(),
                    sender_id=str(request.user.id),
                )
            except Exception as e:
                logger.error(f"Failed to dispatch push notification task: {e}")

        return Response(
            {
                'status': 'success',
                'message': f'Friend request sent to {to_user.get_full_name()}.',
                'data': FriendRequestSerializer(friend_request, context={'request': request}).data,
            },
            status=status.HTTP_201_CREATED,
        )


class AcceptFriendRequestView(APIView):
    """
    POST: Accept a pending friend request received by the authenticated user.
    """
    permission_classes = (IsAuthenticated,)

    def post(self, request, request_id):
        try:
            friend_request = FriendRequest.objects.get(
                id=request_id,
                to_user=request.user,
                status=FriendRequestStatus.PENDING,
            )
        except FriendRequest.DoesNotExist:
            return Response(
                {
                    'status': 'error',
                    'message': 'Friend request not found or already processed.',
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        friend_request.status = FriendRequestStatus.ACCEPTED
        friend_request.save(update_fields=['status', 'updated_at'])

        # Notify the original sender that their request was accepted
        _broadcast_friend_accepted(request.user, friend_request.from_user)

        # Send push notification if original sender is offline
        original_sender = friend_request.from_user
        if not original_sender.is_online:
            try:
                from apps.notifications.tasks import send_friend_accepted_push_task
                send_friend_accepted_push_task.delay(
                    sender_id=str(original_sender.id),
                    acceptor_name=request.user.get_full_name(),
                    acceptor_id=str(request.user.id),
                )
            except Exception as e:
                logger.error(f"Failed to dispatch friend accepted push task: {e}")

        return Response(
            {
                'status': 'success',
                'message': f'You are now friends with {friend_request.from_user.get_full_name()}.',
                'data': FriendRequestSerializer(friend_request, context={'request': request}).data,
            },
            status=status.HTTP_200_OK,
        )


class RejectFriendRequestView(APIView):
    """
    POST: Reject a pending friend request received by the authenticated user.
    """
    permission_classes = (IsAuthenticated,)

    def post(self, request, request_id):
        try:
            friend_request = FriendRequest.objects.get(
                id=request_id,
                to_user=request.user,
                status=FriendRequestStatus.PENDING,
            )
        except FriendRequest.DoesNotExist:
            return Response(
                {
                    'status': 'error',
                    'message': 'Friend request not found or already processed.',
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        friend_request.status = FriendRequestStatus.REJECTED
        friend_request.save(update_fields=['status', 'updated_at'])

        return Response(
            {
                'status': 'success',
                'message': 'Friend request rejected.',
                'data': FriendRequestSerializer(friend_request, context={'request': request}).data,
            },
            status=status.HTTP_200_OK,
        )


class RemoveFriendView(APIView):
    """
    DELETE: Remove an existing friend (delete the accepted friendship record).
    """
    permission_classes = (IsAuthenticated,)

    def delete(self, request, friendship_id):
        try:
            friendship = FriendRequest.objects.get(
                id=friendship_id,
                status=FriendRequestStatus.ACCEPTED,
            )
        except FriendRequest.DoesNotExist:
            return Response(
                {
                    'status': 'error',
                    'message': 'Friendship not found.',
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        # Verify the authenticated user is part of this friendship
        if request.user.id not in (friendship.from_user_id, friendship.to_user_id):
            return Response(
                {
                    'status': 'error',
                    'message': 'You are not part of this friendship.',
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        friendship.delete()
        return Response(
            {
                'status': 'success',
                'message': 'Friend removed.',
            },
            status=status.HTTP_200_OK,
        )


class FriendsListView(APIView):
    """
    GET: List all accepted friends of the authenticated user.
    Supports optional ?search= query parameter for case-insensitive name filtering.
    """
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        search = request.query_params.get('search', '').strip()
        friendships = FriendRequest.get_friends(request.user)

        if search:
            # Only match when the FRIEND (the other user) matches the search,
            # never when the authenticated user themselves match.
            name_q = (
                Q(from_user__first_name__icontains=search) |
                Q(from_user__last_name__icontains=search) |
                Q(from_user__email__icontains=search)
            )
            name_q_friend = (
                Q(to_user__first_name__icontains=search) |
                Q(to_user__last_name__icontains=search) |
                Q(to_user__email__icontains=search)
            )
            friendships = friendships.filter(
                (name_q & Q(to_user=request.user)) |
                (name_q_friend & Q(from_user=request.user))
            )

        friends_data = FriendSerializer(friendships, many=True, context={'request': request}).data

        return Response({
            'status': 'success',
            'count': len(friends_data),
            'results': friends_data,
        }, status=status.HTTP_200_OK)


class FriendshipStatusView(APIView):
    """
    POST: Check friendship status for a list of user IDs.
    Returns a map of user_id -> { is_friend, has_pending_request }.
    """
    permission_classes = (IsAuthenticated,)

    def post(self, request):
        user_ids = request.data.get('user_ids', [])
        if not user_ids:
            return Response({
                'status': 'success',
                'data': {},
            }, status=status.HTTP_200_OK)

        # Get all accepted friendships involving these users
        accepted = FriendRequest.objects.filter(
            status=FriendRequestStatus.ACCEPTED,
        ).filter(
            Q(from_user=request.user, to_user__id__in=user_ids) |
            Q(to_user=request.user, from_user__id__in=user_ids)
        )
        friend_ids = set()
        for fr in accepted:
            if fr.from_user_id == request.user.id:
                friend_ids.add(str(fr.to_user_id))
            else:
                friend_ids.add(str(fr.from_user_id))

        # Get all pending requests involving these users
        pending = FriendRequest.objects.filter(
            status=FriendRequestStatus.PENDING,
        ).filter(
            Q(from_user=request.user, to_user__id__in=user_ids) |
            Q(to_user=request.user, from_user__id__in=user_ids)
        )
        pending_ids = set()
        for fr in pending:
            if fr.from_user_id == request.user.id:
                pending_ids.add(str(fr.to_user_id))
            else:
                pending_ids.add(str(fr.from_user_id))

        result = {}
        for uid in user_ids:
            uid_str = str(uid)
            result[uid_str] = {
                'is_friend': uid_str in friend_ids,
                'has_pending_request': uid_str in pending_ids,
            }

        return Response({
            'status': 'success',
            'data': result,
        }, status=status.HTTP_200_OK)


class PendingRequestsView(APIView):
    """
    GET: List all pending friend requests received by the authenticated user.
    """
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        pending = FriendRequest.objects.filter(
            to_user=request.user,
            status=FriendRequestStatus.PENDING,
        ).select_related('from_user')

        return Response({
            'status': 'success',
            'count': pending.count(),
            'results': FriendRequestSerializer(pending, many=True, context={'request': request}).data,
        }, status=status.HTTP_200_OK)


def _broadcast_friend_request(sender, recipient, friend_request):
    """Sends a real-time WebSocket notification to the recipient about the new friend request."""
    try:
        channel_layer = get_channel_layer()
        recipient_group = f"user_{recipient.id}"
        sender_data = {
            'id': str(sender.id),
            'email': sender.email,
            'first_name': sender.first_name,
            'last_name': sender.last_name,
            'full_name': sender.get_full_name(),
            'display_name': sender.display_name,
            'avatar': sender.avatar.url if sender.avatar else None,
            'is_online': sender.is_online,
        }
        async_to_sync(channel_layer.group_send)(
            recipient_group,
            {
                'type': 'chat_broadcast_event',
                'event': WSEventType.FRIEND_REQUEST_NEW,
                'data': {
                    'friend_request_id': str(friend_request.id),
                    'from_user': sender_data,
                    'created_at': friend_request.created_at.isoformat(),
                },
            }
        )
    except Exception as e:
        logger.error(f"Failed to broadcast friend request to user {recipient.id}: {e}")


def _broadcast_friend_accepted(acceptor, sender):
    """Sends a real-time WebSocket notification to the original sender when request is accepted."""
    try:
        channel_layer = get_channel_layer()
        sender_group = f"user_{sender.id}"
        acceptor_data = {
            'id': str(acceptor.id),
            'email': acceptor.email,
            'first_name': acceptor.first_name,
            'last_name': acceptor.last_name,
            'full_name': acceptor.get_full_name(),
            'display_name': acceptor.display_name,
            'avatar': acceptor.avatar.url if acceptor.avatar else None,
            'is_online': acceptor.is_online,
        }
        async_to_sync(channel_layer.group_send)(
            sender_group,
            {
                'type': 'chat_broadcast_event',
                'event': WSEventType.FRIEND_REQUEST_ACCEPTED,
                'data': {
                    'from_user': acceptor_data,
                },
            }
        )
    except Exception as e:
        logger.error(f"Failed to broadcast friend accepted to user {sender.id}: {e}")


def _send_friend_request_email(sender, recipient):
    """Sends an email notification to the recipient about the new friend request."""
    subject = f"{sender.get_full_name()} sent you a friend request on Streams"
    recipient_email = recipient.email
    sender_name = sender.get_full_name()
    sender_email = sender.email
    recipient_name = recipient.get_full_name()
    app_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:5173')

    context = {
        'sender_name': sender_name,
        'sender_email': sender_email,
        'recipient_name': recipient_name,
        'app_url': app_url,
    }

    try:
        html_content = render_to_string('emails/friend_request_email.html', context)
    except Exception as e:
        logger.warning(f"Failed to render friend_request_email.html: {e}. Using fallback HTML.")
        html_content = (
            f"<p>Hello {recipient_name},</p>"
            f"<p><strong>{sender_name}</strong> ({sender_email}) wants to be your friend on Streams!</p>"
            f"<p>Log in to accept or decline this request.</p>"
        )

    from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'webmaster@localhost')

    email = EmailMessage(
        subject=subject,
        body=html_content,
        from_email=from_email,
        to=[recipient_email],
    )
    email.content_subtype = "html"
    try:
        email.send(fail_silently=True)
        logger.info(f"Friend request email sent to {recipient_email}")
    except Exception as e:
        logger.error(f"Failed to send friend request email to {recipient_email}: {e}")

import uuid
from rest_framework import generics, status, views
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from django.shortcuts import get_object_or_404
from django.db.models import Count, Q
from django.contrib.auth import get_user_model
from django.contrib.auth import authenticate

from apps.admin_monitor.permissions import IsAdminUser
from apps.admin_monitor.serializers import (
    AdminConversationSerializer,
    AdminMessageSerializer,
    AdminUserSerializer,
    AdminStatsSerializer,
)
from apps.chat.models import Conversation, Message, Membership
from apps.chat.services.message_service import get_conversation_messages
from apps.user.serializers import get_tokens_for_user, UserSerializer

User = get_user_model()


class AdminLoginView(views.APIView):
    """
    Admin-specific login that requires superuser status.
    Returns JWT tokens only if the user is a superuser.
    """
    permission_classes = (AllowAny,)

    def post(self, request):
        email = request.data.get('email', '').strip().lower()
        password = request.data.get('password', '')

        if not email or not password:
            return Response({
                'status': 'error',
                'message': 'Email and password are required.',
            }, status=status.HTTP_400_BAD_REQUEST)

        user = authenticate(request, email=email, password=password)

        if not user:
            return Response({
                'status': 'error',
                'message': 'Invalid email or password.',
            }, status=status.HTTP_401_UNAUTHORIZED)

        if not user.is_superuser:
            return Response({
                'status': 'error',
                'message': 'Admin access required. Only superusers can access the admin monitor.',
            }, status=status.HTTP_403_FORBIDDEN)

        tokens = get_tokens_for_user(user)
        return Response({
            'status': 'success',
            'message': 'Admin login successful.',
            'data': {
                'user': UserSerializer(user).data,
                'tokens': tokens,
            }
        }, status=status.HTTP_200_OK)


class AdminConversationListView(generics.ListAPIView):
    """
    List ALL conversations in the system. Admin only.
    Supports search by title/ID and filter by type.
    """
    serializer_class = AdminConversationSerializer
    permission_classes = (IsAuthenticated, IsAdminUser)

    def get_queryset(self):
        from django.db.models import Max, Subquery, OuterRef
        from apps.chat.models import Message

        # Subquery for the last message per conversation
        last_msg_subquery = Message.objects.filter(
            conversation=OuterRef('pk')
        ).order_by('-created_at').values('id')[:1]

        qs = (
            Conversation.objects.all()
            .select_related('created_by')
            .prefetch_related('memberships__user')
            .annotate(
                _last_msg_id=Subquery(last_msg_subquery),
            )
        )
        
        # Search
        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(title__icontains=search) |
                Q(id__icontains=search)
            )
        
        # Filter by type
        conv_type = self.request.query_params.get('type', '').strip()
        if conv_type:
            qs = qs.filter(type=conv_type.upper())
        
        return qs.order_by('-last_message_at')


class AdminConversationMessagesView(views.APIView):
    """
    Retrieve ALL messages for any conversation. Admin only.
    """
    permission_classes = (IsAuthenticated, IsAdminUser)
    serializer_class = AdminMessageSerializer

    def get(self, request, conversation_id):
        conversation = get_object_or_404(Conversation, id=conversation_id)
        
        # Admin can access any conversation
        messages = Message.objects.filter(
            conversation=conversation
        ).select_related('sender').prefetch_related('reactions').order_by('created_at')
        
        serializer = AdminMessageSerializer(messages, many=True)
        return Response({
            'status': 'success',
            'conversation_id': str(conversation.id),
            'conversation_title': conversation.title or conversation.display_title,
            'count': messages.count(),
            'results': serializer.data,
        })


class AdminUserListView(generics.ListAPIView):
    """
    List ALL users. Admin only.
    """
    serializer_class = AdminUserSerializer
    permission_classes = (IsAuthenticated, IsAdminUser)

    def get_queryset(self):
        qs = User.objects.all()
        search = self.request.query_params.get('search', '').strip()
        if search:
            qs = qs.filter(
                Q(email__icontains=search) |
                Q(first_name__icontains=search) |
                Q(last_name__icontains=search) |
                Q(id__icontains=search)
            )
        return qs.order_by('-created_at')


class AdminStatsView(views.APIView):
    """
    Dashboard stats. Admin only.
    """
    permission_classes = (IsAuthenticated, IsAdminUser)

    def get(self, request):
        total_conversations = Conversation.objects.count()
        total_messages = Message.objects.count()
        total_users = User.objects.count()
        active_users = User.objects.filter(is_active=True).count()
        group_conversations = Conversation.objects.filter(type='GROUP').count()
        direct_conversations = Conversation.objects.filter(type='DIRECT').count()

        data = {
            'total_conversations': total_conversations,
            'total_messages': total_messages,
            'total_users': total_users,
            'active_users': active_users,
            'group_conversations': group_conversations,
            'direct_conversations': direct_conversations,
        }
        serializer = AdminStatsSerializer(data)
        return Response({'status': 'success', 'data': serializer.data})

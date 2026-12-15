from django.urls import path
from .views import (
    ConversationListCreateView,
    ConversationDetailView,
    ConversationMessageListView,
    MessageCreateView,
    MessageDetailView,
    MarkConversationReadView,
    AddParticipantsView,
    RemoveParticipantView,
    AddReactionView,
    RemoveReactionView,
)

app_name = 'chat'

urlpatterns = [
    # Conversations
    path('conversations/', ConversationListCreateView.as_view(), name='conversation-list-create'),
    path('conversations/<uuid:id>/', ConversationDetailView.as_view(), name='conversation-detail'),
    path('conversations/<uuid:conversation_id>/participants/', AddParticipantsView.as_view(), name='conversation-add-participants'),
    path('conversations/<uuid:conversation_id>/participants/<uuid:user_id>/', RemoveParticipantView.as_view(), name='conversation-remove-participant'),

    # Messages
    path('conversations/<uuid:conversation_id>/messages/', ConversationMessageListView.as_view(), name='conversation-messages'),
    path('conversations/<uuid:conversation_id>/messages/send/', MessageCreateView.as_view(), name='message-send'),
    path('conversations/<uuid:conversation_id>/read/', MarkConversationReadView.as_view(), name='conversation-mark-read'),
    path('messages/<uuid:message_id>/', MessageDetailView.as_view(), name='message-detail'),

    # Reactions
    path('messages/<uuid:message_id>/reactions/', AddReactionView.as_view(), name='message-add-reaction'),
    path('messages/<uuid:message_id>/reactions/<str:emoji>/', RemoveReactionView.as_view(), name='message-remove-reaction'),
]

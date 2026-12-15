from django.urls import path
from .views import (
    AdminLoginView,
    AdminConversationListView,
    AdminConversationMessagesView,
    AdminUserListView,
    AdminStatsView,
)

app_name = 'admin_monitor'

urlpatterns = [
    path('login/', AdminLoginView.as_view(), name='admin-login'),
    path('conversations/', AdminConversationListView.as_view(), name='admin-conversations'),
    path('conversations/<uuid:conversation_id>/messages/', AdminConversationMessagesView.as_view(), name='admin-conversation-messages'),
    path('users/', AdminUserListView.as_view(), name='admin-users'),
    path('stats/', AdminStatsView.as_view(), name='admin-stats'),
]

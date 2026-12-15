from django.urls import path
from .views import (
    SendFriendRequestView,
    AcceptFriendRequestView,
    RejectFriendRequestView,
    RemoveFriendView,
    FriendsListView,
    FriendshipStatusView,
    PendingRequestsView,
)

app_name = 'friends'

urlpatterns = [
    path('send/', SendFriendRequestView.as_view(), name='send_friend_request'),
    path('accept/<int:request_id>/', AcceptFriendRequestView.as_view(), name='accept_friend_request'),
    path('reject/<int:request_id>/', RejectFriendRequestView.as_view(), name='reject_friend_request'),
    path('remove/<int:friendship_id>/', RemoveFriendView.as_view(), name='remove_friend'),
    path('', FriendsListView.as_view(), name='friends_list'),
    path('status/', FriendshipStatusView.as_view(), name='friendship_status'),
    path('pending/', PendingRequestsView.as_view(), name='pending_requests'),
]

import logging
from celery import shared_task
from .services import PushNotificationService, WebPushService

logger = logging.getLogger(__name__)


@shared_task(name='apps.notifications.tasks.send_push_notification_task')
def send_push_notification_task(user_id: str, title: str, body: str, data: dict = None):
    """Asynchronously dispatches a push notification to all active devices of a user."""
    PushNotificationService.send_to_user(
        user_id=user_id,
        title=title,
        body=body,
        data=data or {}
    )


@shared_task(name='apps.notifications.tasks.send_web_push_notification_task')
def send_web_push_notification_task(user_id: str, title: str, body: str, url: str = '/', data: dict = None):
    """Asynchronously dispatches a web push notification to all browser subscriptions of a user."""
    WebPushService.send_to_user(
        user_id=user_id,
        title=title,
        body=body,
        url=url,
        data=data or {},
    )


@shared_task(name='apps.notifications.tasks.send_friend_request_push_task')
def send_friend_request_push_task(recipient_id: str, sender_name: str, sender_id: str):
    """Sends push notification for a new friend request to an offline user."""
    WebPushService.send_to_user(
        user_id=recipient_id,
        title='New friend request',
        body=f'{sender_name} wants to be your friend!',
        url='/',
        data={
            'type': 'friend_request',
            'sender_id': sender_id,
        },
    )
    # Also send via native mobile push if tokens exist
    PushNotificationService.send_to_user(
        user_id=recipient_id,
        title='New friend request',
        body=f'{sender_name} wants to be your friend!',
        data={
            'type': 'friend_request',
            'sender_id': sender_id,
        },
    )


@shared_task(name='apps.notifications.tasks.send_friend_accepted_push_task')
def send_friend_accepted_push_task(sender_id: str, acceptor_name: str, acceptor_id: str):
    """Sends push notification when a friend request is accepted."""
    WebPushService.send_to_user(
        user_id=sender_id,
        title='Friend request accepted!',
        body=f'{acceptor_name} is now your friend.',
        url='/',
        data={
            'type': 'friend_accepted',
            'acceptor_id': acceptor_id,
        },
    )

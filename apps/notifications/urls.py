from django.urls import path
from .views import WebPushSubscribeView, WebPushUnsubscribeView, VAPIDPublicKeyView

app_name = 'notifications'

urlpatterns = [
    path('web-push/subscribe/', WebPushSubscribeView.as_view(), name='web_push_subscribe'),
    path('web-push/unsubscribe/', WebPushUnsubscribeView.as_view(), name='web_push_unsubscribe'),
    path('web-push/vapid-key/', VAPIDPublicKeyView.as_view(), name='vapid_public_key'),
]

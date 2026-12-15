from django.urls import re_path, path
from .consumers import ChatConsumer

websocket_urlpatterns = [
    path('ws/chat/', ChatConsumer.as_asgi()),
    path('ws/chat/<uuid:conversation_id>/', ChatConsumer.as_asgi()),
]

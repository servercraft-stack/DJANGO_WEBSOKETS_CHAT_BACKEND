from django.urls import re_path
from .consumers import AdminMonitorConsumer

websocket_urlpatterns = [
    re_path(r'ws/admin/monitor/$', AdminMonitorConsumer.as_asgi()),
]

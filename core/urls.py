from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static

urlpatterns = [
    path('admin/', admin.site.urls),

    # Authentication & User Management (Streams A Lot Spec)
    path('api/auth/', include('apps.user.urls', namespace='auth')),

    # Chat & Messaging API
    path('api/v1/chat/', include('apps.chat.urls', namespace='chat')),

    # Friends & Social API
    path('api/v1/friends/', include('apps.friends.urls', namespace='friends')),

    # Notifications & Push API
    path('api/v1/notifications/', include('apps.notifications.urls', namespace='notifications')),

    # Admin Monitor API
    path('api/admin/monitor/', include('apps.admin_monitor.urls', namespace='admin_monitor')),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)

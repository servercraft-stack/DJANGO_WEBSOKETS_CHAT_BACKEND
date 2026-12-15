from django.contrib import admin
from .models import FriendRequest


@admin.register(FriendRequest)
class FriendRequestAdmin(admin.ModelAdmin):
    list_display = ('id', 'from_user', 'to_user', 'status', 'created_at', 'updated_at')
    list_filter = ('status',)
    search_fields = ('from_user__email', 'to_user__email', 'from_user__first_name', 'to_user__first_name')
    readonly_fields = ('created_at', 'updated_at')

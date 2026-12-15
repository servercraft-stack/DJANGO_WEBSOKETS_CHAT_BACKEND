from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from .models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ('email', 'first_name', 'last_name', 'user_type', 'status', 'is_active', 'otp_verified', 'is_staff')
    list_filter = ('user_type', 'status', 'is_active', 'otp_verified', 'is_staff', 'is_superuser')
    search_fields = ('email', 'first_name', 'last_name')
    ordering = ('email',)

    fieldsets = (
        (None, {'fields': ('email', 'password')}),
        ('Personal info', {'fields': ('first_name', 'last_name', 'avatar', 'about')}),
        ('Permissions', {
            'fields': ('user_type', 'status', 'is_active', 'otp_verified', 'is_staff', 'is_superuser', 'groups', 'user_permissions'),
        }),
        ('OTP Verification', {'fields': ('otp', 'otp_created_at')}),
        ('Presence & Activity', {'fields': ('is_online', 'last_seen', 'last_login')}),
    )

    add_fieldsets = (
        (None, {
            'classes': ('wide',),
            'fields': ('email', 'first_name', 'last_name', 'password', 'user_type', 'status', 'is_active', 'otp_verified', 'is_staff', 'is_superuser'),
        }),
    )

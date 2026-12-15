from django.contrib import admin
from .models import Conversation, Membership, Message, Attachment, MessageStatus


class MembershipInline(admin.TabularInline):
    model = Membership
    extra = 0
    raw_id_fields = ('user',)


class AttachmentInline(admin.TabularInline):
    model = Attachment
    extra = 0


class MessageStatusInline(admin.TabularInline):
    model = MessageStatus
    extra = 0
    raw_id_fields = ('user',)


@admin.register(Conversation)
class ConversationAdmin(admin.ModelAdmin):
    list_display = ('id', 'type', 'title', 'created_by', 'last_message_at', 'created_at')
    list_filter = ('type', 'created_at')
    search_fields = ('title', 'id')
    inlines = [MembershipInline]


@admin.register(Message)
class MessageAdmin(admin.ModelAdmin):
    list_display = ('id', 'conversation', 'sender', 'message_type', 'is_deleted', 'created_at')
    list_filter = ('message_type', 'is_deleted', 'created_at')
    search_fields = ('content', 'id', 'sender__username')
    raw_id_fields = ('conversation', 'sender', 'parent_message')
    inlines = [AttachmentInline, MessageStatusInline]


@admin.register(MessageStatus)
class MessageStatusAdmin(admin.ModelAdmin):
    list_display = ('id', 'message', 'user', 'status', 'delivered_at', 'read_at')
    list_filter = ('status',)
    raw_id_fields = ('message', 'user')


@admin.register(Attachment)
class AttachmentAdmin(admin.ModelAdmin):
    list_display = ('id', 'message', 'file_type', 'file_size', 'created_at')
    raw_id_fields = ('message',)

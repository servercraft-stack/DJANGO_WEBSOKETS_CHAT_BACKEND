import os
import uuid
from django.utils.text import slugify


def get_avatar_upload_path(instance, filename):
    """Generates unique file path for user or conversation avatars."""
    ext = filename.split('.')[-1]
    name = f"{uuid.uuid4().hex}.{ext}"
    return os.path.join('avatars', name)


def get_attachment_upload_path(instance, filename):
    """Generates partitioned unique file path for chat attachments."""
    ext = filename.split('.')[-1]
    name = f"{uuid.uuid4().hex}.{ext}"
    return os.path.join('attachments', str(instance.message.conversation_id), name)

import uuid
from django.db import models
from .choices import StatusChoices


class BaseModel(models.Model):
    """
    Abstract base model providing UUID primary key, status lifecycle tracking,
    and automatic created/updated timestamps for all inherited models.
    """
    id = models.UUIDField(default=uuid.uuid4, primary_key=True, unique=True, editable=False)
    status = models.CharField(max_length=20, choices=StatusChoices.choices, default=StatusChoices.DEFAULT)
    created = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True

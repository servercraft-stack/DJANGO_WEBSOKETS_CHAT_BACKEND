from django.db import models
from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin
from django.utils import timezone
from apps.base.models import BaseModel
from apps.base.choices import StatusChoices, UserTypeChoices
from common.utils import get_avatar_upload_path
from .managers import UserManager


class User(BaseModel, AbstractBaseUser, PermissionsMixin):
    """
    Custom User model for email-based authentication with OTP verification,
    role choices, and lifecycle status tracking.
    """
    user_type = models.CharField(
        max_length=20,
        choices=UserTypeChoices.choices,
        default=UserTypeChoices.USER
    )
    email = models.EmailField(unique=True, db_index=True)
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    otp = models.CharField(max_length=6, blank=True, null=True)
    otp_created_at = models.DateTimeField(blank=True, null=True)
    is_active = models.BooleanField(default=False)
    is_staff = models.BooleanField(default=False)
    otp_verified = models.BooleanField(default=False)

    # Profile & Presence Extensions
    avatar = models.ImageField(
        upload_to=get_avatar_upload_path,
        null=True,
        blank=True,
        help_text="User profile picture"
    )
    about = models.CharField(
        max_length=255,
        default="Hey there! I am using Streams.",
        blank=True,
        help_text="User bio/status text"
    )
    is_online = models.BooleanField(
        default=False,
        help_text="Database presence indicator"
    )
    last_seen = models.DateTimeField(
        null=True,
        blank=True,
        help_text="Timestamp when user was last active"
    )

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["first_name", "last_name"]

    objects = UserManager()

    class Meta:
        db_table = 'users'
        verbose_name = 'User'
        verbose_name_plural = 'Users'
        ordering = ['-created']

    def __str__(self):
        return self.email

    def get_full_name(self):
        full_name = f"{self.first_name} {self.last_name}".strip()
        return full_name if full_name else self.email

    def get_short_name(self):
        return self.first_name if self.first_name else self.email

    @property
    def username(self):
        """Compatibility property for downstream modules."""
        return self.email

    @property
    def display_name(self):
        """Computed display name for UI and chat components."""
        return self.get_full_name()

    def update_presence(self, is_online: bool):
        """Updates user presence state and records last_seen timestamp."""
        self.is_online = is_online
        if not is_online:
            self.last_seen = timezone.now()
        self.save(update_fields=['is_online', 'last_seen', 'updated'])

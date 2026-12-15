from django.conf import settings
from django.db import models
from django.core.exceptions import ValidationError


class FriendRequestStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    ACCEPTED = "accepted", "Accepted"
    REJECTED = "rejected", "Rejected"


class FriendRequest(models.Model):
    """
    Represents a friend request between two users.
    Enforces uniqueness: only one request (in any direction) between two users.
    """
    from_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='sent_friend_requests',
    )
    to_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='received_friend_requests',
    )
    status = models.CharField(
        max_length=10,
        choices=FriendRequestStatus.choices,
        default=FriendRequestStatus.PENDING,
        db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'friend_requests'
        constraints = [
            models.UniqueConstraint(
                fields=['from_user', 'to_user'],
                name='unique_friend_request',
            ),
        ]
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.from_user} -> {self.to_user} ({self.status})"

    def clean(self):
        if self.from_user_id == self.to_user_id:
            raise ValidationError("You cannot send a friend request to yourself.")

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    @classmethod
    def are_friends(cls, user1, user2):
        """Check if two users are friends (bidirectional)."""
        return cls.objects.filter(
            status=FriendRequestStatus.ACCEPTED,
        ).filter(
            models.Q(from_user=user1, to_user=user2) |
            models.Q(from_user=user2, to_user=user1)
        ).exists()

    @classmethod
    def get_friendship(cls, user1, user2):
        """Get the accepted friendship record between two users."""
        return cls.objects.filter(
            status=FriendRequestStatus.ACCEPTED,
        ).filter(
            models.Q(from_user=user1, to_user=user2) |
            models.Q(from_user=user2, to_user=user1)
        ).first()

    @classmethod
    def has_pending_request(cls, sender, receiver):
        """Check if a pending request already exists between two users (in either direction)."""
        return cls.objects.filter(
            status=FriendRequestStatus.PENDING,
        ).filter(
            models.Q(from_user=sender, to_user=receiver) |
            models.Q(from_user=receiver, to_user=sender)
        ).exists()

    @classmethod
    def get_friends(cls, user):
        """Return all accepted friend relationships for a user."""
        return cls.objects.filter(
            status=FriendRequestStatus.ACCEPTED,
        ).filter(
            models.Q(from_user=user) | models.Q(to_user=user)
        ).select_related('from_user', 'to_user')

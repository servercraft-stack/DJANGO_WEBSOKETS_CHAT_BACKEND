from rest_framework import serializers
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError
from django.contrib.auth import get_user_model, authenticate
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.utils import timezone
from apps.base.choices import StatusChoices, UserTypeChoices
from apps.base.account_utils import (
    generate_otp,
    verfiy_user_otp,
    clear_user_otp,
    send_otp_email,
)

User = get_user_model()


def get_tokens_for_user(user):
    """Generates access and refresh JWT tokens for the specified user."""
    refresh = RefreshToken.for_user(user)
    return {
        'refresh': str(refresh),
        'access': str(refresh.access_token)
    }


class UserSummarySerializer(serializers.ModelSerializer):
    """Compact serializer for user summaries in chat participants and messages."""
    full_name = serializers.CharField(source='get_full_name', read_only=True)
    display_name = serializers.CharField(read_only=True)

    class Meta:
        model = User
        fields = (
            'id', 'email', 'first_name', 'last_name', 'full_name',
            'display_name', 'avatar', 'about', 'is_online', 'last_seen'
        )
        read_only_fields = fields


class PublicProfileSerializer(serializers.ModelSerializer):
    """Read-only serializer for viewing another user's public profile."""
    full_name = serializers.CharField(source='get_full_name', read_only=True)
    display_name = serializers.CharField(read_only=True)
    is_friend = serializers.SerializerMethodField()
    has_pending_request = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            'id', 'email', 'first_name', 'last_name', 'full_name',
            'display_name', 'avatar', 'about', 'is_online', 'last_seen',
            'is_friend', 'has_pending_request', 'created'
        )
        read_only_fields = fields

    def get_is_friend(self, obj):
        from apps.friends.models import FriendRequest
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        return FriendRequest.are_friends(request.user, obj)

    def get_has_pending_request(self, obj):
        from apps.friends.models import FriendRequest
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        return FriendRequest.has_pending_request(request.user, obj)


class UserSerializer(serializers.ModelSerializer):
    """Detailed user profile serializer."""
    full_name = serializers.CharField(source='get_full_name', read_only=True)
    display_name = serializers.CharField(read_only=True)

    class Meta:
        model = User
        fields = (
            'id', 'email', 'first_name', 'last_name', 'full_name', 'display_name', 'user_type', 'status', 'avatar', 'about', 'is_active', 'is_staff', 'is_superuser', 'otp_verified', 'is_online', 'last_seen', 'created', 'updated'
        )
        read_only_fields = (
            'id', 'email', 'user_type', 'status', 'is_active', 'is_staff', 'is_superuser', 'otp_verified', 'is_online', 'last_seen', 'created', 'updated'
        )


class RegisterSerializer(serializers.ModelSerializer):
    """Serializer for user registration with OTP email dispatch."""
    password = serializers.CharField(write_only=True, required=True, validators=[validate_password])
    password_confirm = serializers.CharField(write_only=True, required=True)

    class Meta:
        model = User
        fields = ('id', 'email', 'first_name', 'last_name', 'password', 'password_confirm')

    def validate_email(self, value):
        normalized_email = value.lower().strip()
        if User.objects.filter(email__iexact=normalized_email).exclude(status=StatusChoices.DELETED).exists():
            raise serializers.ValidationError("An account with this email address already exists.")
        return normalized_email

    def validate(self, attrs):
        if attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError({"password_confirm": "Passwords do not match."})
        return attrs

    def create(self, validated_data):
        validated_data.pop('password_confirm')
        password = validated_data.pop('password')
        email = validated_data.pop('email').lower().strip()

        with transaction.atomic():
            otp = generate_otp()
            user = User.objects.create_user(
                email=email,
                password=password,
                status=StatusChoices.PENDING,
                is_active=False,
                otp_verified=False,
                otp=otp,
                otp_created_at=timezone.now(),
                **validated_data
            )
            # Dispatch OTP email inside atomic block (rolls back on failure)
            send_otp_email(user=user, otp=otp, purpose="account verification")
            return user


class VerifyOTPSerializer(serializers.Serializer):
    """Serializer for verifying OTP and activating the user account."""
    email = serializers.EmailField(required=True)
    otp = serializers.CharField(max_length=6, required=True)

    def validate(self, attrs):
        email = attrs['email'].lower().strip()
        otp = attrs['otp'].strip()

        user = User.objects.filter(email__iexact=email).exclude(status=StatusChoices.DELETED).first()
        if not user:
            raise serializers.ValidationError({"email": "User account not found."})

        if not verfiy_user_otp(user, otp):
            raise serializers.ValidationError({"otp": "Invalid or expired OTP code."})

        attrs['user'] = user
        return attrs

    def save(self):
        user = self.validated_data['user']
        user.is_active = True
        user.status = StatusChoices.ACTIVE
        user.otp_verified = True
        clear_user_otp(user)
        user.save(update_fields=['is_active', 'status', 'otp_verified', 'otp', 'otp_created_at', 'updated'])
        return user


class ResendOTPSerializer(serializers.Serializer):
    """Serializer for regenerating and re-sending an OTP email."""
    email = serializers.EmailField(required=True)

    def validate_email(self, value):
        email = value.lower().strip()
        user = User.objects.filter(email__iexact=email).exclude(status=StatusChoices.DELETED).first()
        if not user:
            raise serializers.ValidationError("Account with this email does not exist.")
        if user.status in [StatusChoices.BLOCKED, StatusChoices.SUSPENDED]:
            raise serializers.ValidationError("Account is suspended or blocked.")
        return email

    def save(self):
        email = self.validated_data['email']
        user = User.objects.get(email__iexact=email)
        otp = generate_otp()
        user.otp = otp
        user.otp_created_at = timezone.now()
        user.save(update_fields=['otp', 'otp_created_at', 'updated'])
        send_otp_email(user=user, otp=otp, purpose="verification")
        return user


class LoginSerializer(serializers.Serializer):
    """Serializer for authenticating users and issuing JWT tokens with gating logic."""
    email = serializers.EmailField(required=True)
    password = serializers.CharField(write_only=True, required=True)

    def validate(self, attrs):
        email = attrs['email'].lower().strip()
        password = attrs['password']

        user = User.objects.filter(email__iexact=email).first()

        if not user or not user.check_password(password):
            raise serializers.ValidationError({"detail": "Invalid email or password."})

        # Gating Check 1: Inactive account
        if not user.is_active:
            raise serializers.ValidationError({"detail": "Please verify your email before logging in."})

        # Gating Check 2: Blocked / Suspended / Deleted
        if user.status in [StatusChoices.BLOCKED, StatusChoices.SUSPENDED, StatusChoices.DELETED]:
            raise serializers.ValidationError({"detail": "Account is inactive, suspended, or blocked."})

        attrs['user'] = user
        attrs['tokens'] = get_tokens_for_user(user)
        return attrs


class LogoutSerializer(serializers.Serializer):
    """Serializer for invalidating and blacklisting a refresh token."""
    refresh = serializers.CharField(required=True)

    def validate(self, attrs):
        refresh_str = attrs['refresh']
        try:
            token = RefreshToken(refresh_str)
            token.blacklist()
        except TokenError as e:
            raise serializers.ValidationError({"refresh": f"Invalid or expired refresh token: {str(e)}"})
        return attrs


class PasswordResetRequestSerializer(serializers.Serializer):
    """Serializer to request password reset OTP (neutral response)."""
    email = serializers.EmailField(required=True)

    def save(self):
        email = self.validated_data['email'].lower().strip()
        user = User.objects.filter(
            email__iexact=email,
            is_active=True
        ).exclude(status__in=[StatusChoices.DELETED, StatusChoices.BLOCKED, StatusChoices.SUSPENDED]).first()

        if user:
            otp = generate_otp()
            user.otp = otp
            user.otp_created_at = timezone.now()
            user.save(update_fields=['otp', 'otp_created_at', 'updated'])
            try:
                send_otp_email(user=user, otp=otp, purpose="password reset")
            except Exception:
                pass


class PasswordResetConfirmSerializer(serializers.Serializer):
    """Serializer for confirming password reset using OTP."""
    email = serializers.EmailField(required=True)
    otp = serializers.CharField(max_length=6, required=True)
    new_password = serializers.CharField(write_only=True, required=True, validators=[validate_password])
    new_password_confirm = serializers.CharField(write_only=True, required=True)

    def validate(self, attrs):
        if attrs['new_password'] != attrs['new_password_confirm']:
            raise serializers.ValidationError({"new_password_confirm": "Passwords do not match."})

        email = attrs['email'].lower().strip()
        otp = attrs['otp'].strip()

        user = User.objects.filter(email__iexact=email).exclude(status=StatusChoices.DELETED).first()
        if not user:
            raise serializers.ValidationError({"email": "User account not found."})

        if not verfiy_user_otp(user, otp):
            raise serializers.ValidationError({"otp": "Invalid or expired OTP code."})

        attrs['user'] = user
        return attrs

    def save(self):
        user = self.validated_data['user']
        new_password = self.validated_data['new_password']
        user.set_password(new_password)
        clear_user_otp(user)
        user.save(update_fields=['password', 'otp', 'otp_created_at', 'updated'])
        return user


class ChangePasswordSerializer(serializers.Serializer):
    """Serializer for authenticated password change."""
    old_password = serializers.CharField(write_only=True, required=True)
    new_password = serializers.CharField(write_only=True, required=True, validators=[validate_password])
    new_password_confirm = serializers.CharField(write_only=True, required=True)

    def validate(self, attrs):
        user = self.context['request'].user
        if not user.check_password(attrs['old_password']):
            raise serializers.ValidationError({"old_password": "Current password is incorrect."})

        if attrs['new_password'] != attrs['new_password_confirm']:
            raise serializers.ValidationError({"new_password_confirm": "New passwords do not match."})

        return attrs

    def save(self):
        user = self.context['request'].user
        user.set_password(self.validated_data['new_password'])
        user.save(update_fields=['password', 'updated'])
        return user


class RequestEmailVerificationSerializer(serializers.Serializer):
    """Serializer for requesting email OTP verification for password change."""

    def save(self):
        user = self.context['request'].user
        otp = generate_otp()
        user.otp = otp
        user.otp_created_at = timezone.now()
        user.save(update_fields=['otp', 'otp_created_at', 'updated'])
        send_otp_email(user=user, otp=otp, purpose="password change verification")
        return user


class VerifyEmailAndPasswordChangeSerializer(serializers.Serializer):
    """Serializer for verifying email OTP and changing password (no old password required)."""
    otp = serializers.CharField(max_length=6, required=True)
    new_password = serializers.CharField(write_only=True, required=True, validators=[validate_password])
    new_password_confirm = serializers.CharField(write_only=True, required=True)

    def validate(self, attrs):
        if attrs['new_password'] != attrs['new_password_confirm']:
            raise serializers.ValidationError({"new_password_confirm": "Passwords do not match."})

        user = self.context['request'].user
        otp = attrs['otp'].strip()

        if not verfiy_user_otp(user, otp):
            raise serializers.ValidationError({"otp": "Invalid or expired OTP code."})

        attrs['user'] = user
        return attrs

    def save(self):
        user = self.validated_data['user']
        user.set_password(self.validated_data['new_password'])
        clear_user_otp(user)
        user.save(update_fields=['password', 'otp', 'otp_created_at', 'updated'])
        return user

from rest_framework import generics, status, filters
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.exceptions import PermissionDenied
from django.contrib.auth import get_user_model
from django.db.models import Q
from apps.base.choices import StatusChoices
from .serializers import (
    RegisterSerializer,
    VerifyOTPSerializer,
    ResendOTPSerializer,
    LoginSerializer,
    LogoutSerializer,
    PasswordResetRequestSerializer,
    PasswordResetConfirmSerializer,
    ChangePasswordSerializer,
    RequestEmailVerificationSerializer,
    VerifyEmailAndPasswordChangeSerializer,
    UserSerializer,
    UserSummarySerializer,
    PublicProfileSerializer,
    get_tokens_for_user,
)

User = get_user_model()


class RegisterView(generics.CreateAPIView):
    """
    Creates a pending account with is_active=False and dispatches
    a 6-digit OTP code to the provided email address.
    """
    permission_classes = (AllowAny,)
    serializer_class = RegisterSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response({
            'status': 'success',
            'message': 'Registration successful. Please check your email for your verification code.',
            'data': UserSerializer(user).data
        }, status=status.HTTP_201_CREATED)


class VerifyOTPView(APIView):
    """
    Verifies the 6-digit OTP code sent to the user's email,
    activates the account, and returns authenticated JWT tokens.
    """
    permission_classes = (AllowAny,)

    def post(self, request, *args, **kwargs):
        serializer = VerifyOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        tokens = get_tokens_for_user(user)
        return Response({
            'status': 'success',
            'message': 'Account verified and activated successfully.',
            'data': {
                'user': UserSerializer(user).data,
                'tokens': tokens
            }
        }, status=status.HTTP_200_OK)


class ResendOTPView(APIView):
    """
    Generates and re-sends a new 6-digit OTP to the user's email.
    """
    permission_classes = (AllowAny,)

    def post(self, request, *args, **kwargs):
        serializer = ResendOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({
            'status': 'success',
            'message': 'A new verification code has been sent to your email.'
        }, status=status.HTTP_200_OK)


class LoginView(APIView):
    """
    Authenticates user via email and password with strict gating checks:
    - Rejects inactive accounts with a prompt to verify email.
    - Rejects suspended, blocked, or deleted accounts.
    - Returns JWT access & refresh tokens on success.
    """
    permission_classes = (AllowAny,)

    def post(self, request, *args, **kwargs):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data['user']
        tokens = serializer.validated_data['tokens']
        return Response({
            'status': 'success',
            'message': 'Login successful.',
            'data': {
                'user': UserSerializer(user).data,
                'tokens': tokens
            }
        }, status=status.HTTP_200_OK)


class LogoutView(APIView):
    """
    Blacklists the provided refresh token to invalidate user session.
    """
    permission_classes = (IsAuthenticated,)

    def post(self, request, *args, **kwargs):
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response({
            'status': 'success',
            'message': 'Successfully logged out.'
        }, status=status.HTTP_200_OK)


class MeProfileView(generics.RetrieveUpdateAPIView):
    """
    Retrieves or updates the currently authenticated user's profile.
    """
    permission_classes = (IsAuthenticated,)
    serializer_class = UserSerializer

    def get_object(self):
        return self.request.user


class UserListView(generics.ListAPIView):
    """
    Lists active users for directory search, chat creation, and mentions.
    """
    permission_classes = (IsAuthenticated,)
    serializer_class = UserSummarySerializer
    filter_backends = (filters.SearchFilter,)
    search_fields = ('email', 'first_name', 'last_name')

    def get_queryset(self):
        query = self.request.query_params.get('search', '').strip()
        qs = User.objects.filter(is_active=True).exclude(
            Q(id=self.request.user.id) | Q(status=StatusChoices.DELETED)
        )
        if query:
            qs = qs.filter(
                Q(email__icontains=query) |
                Q(first_name__icontains=query) |
                Q(last_name__icontains=query)
            )
        return qs.order_by('first_name', 'last_name')


class UserDetailView(generics.RetrieveUpdateAPIView):
    """
    Retrieves any non-deleted user by UUID.
    Updates are restricted to the user themselves or staff/superusers.
    """
    permission_classes = (IsAuthenticated,)
    serializer_class = UserSerializer
    queryset = User.objects.exclude(status=StatusChoices.DELETED)
    lookup_field = 'id'

    def perform_update(self, serializer):
        instance = self.get_object()
        if instance.id != self.request.user.id and not self.request.user.is_staff:
            raise PermissionDenied("You do not have permission to update this user.")
        serializer.save()


class PublicProfileView(generics.RetrieveAPIView):
    """
    Read-only public profile view for any active user.
    Shows profile info plus friendship status with the requesting user.
    """
    permission_classes = (IsAuthenticated,)
    serializer_class = PublicProfileSerializer
    queryset = User.objects.filter(is_active=True).exclude(status=StatusChoices.DELETED)
    lookup_field = 'id'


class ChangePasswordView(APIView):
    """
    Updates the authenticated user's password after validating old password.
    """
    permission_classes = (IsAuthenticated,)

    def post(self, request, *args, **kwargs):
        serializer = ChangePasswordSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({
            'status': 'success',
            'message': 'Password changed successfully.'
        }, status=status.HTTP_200_OK)


class PasswordResetRequestView(APIView):
    """
    Requests a password reset OTP code. Always returns a neutral message.
    """
    permission_classes = (AllowAny,)

    def post(self, request, *args, **kwargs):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({
            'status': 'success',
            'message': 'If an active account exists for this email, a password reset code has been sent.'
        }, status=status.HTTP_200_OK)


class PasswordResetConfirmView(APIView):
    """
    Confirms password reset using OTP code and sets the new password.
    """
    permission_classes = (AllowAny,)

    def post(self, request, *args, **kwargs):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({
            'status': 'success',
            'message': 'Password has been reset successfully. You can now log in with your new password.'
        }, status=status.HTTP_200_OK)


class RequestEmailVerificationView(APIView):
    """
    Sends an OTP code to the authenticated user's email for password change verification.
    """
    permission_classes = (IsAuthenticated,)

    def post(self, request, *args, **kwargs):
        serializer = RequestEmailVerificationSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({
            'status': 'success',
            'message': 'A verification code has been sent to your email.'
        }, status=status.HTTP_200_OK)


class VerifyEmailAndPasswordChangeView(APIView):
    """
    Verifies the email OTP and changes the password (no old password needed).
    """
    permission_classes = (IsAuthenticated,)

    def post(self, request, *args, **kwargs):
        serializer = VerifyEmailAndPasswordChangeSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({
            'status': 'success',
            'message': 'Password changed successfully.'
        }, status=status.HTTP_200_OK)

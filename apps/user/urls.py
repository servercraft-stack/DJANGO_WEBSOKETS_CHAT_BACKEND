from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView
from .views import (
    RegisterView,
    VerifyOTPView,
    ResendOTPView,
    LoginView,
    LogoutView,
    MeProfileView,
    UserListView,
    UserDetailView,
    PublicProfileView,
    ChangePasswordView,
    PasswordResetRequestView,
    PasswordResetConfirmView,
    RequestEmailVerificationView,
    VerifyEmailAndPasswordChangeView,
)

app_name = 'user'

urlpatterns = [
    # Registration & OTP Activation
    path('register/', RegisterView.as_view(), name='register'),
    path('verify-otp/', VerifyOTPView.as_view(), name='verify_otp'),
    path('resend-otp/', ResendOTPView.as_view(), name='resend_otp'),

    # Session & JWT
    path('login/', LoginView.as_view(), name='login'),
    path('logout/', LogoutView.as_view(), name='logout'),
    path('token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),

    # Profile & User Directory
    path('me/', MeProfileView.as_view(), name='me_profile'),
    path('users/', UserListView.as_view(), name='user_list'),
    path('users/<uuid:id>/', UserDetailView.as_view(), name='user_detail'),
    path('users/<uuid:id>/profile/', PublicProfileView.as_view(), name='public_profile'),

    # Password Management
    path('password/change/', ChangePasswordView.as_view(), name='password_change'),
    path('password/change/verify-email/', RequestEmailVerificationView.as_view(), name='request_email_verification'),
    path('password/change/confirm-email/', VerifyEmailAndPasswordChangeView.as_view(), name='verify_email_and_change_password'),
    path('password/reset/', PasswordResetRequestView.as_view(), name='password_reset_request'),
    path('password/reset/confirm/', PasswordResetConfirmView.as_view(), name='password_reset_confirm'),
]

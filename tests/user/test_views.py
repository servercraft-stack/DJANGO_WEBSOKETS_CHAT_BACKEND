from datetime import timedelta
from django.utils import timezone
from django.core import mail
from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from rest_framework import status
from rest_framework_simplejwt.tokens import RefreshToken
from apps.base.choices import StatusChoices
from apps.base.account_utils import generate_otp

User = get_user_model()


class UserAuthAPITest(APITestCase):
    def setUp(self):
        self.register_url = '/api/auth/register/'
        self.verify_otp_url = '/api/auth/verify-otp/'
        self.resend_otp_url = '/api/auth/resend-otp/'
        self.login_url = '/api/auth/login/'
        self.logout_url = '/api/auth/logout/'
        self.me_url = '/api/auth/me/'
        self.password_change_url = '/api/auth/password/change/'
        self.password_reset_url = '/api/auth/password/reset/'
        self.password_reset_confirm_url = '/api/auth/password/reset/confirm/'

    def test_registration_and_otp_verification_flow(self):
        # 1. Register new user
        reg_payload = {
            'email': 'newuser@example.com',
            'first_name': 'John',
            'last_name': 'Doe',
            'password': 'StrongPassword123!',
            'password_confirm': 'StrongPassword123!',
        }
        res = self.client.post(self.register_url, reg_payload)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(mail.outbox), 1)

        user = User.objects.get(email='newuser@example.com')
        self.assertFalse(user.is_active)
        self.assertEqual(user.status, StatusChoices.PENDING)
        self.assertIsNotNone(user.otp)

        # 2. Attempt login before verification (should be rejected)
        login_res = self.client.post(self.login_url, {
            'email': 'newuser@example.com',
            'password': 'StrongPassword123!'
        })
        self.assertEqual(login_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("verify your email", str(login_res.data))

        # 3. Verify OTP
        verify_res = self.client.post(self.verify_otp_url, {
            'email': 'newuser@example.com',
            'otp': user.otp
        })
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)
        self.assertIn('tokens', verify_res.data['data'])

        user.refresh_from_db()
        self.assertTrue(user.is_active)
        self.assertEqual(user.status, StatusChoices.ACTIVE)
        self.assertTrue(user.otp_verified)
        self.assertIsNone(user.otp)

        # 4. Login after verification
        login_success = self.client.post(self.login_url, {
            'email': 'newuser@example.com',
            'password': 'StrongPassword123!'
        })
        self.assertEqual(login_success.status_code, status.HTTP_200_OK)
        access_token = login_success.data['data']['tokens']['access']

        # 5. Access profile /me
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        me_res = self.client.get(self.me_url)
        self.assertEqual(me_res.status_code, status.HTTP_200_OK)
        self.assertEqual(me_res.data['email'], 'newuser@example.com')

    def test_login_gating_blocked_and_suspended(self):
        user = User.objects.create_user(
            email='blocked@example.com',
            password='Password123!',
            first_name='Blocked',
            last_name='User',
            is_active=True,
            status=StatusChoices.BLOCKED
        )
        res = self.client.post(self.login_url, {
            'email': 'blocked@example.com',
            'password': 'Password123!'
        })
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_logout_blacklists_token(self):
        user = User.objects.create_user(
            email='active@example.com',
            password='Password123!',
            first_name='Active',
            last_name='User',
            is_active=True,
            status=StatusChoices.ACTIVE
        )
        login_res = self.client.post(self.login_url, {
            'email': 'active@example.com',
            'password': 'Password123!'
        })
        refresh_token = login_res.data['data']['tokens']['refresh']
        access_token = login_res.data['data']['tokens']['access']

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        logout_res = self.client.post(self.logout_url, {'refresh': refresh_token})
        self.assertEqual(logout_res.status_code, status.HTTP_200_OK)

        # Refresh with blacklisted token should fail
        refresh_res = self.client.post('/api/auth/token/refresh/', {'refresh': refresh_token})
        self.assertEqual(refresh_res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_password_change(self):
        user = User.objects.create_user(
            email='change@example.com',
            password='OldPassword123!',
            first_name='Change',
            last_name='User',
            is_active=True,
            status=StatusChoices.ACTIVE
        )
        login_res = self.client.post(self.login_url, {
            'email': 'change@example.com',
            'password': 'OldPassword123!'
        })
        access_token = login_res.data['data']['tokens']['access']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')

        change_res = self.client.post(self.password_change_url, {
            'old_password': 'OldPassword123!',
            'new_password': 'NewPassword123!',
            'new_password_confirm': 'NewPassword123!'
        })
        self.assertEqual(change_res.status_code, status.HTTP_200_OK)

        # Verify login with new password
        new_login = self.client.post(self.login_url, {
            'email': 'change@example.com',
            'password': 'NewPassword123!'
        })
        self.assertEqual(new_login.status_code, status.HTTP_200_OK)

    def test_password_reset_flow(self):
        user = User.objects.create_user(
            email='reset@example.com',
            password='OldPassword123!',
            first_name='Reset',
            last_name='User',
            is_active=True,
            status=StatusChoices.ACTIVE
        )

        # Request reset OTP
        req_res = self.client.post(self.password_reset_url, {'email': 'reset@example.com'})
        self.assertEqual(req_res.status_code, status.HTTP_200_OK)
        user.refresh_from_db()
        self.assertIsNotNone(user.otp)

        # Confirm reset with OTP
        confirm_res = self.client.post(self.password_reset_confirm_url, {
            'email': 'reset@example.com',
            'otp': user.otp,
            'new_password': 'BrandNewPassword123!',
            'new_password_confirm': 'BrandNewPassword123!'
        })
        self.assertEqual(confirm_res.status_code, status.HTTP_200_OK)

        # Login with new password
        login_res = self.client.post(self.login_url, {
            'email': 'reset@example.com',
            'password': 'BrandNewPassword123!'
        })
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)

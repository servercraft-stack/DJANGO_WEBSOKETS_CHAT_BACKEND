from datetime import timedelta
from django.test import TestCase
from django.utils import timezone
from django.core import mail
from django.contrib.auth import get_user_model
from apps.base.account_utils import (
    generate_otp,
    verfiy_user_otp,
    clear_user_otp,
    send_otp_email,
)

User = get_user_model()


class OTPUtilsTest(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='testuser@example.com',
            password='Password123!',
            first_name='Test',
            last_name='User'
        )

    def test_generate_otp_format(self):
        otp = generate_otp()
        self.assertEqual(len(otp), 6)
        self.assertTrue(otp.isdigit())

    def test_verify_valid_otp(self):
        otp = generate_otp()
        self.user.otp = otp
        self.user.otp_created_at = timezone.now()
        self.user.save()

        self.assertTrue(verfiy_user_otp(self.user, otp))
        self.assertTrue(self.user.otp_verified)

    def test_verify_incorrect_otp(self):
        self.user.otp = "123456"
        self.user.otp_created_at = timezone.now()
        self.user.save()

        self.assertFalse(verfiy_user_otp(self.user, "654321"))

    def test_verify_expired_otp(self):
        self.user.otp = "123456"
        self.user.otp_created_at = timezone.now() - timedelta(minutes=16)
        self.user.save()

        self.assertFalse(verfiy_user_otp(self.user, "123456"))

    def test_clear_otp(self):
        self.user.otp = "123456"
        self.user.otp_created_at = timezone.now()
        self.user.save()

        clear_user_otp(self.user)
        self.assertIsNone(self.user.otp)
        self.assertIsNone(self.user.otp_created_at)

    def test_send_otp_email(self):
        otp = "987654"
        send_otp_email(self.user, otp, purpose="account verification")
        self.assertEqual(len(mail.outbox), 1)
        sent_email = mail.outbox[0]
        self.assertEqual(sent_email.subject, "Your OTP for account verification")
        self.assertIn("987654", sent_email.body)
        self.assertIn("testuser@example.com", sent_email.to)

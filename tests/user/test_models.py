import uuid
from django.test import TestCase
from django.contrib.auth import get_user_model
from apps.base.choices import StatusChoices, UserTypeChoices

User = get_user_model()


class UserModelTest(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='alice@example.com',
            password='Password123!',
            first_name='Alice',
            last_name='Smith'
        )

    def test_user_creation_defaults(self):
        self.assertIsInstance(self.user.id, uuid.UUID)
        self.assertEqual(self.user.email, 'alice@example.com')
        self.assertEqual(self.user.first_name, 'Alice')
        self.assertEqual(self.user.last_name, 'Smith')
        self.assertEqual(self.user.get_full_name(), 'Alice Smith')
        self.assertEqual(self.user.display_name, 'Alice Smith')
        self.assertEqual(self.user.username, 'alice@example.com')
        self.assertEqual(self.user.user_type, UserTypeChoices.USER)
        self.assertEqual(self.user.status, StatusChoices.DEFAULT)
        self.assertFalse(self.user.is_active)
        self.assertFalse(self.user.is_staff)
        self.assertFalse(self.user.is_superuser)
        self.assertFalse(self.user.otp_verified)
        self.assertTrue(self.user.check_password('Password123!'))

    def test_email_normalization(self):
        user = User.objects.create_user(
            email='BOB@EXAMPLE.COM',
            password='Password123!',
            first_name='Bob',
            last_name='Jones'
        )
        self.assertEqual(user.email, 'BOB@example.com')

    def test_superuser_creation(self):
        admin_user = User.objects.create_superuser(
            email='admin@example.com',
            password='AdminPassword123!',
            first_name='Admin',
            last_name='User'
        )
        self.assertTrue(admin_user.is_active)
        self.assertTrue(admin_user.is_staff)
        self.assertTrue(admin_user.is_superuser)
        self.assertTrue(admin_user.otp_verified)

    def test_presence_update(self):
        self.user.update_presence(is_online=True)
        self.assertTrue(self.user.is_online)

        self.user.update_presence(is_online=False)
        self.assertFalse(self.user.is_online)
        self.assertIsNotNone(self.user.last_seen)

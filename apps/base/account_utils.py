import secrets
import logging
from datetime import timedelta
from django.utils import timezone
from django.conf import settings
from django.core.mail import EmailMessage
from django.template.loader import render_to_string

logger = logging.getLogger(__name__)

OTP_EXPIRY_MINUTES = 15


def generate_otp(length: int = 6) -> str:
    """Generates a cryptographically secure numeric OTP of specified length."""
    digits = "0123456789"
    return "".join(secrets.choice(digits) for _ in range(length))


def verfiy_user_otp(user, otp: str) -> bool:
    """
    Verifies that the provided OTP matches the user's stored OTP and has not expired.
    Sets otp_verified=True on successful match.
    """
    if not user.otp or not user.otp_created_at or not otp:
        return False

    if str(user.otp).strip() != str(otp).strip():
        return False

    expiry_cutoff = timezone.now() - timedelta(minutes=OTP_EXPIRY_MINUTES)
    if user.otp_created_at < expiry_cutoff:
        return False

    user.otp_verified = True
    return True


def clear_user_otp(user) -> None:
    """Clears OTP and OTP creation timestamp on user model."""
    user.otp = None
    user.otp_created_at = None


def send_otp_email(user, otp: str, purpose: str) -> None:
    """
    Renders and sends an HTML OTP email to the user for the given purpose.
    Subject: 'Your OTP for {purpose}'
    """
    subject = f"Your OTP for {purpose}"
    recipient_email = getattr(user, 'email', None) or str(user)
    first_name = getattr(user, 'first_name', '') or 'User'

    context = {
        'user': user,
        'first_name': first_name,
        'otp': otp,
        'purpose': purpose,
        'expiry_minutes': OTP_EXPIRY_MINUTES,
    }

    try:
        html_content = render_to_string('emails/otp_email.html', context)
    except Exception as e:
        logger.warning(f"Failed to render emails/otp_email.html template: {e}. Using fallback HTML.")
        html_content = (
            f"<p>Hello {first_name},</p>"
            f"<p>Your one-time password (OTP) for <strong>{purpose}</strong> is:</p>"
            f"<h2>{otp}</h2>"
            f"<p>This code will expire in {OTP_EXPIRY_MINUTES} minutes. Do not share this code with anyone.</p>"
        )

    from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'webmaster@localhost')

    email = EmailMessage(
        subject=subject,
        body=html_content,
        from_email=from_email,
        to=[recipient_email]
    )
    email.content_subtype = "html"
    try:
        num_sent = email.send(fail_silently=False)
        logger.info(f"OTP email sent successfully to {recipient_email} ({num_sent} message(s))")
    except Exception as e:
        logger.error(f"Failed to send OTP email to {recipient_email}: {e}")
        raise

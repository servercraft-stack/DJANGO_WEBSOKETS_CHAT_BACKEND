import logging
import socket
from .base import *

logger = logging.getLogger(__name__)

DEBUG = True

# ── Redis availability check ───────────────────────────────────────
# In local development Redis may not be running. Try to connect and
# fall back to in-memory backends so WebSockets still work.

def _redis_available(host: str = '127.0.0.1', port: int = 6379, timeout: float = 1.0) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except (OSError, socket.timeout):
        return False

if _redis_available():
    # Redis is running – keep the RedisChannelLayer from base.py
    pass
else:
    logger.info('Redis not available on 127.0.0.1:6379 – falling back to InMemoryChannelLayer')
    print('[local.py] Redis not available – using InMemoryChannelLayer and LocMemCache')
    CHANNEL_LAYERS = {
        'default': {
            'BACKEND': 'channels.layers.InMemoryChannelLayer',
        },
    }
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        },
    }

# Use SMTP backend from base.py (reads EMAIL_HOST, EMAIL_HOST_PASSWORD from .env)
# Only uncomment below to print emails to terminal instead of sending:
# EMAIL_BACKEND = 'django.core.mail.backends.console.EmailBackend'

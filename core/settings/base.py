import os
from pathlib import Path
from datetime import timedelta
import environ

from dotenv import load_dotenv
from decouple import config
load_dotenv()


# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent.parent

# Initialize environment variables
env = environ.Env()
env_file = BASE_DIR / '.env'
if env_file.exists():
    environ.Env.read_env(env_file)

SECRET_KEY = env('DJANGO_SECRET_KEY', default='django-insecure-prod-ready-secret-key-change-in-production-12345')

DEBUG = env.bool('DJANGO_DEBUG', default=False)

ALLOWED_HOSTS = env.list('DJANGO_ALLOWED_HOSTS', default=['*'])

# Custom User Model
AUTH_USER_MODEL = 'user.User'

# Application definition
INSTALLED_APPS = [
    # Daphne must be listed before staticfiles
    'daphne',
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',

    # Third-party apps
    'rest_framework',
    'rest_framework_simplejwt',
    'rest_framework_simplejwt.token_blacklist',
    'corsheaders',
    'channels',

    # Local feature apps
    'apps.base.apps.BaseConfig',
    'apps.user.apps.UserConfig',
    'apps.chat.apps.ChatConfig',
    'apps.presence.apps.PresenceConfig',
    'apps.notifications.apps.NotificationsConfig',
    'apps.friends.apps.FriendsConfig',
    'apps.admin_monitor.apps.AdminMonitorConfig',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'core.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'core.wsgi.application'
ASGI_APPLICATION = 'core.asgi.application'


DB_CONN_MAX_AGE = config("DB_CONN_MAX_AGE", default=600, cast=int)
DATABASE_URL = env('DATABASE_URL', default='')

if DATABASE_URL:
    # Neon pooled URLs are normal PostgreSQL URLs; Django keeps this connection
    # alive per worker thread instead of reconnecting for each WebSocket action.
    DATABASES = {'default': env.db_url('DATABASE_URL', conn_max_age=DB_CONN_MAX_AGE)}
    DATABASES['default']['CONN_HEALTH_CHECKS'] = True
else:
    DATABASES = {
        "default": {
            "ENGINE": os.getenv("DB_ENGINE"),
            "NAME": os.getenv("DB_NAME"),
            "USER": os.getenv("DB_USER"),
            "PASSWORD": os.getenv("DB_PASSWORD"),
            "HOST": os.getenv("DB_HOST"),
            "PORT": os.getenv("DB_PORT"),
            "OPTIONS": {
                "sslmode": config("DB_SSLMODE", default="require"),
            },
            "CONN_MAX_AGE": DB_CONN_MAX_AGE,
            "CONN_HEALTH_CHECKS": True,
        }
    }

# Channel Layers. In-memory layers cannot deliver across ASGI processes, so
# production requires Redis rather than silently degrading to local delivery.
import socket
_redis_host = env('CHANNEL_LAYER_REDIS_URL', default=env('REDIS_URL', default='redis://127.0.0.1:6379/0'))
CHANNEL_LAYER_REQUIRED = env.bool(
    'CHANNEL_LAYER_REQUIRED',
    default=not DEBUG or os.getenv('DJANGO_ENV') == 'production',
)
_redis_available = False
try:
    _host = _redis_host.split('://')[-1].split(':')[0]
    _port = int(_redis_host.split(':')[-1].split('/')[0]) if ':' in _redis_host.split('://')[-1] else 6379
    _sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    _sock.settimeout(1)
    _sock.connect((_host, _port))
    _sock.close()
    _redis_available = True
except Exception:
    pass

if _redis_available or CHANNEL_LAYER_REQUIRED:
    CHANNEL_LAYERS = {
        'default': {
            'BACKEND': 'channels_redis.core.RedisChannelLayer',
            'CONFIG': {
                'hosts': [_redis_host],
                'capacity': 1500,
                'expiry': 10,
            },
        },
    }
else:
    import logging as _logging
    _logging.getLogger('django').warning(
        'Redis not available at %s — falling back to InMemoryChannelLayer. '
        'WebSocket broadcasting will only work within a single process.',
        _redis_host,
    )
    CHANNEL_LAYERS = {
        'default': {
            'BACKEND': 'channels.layers.InMemoryChannelLayer',
        },
    }

# Redis Presence & Cache
REDIS_URL = env('REDIS_URL', default='redis://127.0.0.1:6379/0')
PRESENCE_REDIS_URL = env('PRESENCE_REDIS_URL', default=REDIS_URL)

CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.redis.RedisCache',
        'LOCATION': REDIS_URL,
    }
}

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

# Internationalization
LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True

# Static & Media Files
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STATICFILES_DIRS = [BASE_DIR / 'static'] if (BASE_DIR / 'static').exists() else []

MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

# REST Framework Configuration
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'rest_framework_simplejwt.authentication.JWTAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ),
    'DEFAULT_PERMISSION_CLASSES': (
        'rest_framework.permissions.IsAuthenticated',
    ),
    'DEFAULT_PAGINATION_CLASS': 'common.pagination.StandardResultsSetPagination',
    'PAGE_SIZE': 20,
    'EXCEPTION_HANDLER': 'common.exceptions.custom_exception_handler',
}

# JWT Authentication Configuration (Streams A Lot Spec)
SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(hours=1),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=1),
    'ROTATE_REFRESH_TOKENS': False,
    'BLACKLIST_AFTER_ROTATION': True,
    'ALGORITHM': 'HS256',
    'SIGNING_KEY': SECRET_KEY,
    'AUTH_HEADER_TYPES': ('Bearer',),
    'USER_ID_FIELD': 'id',
    'USER_ID_CLAIM': 'user_id',
}

# Email Configuration
EMAIL_BACKEND = env('EMAIL_BACKEND', default='django.core.mail.backends.smtp.EmailBackend')
EMAIL_HOST = env('EMAIL_HOST', default='smtp.gmail.com')
EMAIL_PORT = env.int('EMAIL_PORT', default=587)
EMAIL_USE_TLS = env.bool('EMAIL_USE_TLS', default=True)
EMAIL_HOST_USER = env('EMAIL_HOST_USER', default='')
EMAIL_HOST_PASSWORD = env('EMAIL_HOST_PASSWORD', default='')
SERVER_EMAIL = env('SERVER_EMAIL', default=EMAIL_HOST_USER or 'webmaster@localhost')
DEFAULT_FROM_EMAIL = env('DEFAULT_FROM_EMAIL', default=EMAIL_HOST_USER or 'webmaster@localhost')

# CORS & CSRF Settings
CORS_ALLOW_ALL_ORIGINS = env.bool('CORS_ALLOW_ALL_ORIGINS', default=False)
CORS_ALLOWED_ORIGINS = env.list('CORS_ALLOWED_ORIGINS', default=[
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
])
CSRF_TRUSTED_ORIGINS = env.list('CSRF_TRUSTED_ORIGINS', default=[
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
])

# Celery Settings
CELERY_BROKER_URL = env('CELERY_BROKER_URL', default='redis://127.0.0.1:6379/3')
CELERY_RESULT_BACKEND = env('CELERY_RESULT_BACKEND', default='redis://127.0.0.1:6379/4')
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_TIMEZONE = TIME_ZONE

# Default primary key field type
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# Web Push (VAPID) Configuration
# Generate keys with: py_vapid --gen
# Or in Python: from py_vapid import Vapid; vapid = Vapid(); vapid.generate_keys()
VAPID_PRIVATE_KEY = env('VAPID_PRIVATE_KEY', default='')
VAPID_PUBLIC_KEY = env('VAPID_PUBLIC_KEY', default='')
VAPID_CLAIMS_EMAIL = env('VAPID_CLAIMS_EMAIL', default='mailto:admin@streams.app')

# WebSocket auto-join limit: cap how many conversation rooms are
# automatically joined on connect to keep broadcast traffic manageable
# for users with many conversations.  Override via WS_AUTO_JOIN_LIMIT.
WS_AUTO_JOIN_LIMIT = env.int('WS_AUTO_JOIN_LIMIT', default=50)

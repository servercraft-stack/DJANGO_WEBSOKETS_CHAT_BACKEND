from .base import *

DEBUG = True

# In local development, if Redis is not running, we can support in-memory channel layer or standard redis
# By default, use Redis if configured, otherwise fallback to InMemoryChannelLayer if needed
# We keep RedisChannelLayer configured from base, but allow easier local overrides here if required.


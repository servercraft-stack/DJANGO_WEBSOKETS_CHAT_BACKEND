import os

# Default to local settings if not specified
env_name = os.environ.get('DJANGO_ENV', 'local')

if env_name == 'production':
    from .production import *
else:
    from .local import *
